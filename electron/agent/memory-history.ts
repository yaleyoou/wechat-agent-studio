import { randomUUID } from "node:crypto";
import fsp from "node:fs/promises";
import path from "node:path";
import type { MemoryHistoryAuthor, MemoryHistoryRow } from "../../shared/types.js";
import { getBeijingParts, loadJsonFile, safeId, saveJsonAtomic, saveTextAtomic } from "./memory-manager.js";

const READD_GUARD_MS = 14 * 24 * 60 * 60 * 1000;
const MAX_HISTORY_ROWS = 200;
const SAME_LINE_DICE = 0.78;
const OWNER_ASKED_COVERAGE = 0.5;

const EN_STOPWORDS = new Set(
  "a an the and or but of to in on at for by with from as is are was were be been being it its this that these those then than so if into over under via per their they them our we you your i he she his her has have had also just there here which who what when where how all any each every one".split(
    " "
  )
);

const SECRET_PATTERNS: RegExp[] = [
  /\b(?:sk-[a-zA-Z0-9_-]{12,}|ghp_[a-zA-Z0-9]{20,}|github_pat_[a-zA-Z0-9_]{20,}|AIza[0-9A-Za-z_-]{20,}|Bearer\s+[a-zA-Z0-9._-]{12,})\b/gi,
  /(?:api[_-]?key|secret|token|password|passwd|密码)\s*[:=：]\s*\S{6,}/gi,
];

export function redactMemoryAuditLine(line: string, maxLen = 220): string {
  let out = String(line || "").trim();
  for (const re of SECRET_PATTERNS) {
    out = out.replace(re, "[REDACTED]");
  }
  if (out.length > maxLen) return `${out.slice(0, maxLen - 1)}…`;
  return out;
}

/** Strip leading bullet, checkbox, and date prefix like `- [2026-12-30] `. */
export function stripMemoryLineDecorations(line: string): string {
  return String(line || "")
    .trim()
    .replace(/^[-*•▪]+\s*/, "")
    .replace(/^\[(?:核心|核心置顶|\d{4}-\d{2}-\d{2})\]\s*/g, "")
    .replace(/^\[(?:\d{4}-\d{2}-\d{2})\]\s*/g, "")
    .trim();
}

function stemEn(word: string): string {
  return word.replace(/(?:'s|ing|ed|es|s)$/, "") || word;
}

/**
 * Bilingual tokenizer for memory facts:
 * - Latin/alphanumeric words (lowercased, stopwords dropped, simple stem)
 * - Overlapping 2-char CJK bigrams (plus single char for 1-char CJK runs)
 */
export function extractMemoryTokens(text: string): Set<string> {
  const clean = stripMemoryLineDecorations(text).toLowerCase().replace(/\u2019/g, "'");
  const tokens = new Set<string>();

  for (const m of clean.matchAll(/[a-z0-9][a-z0-9'_-]*/g)) {
    const w = m[0];
    if (w.length < 2 && !/^\d+$/.test(w)) continue;
    if (EN_STOPWORDS.has(w)) continue;
    tokens.add(stemEn(w));
  }

  for (const m of clean.matchAll(/[\u4e00-\u9fff\u3400-\u4dbf]+/g)) {
    const run = m[0];
    if (run.length === 1) {
      tokens.add(run);
      continue;
    }
    for (let i = 0; i < run.length - 1; i += 1) {
      tokens.add(run.slice(i, i + 2));
    }
  }
  return tokens;
}

export function extractLineNumbers(text: string): Set<string> {
  const clean = stripMemoryLineDecorations(text);
  return new Set<string>(clean.match(/\d+/g) || []);
}

/**
 * Two facts with conflicting numbers (each has a number the other lacks, e.g. PR #144 vs PR #160)
 * are treated as distinct facts rather than resurrection duplicates.
 */
export function numbersConflict(x: ReadonlySet<string>, y: ReadonlySet<string>): boolean {
  let xHasUnique = false;
  for (const n of x) {
    if (!y.has(n)) {
      xHasUnique = true;
      break;
    }
  }
  if (!xHasUnique) return false;
  for (const n of y) {
    if (!x.has(n)) return true;
  }
  return false;
}

/** Dice similarity over token sets: resilient to single-character Chinese rephrasing. */
export function tokenDiceSimilarity(x: ReadonlySet<string>, y: ReadonlySet<string>): number {
  if (x.size === 0 || y.size === 0) return 0;
  let shared = 0;
  for (const t of x) {
    if (y.has(t)) shared += 1;
  }
  return (2 * shared) / (x.size + y.size);
}

/** Fraction of `candidate`'s key tokens present in `ownerWords` (0..1). */
export function ownerCoverage(candidate: string, ownerWords: string): number {
  const wanted = extractMemoryTokens(candidate);
  const ownerNorm = String(ownerWords || "").toLowerCase();
  if (wanted.size === 0) {
    const plain = stripMemoryLineDecorations(candidate).toLowerCase();
    return plain !== "" && ownerNorm.includes(plain) ? 1 : 0;
  }
  const have = extractMemoryTokens(ownerWords);
  let hits = 0;
  for (const token of wanted) {
    if (have.has(token) || (token.length >= 2 && ownerNorm.includes(token))) {
      hits += 1;
    }
  }
  return hits / wanted.size;
}

function normalizeExactKey(line: string): string {
  return stripMemoryLineDecorations(line).toLowerCase().replace(/[\s，。！？、,.!?;:：；"'“”‘’()（）]+/g, "");
}

/**
 * Pure Orca-inspired Re-add Guard:
 * Returns lines in `candidates` that were deleted or tidied out in the last 14 days
 * (and NOT subsequently restored by an `undo` row), unless the user's latest words
 * explicitly cover >= 50% of the candidate's key tokens.
 */
export function findReaddBlockedLines(
  candidates: readonly string[],
  historyNewestFirst: readonly MemoryHistoryRow[],
  recentUserWords: string,
  nowMs = Date.now()
): string[] {
  if (!candidates.length || !historyNewestFirst.length) return [];

  // Track whether the newest authoritative event for a removed key is an `undo` restoring it.
  const restoredByUndo = new Map<string, boolean>();
  const guardedRemoved: string[] = [];

  for (const row of historyNewestFirst) {
    if (row.by !== "manual" && row.by !== "explicit" && row.by !== "compact" && row.by !== "undo") {
      continue;
    }
    for (const removedLine of row.removed || []) {
      const key = normalizeExactKey(removedLine);
      if (!key) continue;
      if (!restoredByUndo.has(key)) {
        restoredByUndo.set(key, false);
      }
      if (row.by !== "undo" && row.ts >= nowMs - READD_GUARD_MS && !restoredByUndo.get(key)) {
        guardedRemoved.push(removedLine);
      }
    }
    for (const addedLine of row.added || []) {
      const key = normalizeExactKey(addedLine);
      if (!key) continue;
      if (!restoredByUndo.has(key)) {
        restoredByUndo.set(key, row.by === "undo");
      }
    }
  }

  if (!guardedRemoved.length) return [];

  const exactRemovedKeys = new Set(guardedRemoved.map(normalizeExactKey).filter(Boolean));
  const removedMeta = guardedRemoved.map((line) => ({
    line,
    tokens: extractMemoryTokens(line),
    numbers: extractLineNumbers(line),
  }));

  return candidates.filter((candidate) => {
    const key = normalizeExactKey(candidate);
    if (!key) return false;
    const candTokens = extractMemoryTokens(candidate);
    const candNumbers = extractLineNumbers(candidate);

    const matchesRemoved =
      exactRemovedKeys.has(key) ||
      removedMeta.some(
        (old) =>
          !numbersConflict(old.numbers, candNumbers) &&
          tokenDiceSimilarity(old.tokens, candTokens) >= SAME_LINE_DICE
      );

    if (!matchesRemoved) return false;
    return ownerCoverage(candidate, recentUserWords) < OWNER_ASKED_COVERAGE;
  });
}

export function computeTextLineDiff(
  beforeText: string,
  afterText: string,
  maxItems = 30
): { added: string[]; removed: string[] } {
  const toLines = (text: string) =>
    String(text || "")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !/^#{1,6}\s/.test(l) && !/^>\s*/.test(l));
  const prev = toLines(beforeText);
  const next = toLines(afterText);
  const prevSet = new Set(prev);
  const nextSet = new Set(next);
  return {
    added: next.filter((l) => !prevSet.has(l)).slice(0, maxItems),
    removed: prev.filter((l) => !nextSet.has(l)).slice(0, maxItems),
  };
}

export class MemoryHistoryStore {
  private readonly historyDir: string;
  private readonly archiveDir: string;
  private readonly cache = new Map<string, MemoryHistoryRow[]>();

  constructor(storeDir: string) {
    // Stored outside agent workspace so agents cannot tamper with audit trail
    this.historyDir = path.join(storeDir, "state", "memory-history");
    this.archiveDir = path.join(storeDir, "memories", "archive");
  }

  private normalizeScope(scope: string): string {
    const clean = (scope || "").trim();
    return clean || "global";
  }

  private filePathFor(scope: string): string {
    return path.join(this.historyDir, `${safeId(this.normalizeScope(scope))}.json`);
  }

  private archivePathFor(scope: string): string {
    return path.join(this.archiveDir, `${safeId(this.normalizeScope(scope))}.md`);
  }

  private load(scope: string): MemoryHistoryRow[] {
    const norm = this.normalizeScope(scope);
    const cached = this.cache.get(norm);
    if (cached) return cached;
    const raw = loadJsonFile<unknown>(this.filePathFor(norm), []);
    const rows: MemoryHistoryRow[] = Array.isArray(raw)
      ? raw
          .filter((r): r is MemoryHistoryRow => Boolean(r && typeof r === "object" && typeof (r as MemoryHistoryRow).id === "string"))
          .slice(-MAX_HISTORY_ROWS)
      : [];
    this.cache.set(norm, rows);
    return rows;
  }

  /** Returns rows newest-first for UI and Re-add Guard consumption. */
  list(scope: string): MemoryHistoryRow[] {
    const rows = this.load(scope);
    return rows
      .slice()
      .reverse()
      .map((r) => ({
        ...r,
        added: [...r.added],
        removed: [...r.removed],
      }));
  }

  getRow(scope: string, rowId: string): MemoryHistoryRow | null {
    const rows = this.load(scope);
    return rows.find((r) => r.id === rowId) || null;
  }

  async record(params: {
    scope: string;
    by: MemoryHistoryAuthor;
    reason?: string;
    added: string[];
    removed: string[];
    beforeSnapshot?: MemoryHistoryRow["beforeSnapshot"];
    ts?: number;
  }): Promise<MemoryHistoryRow | null> {
    const scope = this.normalizeScope(params.scope);
    const added = params.added.map((l) => redactMemoryAuditLine(l)).filter(Boolean);
    const removed = params.removed.map((l) => redactMemoryAuditLine(l)).filter(Boolean);
    if (!added.length && !removed.length) return null;

    const rows = this.load(scope);
    const entry: MemoryHistoryRow = {
      id: `mh-${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`,
      ts: params.ts ?? Date.now(),
      scope,
      by: params.by,
      ...(params.reason ? { reason: params.reason.slice(0, 120) } : {}),
      added,
      removed,
      ...(params.beforeSnapshot ? { beforeSnapshot: params.beforeSnapshot } : {}),
    };
    rows.push(entry);
    if (rows.length > MAX_HISTORY_ROWS) {
      rows.splice(0, rows.length - MAX_HISTORY_ROWS);
    }
    this.cache.set(scope, rows);
    await saveJsonAtomic(this.filePathFor(scope), rows);
    return { ...entry, added: [...entry.added], removed: [...entry.removed] };
  }

  async markUndone(scope: string, targetRowId: string, undoRowId: string): Promise<void> {
    const norm = this.normalizeScope(scope);
    const rows = this.load(norm);
    const target = rows.find((r) => r.id === targetRowId);
    if (!target) return;
    target.undoneById = undoRowId;
    await saveJsonAtomic(this.filePathFor(norm), rows);
  }

  /**
   * Files blocked/archived memory lines safely into `memories/archive/<scope>.md` BEFORE
   * suppressing them from live memory, ensuring zero silent data loss.
   */
  async archiveLines(
    scope: string,
    lines: readonly string[],
    reason = "readd-guard",
    nowMs = Date.now()
  ): Promise<boolean> {
    const cleanLines = lines.map((l) => redactMemoryAuditLine(l)).filter(Boolean);
    if (!cleanLines.length) return true;
    const norm = this.normalizeScope(scope);
    const filePath = this.archivePathFor(norm);
    const dateKey = getBeijingParts(new Date(nowMs)).dateKey;
    try {
      let existing = "";
      try {
        existing = await fsp.readFile(filePath, "utf8");
      } catch {
        existing = `# 记忆归档保险箱 (${norm})\n\n> 以下条目被防复活守卫拦截或归档，保留在此以防丢失。\n\n`;
      }
      const existingNorm = new Set(
        existing
          .split(/\r?\n/)
          .map((l) => normalizeExactKey(l))
          .filter(Boolean)
      );
      const toAppend = cleanLines
        .filter((l) => !existingNorm.has(normalizeExactKey(l)))
        .map((l) => `- [${dateKey}] ${l} · ${reason}`);
      if (!toAppend.length) return true;
      const next = `${existing.replace(/\s*$/, "")}\n${toAppend.join("\n")}\n`;
      await saveTextAtomic(filePath, next, 0o600);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Filter candidate auto-extracted facts through the 14-day Re-add Guard.
   * Any blocked line is filed into `memories/archive/<scope>.md` first; if archive write fails,
   * the line is NOT dropped so nothing is ever lost.
   */
  async filterReaddBlocked(
    scope: string,
    candidates: readonly string[],
    recentUserWords: string,
    nowMs = Date.now()
  ): Promise<{ allowed: string[]; blocked: string[] }> {
    if (!candidates.length) return { allowed: [], blocked: [] };
    const historyNewestFirst = this.list(scope);
    const blockedCandidates = findReaddBlockedLines(
      candidates,
      historyNewestFirst,
      recentUserWords,
      nowMs
    );
    if (!blockedCandidates.length) {
      return { allowed: [...candidates], blocked: [] };
    }
    const archived = await this.archiveLines(scope, blockedCandidates, "readd-guard", nowMs);
    if (!archived) {
      return { allowed: [...candidates], blocked: [] };
    }
    const blockedSet = new Set(blockedCandidates);
    return {
      allowed: candidates.filter((c) => !blockedSet.has(c)),
      blocked: blockedCandidates,
    };
  }
}
