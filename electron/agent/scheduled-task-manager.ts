import { randomUUID } from "node:crypto";
import path from "node:path";
import {
  ASSISTANT_THREAD_ID,
  type ActivityEvent,
  type AgentConfig,
  type HarnessId,
  type ScheduledTask,
  type ScheduledTaskMode,
  type ScheduledTaskSchedule,
  type ThreadRole,
  type UpsertScheduledTaskInput,
} from "../../shared/types.js";
import type { IHubManager } from "../wechat/interface.js";
import {
  createActivityEvent,
  loadJsonFile,
  resolveThreadRole,
  saveJsonAtomic,
} from "./memory-manager.js";
import { formatActionsPreview, type OutgoingAction } from "./proactive-scheduler.js";

const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAY_CN = ["日", "一", "二", "三", "四", "五", "六"];
const MAX_STORED_TASKS = 200;

export interface BeijingDateComponents {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  dayOfWeek: number; // 0=Sun..6=Sat
  hour: number; // 0-23
  minute: number; // 0-59
  second: number; // 0-59
}

export function toBeijingComponents(epochMs: number): BeijingDateComponents {
  const shifted = new Date(epochMs + BEIJING_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    dayOfWeek: shifted.getUTCDay(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    second: shifted.getUTCSeconds(),
  };
}

export function fromBeijingComponents(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second = 0
): number {
  return Date.UTC(year, month - 1, day, hour, minute, second, 0) - BEIJING_OFFSET_MS;
}

export function formatBeijingTimestamp(epochMs: number, includeYear = false): string {
  const c = toBeijingComponents(epochMs);
  const mm = String(c.month).padStart(2, "0");
  const dd = String(c.day).padStart(2, "0");
  const hh = String(c.hour).padStart(2, "0");
  const mi = String(c.minute).padStart(2, "0");
  return includeYear ? `${c.year}-${mm}-${dd} ${hh}:${mi}` : `${mm}/${dd} ${hh}:${mi}`;
}

export function parseTimeOfDay(raw?: string | null): { hour: number; minute: number } | null {
  if (!raw || typeof raw !== "string") return null;
  const m = raw.trim().match(/^(\d{1,2})[:：](\d{1,2})(?::\d{1,2})?$/);
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return null;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return { hour, minute };
}

export function normalizeTimeOfDay(raw?: string | null): string | undefined {
  const parsed = parseTimeOfDay(raw);
  if (!parsed) return undefined;
  return `${String(parsed.hour).padStart(2, "0")}:${String(parsed.minute).padStart(2, "0")}`;
}

export function parseDurationToMs(raw: string): number | null {
  const clean = raw.trim().toLowerCase().replace(/^in\s+/, "").replace(/^\+/, "");
  if (!clean) return null;
  // Support compound formats like 1h30m, 2d12h, 20m, 45s, 1.5h
  const tokenRegex = /(\d+(?:\.\d+)?)\s*(d|day|days|天|h|hr|hrs|hour|hours|小时|时|m|min|mins|minute|minutes|分钟|分|s|sec|secs|second|seconds|秒)/g;
  let totalMs = 0;
  let matchedLen = 0;
  for (const m of clean.matchAll(tokenRegex)) {
    const val = Number(m[1]);
    const unit = m[2];
    if (!Number.isFinite(val) || val < 0) return null;
    matchedLen += m[0].length;
    if (unit === "d" || unit === "day" || unit === "days" || unit === "天") {
      totalMs += val * DAY_MS;
    } else if (
      unit === "h" ||
      unit === "hr" ||
      unit === "hrs" ||
      unit === "hour" ||
      unit === "hours" ||
      unit === "小时" ||
      unit === "时"
    ) {
      totalMs += val * 3_600_000;
    } else if (
      unit === "m" ||
      unit === "min" ||
      unit === "mins" ||
      unit === "minute" ||
      unit === "minutes" ||
      unit === "分钟" ||
      unit === "分"
    ) {
      totalMs += val * 60_000;
    } else {
      totalMs += val * 1000;
    }
  }
  const strippedSpaces = clean.replace(/\s+/g, "");
  const matchedNoSpaceLen = Array.from(clean.matchAll(tokenRegex)).reduce(
    (sum, m) => sum + m[0].replace(/\s+/g, "").length,
    0
  );
  if (matchedLen === 0 || strippedSpaces.length !== matchedNoSpaceLen) return null;
  return totalMs > 0 ? Math.round(totalMs) : null;
}

/**
 * Parses a Beijing-time datetime expression into epoch ms.
 * Supports:
 * - Relative: "+20m", "+1h30m", "+2d", "in 15m"
 * - ISO with offset/Z: "2026-12-30T15:30:00+08:00"
 * - Beijing local: "2026-12-30 15:30", "2026/12/30 15:30:00", "2026-12-30T15:30"
 * - Relative day + time: "今天 18:00", "明天 09:00", "后天 10:30", "today 18:00", "tomorrow 09:00"
 * - Time-only: "18:30" (today Beijing, or tomorrow if already passed)
 */
export function parseBeijingDateTime(raw: string, nowMs = Date.now()): number | null {
  const text = String(raw || "").trim();
  if (!text) return null;

  // 1. Relative offset (+20m, in 1h30m, etc.)
  if (/^(?:\+|in\s+)/i.test(text)) {
    const delta = parseDurationToMs(text);
    if (delta !== null && delta >= 5_000) {
      return nowMs + delta;
    }
  }

  // 2. ISO string with explicit timezone (Z or ±HH:MM)
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(text)) {
    const parsed = Date.parse(text);
    if (Number.isFinite(parsed)) return parsed;
  }

  // 3. Explicit YYYY-MM-DD[ T]HH:mm[:ss] (interpreted as Asia/Shanghai)
  const fullMatch = text.match(
    /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})[T\s]+(\d{1,2})[:：](\d{1,2})(?:[:：](\d{1,2}))?$/
  );
  if (fullMatch) {
    const year = Number(fullMatch[1]);
    const month = Number(fullMatch[2]);
    const day = Number(fullMatch[3]);
    const hour = Number(fullMatch[4]);
    const minute = Number(fullMatch[5]);
    const second = fullMatch[6] ? Number(fullMatch[6]) : 0;
    if (
      month >= 1 &&
      month <= 12 &&
      day >= 1 &&
      day <= 31 &&
      hour >= 0 &&
      hour <= 23 &&
      minute >= 0 &&
      minute <= 59 &&
      second >= 0 &&
      second <= 59
    ) {
      const candidate = fromBeijingComponents(year, month, day, hour, minute, second);
      const check = toBeijingComponents(candidate);
      if (check.year === year && check.month === month && check.day === day) {
        return candidate;
      }
      return null;
    }
  }

  // 4. Relative day + HH:mm (今天/明天/后天/today/tomorrow)
  const relDayMatch = text.match(
    /^(today|tomorrow|今天|明天|后天)\s+(\d{1,2})[:：](\d{1,2})(?:[:：](\d{1,2}))?$/i
  );
  if (relDayMatch) {
    const dayWord = relDayMatch[1].toLowerCase();
    const hour = Number(relDayMatch[2]);
    const minute = Number(relDayMatch[3]);
    const second = relDayMatch[4] ? Number(relDayMatch[4]) : 0;
    if (hour <= 23 && minute <= 59 && second <= 59) {
      const offsetDays =
        dayWord === "tomorrow" || dayWord === "明天"
          ? 1
          : dayWord === "后天"
            ? 2
            : 0;
      const base = toBeijingComponents(nowMs + offsetDays * DAY_MS);
      return fromBeijingComponents(base.year, base.month, base.day, hour, minute, second);
    }
  }

  // 5. Bare HH:mm (today Beijing, roll to tomorrow if already passed)
  const tod = parseTimeOfDay(text);
  if (tod) {
    const nowC = toBeijingComponents(nowMs);
    let candidate = fromBeijingComponents(nowC.year, nowC.month, nowC.day, tod.hour, tod.minute, 0);
    if (candidate <= nowMs + 5_000) {
      const nextDay = toBeijingComponents(nowMs + DAY_MS);
      candidate = fromBeijingComponents(
        nextDay.year,
        nextDay.month,
        nextDay.day,
        tod.hour,
        tod.minute,
        0
      );
    }
    return candidate;
  }

  return null;
}

export function normalizeDaysOfWeek(raw?: number[] | null): number[] {
  if (!Array.isArray(raw)) return [];
  const set = new Set<number>();
  for (const item of raw) {
    const n = Number(item);
    if (!Number.isInteger(n)) continue;
    if (n === 7) set.add(0); // Accept 7 as Sunday
    else if (n >= 0 && n <= 6) set.add(n);
  }
  return Array.from(set).sort((a, b) => a - b);
}

/**
 * Computes the next trigger timestamp (epoch ms) strictly after `fromMs` for recurring schedules,
 * or returns `runAt` for `once` schedules.
 */
export function computeNextRunAt(
  schedule: ScheduledTaskSchedule,
  fromMs = Date.now()
): number | null {
  if (!schedule || !schedule.kind) return null;

  if (schedule.kind === "once") {
    return typeof schedule.runAt === "number" && Number.isFinite(schedule.runAt)
      ? schedule.runAt
      : null;
  }

  if (schedule.kind === "interval") {
    const mins = Math.max(1, Math.min(10_080, Math.round(Number(schedule.intervalMinutes) || 60)));
    return fromMs + mins * 60_000;
  }

  const tod = parseTimeOfDay(schedule.timeOfDay);
  if (!tod) return null;

  const allowedDays: Set<number> | null =
    schedule.kind === "daily"
      ? null
      : schedule.kind === "weekdays"
        ? new Set([1, 2, 3, 4, 5])
        : new Set(
            normalizeDaysOfWeek(schedule.daysOfWeek).length > 0
              ? normalizeDaysOfWeek(schedule.daysOfWeek)
              : [toBeijingComponents(fromMs).dayOfWeek]
          );

  // Search up to 8 Beijing calendar days ahead
  for (let offset = 0; offset <= 8; offset++) {
    const dayC = toBeijingComponents(fromMs + offset * DAY_MS);
    if (allowedDays && !allowedDays.has(dayC.dayOfWeek)) continue;
    const candidate = fromBeijingComponents(dayC.year, dayC.month, dayC.day, tod.hour, tod.minute, 0);
    if (candidate > fromMs + 1_000) {
      return candidate;
    }
  }
  return null;
}

export function formatScheduleLabel(schedule: ScheduledTaskSchedule): string {
  switch (schedule.kind) {
    case "once":
      return schedule.runAt
        ? `一次性 · ${formatBeijingTimestamp(schedule.runAt)}`
        : "一次性";
    case "daily":
      return `每天 ${normalizeTimeOfDay(schedule.timeOfDay) || "09:00"}`;
    case "weekdays":
      return `工作日 ${normalizeTimeOfDay(schedule.timeOfDay) || "09:00"}`;
    case "weekly": {
      const days = normalizeDaysOfWeek(schedule.daysOfWeek);
      const dayLabels = days.length
        ? days.map((d) => WEEKDAY_CN[d]).join("、")
        : "一";
      return `每周${dayLabels} ${normalizeTimeOfDay(schedule.timeOfDay) || "09:00"}`;
    }
    case "interval": {
      const mins = Math.max(1, Math.round(Number(schedule.intervalMinutes) || 60));
      if (mins % 60 === 0 && mins >= 60) {
        return `每隔 ${mins / 60} 小时`;
      }
      return `每隔 ${mins} 分钟`;
    }
    default:
      return "定时";
  }
}

export interface ParsedScheduleDirective {
  schedule: ScheduledTaskSchedule;
  mode: ScheduledTaskMode;
  origin: "explicit" | "proactive";
  polishWithAi: boolean;
  title?: string;
  target?: string;
  harness?: HarnessId;
  model?: string;
  content: string;
}

function parseWeeklyDaysToken(raw: string): number[] {
  const token = raw.trim().toLowerCase();
  const map: Record<string, number> = {
    "0": 0,
    "7": 0,
    sun: 0,
    sunday: 0,
    日: 0,
    天: 0,
    "1": 1,
    mon: 1,
    monday: 1,
    一: 1,
    "2": 2,
    tue: 2,
    tuesday: 2,
    二: 2,
    "3": 3,
    wed: 3,
    wednesday: 3,
    三: 3,
    "4": 4,
    thu: 4,
    thursday: 4,
    四: 4,
    "5": 5,
    fri: 5,
    friday: 5,
    五: 5,
    "6": 6,
    sat: 6,
    saturday: 6,
    六: 6,
  };
  const out: number[] = [];
  for (const part of token.split(/[+,，、/|\s]+/)) {
    const clean = part.replace(/^周|^星期/, "").trim();
    if (clean && map[clean] !== undefined) {
      out.push(map[clean]);
    }
  }
  return normalizeDaysOfWeek(out);
}

/**
 * Parses `[[SCHEDULE(spec):content]]` spec string such as:
 * - `at=+20m, title=拿外卖`
 * - `at=2026-12-31 09:00, target=板栗饼`
 * - `every=daily@08:30, mode=subagent, title=每日AI早报`
 * - `every=weekdays@09:00`
 * - `every=weekly:1+3+5@10:00` or `every=weekly:1,3,5@10:00`
 * - `every=30m`
 */
export function parseScheduleDirectiveSpec(
  rawSpec: string,
  content: string,
  nowMs = Date.now()
): ParsedScheduleDirective | null {
  const cleanContent = content.trim();
  if (!cleanContent) return null;

  const kv: Record<string, string> = {};
  // Split carefully on key=value boundaries (supporting both ASCII ',' and Chinese '，') so commas inside weekly:1,3,5 don't break parsing!
  const pairRegex = /([a-zA-Z_]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|((?:(?![,，]\s*[a-zA-Z_]+\s*=).)+))/g;
  for (const m of rawSpec.matchAll(pairRegex)) {
    const key = m[1].trim().toLowerCase();
    const val = (m[2] ?? m[3] ?? m[4] ?? "").trim().replace(/[,，]+$/, "").trim();
    if (key && val) kv[key] = val;
  }

  let schedule: ScheduledTaskSchedule | null = null;

  if (kv.every || kv.repeat || kv.cron) {
    const expr = (kv.every || kv.repeat || kv.cron).trim();
    const dailyMatch = expr.match(/^daily\s*@\s*(\d{1,2}[:：]\d{1,2})$/i);
    const weekdaysMatch = expr.match(/^weekdays?\s*@\s*(\d{1,2}[:：]\d{1,2})$/i);
    const weeklyMatch = expr.match(/^weekly[:\s]+([^@]+?)\s*@\s*(\d{1,2}[:：]\d{1,2})$/i);

    if (dailyMatch) {
      const timeOfDay = normalizeTimeOfDay(dailyMatch[1]);
      if (timeOfDay) schedule = { kind: "daily", timeOfDay };
    } else if (weekdaysMatch) {
      const timeOfDay = normalizeTimeOfDay(weekdaysMatch[1]);
      if (timeOfDay) schedule = { kind: "weekdays", timeOfDay };
    } else if (weeklyMatch) {
      const daysOfWeek = parseWeeklyDaysToken(weeklyMatch[1]);
      const timeOfDay = normalizeTimeOfDay(weeklyMatch[2]);
      if (daysOfWeek.length > 0 && timeOfDay) {
        schedule = { kind: "weekly", daysOfWeek, timeOfDay };
      }
    } else {
      const durMs = parseDurationToMs(expr);
      if (durMs !== null && durMs >= 60_000) {
        schedule = { kind: "interval", intervalMinutes: Math.max(1, Math.round(durMs / 60_000)) };
      }
    }
  } else if (kv.at || kv.in || kv.after || kv.time) {
    const rawTime = kv.in || kv.after ? `+${(kv.in || kv.after).replace(/^\+/, "")}` : kv.at || kv.time;
    const runAt = parseBeijingDateTime(rawTime, nowMs);
    if (runAt !== null) {
      schedule = { kind: "once", runAt };
    }
  }

  if (!schedule) return null;

  const rawMode = (kv.mode || "remind").toLowerCase();
  const mode: ScheduledTaskMode =
    rawMode === "subagent" || rawMode === "agent" || rawMode === "task" ? "subagent" : "remind";
  const rawOrigin = (kv.origin || kv.source || "").toLowerCase();
  const origin: "explicit" | "proactive" =
    rawOrigin === "proactive" ||
    rawOrigin === "auto" ||
    rawOrigin === "care" ||
    kv.proactive?.toLowerCase() === "true" ||
    kv.auto?.toLowerCase() === "true"
      ? "proactive"
      : "explicit";
  const verbatim = kv.verbatim?.toLowerCase() === "true" || kv.polish?.toLowerCase() === "false";
  const rawHarness = (kv.harness || "").toLowerCase();
  const harness: HarnessId | undefined =
    rawHarness === "codex" || rawHarness === "claude" || rawHarness === "agy"
      ? (rawHarness as HarnessId)
      : undefined;

  return {
    schedule,
    mode,
    origin,
    polishWithAi: !verbatim,
    ...(kv.title ? { title: kv.title.slice(0, 60) } : {}),
    ...(kv.target || kv.to ? { target: (kv.target || kv.to).trim() } : {}),
    ...(harness ? { harness } : {}),
    ...(kv.model ? { model: kv.model.trim() } : {}),
    content: cleanContent,
  };
}

export interface ScheduledTaskManagerOptions {
  storeDir: string;
  hubManager: IHubManager;
  getConfig: () => AgentConfig;
  getChatLabel: (threadId: string) => Promise<string>;
  enqueueThread: <T>(threadId: string, fn: () => Promise<T>) => Promise<T>;
  callHarnessForThread: (
    threadId: string,
    messageBlock: string,
    imagePaths?: string[],
    opts?: { timeoutMs?: number; skipSessionRetry?: boolean }
  ) => Promise<string>;
  parseOutgoingActions: (
    rawReply: string,
    cfgOverride?: Partial<AgentConfig>,
    context?: { threadId?: string; role?: ThreadRole }
  ) => OutgoingAction[];
  sendActions: (
    threadId: string,
    seedId: string,
    actions: OutgoingAction[],
    opts?: { keyPrefix?: string; skipFirstDelay?: boolean; dryRunOverride?: boolean }
  ) => Promise<void>;
  dispatchSubagent: (
    task: ScheduledTask,
    onDone: (outcome: { ok: boolean; summary: string }) => void
  ) => Promise<{ ok: boolean; summary?: string; error?: string }>;
  onTasksChanged?: (tasks: ScheduledTask[]) => void;
  onTaskTriggered?: (info: { task: ScheduledTask; summary: string }) => void;
  onActivity?: (event: ActivityEvent) => void;
}

export class ScheduledTaskManager {
  private readonly stateFile: string;
  private readonly hubManager: IHubManager;
  private readonly getConfig: () => AgentConfig;
  private readonly getChatLabel: (threadId: string) => Promise<string>;
  private readonly enqueueThread: <T>(threadId: string, fn: () => Promise<T>) => Promise<T>;
  private readonly callHarnessForThread: (
    threadId: string,
    messageBlock: string,
    imagePaths?: string[],
    opts?: { timeoutMs?: number; skipSessionRetry?: boolean }
  ) => Promise<string>;
  private readonly parseOutgoingActions: (
    rawReply: string,
    cfgOverride?: Partial<AgentConfig>,
    context?: { threadId?: string; role?: ThreadRole }
  ) => OutgoingAction[];
  private readonly sendActions: (
    threadId: string,
    seedId: string,
    actions: OutgoingAction[],
    opts?: { keyPrefix?: string; skipFirstDelay?: boolean; dryRunOverride?: boolean }
  ) => Promise<void>;
  private readonly dispatchSubagent: (
    task: ScheduledTask,
    onDone: (outcome: { ok: boolean; summary: string }) => void
  ) => Promise<{ ok: boolean; summary?: string; error?: string }>;
  private readonly onTasksChanged?: (tasks: ScheduledTask[]) => void;
  private readonly onTaskTriggered?: (info: { task: ScheduledTask; summary: string }) => void;
  private readonly onActivity?: (event: ActivityEvent) => void;

  private tasks: ScheduledTask[] = [];
  private readonly runningTaskIds = new Set<string>();

  constructor(opts: ScheduledTaskManagerOptions) {
    this.stateFile = path.join(opts.storeDir, "state", "scheduled-tasks.json");
    this.hubManager = opts.hubManager;
    this.getConfig = opts.getConfig;
    this.getChatLabel = opts.getChatLabel;
    this.enqueueThread = opts.enqueueThread;
    this.callHarnessForThread = opts.callHarnessForThread;
    this.parseOutgoingActions = opts.parseOutgoingActions;
    this.sendActions = opts.sendActions;
    this.dispatchSubagent = opts.dispatchSubagent;
    this.onTasksChanged = opts.onTasksChanged;
    this.onTaskTriggered = opts.onTaskTriggered;
    this.onActivity = opts.onActivity;

    this.reload();
  }

  reload(): void {
    const raw = loadJsonFile<ScheduledTask[]>(this.stateFile, []);
    this.tasks = Array.isArray(raw)
      ? raw.filter((t) => Boolean(t && t.id && t.targetThreadId && t.content && t.schedule))
      : [];
  }

  private emitActivity(partial: Omit<ActivityEvent, "id" | "ts">): void {
    this.onActivity?.(createActivityEvent(partial));
  }

  private persistAndNotify(): void {
    if (this.tasks.length > MAX_STORED_TASKS) {
      // Keep all enabled tasks, trim oldest completed/missed tasks
      const active = this.tasks.filter((t) => t.enabled);
      const inactive = this.tasks
        .filter((t) => !t.enabled)
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, Math.max(20, MAX_STORED_TASKS - active.length));
      this.tasks = [...active, ...inactive];
    }
    const snapshot = this.listTasks();
    this.onTasksChanged?.(snapshot);
    saveJsonAtomic(this.stateFile, this.tasks).catch((err) => {
      this.emitActivity({
        level: "warn",
        category: "schedule",
        title: "保存定时任务列表失败",
        detail: err instanceof Error ? err.message : String(err),
      });
    });
  }

  listTasks(): ScheduledTask[] {
    return [...this.tasks].sort((a, b) => {
      // Active tasks first sorted by soonest nextRunAt, then inactive sorted by updatedAt desc
      if (a.enabled !== b.enabled) return a.enabled ? -1 : 1;
      if (a.enabled && b.enabled) {
        const na = a.nextRunAt ?? Number.MAX_SAFE_INTEGER;
        const nb = b.nextRunAt ?? Number.MAX_SAFE_INTEGER;
        if (na !== nb) return na - nb;
      }
      return b.updatedAt - a.updatedAt;
    });
  }

  getTask(taskId: string): ScheduledTask | null {
    return this.tasks.find((t) => t.id === taskId) || null;
  }

  countActiveForThread(threadId: string): number {
    return this.tasks.filter(
      (t) => t.enabled && t.status === "active" && t.targetThreadId === threadId
    ).length;
  }

  countActiveProactiveForThread(threadId: string): number {
    return this.tasks.filter(
      (t) =>
        t.enabled &&
        t.status === "active" &&
        t.targetThreadId === threadId &&
        t.origin === "proactive"
    ).length;
  }

  countActiveRecurringForThread(threadId: string): number {
    return this.tasks.filter(
      (t) =>
        t.enabled &&
        t.status === "active" &&
        t.targetThreadId === threadId &&
        t.schedule.kind !== "once"
    ).length;
  }

  private findNearbyDuplicateProactive(
    targetThreadId: string,
    title: string,
    content: string,
    nextRunAt: number | null
  ): number {
    if (!nextRunAt) return -1;
    const norm = (s: string) =>
      s
        .toLowerCase()
        .replace(/[\s\p{P}\p{S}]+/gu, "")
        .replace(/(?:提醒|主人|对方|准备|一下|记得|别忘|提前|贴心)/g, "");
    const nTitle = norm(title);
    const nContent = norm(content);
    const windowMs = 90 * 60_000;
    return this.tasks.findIndex((t) => {
      if (!t.enabled || t.status !== "active") return false;
      if (t.targetThreadId !== targetThreadId || !t.nextRunAt) return false;
      if (Math.abs(t.nextRunAt - nextRunAt) > windowMs) return false;
      const tTitle = norm(t.title);
      const tContent = norm(t.content);
      if (nTitle.length >= 2 && tTitle.length >= 2) {
        if (nTitle === tTitle || nTitle.includes(tTitle) || tTitle.includes(nTitle)) return true;
      }
      if (nContent.length >= 4 && tContent.length >= 4) {
        // Check 2-char CJK/word overlap ratio
        const grams = new Set<string>();
        for (let i = 0; i < nContent.length - 1; i++) grams.add(nContent.slice(i, i + 2));
        let hits = 0;
        for (let i = 0; i < tContent.length - 1; i++) {
          if (grams.has(tContent.slice(i, i + 2))) hits++;
        }
        const denom = Math.max(1, Math.min(nContent.length - 1, tContent.length - 1));
        if (hits / denom >= 0.45) return true;
      }
      return false;
    });
  }

  async upsertTask(input: UpsertScheduledTaskInput): Promise<ScheduledTask> {
    const now = Date.now();
    const content = String(input.content || "").trim();
    const targetThreadId = String(input.targetThreadId || "").trim();
    if (!content) throw new Error("定时任务内容不能为空");
    if (!targetThreadId) throw new Error("目标微信会话不能为空");

    const schedule: ScheduledTaskSchedule = {
      kind: input.schedule.kind,
      ...(input.schedule.kind === "once" && typeof input.schedule.runAt === "number"
        ? { runAt: Math.round(input.schedule.runAt) }
        : {}),
      ...(input.schedule.timeOfDay
        ? { timeOfDay: normalizeTimeOfDay(input.schedule.timeOfDay) || "09:00" }
        : {}),
      ...(input.schedule.kind === "weekly"
        ? { daysOfWeek: normalizeDaysOfWeek(input.schedule.daysOfWeek) }
        : {}),
      ...(input.schedule.kind === "interval"
        ? {
            intervalMinutes: Math.max(
              1,
              Math.min(10_080, Math.round(Number(input.schedule.intervalMinutes) || 60))
            ),
          }
        : {}),
    };

    const enabled = input.enabled !== false;
    const nextRunAt = enabled ? computeNextRunAt(schedule, now) : null;
    if (enabled && !nextRunAt) {
      throw new Error("定时规则无效，请检查触发时间或周期设置");
    }

    const targetLabel =
      (input.targetLabel || "").trim() ||
      (await this.getChatLabel(targetThreadId).catch(() => targetThreadId));
    const title =
      (input.title || "").trim() ||
      (content.length > 26 ? `${content.slice(0, 26)}…` : content);

    const origin: "explicit" | "proactive" = input.origin === "proactive" ? "proactive" : "explicit";
    let existingIdx = input.id ? this.tasks.findIndex((t) => t.id === input.id) : -1;
    if (existingIdx < 0 && origin === "proactive") {
      existingIdx = this.findNearbyDuplicateProactive(targetThreadId, title, content, nextRunAt);
    }
    const existing = existingIdx >= 0 ? this.tasks[existingIdx] : null;

    const record: ScheduledTask = {
      id: existing?.id || `sch-${randomUUID().slice(0, 8)}`,
      title,
      content,
      mode: input.mode === "subagent" ? "subagent" : "remind",
      origin: existing?.origin === "explicit" && !input.id ? "explicit" : origin,
      polishWithAi:
        input.mode === "subagent" ? false : input.polishWithAi !== false,
      targetThreadId,
      targetLabel,
      createdByThreadId: input.createdByThreadId ?? existing?.createdByThreadId ?? targetThreadId,
      createdByRole: input.createdByRole ?? existing?.createdByRole ?? "owner",
      schedule,
      ...(input.mode === "subagent" && input.harness ? { harness: input.harness } : {}),
      ...(input.mode === "subagent" && input.model?.trim() ? { model: input.model.trim() } : {}),
      enabled,
      status: enabled ? "active" : "paused",
      nextRunAt,
      lastRunAt: existing?.lastRunAt ?? null,
      lastRunStatus: existing?.lastRunStatus ?? null,
      lastRunSummary: existing?.lastRunSummary ?? null,
      runCount: existing?.runCount ?? 0,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    if (existingIdx >= 0) {
      this.tasks[existingIdx] = record;
    } else {
      this.tasks.unshift(record);
    }

    this.persistAndNotify();
    this.emitActivity({
      level: "success",
      category: "schedule",
      title: `${existing ? "已更新" : "已创建"}${record.origin === "proactive" ? "贴心主动" : "定时"}${record.mode === "subagent" ? "后台任务" : "提醒"}：${record.title}`,
      detail: `目标 ${record.targetLabel || record.targetThreadId} · ${formatScheduleLabel(record.schedule)}${record.nextRunAt ? `（下次 ${formatBeijingTimestamp(record.nextRunAt)}）` : ""}`,
      threadId: record.targetThreadId,
    });
    return record;
  }

  toggleTask(taskId: string, enabled: boolean): ScheduledTask | null {
    const idx = this.tasks.findIndex((t) => t.id === taskId);
    if (idx < 0) return null;
    const now = Date.now();
    const cur = this.tasks[idx];
    let nextRunAt: number | null = null;
    if (enabled) {
      if (cur.schedule.kind === "once") {
        const graceMs =
          Math.max(1, Number(this.getConfig().scheduledTasks?.missedGraceMinutes ?? 15)) * 60_000;
        if (cur.schedule.runAt && cur.schedule.runAt > now + 1_000) {
          nextRunAt = cur.schedule.runAt;
        } else if (
          cur.schedule.runAt &&
          now - cur.schedule.runAt <= graceMs &&
          cur.status !== "completed"
        ) {
          // Allow immediate recovery re-run within grace window if a one-shot task failed/paused
          nextRunAt = now + 3_000;
        } else {
          throw new Error("该一次性任务的触发时间已过，请编辑修改时间后再启用");
        }
      } else {
        nextRunAt = computeNextRunAt(cur.schedule, now);
      }
    }
    const updated: ScheduledTask = {
      ...cur,
      enabled,
      status: enabled ? "active" : "paused",
      nextRunAt,
      updatedAt: now,
    };
    this.tasks[idx] = updated;
    this.persistAndNotify();
    this.emitActivity({
      level: "info",
      category: "schedule",
      title: `${enabled ? "已启用" : "已暂停"}定时任务：${updated.title}`,
      threadId: updated.targetThreadId,
    });
    return updated;
  }

  deleteTask(taskId: string): boolean {
    const idx = this.tasks.findIndex((t) => t.id === taskId);
    if (idx < 0) return false;
    const [removed] = this.tasks.splice(idx, 1);
    this.persistAndNotify();
    this.emitActivity({
      level: "info",
      category: "schedule",
      title: `已删除定时任务：${removed.title}`,
      threadId: removed.targetThreadId,
    });
    return true;
  }

  /**
   * Cancels (deletes) matching active tasks via WeChat chat directive.
   * When `scopedThreadId` is set (Friend role), strictly only touches tasks targeting that thread.
   */
  cancelByQuery(query: string, scopedThreadId?: string): ScheduledTask[] {
    const clean = query.trim();
    if (!clean) return [];
    const lower = clean.toLowerCase();

    const matches = this.tasks.filter((t) => {
      if (!t.enabled) return false;
      if (scopedThreadId && t.targetThreadId !== scopedThreadId) return false;
      if (lower === "all") return !scopedThreadId;
      if (t.id.toLowerCase() === lower) return true;
      if (lower.length < 2) return false;
      if (t.title.toLowerCase().includes(lower) || t.content.toLowerCase().includes(lower)) {
        return true;
      }
      return false;
    });

    if (matches.length === 0) return [];
    const idsToRemove = new Set(matches.map((m) => m.id));
    this.tasks = this.tasks.filter((t) => !idsToRemove.has(t.id));
    this.persistAndNotify();
    this.emitActivity({
      level: "info",
      category: "schedule",
      title: `已通过对话取消 ${matches.length} 项定时任务`,
      detail: matches.map((m) => `${m.title} (${m.id})`).join("；"),
      ...(scopedThreadId ? { threadId: scopedThreadId } : {}),
    });
    return matches;
  }

  /** Returns recommended sleep ms before next tick (capped at 10s so new tasks & clock shifts react promptly). */
  getNextTickDelayMs(now = Date.now()): number {
    let earliest = now + 10_000;
    for (const t of this.tasks) {
      if (t.enabled && t.status === "active" && typeof t.nextRunAt === "number") {
        if (t.nextRunAt < earliest) earliest = t.nextRunAt;
      }
    }
    return Math.max(1_000, Math.min(10_000, earliest - now));
  }

  async tick(opts?: { localOnly?: boolean }): Promise<void> {
    const cfg = this.getConfig();
    if (cfg.scheduledTasks?.enabled === false) return;
    const client = this.hubManager.getClient();
    const accountId = this.hubManager.getActiveAccountId();
    const wechatOnline = Boolean(client && accountId);

    const now = Date.now();
    const graceMs = Math.max(1, Number(cfg.scheduledTasks?.missedGraceMinutes ?? 15)) * 60_000;
    let mutated = false;
    const dueQueue: Array<{ task: ScheduledTask; lateMinutes: number }> = [];

    for (const task of this.tasks) {
      if (!task.enabled || task.status !== "active" || typeof task.nextRunAt !== "number") {
        continue;
      }
      const isLocalAssistant = task.targetThreadId === ASSISTANT_THREAD_ID;
      if (opts?.localOnly && !isLocalAssistant) continue;
      if (!isLocalAssistant && !wechatOnline) continue;
      if (this.runningTaskIds.has(task.id)) continue;
      if (task.nextRunAt > now) continue;

      const plannedAt =
        task.schedule.kind === "once" && typeof task.schedule.runAt === "number"
          ? task.schedule.runAt
          : task.nextRunAt;
      const delayMs = Math.max(0, now - plannedAt);
      if (delayMs > graceMs) {
        // Missed beyond grace window (e.g. Mac slept overnight)
        if (task.schedule.kind === "once") {
          task.enabled = false;
          task.status = "missed";
          task.nextRunAt = null;
          task.lastRunStatus = "missed";
          task.lastRunSummary = `原定 ${formatBeijingTimestamp(now - delayMs)} 已错过（超出 ${Math.round(graceMs / 60_000)} 分钟宽限窗口）`;
          task.updatedAt = now;
        } else {
          task.lastRunStatus = "missed";
          task.lastRunSummary = `上次触发 (${formatBeijingTimestamp(now - delayMs)}) 因离线或休眠跳过，已顺延`;
          task.nextRunAt = computeNextRunAt(task.schedule, now);
          task.updatedAt = now;
        }
        mutated = true;
        this.emitActivity({
          level: "warn",
          category: "schedule",
          title: `定时任务已错过计划时间：${task.title}`,
          detail: task.lastRunSummary || undefined,
          threadId: task.targetThreadId,
        });
        continue;
      }

      // For recurring tasks, advance nextRunAt immediately; for one-shot tasks, runningTaskIds prevents double-fire
      // and we only mark completed once execution actually succeeds (so transient errors can auto-retry).
      if (task.schedule.kind !== "once") {
        task.nextRunAt = computeNextRunAt(task.schedule, now);
        task.updatedAt = now;
        mutated = true;
      }
      dueQueue.push({ task, lateMinutes: Math.floor(delayMs / 60_000) });
    }

    if (mutated) {
      this.persistAndNotify();
    }

    for (const item of dueQueue) {
      void this.executeTask(item.task, { lateMinutes: item.lateMinutes, manual: false });
    }
  }

  async runTaskNow(taskId: string): Promise<{ ok: boolean; summary?: string; error?: string }> {
    const task = this.getTask(taskId);
    if (!task) return { ok: false, error: "定时任务不存在" };
    if (this.runningTaskIds.has(task.id)) {
      return { ok: false, error: "该定时任务正在执行中，请稍候" };
    }
    const isLocalAssistant = task.targetThreadId === ASSISTANT_THREAD_ID;
    const client = this.hubManager.getClient();
    const accountId = this.hubManager.getActiveAccountId();
    if (!isLocalAssistant && (!client || !accountId)) {
      return { ok: false, error: "微信尚未在线，无法发送测试提醒" };
    }
    return this.executeTask(task, { lateMinutes: 0, manual: true });
  }

  private async executeTask(
    task: ScheduledTask,
    opts: { lateMinutes: number; manual: boolean }
  ): Promise<{ ok: boolean; summary?: string; error?: string }> {
    if (this.runningTaskIds.has(task.id)) {
      return { ok: false, error: "任务已在执行中" };
    }
    this.runningTaskIds.add(task.id);
    const runAt = Date.now();
    const cfg = this.getConfig();
    const seedId = `schedule-${task.id}-${runAt}`;

    try {
      // Subagent execution mode (Owner-only)
      if (task.mode === "subagent") {
        if (task.createdByRole !== "owner") {
          throw new Error("非 Owner 角色不允许执行定时后台 Subagent 任务");
        }
        const dispatchRes = await this.dispatchSubagent(task, (outcome) => {
          const live = this.getTask(task.id);
          if (!live) return;
          live.lastRunAt = Date.now();
          live.lastRunStatus = outcome.ok ? "ok" : "error";
          live.lastRunSummary = outcome.summary.slice(0, 180);
          live.updatedAt = Date.now();
          this.persistAndNotify();
          if (outcome.ok) {
            try {
              this.onTaskTriggered?.({ task: { ...live }, summary: live.lastRunSummary });
            } catch {
              // non-fatal UI hook
            }
          }
        });
        if (!dispatchRes.ok) {
          throw new Error(dispatchRes.error || "派发后台 Subagent 失败");
        }
        const liveSub = this.getTask(task.id);
        if (liveSub) {
          if (!opts.manual && liveSub.schedule.kind === "once") {
            liveSub.enabled = false;
            liveSub.status = "completed";
            liveSub.nextRunAt = null;
          }
          liveSub.runCount += 1;
          liveSub.lastRunAt = runAt;
          liveSub.lastRunStatus = "ok";
          liveSub.lastRunSummary = dispatchRes.summary || "已派发后台 Subagent 执行，完成后将自动回传结果";
          liveSub.updatedAt = Date.now();
          this.persistAndNotify();
        }
        const finalSubSummary =
          dispatchRes.summary || "已派发后台 Subagent 执行，完成后将自动回传结果";
        this.emitActivity({
          level: "success",
          category: "schedule",
          title: `${opts.manual ? "手动触发" : "到点触发"}定时后台任务：${task.title}`,
          detail: finalSubSummary,
          threadId: task.targetThreadId,
        });
        return { ok: true, summary: finalSubSummary };
      }

      // Reminder mode ("remind")
      const targetRole = resolveThreadRole(cfg, task.targetThreadId, false);
      const summary = await this.enqueueThread(task.targetThreadId, async () => {
        let actions: OutgoingAction[] = [];

        if (task.polishWithAi === false) {
          actions = [{ kind: "text", text: task.content }];
        } else {
          const lateHint =
            opts.lateMinutes >= 2
              ? `（注：因电脑休眠比原定时间晚了约 ${opts.lateMinutes} 分钟，可轻描淡写提一句。）`
              : "";
          const isProactive = task.origin === "proactive";
          const prompt =
            targetRole === "owner"
              ? isProactive
                ? [
                    `[主动贴心提前提醒触发]`,
                    `现在是 ${formatBeijingTimestamp(runAt, true)}（北京时间）${lateHint}。`,
                    `你此前在聊天里主动记下主人快到点的这件事，现在该提前贴心提醒一下别忘了：`,
                    `事项标题：${task.title}`,
                    `事项详情：${task.content}`,
                    `请用平时熟人/贴心搭档的自然口语提醒主人（1～2 句，温暖简洁，例如“快到点啦 不是三点有组会嘛 记得准备下别忘了”），不要机械播报，也不要输出任何 [[SCHEDULE...]] 标记。`,
                  ].join("\n")
                : [
                    `[系统定时提醒触发]`,
                    `现在是 ${formatBeijingTimestamp(runAt, true)}（北京时间），主人此前设置的定时提醒到点了${lateHint}`,
                    `提醒标题：${task.title}`,
                    `提醒事项：${task.content}`,
                    `请用平时和主人聊天的自然简洁口吻直接发出这条提醒（1～2 句即可，不要啰嗦，也不要输出任何 [[SCHEDULE...]] 标记）。`,
                  ].join("\n")
              : isProactive
                ? [
                    `[你此前聊到对方这个时间点附近有件重要的事，现在顺口关心/提一句]`,
                    `当前时间：${formatBeijingTimestamp(runAt, true)}（北京时间）${lateHint}`,
                    `对方之前提到的事：${task.content}`,
                    `请完全以你自己（真人 YxY）和朋友聊天的自然口语，随口发一句贴心关心或提醒（1～2 句即可，例如“哎你不是两点面试嘛 准备得咋样啦 加油呀”“快到点赶车了吧 身份证充电宝别忘带”）。绝对不要提“提醒任务”“定时”“闹钟”“系统”“自动触发”“AI”“机器人”，也不要输出任何 [[SCHEDULE...]] 标记。`,
                  ].join("\n")
                : [
                    `[你此前答应对方到点提醒的事项现在到点了]`,
                    `当前时间：${formatBeijingTimestamp(runAt, true)}（北京时间）${lateHint}`,
                    `要提醒对方的内容：${task.content}`,
                    `请完全以你自己（真人 YxY）的日常口语自然发一条微信提醒对方（1～2 句即可）。绝对不要提“定时任务”“提醒系统”“自动触发”“AI”“机器人”，也不要输出任何 [[SCHEDULE...]] 标记。`,
                  ].join("\n");

          try {
            // Keep scheduled reminder AI polish snappy (45s cap, single attempt, never reset chat session)
            // so a transient API stall cannot delay a time-critical reminder by 10 minutes.
            const rawReply = await this.callHarnessForThread(task.targetThreadId, prompt, [], {
              timeoutMs: 45_000,
              skipSessionRetry: true,
            });
            const parsed = this.parseOutgoingActions(rawReply, undefined, {
              threadId: task.targetThreadId,
              role: targetRole,
            });
            if (parsed.length > 0) {
              actions = parsed;
            }
          } catch (err) {
            const errMsg = err instanceof Error ? err.message : String(err);
            if (errMsg.includes("ABORTED_BY_USER")) {
              throw err;
            }
            this.emitActivity({
              level: "warn",
              category: "schedule",
              title: `定时提醒 AI 润色失败，已回退直发原文：${task.title}`,
              detail: errMsg,
              threadId: task.targetThreadId,
            });
          }

          if (actions.length === 0) {
            // Never dump third-person proactive care notes verbatim to non-owner friends if AI polish fails
            if (task.origin === "proactive" && targetRole !== "owner") {
              this.emitActivity({
                level: "warn",
                category: "schedule",
                title: `主动贴心提醒润色失败，已安全跳过以免破坏好友人设：${task.title}`,
                threadId: task.targetThreadId,
              });
              return "";
            }
            const trimmedContent = task.content.trim();
            const looksConversational =
              /(?:啦|提醒|记得|别忘|快到|该|出发|准备)/.test(trimmedContent);
            const fallback =
              opts.lateMinutes >= 2
                ? looksConversational
                  ? `不好意思晚了几分钟，${trimmedContent}`
                  : `不好意思晚了几分钟，提醒一下：${trimmedContent}`
                : looksConversational
                  ? trimmedContent
                  : `到点啦，提醒一下：${trimmedContent}`;
            actions = [{ kind: "text", text: fallback }];
          }
        }

        if (actions.length === 0) return "";
        await this.sendActions(task.targetThreadId, seedId, actions, {
          keyPrefix: "schedule",
          skipFirstDelay: true,
        });
        return formatActionsPreview(actions, 140);
      });

      const live = this.getTask(task.id);
      if (live) {
        if (!opts.manual && live.schedule.kind === "once") {
          live.enabled = false;
          live.status = "completed";
          live.nextRunAt = null;
        }
        live.runCount += 1;
        live.lastRunAt = runAt;
        live.lastRunStatus = summary ? "ok" : "error";
        live.lastRunSummary = summary
          ? `${cfg.dryRun ? "[演练] " : ""}${summary}`
          : "主动贴心提醒润色失败已安全跳过";
        live.updatedAt = Date.now();
        this.persistAndNotify();
      }

      if (summary) {
        try {
          this.onTaskTriggered?.({ task: { ...(live || task) }, summary });
        } catch {
          // non-fatal UI hook
        }

        this.emitActivity({
          level: "success",
          category: "schedule",
          title: `${opts.manual ? "手动发送" : "已发送"}定时提醒：${task.title}`,
          detail: `${task.targetLabel || task.targetThreadId} → ${summary}`,
          threadId: task.targetThreadId,
        });
      }
      return { ok: Boolean(summary), summary };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      const failNow = Date.now();
      const liveErr = this.getTask(task.id);
      if (liveErr) {
        if (!opts.manual && liveErr.schedule.kind === "once") {
          const graceMs =
            Math.max(1, Number(this.getConfig().scheduledTasks?.missedGraceMinutes ?? 15)) * 60_000;
          const origTarget = liveErr.schedule.runAt ?? runAt;
          if (failNow - origTarget < graceMs) {
            liveErr.nextRunAt = failNow + 60_000;
            liveErr.status = "active";
            liveErr.enabled = true;
          } else {
            liveErr.enabled = false;
            liveErr.status = "missed";
            liveErr.nextRunAt = null;
          }
        }
        liveErr.lastRunAt = runAt;
        liveErr.lastRunStatus = "error";
        liveErr.lastRunSummary = errMsg.slice(0, 180);
        liveErr.updatedAt = failNow;
        this.persistAndNotify();
      }
      this.emitActivity({
        level: "error",
        category: "schedule",
        title: `定时任务执行失败：${task.title}`,
        detail: errMsg,
        threadId: task.targetThreadId,
      });
      return { ok: false, error: errMsg };
    } finally {
      this.runningTaskIds.delete(task.id);
    }
  }
}
