import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import {
  ASSISTANT_THREAD_ID,
  type ActivityEvent,
  type AgentConfig,
  type HarnessId,
  type SandboxMode,
  type ThreadMemoryEpisode,
  type ThreadMemoryRecord,
  type ThreadRole,
} from "../../shared/types.js";

export const ISOLATED_WX_ENV: Readonly<Record<string, string>> = Object.freeze({
  AGENT_WECHAT_CONFIG: "/dev/null",
  AGENT_WECHAT_TOKEN_FILE: "/dev/null",
  AGENT_WECHAT_TOKEN: "",
  AGENT_WECHAT_URL: "http://127.0.0.1:1",
  AGENT_WECHAT_SERVER: "",
  AGENT_WECHAT_ACCOUNT: "",
});

export function resolveThreadRole(
  cfg: Pick<AgentConfig, "threadRoles">,
  threadId: string,
  isSelfTrigger = false
): ThreadRole {
  if (threadId === ASSISTANT_THREAD_ID) return "owner";
  const explicit = cfg.threadRoles?.[threadId];
  if (explicit === "owner" || explicit === "friend" || explicit === "guest") {
    return explicit;
  }
  if (isSelfTrigger) return "owner";
  if (threadId.endsWith("@chatroom")) return "guest";
  return "friend";
}

export interface BeijingTimeParts {
  dateKey: string;
  fractionalHour: number;
  formatted: string;
}

export function getBeijingParts(date: Date = new Date()): BeijingTimeParts {
  const fmt = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
  const hour = Number(parts.hour);
  const minute = Number(parts.minute);
  let period = "晚上";
  if (hour >= 0 && hour < 5) period = "深夜";
  else if (hour < 9) period = "早上";
  else if (hour < 11) period = "上午";
  else if (hour < 14) period = "中午";
  else if (hour < 18) period = "下午";
  else if (hour < 20) period = "傍晚";
  else if (hour >= 23) period = "深夜";
  return {
    dateKey: `${parts.year}-${parts.month}-${parts.day}`,
    fractionalHour: hour + minute / 60,
    formatted: `${parts.year}-${parts.month}-${parts.day} ${parts.weekday} ${parts.hour}:${parts.minute}（${period}）`,
  };
}

export function formatBeijingNow(): string {
  return getBeijingParts().formatted;
}

export function isWithinActiveHours(range?: [number, number] | number[] | null): boolean {
  const resolved = Array.isArray(range) && range.length >= 2 ? range : [10, 23.5];
  const start = Number(resolved[0]);
  const end = Number(resolved[1]);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return true;
  const h = getBeijingParts().fractionalHour;
  if (start <= end) return h >= start && h <= end;
  return h >= start || h <= end;
}

export function safeId(str: unknown): string {
  return String(str || "unknown")
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .slice(0, 80);
}

export function extFromContentType(contentType: string | null | undefined, fallback = ".bin"): string {
  const ct = String(contentType || "")
    .toLowerCase()
    .split(";")[0]
    .trim();
  const map: Record<string, string> = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "image/bmp": ".bmp",
    "application/pdf": ".pdf",
    "text/plain": ".txt",
    "application/zip": ".zip",
    "audio/mpeg": ".mp3",
    "audio/wav": ".wav",
    "video/mp4": ".mp4",
  };
  return map[ct] || fallback;
}

export function idempotencyKeyFor(seed: string, idx = 0, prefix = "codex-reply"): string {
  const h = createHash("sha256").update(String(seed)).digest("hex").slice(0, 20);
  return `${prefix}-${h}-${idx}`;
}

export function randomInRange(
  range: [number, number] | number[] | undefined,
  fallbackMin: number,
  fallbackMax: number
): number {
  const arr = Array.isArray(range) && range.length >= 2 ? range : [fallbackMin, fallbackMax];
  const rawMin = Number(arr[0]);
  const rawMax = Number(arr[1]);
  const min = Math.max(0, Number.isFinite(rawMin) ? rawMin : fallbackMin);
  const max = Math.max(min, Number.isFinite(rawMax) ? rawMax : fallbackMax);
  return min + Math.floor(Math.random() * (max - min + 1));
}

export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  if (signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export function loadJsonFile<T>(filePath: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
  } catch {
    return fallback;
  }
}

const atomicWriteQueues = new Map<string, Promise<void>>();

export function saveTextAtomic(filePath: string, content: string, mode = 0o600): Promise<void> {
  const prev = atomicWriteQueues.get(filePath) ?? Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(async () => {
      await fsp.mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 });
      const tmp = `${filePath}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}`;
      try {
        await fsp.writeFile(tmp, content, { encoding: "utf8", mode });
        await fsp.rename(tmp, filePath);
      } catch (err) {
        await fsp.unlink(tmp).catch(() => {});
        throw err;
      }
    })
    .finally(() => {
      if (atomicWriteQueues.get(filePath) === next) {
        atomicWriteQueues.delete(filePath);
      }
    });
  atomicWriteQueues.set(filePath, next);
  return next;
}

export function saveJsonAtomic(filePath: string, data: unknown): Promise<void> {
  return saveTextAtomic(filePath, JSON.stringify(data, null, 2) + "\n", 0o600);
}

export function createActivityEvent(partial: Omit<ActivityEvent, "id" | "ts">): ActivityEvent {
  return {
    id: `${Date.now()}-${randomUUID().slice(0, 8)}`,
    ts: new Date().toISOString(),
    ...partial,
  };
}

export function execFileAsync(
  bin: string,
  cmdArgs: string[],
  opts: { cwd?: string; input?: string | null; timeoutMs?: number } = {}
): Promise<{ stdout: string; stderr: string }> {
  const { cwd, input = null, timeoutMs = 30000 } = opts;
  return new Promise((resolve, reject) => {
    const child = spawn(bin, cmdArgs, {
      cwd,
      stdio: ["pipe", "pipe", "pipe"],
      env: process.env,
    });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let killTimer: NodeJS.Timeout | null = null;

    const timer = timeoutMs
      ? setTimeout(() => {
          timedOut = true;
          try {
            child.kill("SIGTERM");
          } catch {
            // ignore
          }
          killTimer = setTimeout(() => {
            try {
              child.kill("SIGKILL");
            } catch {
              // ignore
            }
          }, 3000);
        }, timeoutMs)
      : null;

    const clearTimers = () => {
      if (timer) clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);
    };

    child.stdout.on("data", (d: Buffer) => {
      stdout += d.toString();
    });
    child.stderr.on("data", (d: Buffer) => {
      stderr += d.toString();
    });
    child.on("error", (err) => {
      clearTimers();
      reject(err);
    });
    child.on("close", (code, signal) => {
      clearTimers();
      if (timedOut) {
        reject(new Error(`${bin} timed out after ${timeoutMs}ms`));
        return;
      }
      if (code !== 0) {
        reject(
          new Error(
            `${bin} exited with code=${code} signal=${signal}: ${(stderr || stdout).trim().slice(0, 400)}`
          )
        );
        return;
      }
      resolve({ stdout, stderr });
    });

    child.stdin.on("error", () => {});
    if (input !== null) {
      child.stdin.write(input);
    }
    child.stdin.end();
  });
}

export interface ThreadSessionEntry {
  sessionId: string;
  harness: HarnessId;
  providerId: string;
  memoryHash: string | null;
  sandboxMode: SandboxMode;
  role?: ThreadRole;
  turnCount?: number;
  contextTokens?: number;
  cachedTokens?: number;
  tokenSource?: "exact" | "estimated";
  createdAt?: number;
  updatedAt?: number;
}

export interface LoadedMemory {
  memoryPath: string;
  text: string;
  hash: string;
}

export interface SessionCompatibilityResult {
  session: ThreadSessionEntry | null;
  memoryChanged: boolean;
  resetReason:
    | "missing"
    | "harness_changed"
    | "provider_changed"
    | "sandbox_changed"
    | "role_changed"
    | null;
  previous: ThreadSessionEntry | null;
}

export interface InstructionBlockOptions {
  systemPrompt: string;
  memoryText: string;
  threadMemoryText?: string;
  roleNotice?: string;
  stickerCatalogText?: string;
  imageGenNotice?: string;
  isUpdate: boolean;
}

export interface MemoryManagerOptions {
  storeDir: string;
  memoryFilePath?: string;
}

export class MemoryManager {
  private readonly storeDir: string;
  private readonly memoryPath: string;
  private readonly threadMemoryDir: string;
  private readonly sessionsFile: string;
  private sessions: Record<string, ThreadSessionEntry>;
  private readonly threadMemoryCache = new Map<string, ThreadMemoryRecord>();

  constructor(opts: MemoryManagerOptions | string) {
    if (typeof opts === "string") {
      this.storeDir = opts;
      this.memoryPath = path.join(opts, "memory.md");
    } else {
      this.storeDir = opts.storeDir;
      this.memoryPath = opts.memoryFilePath
        ? path.isAbsolute(opts.memoryFilePath)
          ? opts.memoryFilePath
          : path.join(opts.storeDir, opts.memoryFilePath)
        : path.join(opts.storeDir, "memory.md");
    }
    this.threadMemoryDir = path.join(this.storeDir, "memories", "threads");
    this.sessionsFile = path.join(this.storeDir, "state", "sessions.json");
    this.sessions = this.loadSessionsFromDisk();
  }

  private normalizeSessionEntry(raw: unknown): ThreadSessionEntry | null {
    if (!raw) return null;
    if (typeof raw === "string" && raw.trim()) {
      return {
        sessionId: raw.trim(),
        harness: "codex",
        providerId: "",
        memoryHash: null,
        sandboxMode: "read-only",
      };
    }
    if (typeof raw === "object") {
      const obj = raw as Record<string, unknown>;
      if (typeof obj.sessionId !== "string" || !obj.sessionId.trim()) return null;
      const harnessRaw = obj.harness;
      const harness: HarnessId =
        harnessRaw === "codex" || harnessRaw === "claude" || harnessRaw === "agy" ? harnessRaw : "codex";
      const sandboxMode: SandboxMode =
        obj.sandboxMode === "danger-full-access" ||
        obj.sandboxMode === "workspace-write" ||
        obj.sandboxMode === "read-only"
          ? obj.sandboxMode
          : "read-only";
      const roleRaw = obj.role;
      const role: ThreadRole | undefined =
        roleRaw === "owner" || roleRaw === "friend" || roleRaw === "guest" ? roleRaw : undefined;
      return {
        sessionId: obj.sessionId.trim(),
        harness,
        providerId: typeof obj.providerId === "string" ? obj.providerId : "",
        memoryHash: typeof obj.memoryHash === "string" ? obj.memoryHash : null,
        sandboxMode,
        ...(role ? { role } : {}),
        turnCount:
          typeof obj.turnCount === "number" && Number.isFinite(obj.turnCount) && obj.turnCount >= 0
            ? Math.floor(obj.turnCount)
            : 1,
        contextTokens:
          typeof obj.contextTokens === "number" && Number.isFinite(obj.contextTokens) && obj.contextTokens >= 0
            ? Math.floor(obj.contextTokens)
            : undefined,
        cachedTokens:
          typeof obj.cachedTokens === "number" && Number.isFinite(obj.cachedTokens) && obj.cachedTokens >= 0
            ? Math.floor(obj.cachedTokens)
            : undefined,
        tokenSource:
          obj.tokenSource === "exact" || obj.tokenSource === "estimated"
            ? obj.tokenSource
            : undefined,
        createdAt: typeof obj.createdAt === "number" ? obj.createdAt : undefined,
        updatedAt: typeof obj.updatedAt === "number" ? obj.updatedAt : undefined,
      };
    }
    return null;
  }

  private loadSessionsFromDisk(): Record<string, ThreadSessionEntry> {
    const raw = loadJsonFile<Record<string, unknown>>(this.sessionsFile, {});
    const out: Record<string, ThreadSessionEntry> = {};
    if (raw && typeof raw === "object") {
      for (const [threadId, value] of Object.entries(raw)) {
        const entry = this.normalizeSessionEntry(value);
        if (entry) out[threadId] = entry;
      }
    }
    return out;
  }

  reloadSessions(): void {
    this.sessions = this.loadSessionsFromDisk();
  }

  getMemoryPath(): string {
    return this.memoryPath;
  }

  readMemory(): string {
    try {
      return fs.readFileSync(this.memoryPath, "utf8");
    } catch {
      return "";
    }
  }

  readMemoryForRole(role: ThreadRole): string {
    const raw = this.readMemory();
    if (!raw || role === "owner") return raw;
    return raw
      .split(/\r?\n/)
      .filter((line) => {
        const trimmed = line.trim();
        if (/^>\s*修改此文件保存后自动生效/.test(trimmed)) return false;
        if (/\/remember\b|\/memory\b/.test(trimmed)) return false;
        if (/主人账号直接自然聊天说/.test(trimmed)) return false;
        return true;
      })
      .map((line) =>
        line
          .replace(/（对除\s*Owner\s*外的所有人[^）]*）/gi, "（日常聊天最高原则）")
          .replace(/（支持\s*Owner\s*聊天自然写入）/gi, "")
      )
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  async writeMemory(content: string): Promise<void> {
    await saveTextAtomic(this.memoryPath, content, 0o600);
  }

  async appendMemory(note: string): Promise<string> {
    const dateStr = getBeijingParts().dateKey;
    const line = `- [${dateStr}] ${note.trim()}`;
    let existing = "";
    try {
      existing = await fsp.readFile(this.memoryPath, "utf8");
    } catch {
      existing = "# 全局记忆（所有微信会话共享）\n\n## 近期动态与备忘\n";
    }
    const next = existing.replace(/\s*$/, "") + "\n" + line + "\n";
    await saveTextAtomic(this.memoryPath, next, 0o600);
    return line;
  }

  async patchMemory(
    oldText: string,
    newText: string
  ): Promise<{ ok: boolean; reason?: string }> {
    const target = oldText.trim();
    if (!target) {
      return { ok: false, reason: "old_text_empty" };
    }
    let existing = "";
    try {
      existing = await fsp.readFile(this.memoryPath, "utf8");
    } catch {
      return { ok: false, reason: "memory_file_missing" };
    }

    const replacement = newText.trim();
    let updated: string | null = null;

    if (existing.includes(target)) {
      updated = replacement
        ? existing.replace(target, replacement)
        : existing.replace(target, "").replace(/\n{3,}/g, "\n\n");
    } else {
      // Fallback: match a single line ignoring leading/trailing whitespace
      const lines = existing.split(/\r?\n/);
      const idx = lines.findIndex((line) => line.trim() === target);
      if (idx >= 0) {
        if (replacement) {
          lines[idx] = replacement;
        } else {
          lines.splice(idx, 1);
        }
        updated = lines.join("\n").replace(/\n{3,}/g, "\n\n");
      }
    }

    if (updated === null) {
      return { ok: false, reason: "target_not_found" };
    }
    await saveTextAtomic(this.memoryPath, updated.replace(/\s*$/, "") + "\n", 0o600);
    return { ok: true };
  }

  // --- Per-Person Isolated Thread Memory ---

  private getThreadMemoryFilePath(threadId: string): string {
    return path.join(this.threadMemoryDir, `${safeId(threadId)}.json`);
  }

  private normalizeThreadMemoryRecord(threadId: string, raw: unknown): ThreadMemoryRecord {
    const obj = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
    const manualNotes = typeof obj.manualNotes === "string" ? obj.manualNotes.trim() : "";
    const autoFacts = Array.isArray(obj.autoFacts)
      ? Array.from(
          new Set(
            obj.autoFacts
              .map((x) => (typeof x === "string" ? x.trim() : ""))
              .filter(Boolean)
              .map((x) => x.slice(0, 180))
          )
        )
      : [];
    const episodes: ThreadMemoryEpisode[] = Array.isArray(obj.episodes)
      ? obj.episodes
          .filter((ep): ep is Record<string, unknown> => Boolean(ep && typeof ep === "object"))
          .map((ep) => ({
            id: typeof ep.id === "string" && ep.id.trim() ? ep.id.trim() : randomUUID().slice(0, 10),
            ts: typeof ep.ts === "number" && Number.isFinite(ep.ts) ? ep.ts : Date.now(),
            dateLabel: typeof ep.dateLabel === "string" && ep.dateLabel.trim() ? ep.dateLabel.trim() : "",
            summary: typeof ep.summary === "string" ? ep.summary.trim().slice(0, 500) : "",
            turnCount:
              typeof ep.turnCount === "number" && Number.isFinite(ep.turnCount)
                ? Math.max(0, Math.floor(ep.turnCount))
                : 0,
          }))
          .filter((ep) => Boolean(ep.summary))
      : [];

    const rawPinned = Array.isArray(obj.pinnedFacts)
      ? obj.pinnedFacts
          .map((item) => (typeof item === "string" ? item.trim().slice(0, 180) : ""))
          .filter(Boolean)
      : [];
    const factKeySet = new Set(autoFacts.map((f) => f.toLowerCase().replace(/\s+/g, "")));
    const pinnedFacts: string[] = [];
    const seenPinned = new Set<string>();
    for (const p of rawPinned) {
      const k = p.toLowerCase().replace(/\s+/g, "");
      if (!factKeySet.has(k) || seenPinned.has(k)) continue;
      seenPinned.add(k);
      pinnedFacts.push(p);
    }

    const lastConsolidatedAt =
      typeof obj.lastConsolidatedAt === "number" && Number.isFinite(obj.lastConsolidatedAt)
        ? obj.lastConsolidatedAt
        : 0;
    const updatedAt =
      typeof obj.updatedAt === "number" && Number.isFinite(obj.updatedAt) ? obj.updatedAt : 0;

    return {
      threadId: typeof obj.threadId === "string" && obj.threadId.trim() ? obj.threadId.trim() : threadId,
      manualNotes,
      autoFacts,
      pinnedFacts,
      episodes,
      lastConsolidatedAt,
      updatedAt,
    };
  }

  private withSessionMeta(rec: ThreadMemoryRecord): ThreadMemoryRecord {
    const sess = this.sessions[rec.threadId];
    return {
      ...rec,
      autoFacts: [...rec.autoFacts],
      pinnedFacts: [...(rec.pinnedFacts || [])],
      episodes: rec.episodes.map((e) => ({ ...e })),
      sessionTurns: sess?.turnCount ?? 0,
      sessionContextTokens: sess?.contextTokens ?? 0,
      sessionCachedTokens: sess?.cachedTokens ?? 0,
      sessionTokenSource: sess?.tokenSource ?? "estimated",
      sessionUpdatedAt: sess?.updatedAt ?? null,
    };
  }

  getThreadMemory(threadId: string): ThreadMemoryRecord {
    const cleanId = (threadId || "").trim();
    if (!cleanId) {
      return {
        threadId: "",
        manualNotes: "",
        autoFacts: [],
        pinnedFacts: [],
        episodes: [],
        lastConsolidatedAt: 0,
        updatedAt: 0,
        sessionTurns: 0,
        sessionUpdatedAt: null,
      };
    }
    const cached = this.threadMemoryCache.get(cleanId);
    if (cached) {
      return this.withSessionMeta(cached);
    }
    const filePath = this.getThreadMemoryFilePath(cleanId);
    if (fs.existsSync(filePath)) {
      const parsed = loadJsonFile<unknown>(filePath, null);
      const normalized = this.normalizeThreadMemoryRecord(cleanId, parsed);
      this.threadMemoryCache.set(cleanId, normalized);
      return this.withSessionMeta(normalized);
    }
    return this.withSessionMeta({
      threadId: cleanId,
      manualNotes: "",
      autoFacts: [],
      pinnedFacts: [],
      episodes: [],
      lastConsolidatedAt: 0,
      updatedAt: 0,
    });
  }

  listThreadMemories(): ThreadMemoryRecord[] {
    const map = new Map<string, ThreadMemoryRecord>();
    try {
      if (fs.existsSync(this.threadMemoryDir)) {
        const files = fs.readdirSync(this.threadMemoryDir).filter((f) => f.endsWith(".json"));
        for (const f of files) {
          const full = path.join(this.threadMemoryDir, f);
          const parsed = loadJsonFile<Record<string, unknown> | null>(full, null);
          if (!parsed || typeof parsed !== "object") continue;
          const tid =
            typeof parsed.threadId === "string" && parsed.threadId.trim()
              ? parsed.threadId.trim()
              : f.replace(/\.json$/, "");
          const rec = this.normalizeThreadMemoryRecord(tid, parsed);
          this.threadMemoryCache.set(tid, rec);
          map.set(tid, this.withSessionMeta(rec));
        }
      }
    } catch {
      // Best-effort directory scan
    }

    for (const tid of Object.keys(this.sessions)) {
      if (!map.has(tid)) {
        map.set(tid, this.getThreadMemory(tid));
      }
    }

    return Array.from(map.values()).sort((a, b) => {
      const scoreA =
        (a.manualNotes ? 1 : 0) + a.autoFacts.length + a.episodes.length + (a.sessionTurns || 0) * 0.01;
      const scoreB =
        (b.manualNotes ? 1 : 0) + b.autoFacts.length + b.episodes.length + (b.sessionTurns || 0) * 0.01;
      if (b.updatedAt !== a.updatedAt) return b.updatedAt - a.updatedAt;
      return scoreB - scoreA;
    });
  }

  async saveThreadMemory(
    threadId: string,
    patch: {
      manualNotes?: string;
      autoFacts?: string[];
      pinnedFacts?: string[];
      episodes?: ThreadMemoryEpisode[];
      lastConsolidatedAt?: number;
    },
    limits?: { maxFacts?: number; maxEpisodes?: number }
  ): Promise<ThreadMemoryRecord> {
    const cleanId = (threadId || "").trim();
    if (!cleanId) {
      throw new Error("threadId is required");
    }
    const existing = this.getThreadMemory(cleanId);
    const maxFacts = Math.max(5, Math.min(100, limits?.maxFacts ?? 40));
    const maxEpisodes = Math.max(1, Math.min(15, limits?.maxEpisodes ?? 6));

    const manualNotes =
      patch.manualNotes !== undefined ? patch.manualNotes.trim() : existing.manualNotes;
    const rawFacts = patch.autoFacts !== undefined ? patch.autoFacts : existing.autoFacts;
    const dedupFacts: string[] = [];
    const seenFactKeys = new Set<string>();
    for (const item of rawFacts) {
      const clean = String(item || "").trim().slice(0, 180);
      if (!clean) continue;
      const key = clean.toLowerCase().replace(/\s+/g, "");
      if (seenFactKeys.has(key)) continue;
      seenFactKeys.add(key);
      dedupFacts.push(clean);
    }

    const rawPinnedSource =
      patch.pinnedFacts !== undefined ? patch.pinnedFacts : (existing.pinnedFacts || []);
    const pinnedKeySet = new Set<string>();
    for (const p of rawPinnedSource) {
      const k = String(p || "").trim().toLowerCase().replace(/\s+/g, "");
      if (k) pinnedKeySet.add(k);
    }

    // Pin-protected cap: pinned/core facts are NEVER evicted; remaining slots keep the newest unpinned facts
    let autoFacts: string[];
    if (dedupFacts.length > maxFacts) {
      const pinnedItems: string[] = [];
      const unpinnedItems: string[] = [];
      for (const f of dedupFacts) {
        const k = f.toLowerCase().replace(/\s+/g, "");
        if (pinnedKeySet.has(k)) pinnedItems.push(f);
        else unpinnedItems.push(f);
      }
      const unpinnedRoom = Math.max(0, maxFacts - pinnedItems.length);
      const keptUnpinned = unpinnedRoom > 0 ? unpinnedItems.slice(-unpinnedRoom) : [];
      const keptKeys = new Set(
        [...pinnedItems, ...keptUnpinned].map((f) => f.toLowerCase().replace(/\s+/g, ""))
      );
      autoFacts = dedupFacts.filter((f) => keptKeys.has(f.toLowerCase().replace(/\s+/g, "")));
    } else {
      autoFacts = dedupFacts;
    }

    const pinnedFacts = autoFacts.filter((f) =>
      pinnedKeySet.has(f.toLowerCase().replace(/\s+/g, ""))
    );

    const rawEpisodes = patch.episodes !== undefined ? patch.episodes : existing.episodes;
    const cleanedEpisodes = rawEpisodes
      .filter((ep) => ep && typeof ep.summary === "string" && ep.summary.trim().length > 0)
      .map((ep) => ({
        id: ep.id || randomUUID().slice(0, 10),
        ts: Number.isFinite(ep.ts) ? ep.ts : Date.now(),
        dateLabel: ep.dateLabel || getBeijingParts(new Date(ep.ts || Date.now())).formatted.slice(5, 16),
        summary: ep.summary.trim().slice(0, 500),
        turnCount: Number.isFinite(ep.turnCount) ? Math.max(0, Math.floor(ep.turnCount)) : 0,
      }));
    const episodes =
      cleanedEpisodes.length > maxEpisodes
        ? cleanedEpisodes.slice(cleanedEpisodes.length - maxEpisodes)
        : cleanedEpisodes;

    const next: ThreadMemoryRecord = {
      threadId: cleanId,
      manualNotes,
      autoFacts,
      pinnedFacts,
      episodes,
      lastConsolidatedAt:
        typeof patch.lastConsolidatedAt === "number" && Number.isFinite(patch.lastConsolidatedAt)
          ? patch.lastConsolidatedAt
          : existing.lastConsolidatedAt,
      updatedAt: Date.now(),
    };

    this.threadMemoryCache.set(cleanId, next);
    await saveJsonAtomic(this.getThreadMemoryFilePath(cleanId), next);
    return this.withSessionMeta(next);
  }

  async deleteThreadMemory(threadId: string): Promise<void> {
    const cleanId = (threadId || "").trim();
    if (!cleanId) return;
    this.threadMemoryCache.delete(cleanId);
    try {
      await fsp.unlink(this.getThreadMemoryFilePath(cleanId));
    } catch {
      // Ignore if file doesn't exist
    }
  }

  formatThreadMemoryForPrompt(threadId: string, peerLabel?: string): string {
    const cleanId = (threadId || "").trim();
    if (!cleanId) return "";
    const rec = this.getThreadMemory(cleanId);
    const hasManual = Boolean(rec.manualNotes.trim());
    const hasFacts = rec.autoFacts.length > 0;
    const hasEpisodes = rec.episodes.length > 0;
    if (!hasManual && !hasFacts && !hasEpisodes) return "";

    const who = (peerLabel || cleanId).trim();
    const header = [
      `=== 仅属于当前联系人「${who}」的专属记忆（严格隔离，仅用于本会话） ===`,
      "（使用原则：以下信息是你早就了解的关于 TA 的背景、近期动态和前情记忆；聊到相关话题自然懂 TA 即可，绝不要生硬复述、一条条背出来，或说“我记得档案里写着……”）",
    ].join("\n");
    const footer = "=== 当前联系人专属记忆结束 ===";

    // Priority budgeting (4800 chars max for 1M-context era): preserve newest episodes first, then pinned + recent facts, then manualNotes
    const MAX_BUDGET = 4800;
    let remaining = MAX_BUDGET - header.length - footer.length - 6;

    let episodesBlock = "";
    if (hasEpisodes && remaining > 80) {
      const epHeader = "【近期聊天前情摘要（按时间从早到晚）】";
      const epCap = Math.min(remaining, 1600);
      const selected: string[] = [];
      let used = epHeader.length;
      for (const ep of rec.episodes.slice(-8).reverse()) {
        const tag = ep.dateLabel ? `[${ep.dateLabel}] ` : "";
        const line = `- ${tag}${ep.summary}`;
        if (used + 1 + line.length <= epCap || selected.length === 0) {
          const clipped =
            selected.length === 0 && used + 1 + line.length > epCap
              ? line.slice(0, Math.max(40, epCap - used - 2)) + "…"
              : line;
          selected.unshift(clipped);
          used += 1 + clipped.length;
        }
      }
      episodesBlock = [epHeader, ...selected].join("\n");
      remaining -= episodesBlock.length + 1;
    }

    let factsBlock = "";
    if (hasFacts && remaining > 60) {
      const factHeader = "【长期沉淀的个人细节】";
      const factCap = Math.min(remaining, hasManual ? 1850 : remaining);
      const pinnedKeySet = new Set(
        (rec.pinnedFacts || []).map((p) => p.toLowerCase().replace(/\s+/g, ""))
      );
      const pinnedLines: string[] = [];
      const unpinnedFacts: string[] = [];
      for (const f of rec.autoFacts) {
        if (pinnedKeySet.has(f.toLowerCase().replace(/\s+/g, ""))) {
          pinnedLines.push(`- [核心] ${f}`);
        } else {
          unpinnedFacts.push(f);
        }
      }

      const selectedPinned: string[] = [];
      let used = factHeader.length;
      for (const line of pinnedLines) {
        if (used + 1 + line.length <= factCap || selectedPinned.length === 0) {
          selectedPinned.push(line);
          used += 1 + line.length;
        }
      }
      const selectedUnpinned: string[] = [];
      for (const fact of [...unpinnedFacts].reverse()) {
        const line = `- ${fact}`;
        if (used + 1 + line.length <= factCap) {
          selectedUnpinned.unshift(line);
          used += 1 + line.length;
        }
      }
      const allSelected = [...selectedPinned, ...selectedUnpinned];
      if (allSelected.length > 0) {
        factsBlock = [factHeader, ...allSelected].join("\n");
        remaining -= factsBlock.length + 1;
      }
    }

    let manualBlock = "";
    if (hasManual && remaining > 40) {
      const manualHeader = "【固定备注与画像】";
      const noteCap = Math.min(1500, Math.max(30, remaining - manualHeader.length - 2));
      const trimmedManual = rec.manualNotes.trim();
      const body =
        trimmedManual.length > noteCap
          ? trimmedManual.slice(0, noteCap - 1) + "…"
          : trimmedManual;
      manualBlock = `${manualHeader}\n${body}`;
    }

    return [header, manualBlock, factsBlock, episodesBlock, footer].filter(Boolean).join("\n");
  }

  loadMemory(
    systemPrompt: string,
    stickerCatalogText = "",
    extraContext = "",
    role: ThreadRole = "owner",
    threadMemoryText = ""
  ): LoadedMemory {
    const text = this.readMemoryForRole(role).trim();
    const combined = [
      systemPrompt || "",
      text,
      threadMemoryText || "",
      stickerCatalogText || "",
      extraContext || "",
    ].join("\n---\n");
    const hash = createHash("sha256").update(combined).digest("hex").slice(0, 16);
    return { memoryPath: this.memoryPath, text, hash };
  }

  buildInstructionBlock(opts: InstructionBlockOptions): string {
    const basePrompt = opts.systemPrompt || "你就是全局记忆里的真人本人，正在用微信自然聊天。";
    const parts: string[] = [];

    if (opts.isUpdate) {
      parts.push("<全局记忆或设定已更新>");
      parts.push("[系统通知：全局记忆、人物专属记忆、表情包库或工具能力设定已更新，以下为最新完整要求，请立即按此执行]");
      parts.push(basePrompt);
    } else {
      parts.push(basePrompt);
    }

    if (opts.memoryText) {
      parts.push(`=== 全局记忆（长期有效、跨会话共享） ===\n${opts.memoryText}\n=== 全局记忆结束 ===`);
    }

    if (opts.threadMemoryText) {
      parts.push(opts.threadMemoryText);
    }

    if (opts.roleNotice) {
      parts.push(opts.roleNotice);
    }

    if (opts.imageGenNotice) {
      parts.push(opts.imageGenNotice);
    }

    if (opts.stickerCatalogText) {
      parts.push(
        `=== 已收藏/偷来的表情包库（可用 [[STICKER:<id>]] 自然发送） ===\n${opts.stickerCatalogText}\n=== 表情包库结束 ===`
      );
    }

    if (opts.isUpdate) {
      parts.push("</全局记忆或设定已更新>");
    }

    return parts.filter(Boolean).join("\n\n");
  }

  getSession(threadId: string): ThreadSessionEntry | null {
    return this.sessions[threadId] ?? null;
  }

  listSessionEntries(): Array<{ threadId: string; entry: ThreadSessionEntry }> {
    return Object.entries(this.sessions).map(([threadId, entry]) => ({
      threadId,
      entry: { ...entry },
    }));
  }

  getCompatibleSession(
    threadId: string,
    current: {
      harness: HarnessId;
      providerId: string;
      sandboxMode: SandboxMode;
      role: ThreadRole;
      memoryHash: string;
    }
  ): SessionCompatibilityResult {
    const existing = this.sessions[threadId] ?? null;
    if (!existing) {
      return { session: null, memoryChanged: false, resetReason: "missing", previous: null };
    }
    if (existing.harness !== current.harness) {
      return { session: null, memoryChanged: false, resetReason: "harness_changed", previous: existing };
    }
    if (existing.providerId !== current.providerId) {
      return { session: null, memoryChanged: false, resetReason: "provider_changed", previous: existing };
    }
    if (existing.sandboxMode !== current.sandboxMode) {
      return { session: null, memoryChanged: false, resetReason: "sandbox_changed", previous: existing };
    }
    if (existing.role !== current.role) {
      return { session: null, memoryChanged: false, resetReason: "role_changed", previous: existing };
    }
    return {
      session: existing,
      memoryChanged: existing.memoryHash !== current.memoryHash,
      resetReason: null,
      previous: existing,
    };
  }

  async setSession(threadId: string, entry: ThreadSessionEntry): Promise<void> {
    const prev = this.sessions[threadId];
    const sameSession = prev && prev.sessionId === entry.sessionId;
    const now = Date.now();
    this.sessions[threadId] = {
      ...entry,
      turnCount:
        entry.turnCount !== undefined
          ? entry.turnCount
          : sameSession
            ? (prev.turnCount ?? 1) + 1
            : 1,
      contextTokens:
        entry.contextTokens !== undefined
          ? entry.contextTokens
          : sameSession
            ? prev.contextTokens
            : undefined,
      cachedTokens:
        entry.cachedTokens !== undefined
          ? entry.cachedTokens
          : sameSession
            ? prev.cachedTokens
            : undefined,
      tokenSource:
        entry.tokenSource ?? (sameSession ? prev.tokenSource : undefined),
      createdAt: entry.createdAt ?? (sameSession ? prev.createdAt ?? now : now),
      updatedAt: entry.updatedAt ?? now,
    };
    await saveJsonAtomic(this.sessionsFile, this.sessions);
  }

  async resetSession(threadId?: string): Promise<void> {
    if (threadId) {
      delete this.sessions[threadId];
    } else {
      this.sessions = {};
    }
    await saveJsonAtomic(this.sessionsFile, this.sessions);
  }

  getSessionCount(): number {
    return Object.keys(this.sessions).length;
  }
}
