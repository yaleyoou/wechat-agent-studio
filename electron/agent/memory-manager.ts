import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import type { ActivityEvent, AgentConfig, HarnessId, ThreadRole } from "../../shared/types.js";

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
  const min = Math.max(0, Number(arr[0]) || fallbackMin);
  const max = Math.max(min, Number(arr[1]) || fallbackMax);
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
      await fsp.writeFile(tmp, content, { encoding: "utf8", mode });
      await fsp.rename(tmp, filePath);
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
          child.kill("SIGTERM");
          killTimer = setTimeout(() => child.kill("SIGKILL"), 3000);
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
  sandboxMode: "workspace-write" | "read-only";
  role?: ThreadRole;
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
  private readonly sessionsFile: string;
  private sessions: Record<string, ThreadSessionEntry>;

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
      const sandboxMode: "workspace-write" | "read-only" =
        obj.sandboxMode === "workspace-write" ? "workspace-write" : "read-only";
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

  loadMemory(
    systemPrompt: string,
    stickerCatalogText = "",
    extraContext = "",
    role: ThreadRole = "owner"
  ): LoadedMemory {
    const text = this.readMemoryForRole(role).trim();
    const combined = [systemPrompt || "", text, stickerCatalogText || "", extraContext || ""].join("\n---\n");
    const hash = createHash("sha256").update(combined).digest("hex").slice(0, 16);
    return { memoryPath: this.memoryPath, text, hash };
  }

  buildInstructionBlock(opts: InstructionBlockOptions): string {
    const basePrompt = opts.systemPrompt || "你就是全局记忆里的真人本人，正在用微信自然聊天。";
    const parts: string[] = [];

    if (opts.isUpdate) {
      parts.push("<全局记忆或设定已更新>");
      parts.push("[系统通知：全局记忆、表情包库或工具能力设定已更新，以下为最新完整要求，请立即按此执行]");
      parts.push(basePrompt);
    } else {
      parts.push(basePrompt);
    }

    if (opts.memoryText) {
      parts.push(`=== 全局记忆（长期有效、跨会话共享） ===\n${opts.memoryText}\n=== 全局记忆结束 ===`);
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

  getCompatibleSession(
    threadId: string,
    current: {
      harness: HarnessId;
      providerId: string;
      sandboxMode: "workspace-write" | "read-only";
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
    this.sessions[threadId] = {
      ...entry,
      updatedAt: entry.updatedAt ?? Date.now(),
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
