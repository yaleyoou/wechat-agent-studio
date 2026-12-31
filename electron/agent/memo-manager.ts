import crypto from "node:crypto";
import path from "node:path";
import type {
  ActivityEvent,
  MemoColor,
  MemoNote,
  MemoRepeat,
  UpsertMemoInput,
  WorkItemNeedsYou,
  WorkItemStatus,
} from "../../shared/types.js";
import { createActivityEvent, loadJsonFile, saveJsonAtomic } from "./memory-manager.js";
import { parseBeijingDateTime, parseDurationToMs } from "./scheduled-task-manager.js";

const MAX_STORED_MEMOS = 200;
const VALID_COLORS = new Set<MemoColor>(["default", "amber", "sky", "emerald", "rose", "violet"]);
const VALID_REPEATS = new Set<MemoRepeat>(["none", "daily", "weekdays", "weekly", "monthly"]);
const VALID_WORK_STATUSES = new Set<WorkItemStatus>([
  "planned",
  "working",
  "waiting",
  "needs_you",
  "done",
  "canceled",
]);

export function normalizeWorkStatus(raw?: string | null): WorkItemStatus | undefined {
  const s = (raw || "").trim().toLowerCase() as WorkItemStatus;
  return VALID_WORK_STATUSES.has(s) ? s : undefined;
}

function normalizeNeedsYou(raw: unknown): WorkItemNeedsYou | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const question = typeof obj.question === "string" ? obj.question.trim().slice(0, 500) : "";
  if (!question) return null;
  const options = Array.isArray(obj.options)
    ? obj.options
        .map((o) => String(o || "").trim().slice(0, 80))
        .filter(Boolean)
        .slice(0, 6)
    : undefined;
  return {
    questionId:
      typeof obj.questionId === "string" && obj.questionId.trim()
        ? obj.questionId.trim()
        : `q-${crypto.randomBytes(3).toString("hex")}`,
    question,
    ...(options && options.length ? { options } : {}),
    askedAt: typeof obj.askedAt === "number" && Number.isFinite(obj.askedAt) ? obj.askedAt : Date.now(),
    ...(typeof obj.subId === "string" && obj.subId.trim() ? { subId: obj.subId.trim() } : {}),
    ...(typeof obj.answeredText === "string" && obj.answeredText.trim()
      ? { answeredText: obj.answeredText.trim().slice(0, 1000) }
      : {}),
    ...(typeof obj.answeredAt === "number" && Number.isFinite(obj.answeredAt)
      ? { answeredAt: obj.answeredAt }
      : {}),
  };
}

function normalizeDependsOn(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const list = Array.from(
    new Set(
      raw
        .map((x) => (typeof x === "string" ? x.trim() : ""))
        .filter(Boolean)
        .slice(0, 10)
    )
  );
  return list.length ? list : undefined;
}

export function normalizeMemoColor(raw?: string | null): MemoColor {
  const c = (raw || "").trim().toLowerCase() as MemoColor;
  return VALID_COLORS.has(c) ? c : "default";
}

export function normalizeMemoRepeat(raw?: string | null): MemoRepeat {
  const r = (raw || "").trim().toLowerCase() as MemoRepeat;
  return VALID_REPEATS.has(r) ? r : "none";
}

export function normalizeMemoEmoji(raw?: string | null): string | undefined {
  if (typeof raw !== "string") return undefined;
  const clean = Array.from(raw.trim()).slice(0, 4).join("");
  return clean || undefined;
}

export function computeNextMemoRemindAt(
  remindAt: number,
  repeat: MemoRepeat,
  nowMs = Date.now()
): number | null {
  if (!Number.isFinite(remindAt) || remindAt <= 0 || repeat === "none") return null;
  const base = new Date(remindAt);
  const next = new Date(base.getTime());
  const stepOnce = () => {
    if (repeat === "daily") {
      next.setDate(next.getDate() + 1);
    } else if (repeat === "weekdays") {
      do {
        next.setDate(next.getDate() + 1);
      } while (next.getDay() === 0 || next.getDay() === 6);
    } else if (repeat === "weekly") {
      next.setDate(next.getDate() + 7);
    } else if (repeat === "monthly") {
      const targetDay = base.getDate();
      next.setDate(1);
      next.setMonth(next.getMonth() + 1);
      const maxDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
      next.setDate(Math.min(targetDay, maxDay));
    }
  };
  let guard = 0;
  do {
    stepOnce();
    guard += 1;
  } while (next.getTime() <= nowMs && guard < 400);
  return next.getTime();
}

export interface ParsedMemoDirective {
  title: string;
  content: string;
  emoji?: string;
  remindAt: number | null;
  repeat: MemoRepeat;
  color: MemoColor;
  pinned: boolean;
}

/**
 * Parses `[[MEMO_ADD(title=..., at=+30m|2026-12-31 15:00, repeat=daily, emoji=📌, color=amber, pinned=true):详情]]`
 */
export function parseMemoDirectiveSpec(
  rawSpec: string | undefined,
  rawBody: string,
  nowMs = Date.now()
): ParsedMemoDirective | null {
  const body = (rawBody || "").trim();
  const spec = (rawSpec || "").trim();
  let title = "";
  let atRaw = "";
  let color: MemoColor = "default";
  let repeat: MemoRepeat = "none";
  let emoji: string | undefined;
  let pinned = false;

  if (spec) {
    const parts = spec
      .split(/[,;，；]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const part of parts) {
      const eq = part.indexOf("=");
      if (eq <= 0) {
        if (!title) title = part.replace(/^["']|["']$/g, "");
        continue;
      }
      const key = part.slice(0, eq).trim().toLowerCase();
      const val = part
        .slice(eq + 1)
        .trim()
        .replace(/^["']|["']$/g, "");
      if (!val) continue;
      if (key === "title" || key === "t" || key === "name") {
        title = val;
      } else if (key === "at" || key === "remind" || key === "time" || key === "due") {
        atRaw = val;
      } else if (key === "color" || key === "c") {
        color = normalizeMemoColor(val);
      } else if (key === "repeat" || key === "every" || key === "r") {
        repeat = normalizeMemoRepeat(val);
      } else if (key === "emoji" || key === "icon" || key === "e") {
        emoji = normalizeMemoEmoji(val);
      } else if (key === "pinned" || key === "pin") {
        pinned = /^(true|1|yes|y)$/i.test(val);
      }
    }
  }

  let remindAt: number | null = null;
  if (atRaw) {
    const trimmedAt = atRaw.trim();
    if (/^\+/.test(trimmedAt)) {
      const delta = parseDurationToMs(trimmedAt.slice(1));
      if (delta && delta > 0) {
        remindAt = nowMs + delta;
      }
    } else {
      const parsed = parseBeijingDateTime(trimmedAt, nowMs);
      if (parsed && Number.isFinite(parsed)) {
        remindAt = parsed;
      } else {
        const delta = parseDurationToMs(trimmedAt);
        if (delta && delta > 0) {
          remindAt = nowMs + delta;
        }
      }
    }
  }

  const finalTitle = (title || body.split(/\r?\n/)[0] || "").trim().slice(0, 80);
  if (!finalTitle) return null;
  const finalContent = body && body !== finalTitle ? body.slice(0, 2000) : "";

  return {
    title: finalTitle,
    content: finalContent,
    ...(emoji ? { emoji } : {}),
    remindAt,
    repeat,
    color,
    pinned,
  };
}

export interface MemoManagerOptions {
  storeDir: string;
  onMemosChanged?: (memos: MemoNote[]) => void;
  onMemoDue?: (memo: MemoNote) => void;
  onActivity?: (event: ActivityEvent) => void;
}

export class MemoManager {
  private readonly stateFile: string;
  private readonly onMemosChanged?: (memos: MemoNote[]) => void;
  private readonly onMemoDue?: (memo: MemoNote) => void;
  private readonly onActivity?: (event: ActivityEvent) => void;

  private memos: MemoNote[] = [];
  private timer: NodeJS.Timeout | null = null;
  private stopped = false;

  constructor(opts: MemoManagerOptions) {
    this.stateFile = path.join(opts.storeDir, "state", "memos.json");
    this.onMemosChanged = opts.onMemosChanged;
    this.onMemoDue = opts.onMemoDue;
    this.onActivity = opts.onActivity;
    this.reload();
  }

  private emitActivity(partial: Omit<ActivityEvent, "id" | "ts">): void {
    this.onActivity?.(createActivityEvent(partial));
  }

  reload(): void {
    const raw = loadJsonFile<MemoNote[]>(this.stateFile, []);
    this.memos = Array.isArray(raw)
      ? raw
          .filter((m) => Boolean(m && typeof m.id === "string" && typeof m.title === "string"))
          .map((m) => {
            const workStatus = normalizeWorkStatus(m.workStatus);
            const dependsOn = normalizeDependsOn(m.dependsOn);
            const needsYou = normalizeNeedsYou(m.needsYou);
            return {
              id: m.id,
              title: m.title.trim().slice(0, 120),
              content: typeof m.content === "string" ? m.content.slice(0, 4000) : "",
              ...(normalizeMemoEmoji(m.emoji) ? { emoji: normalizeMemoEmoji(m.emoji) } : {}),
              done: Boolean(m.done),
              doneAt: typeof m.doneAt === "number" ? m.doneAt : null,
              pinned: Boolean(m.pinned),
              color: normalizeMemoColor(m.color),
              remindAt: typeof m.remindAt === "number" && Number.isFinite(m.remindAt) ? m.remindAt : null,
              remindedAt:
                typeof m.remindedAt === "number" && Number.isFinite(m.remindedAt) ? m.remindedAt : null,
              repeat: normalizeMemoRepeat(m.repeat),
              ...(typeof m.sortOrder === "number" && Number.isFinite(m.sortOrder)
                ? { sortOrder: m.sortOrder }
                : {}),
              source: m.source === "assistant" || m.source === "pet" ? m.source : "manual",
              ...(workStatus ? { workStatus } : {}),
              ...(typeof m.linkedSubagentId === "string" && m.linkedSubagentId.trim()
                ? { linkedSubagentId: m.linkedSubagentId.trim() }
                : {}),
              ...(typeof m.linkedThreadId === "string" && m.linkedThreadId.trim()
                ? { linkedThreadId: m.linkedThreadId.trim() }
                : {}),
              ...(typeof m.worktreePath === "string" && m.worktreePath.trim()
                ? { worktreePath: m.worktreePath.trim() }
                : {}),
              ...(typeof m.worktreeBranch === "string" && m.worktreeBranch.trim()
                ? { worktreeBranch: m.worktreeBranch.trim() }
                : {}),
              ...(dependsOn ? { dependsOn } : {}),
              ...(needsYou ? { needsYou } : {}),
              createdAt: typeof m.createdAt === "number" ? m.createdAt : Date.now(),
              updatedAt: typeof m.updatedAt === "number" ? m.updatedAt : Date.now(),
            };
          })
      : [];
  }

  start(): void {
    this.stopped = false;
    this.scheduleNextTick();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  handleSystemWake(): void {
    if (this.stopped) return;
    this.tick();
    this.scheduleNextTick();
  }

  private scheduleNextTick(): void {
    if (this.stopped) return;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const now = Date.now();
    let nextDelay = 15_000;
    for (const m of this.memos) {
      if (m.done || !m.remindAt) continue;
      if (m.remindedAt && m.remindedAt >= m.remindAt) continue;
      const diff = m.remindAt - now;
      if (diff <= 0) {
        nextDelay = 500;
        break;
      }
      if (diff < nextDelay) {
        nextDelay = Math.max(500, diff + 100);
      }
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      this.tick();
      this.scheduleNextTick();
    }, nextDelay);
    this.timer.unref?.();
  }

  private persistAndNotify(): void {
    if (this.memos.length > MAX_STORED_MEMOS) {
      const pending = this.memos.filter((m) => !m.done);
      const completed = this.memos
        .filter((m) => m.done)
        .sort((a, b) => (b.doneAt || b.updatedAt) - (a.doneAt || a.updatedAt))
        .slice(0, Math.max(20, MAX_STORED_MEMOS - pending.length));
      this.memos = [...pending, ...completed];
    }
    const sorted = this.listMemos();
    this.onMemosChanged?.(sorted);
    saveJsonAtomic(this.stateFile, this.memos).catch((err) => {
      this.emitActivity({
        level: "warn",
        category: "schedule",
        title: "保存便签列表失败",
        detail: err instanceof Error ? err.message : String(err),
      });
    });
    this.scheduleNextTick();
  }

  listMemos(): MemoNote[] {
    return [...this.memos].sort((a, b) => {
      if (a.done !== b.done) return a.done ? 1 : -1;
      if (!a.done) {
        const aHasOrder = typeof a.sortOrder === "number" && Number.isFinite(a.sortOrder);
        const bHasOrder = typeof b.sortOrder === "number" && Number.isFinite(b.sortOrder);
        if (aHasOrder && bHasOrder && a.sortOrder !== b.sortOrder) {
          return a.sortOrder! - b.sortOrder!;
        }
        if (aHasOrder !== bHasOrder) {
          return aHasOrder ? -1 : 1;
        }
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        const aRem = a.remindAt ?? Number.MAX_SAFE_INTEGER;
        const bRem = b.remindAt ?? Number.MAX_SAFE_INTEGER;
        if (aRem !== bRem) return aRem - bRem;
        return b.updatedAt - a.updatedAt;
      }
      return (b.doneAt || b.updatedAt) - (a.doneAt || a.updatedAt);
    });
  }

  private getMinPendingSortOrder(): number | null {
    let min: number | null = null;
    for (const m of this.memos) {
      if (m.done) continue;
      if (typeof m.sortOrder === "number" && Number.isFinite(m.sortOrder)) {
        min = min === null ? m.sortOrder : Math.min(min, m.sortOrder);
      }
    }
    return min;
  }

  reorderMemos(orderedIds: string[]): MemoNote[] {
    if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
      return this.listMemos();
    }
    const currentPending = this.listMemos().filter((m) => !m.done);
    const byId = new Map<string, MemoNote>();
    for (const m of this.memos) {
      if (!m.done) byId.set(m.id, m);
    }

    const seen = new Set<string>();
    const nextOrder: MemoNote[] = [];
    for (const rawId of orderedIds) {
      const id = String(rawId || "").trim();
      if (!id || seen.has(id)) continue;
      const item = byId.get(id);
      if (item) {
        seen.add(id);
        nextOrder.push(item);
      }
    }
    for (const item of currentPending) {
      if (!seen.has(item.id)) {
        const ref = byId.get(item.id);
        if (ref) {
          seen.add(item.id);
          nextOrder.push(ref);
        }
      }
    }

    nextOrder.forEach((memo, idx) => {
      memo.sortOrder = idx * 100;
    });
    this.persistAndNotify();
    return this.listMemos();
  }

  getMemo(id: string): MemoNote | null {
    return this.memos.find((m) => m.id === id) || null;
  }

  upsertMemo(input: UpsertMemoInput): MemoNote {
    const now = Date.now();
    const title = (input.title || "").trim().slice(0, 120);
    if (!title) {
      throw new Error("便签标题不能为空");
    }
    const content = (input.content || "").trim().slice(0, 4000);
    const remindAt =
      typeof input.remindAt === "number" && Number.isFinite(input.remindAt) && input.remindAt > 0
        ? Math.floor(input.remindAt)
        : null;

    if (input.id) {
      const existing = this.memos.find((m) => m.id === input.id);
      if (existing) {
        const remindChanged = existing.remindAt !== remindAt;
        existing.title = title;
        if (input.content !== undefined) existing.content = content;
        if (input.emoji !== undefined) {
          const nextEmoji = normalizeMemoEmoji(input.emoji);
          if (nextEmoji) existing.emoji = nextEmoji;
          else delete existing.emoji;
        }
        if (typeof input.done === "boolean") {
          existing.done = input.done;
          existing.doneAt = input.done ? now : null;
          if (input.done) existing.workStatus = "done";
          else if (existing.workStatus === "done") existing.workStatus = "planned";
        }
        if (typeof input.pinned === "boolean") {
          const newlyPinned = input.pinned && !existing.pinned;
          existing.pinned = input.pinned;
          if (newlyPinned) {
            const minOrder = this.getMinPendingSortOrder();
            if (minOrder !== null) {
              existing.sortOrder = minOrder - 100;
            }
          }
        }
        if (input.color !== undefined) existing.color = normalizeMemoColor(input.color);
        if (input.remindAt !== undefined) {
          existing.remindAt = remindAt;
          if (remindChanged) existing.remindedAt = null;
        }
        if (input.repeat !== undefined) {
          existing.repeat = normalizeMemoRepeat(input.repeat);
        }
        if (input.workStatus !== undefined) {
          const ws = normalizeWorkStatus(input.workStatus);
          if (ws) existing.workStatus = ws;
        }
        if (input.linkedSubagentId !== undefined) {
          existing.linkedSubagentId = input.linkedSubagentId || null;
        }
        if (input.linkedThreadId !== undefined) {
          existing.linkedThreadId = input.linkedThreadId || null;
        }
        if (input.worktreePath !== undefined) {
          existing.worktreePath = input.worktreePath || null;
        }
        if (input.worktreeBranch !== undefined) {
          existing.worktreeBranch = input.worktreeBranch || null;
        }
        if (input.dependsOn !== undefined) {
          const deps = normalizeDependsOn(input.dependsOn);
          if (deps) existing.dependsOn = deps;
          else delete existing.dependsOn;
        }
        if (input.needsYou !== undefined) {
          existing.needsYou = normalizeNeedsYou(input.needsYou);
        }
        existing.updatedAt = now;
        this.persistAndNotify();
        return { ...existing };
      }
    }

    const cleanEmoji = normalizeMemoEmoji(input.emoji);
    const minOrder = this.getMinPendingSortOrder();
    const ws = normalizeWorkStatus(input.workStatus);
    const deps = normalizeDependsOn(input.dependsOn);
    const ny = normalizeNeedsYou(input.needsYou);
    const created: MemoNote = {
      id: `memo-${crypto.randomBytes(4).toString("hex")}`,
      title,
      content,
      ...(cleanEmoji ? { emoji: cleanEmoji } : {}),
      done: Boolean(input.done),
      doneAt: input.done ? now : null,
      pinned: Boolean(input.pinned),
      color: normalizeMemoColor(input.color),
      remindAt,
      remindedAt: null,
      repeat: normalizeMemoRepeat(input.repeat),
      ...(minOrder !== null && !input.done ? { sortOrder: minOrder - 100 } : {}),
      source: input.source || "manual",
      ...(ws ? { workStatus: ws } : input.done ? { workStatus: "done" } : {}),
      ...(input.linkedSubagentId ? { linkedSubagentId: input.linkedSubagentId } : {}),
      ...(input.linkedThreadId ? { linkedThreadId: input.linkedThreadId } : {}),
      ...(input.worktreePath ? { worktreePath: input.worktreePath } : {}),
      ...(input.worktreeBranch ? { worktreeBranch: input.worktreeBranch } : {}),
      ...(deps ? { dependsOn: deps } : {}),
      ...(ny ? { needsYou: ny } : {}),
      createdAt: now,
      updatedAt: now,
    };
    this.memos.unshift(created);
    this.persistAndNotify();
    return { ...created };
  }

  toggleDone(id: string, done?: boolean): MemoNote | null {
    const target = this.memos.find((m) => m.id === id);
    if (!target) return null;
    const now = Date.now();
    const nextDone = typeof done === "boolean" ? done : !target.done;
    if (nextDone && target.repeat && target.repeat !== "none" && target.remindAt) {
      const nextRemind = computeNextMemoRemindAt(target.remindAt, target.repeat, now);
      if (nextRemind) {
        target.remindAt = nextRemind;
        target.remindedAt = null;
        target.done = false;
        target.doneAt = null;
        target.updatedAt = now;
        this.persistAndNotify();
        return { ...target };
      }
    }
    target.done = nextDone;
    target.doneAt = nextDone ? now : null;
    if (nextDone) {
      target.workStatus = "done";
      if (target.needsYou && !target.needsYou.answeredAt) {
        target.needsYou = null;
      }
    } else if (target.workStatus === "done") {
      target.workStatus = "planned";
    }
    target.updatedAt = now;
    this.persistAndNotify();
    return { ...target };
  }

  setWorkItemPatch(
    id: string,
    patch: {
      workStatus?: WorkItemStatus;
      linkedSubagentId?: string | null;
      linkedThreadId?: string | null;
      worktreePath?: string | null;
      worktreeBranch?: string | null;
      dependsOn?: string[];
      needsYou?: WorkItemNeedsYou | null;
      done?: boolean;
      appendContent?: string;
    }
  ): MemoNote | null {
    const target = this.memos.find((m) => m.id === id);
    if (!target) return null;
    const now = Date.now();
    if (patch.workStatus !== undefined) {
      const ws = normalizeWorkStatus(patch.workStatus);
      if (ws) target.workStatus = ws;
    }
    if (patch.linkedSubagentId !== undefined) target.linkedSubagentId = patch.linkedSubagentId;
    if (patch.linkedThreadId !== undefined) target.linkedThreadId = patch.linkedThreadId;
    if (patch.worktreePath !== undefined) target.worktreePath = patch.worktreePath;
    if (patch.worktreeBranch !== undefined) target.worktreeBranch = patch.worktreeBranch;
    if (patch.dependsOn !== undefined) {
      const deps = normalizeDependsOn(patch.dependsOn);
      if (deps) target.dependsOn = deps;
      else delete target.dependsOn;
    }
    if (patch.needsYou !== undefined) {
      target.needsYou = normalizeNeedsYou(patch.needsYou);
    }
    if (typeof patch.done === "boolean") {
      target.done = patch.done;
      target.doneAt = patch.done ? now : null;
    }
    if (patch.appendContent && patch.appendContent.trim()) {
      const sep = target.content.trim() ? "\n\n" : "";
      target.content = `${target.content.trim()}${sep}${patch.appendContent.trim()}`.slice(0, 4000);
    }
    target.updatedAt = now;
    this.persistAndNotify();
    return { ...target };
  }

  findPendingNeedsYou(threadId?: string): MemoNote[] {
    return this.listMemos().filter((m) => {
      if (m.done || m.workStatus !== "needs_you" || !m.needsYou || m.needsYou.answeredAt) {
        return false;
      }
      if (threadId && m.linkedThreadId && m.linkedThreadId !== threadId) {
        return false;
      }
      return true;
    });
  }

  getUnmetDependencies(memoId: string): MemoNote[] {
    const memo = this.getMemo(memoId);
    if (!memo?.dependsOn?.length) return [];
    const unmet: MemoNote[] = [];
    for (const depId of memo.dependsOn) {
      const dep = this.getMemo(depId);
      if (dep && !dep.done) {
        unmet.push({ ...dep });
      }
    }
    return unmet;
  }

  snoozeMemo(id: string, minutes: number): MemoNote | null {
    const target = this.memos.find((m) => m.id === id);
    if (!target) return null;
    const clampedMin = Math.max(1, Math.min(24 * 60, Math.round(minutes || 10)));
    const now = Date.now();
    target.done = false;
    target.doneAt = null;
    target.remindAt = now + clampedMin * 60_000;
    target.remindedAt = null;
    target.updatedAt = now;
    this.persistAndNotify();
    return { ...target };
  }

  deleteMemo(id: string): boolean {
    const before = this.memos.length;
    this.memos = this.memos.filter((m) => m.id !== id);
    if (this.memos.length === before) return false;
    this.persistAndNotify();
    return true;
  }

  private matchByQuery(query: string, includeDone = false): MemoNote[] {
    const q = (query || "").trim().toLowerCase();
    if (!q) return [];
    const exact = this.memos.find((m) => m.id.toLowerCase() === q);
    if (exact) return [exact];
    return this.memos.filter((m) => {
      if (!includeDone && m.done) return false;
      const hay = `${m.title} ${m.content}`.toLowerCase();
      return hay.includes(q);
    });
  }

  completeByQuery(query: string): MemoNote[] {
    const matches = this.matchByQuery(query, false);
    if (!matches.length) return [];
    const now = Date.now();
    for (const m of matches) {
      m.done = true;
      m.doneAt = now;
      m.updatedAt = now;
    }
    this.persistAndNotify();
    return matches.map((m) => ({ ...m }));
  }

  deleteByQuery(query: string): MemoNote[] {
    const matches = this.matchByQuery(query, true);
    if (!matches.length) return [];
    const ids = new Set(matches.map((m) => m.id));
    this.memos = this.memos.filter((m) => !ids.has(m.id));
    this.persistAndNotify();
    return matches.map((m) => ({ ...m }));
  }

  /**
   * Fires any pending memos whose `remindAt <= now` and have not yet been reminded.
   * Uses a 4-hour wake grace window so waking Mac still delivers missed-while-asleep alerts,
   * while skipping ancient reminders silently so stale backlog never floods on startup.
   */
  tick(nowMs = Date.now()): MemoNote[] {
    const graceMs = 4 * 60 * 60_000;
    const fired: MemoNote[] = [];
    let mutated = false;

    for (const m of this.memos) {
      if (m.done || !m.remindAt) continue;
      if (m.remindedAt && m.remindedAt >= m.remindAt) continue;
      if (m.remindAt > nowMs) continue;

      const lateMs = nowMs - m.remindAt;
      m.remindedAt = nowMs;
      m.updatedAt = nowMs;
      mutated = true;

      if (lateMs <= graceMs) {
        fired.push({ ...m });
      }
    }

    if (mutated) {
      this.persistAndNotify();
    }

    for (const memo of fired) {
      this.emitActivity({
        level: "info",
        category: "schedule",
        title: `便签提醒到点：${memo.title}`,
        detail: memo.content || undefined,
      });
      try {
        this.onMemoDue?.(memo);
      } catch {
        // non-fatal callback error
      }
    }
    return fired;
  }
}
