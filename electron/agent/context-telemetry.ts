import { randomUUID } from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import type {
  ContextInjectedBlock,
  ContextTelemetryDetail,
  ContextTelemetryEvent,
  ContextTelemetrySummary,
  ContextTelemetryTurn,
  HarnessId,
  ThreadRole,
  WorkItemNeedsYou,
} from "../../shared/types.js";
import { loadJsonFile, safeId, saveJsonAtomic, saveTextAtomic } from "./memory-manager.js";

const MAX_TURNS_PER_THREAD = 50;
const MAX_EVENTS_PER_THREAD = 30;
const MAX_BLOCK_CONTENT_CHARS = 2400;
const SUBAGENT_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const ARTIFACT_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

export interface PersistedThreadTelemetry {
  accountId: string;
  threadId: string;
  turns: ContextTelemetryTurn[];
  events: ContextTelemetryEvent[];
  updatedAt: number;
}

export interface PersistedSubagentRun {
  subId: string;
  accountId: string;
  threadId: string;
  role: ThreadRole;
  peerLabel: string;
  task: string;
  displayTarget: string;
  status: "needs_you" | "succeeded" | "failed" | "aborted";
  startedAt: number;
  finishedAt: number;
  resultPreview: string;
  fullReply: string;
  outputPaths: string[];
  steps: string[];
  error?: string;
  sessionId?: string | null;
  harness?: HarnessId;
  providerId?: string;
  model?: string;
  reasoningEffort?: string;
  workspaceDir?: string;
  worktreePath?: string | null;
  worktreeBranch?: string | null;
  memoId?: string | null;
  needsYou?: WorkItemNeedsYou | null;
}

function redactTelemetryText(text: string, maxChars = MAX_BLOCK_CONTENT_CHARS): string {
  const cleaned = String(text || "")
    .replace(/\b(sk-[a-zA-Z0-9_-]{12,}|Bearer\s+[a-zA-Z0-9._-]{12,})\b/gi, "[REDACTED]")
    .trim();
  if (cleaned.length <= maxChars) return cleaned;
  return `${cleaned.slice(0, maxChars - 1)}…`;
}

export function makeInjectedBlock(
  source: ContextInjectedBlock["source"],
  label: string,
  content: string,
  itemCount?: number
): ContextInjectedBlock {
  const text = String(content || "");
  return {
    source,
    label,
    chars: text.length,
    ...(itemCount !== undefined ? { itemCount } : {}),
    preview: redactTelemetryText(text.replace(/\s+/g, " "), 180),
    content: redactTelemetryText(text, MAX_BLOCK_CONTENT_CHARS),
  };
}

export class ContextTelemetryStore {
  private readonly telemetryDir: string;
  private readonly subagentRunsDir: string;
  private readonly artifactsDir: string;
  private readonly cache = new Map<string, PersistedThreadTelemetry>();
  private lastPrunedAt = 0;

  constructor(storeDir: string) {
    this.telemetryDir = path.join(storeDir, "state", "context-telemetry");
    this.subagentRunsDir = path.join(storeDir, "state", "subagent-runs");
    this.artifactsDir = path.join(storeDir, "state", "artifacts");
  }

  private normalizeAccountId(accountId?: string | null): string {
    const clean = typeof accountId === "string" ? accountId.trim() : "";
    return clean || "default";
  }

  private keyFor(accountId: string, threadId: string): string {
    return `${safeId(accountId)}__${safeId(threadId)}`;
  }

  private filePathFor(accountId: string, threadId: string): string {
    return path.join(this.telemetryDir, `${this.keyFor(accountId, threadId)}.json`);
  }

  private loadRecord(accountId: string, threadId: string): PersistedThreadTelemetry {
    const acc = this.normalizeAccountId(accountId);
    const tid = (threadId || "").trim();
    const key = this.keyFor(acc, tid);
    const cached = this.cache.get(key);
    if (cached) return cached;

    const filePath = this.filePathFor(acc, tid);
    const raw = loadJsonFile<Partial<PersistedThreadTelemetry> | null>(filePath, null);
    const rec: PersistedThreadTelemetry = {
      accountId: typeof raw?.accountId === "string" && raw.accountId ? raw.accountId : acc,
      threadId: typeof raw?.threadId === "string" && raw.threadId ? raw.threadId : tid,
      turns: Array.isArray(raw?.turns) ? raw.turns.slice(-MAX_TURNS_PER_THREAD) : [],
      events: Array.isArray(raw?.events) ? raw.events.slice(-MAX_EVENTS_PER_THREAD) : [],
      updatedAt: typeof raw?.updatedAt === "number" ? raw.updatedAt : 0,
    };
    this.cache.set(key, rec);
    return rec;
  }

  async recordTurn(
    turn: Omit<ContextTelemetryTurn, "id" | "ts" | "accountId"> & {
      accountId?: string | null;
      ts?: number;
    }
  ): Promise<ContextTelemetryTurn> {
    const acc = this.normalizeAccountId(turn.accountId);
    const tid = (turn.threadId || "").trim();
    const rec = this.loadRecord(acc, tid);
    const entry: ContextTelemetryTurn = {
      ...turn,
      id: `turn-${Date.now()}-${randomUUID().slice(0, 6)}`,
      ts: turn.ts ?? Date.now(),
      accountId: acc,
      threadId: tid,
      injectedBlocks: (turn.injectedBlocks || []).map((b) => ({
        ...b,
        preview: redactTelemetryText(b.preview, 180),
        ...(b.content !== undefined ? { content: redactTelemetryText(b.content) } : {}),
      })),
    };
    rec.turns.push(entry);
    if (rec.turns.length > MAX_TURNS_PER_THREAD) {
      rec.turns = rec.turns.slice(-MAX_TURNS_PER_THREAD);
    }
    rec.updatedAt = entry.ts;
    await saveJsonAtomic(this.filePathFor(acc, tid), rec);
    return entry;
  }

  async recordEvent(
    event: Omit<ContextTelemetryEvent, "id" | "ts" | "accountId"> & {
      accountId?: string | null;
      ts?: number;
    }
  ): Promise<ContextTelemetryEvent> {
    const acc = this.normalizeAccountId(event.accountId);
    const tid = (event.threadId || "").trim();
    const rec = this.loadRecord(acc, tid);
    const entry: ContextTelemetryEvent = {
      ...event,
      id: `evt-${Date.now()}-${randomUUID().slice(0, 6)}`,
      ts: event.ts ?? Date.now(),
      accountId: acc,
      threadId: tid,
      summary: redactTelemetryText(event.summary, 320),
    };
    rec.events.push(entry);
    if (rec.events.length > MAX_EVENTS_PER_THREAD) {
      rec.events = rec.events.slice(-MAX_EVENTS_PER_THREAD);
    }
    rec.updatedAt = entry.ts;
    await saveJsonAtomic(this.filePathFor(acc, tid), rec);
    return entry;
  }

  getDetail(
    accountId: string | null | undefined,
    threadId: string,
    meta?: {
      peerLabel?: string;
      role?: ThreadRole;
      hasHandoff?: boolean;
      activeTempStates?: number;
      historyFloorTs?: number | null;
    }
  ): ContextTelemetryDetail {
    const acc = this.normalizeAccountId(accountId);
    const rec = this.loadRecord(acc, threadId);
    const summary = this.buildSummary(rec, meta);
    return {
      summary,
      turns: rec.turns.slice().reverse(),
      events: rec.events.slice().reverse(),
    };
  }

  listSummaries(
    accountId: string | null | undefined,
    resolveMeta?: (threadId: string) => {
      peerLabel?: string;
      role?: ThreadRole;
      hasHandoff?: boolean;
      activeTempStates?: number;
      historyFloorTs?: number | null;
    },
    extraThreadIds: string[] = []
  ): ContextTelemetrySummary[] {
    const acc = this.normalizeAccountId(accountId);
    const accPrefix = `${safeId(acc)}__`;
    const byThread = new Map<string, PersistedThreadTelemetry>();

    try {
      if (fs.existsSync(this.telemetryDir)) {
        for (const file of fs.readdirSync(this.telemetryDir)) {
          if (!file.endsWith(".json") || !file.startsWith(accPrefix)) continue;
          const parsed = loadJsonFile<Partial<PersistedThreadTelemetry> | null>(
            path.join(this.telemetryDir, file),
            null
          );
          if (!parsed?.threadId) continue;
          const rec = this.loadRecord(acc, parsed.threadId);
          byThread.set(rec.threadId, rec);
        }
      }
    } catch {
      // ignore read errors
    }

    for (const tid of extraThreadIds) {
      const clean = (tid || "").trim();
      if (clean && !byThread.has(clean)) {
        byThread.set(clean, this.loadRecord(acc, clean));
      }
    }

    return Array.from(byThread.values())
      .map((rec) => this.buildSummary(rec, resolveMeta?.(rec.threadId)))
      .sort((a, b) => (b.latestTs ?? 0) - (a.latestTs ?? 0));
  }

  private buildSummary(
    rec: PersistedThreadTelemetry,
    meta?: {
      peerLabel?: string;
      role?: ThreadRole;
      hasHandoff?: boolean;
      activeTempStates?: number;
      historyFloorTs?: number | null;
    }
  ): ContextTelemetrySummary {
    const latestTurn = rec.turns.length ? rec.turns[rec.turns.length - 1] : null;
    const latestEvent = rec.events.length ? rec.events[rec.events.length - 1] : null;
    const nonCachedVals = rec.turns
      .map((t) => t.nonCachedInputTokens)
      .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    const latencyVals = rec.turns
      .map((t) => t.latencyMs)
      .filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0);

    return {
      accountId: rec.accountId,
      threadId: rec.threadId,
      peerLabel: meta?.peerLabel,
      role: meta?.role,
      turnCount: rec.turns.length,
      latestTs: latestTurn?.ts ?? latestEvent?.ts ?? (rec.updatedAt || null),
      latestInputTokens: latestTurn ? latestTurn.inputTokens : null,
      latestCachedTokens: latestTurn ? latestTurn.cachedTokens : null,
      latestCacheHitRate: latestTurn ? latestTurn.cacheHitRate : null,
      avgNonCachedInputTokens: nonCachedVals.length
        ? Math.round(nonCachedVals.reduce((s, v) => s + v, 0) / nonCachedVals.length)
        : null,
      avgLatencyMs: latencyVals.length
        ? Math.round(latencyVals.reduce((s, v) => s + v, 0) / latencyVals.length)
        : null,
      recentEventCount: rec.events.length,
      latestEvent,
      hasHandoff: Boolean(meta?.hasHandoff),
      activeTempStates: meta?.activeTempStates ?? 0,
      historyFloorTs: meta?.historyFloorTs ?? null,
    };
  }

  // --- Persisted Subagent Runs (Strictly scoped by accountId + threadId) ---

  async saveSubagentRun(run: PersistedSubagentRun): Promise<void> {
    const acc = this.normalizeAccountId(run.accountId);
    const record: PersistedSubagentRun = {
      ...run,
      accountId: acc,
      fullReply: redactTelemetryText(run.fullReply, 20_000),
      resultPreview: redactTelemetryText(run.resultPreview, 320),
    };
    await saveJsonAtomic(path.join(this.subagentRunsDir, `${safeId(run.subId)}.json`), record);
    void this.pruneOldFilesIfNeeded();
  }

  lookupSubagentRun(
    subId: string,
    scope: { accountId?: string | null; threadId: string }
  ): PersistedSubagentRun | null {
    const cleanId = (subId || "").trim();
    if (!cleanId) return null;
    const acc = this.normalizeAccountId(scope.accountId);
    const filePath = path.join(this.subagentRunsDir, `${safeId(cleanId)}.json`);
    const parsed = loadJsonFile<PersistedSubagentRun | null>(filePath, null);
    if (!parsed || !parsed.subId) return null;
    // Strict accountId + threadId isolation (never leaks across contacts or accounts)
    if (this.normalizeAccountId(parsed.accountId) !== acc) return null;
    if (parsed.threadId !== scope.threadId) return null;
    return parsed;
  }

  getSubagentRunById(subId: string): PersistedSubagentRun | null {
    const cleanId = (subId || "").trim();
    if (!cleanId) return null;
    const filePath = path.join(this.subagentRunsDir, `${safeId(cleanId)}.json`);
    const parsed = loadJsonFile<PersistedSubagentRun | null>(filePath, null);
    return parsed && parsed.subId ? parsed : null;
  }

  // --- Thread Artifacts (Truncated forwarded histories / long payloads) ---

  async saveThreadArtifact(
    scope: { accountId?: string | null; threadId: string; label?: string },
    content: string
  ): Promise<string> {
    const acc = this.normalizeAccountId(scope.accountId);
    const refId = `art-${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`;
    const fileName = `${safeId(acc)}__${safeId(scope.threadId)}__${safeId(refId)}.txt`;
    const body = scope.label ? `# ${scope.label}\n\n${content}` : content;
    await saveTextAtomic(path.join(this.artifactsDir, fileName), body.slice(0, 120_000), 0o600);
    void this.pruneOldFilesIfNeeded();
    return refId;
  }

  readThreadArtifact(
    refId: string,
    scope: { accountId?: string | null; threadId: string; maxChars?: number }
  ): string | null {
    const cleanRef = (refId || "").trim();
    if (!cleanRef) return null;
    const acc = this.normalizeAccountId(scope.accountId);
    const fileName = `${safeId(acc)}__${safeId(scope.threadId)}__${safeId(cleanRef)}.txt`;
    const fullPath = path.join(this.artifactsDir, fileName);
    try {
      if (!fs.existsSync(fullPath)) return null;
      const text = fs.readFileSync(fullPath, "utf8");
      const maxChars = Math.max(200, Math.min(4000, scope.maxChars ?? 2200));
      return text.length > maxChars ? `${text.slice(0, maxChars - 1)}…（后续内容已截断）` : text;
    } catch {
      return null;
    }
  }

  private async pruneOldFilesIfNeeded(): Promise<void> {
    const now = Date.now();
    if (now - this.lastPrunedAt < 6 * 60 * 60 * 1000) return;
    this.lastPrunedAt = now;
    const dirs: Array<[string, number]> = [
      [this.subagentRunsDir, SUBAGENT_RETENTION_MS],
      [this.artifactsDir, ARTIFACT_RETENTION_MS],
    ];
    for (const [dir, ttl] of dirs) {
      try {
        if (!fs.existsSync(dir)) continue;
        for (const f of fs.readdirSync(dir)) {
          const full = path.join(dir, f);
          const st = fs.statSync(full);
          if (now - st.mtimeMs > ttl) {
            await fsp.unlink(full).catch(() => {});
          }
        }
      } catch {
        // best-effort prune
      }
    }
  }
}
