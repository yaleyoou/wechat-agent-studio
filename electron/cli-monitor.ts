import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type {
  CliHookInstallStatus,
  CliMonitorSession,
  CliMonitorSoundPreset,
  CliMonitorState,
  CliMonitorTool,
} from "../shared/types.js";

const execFileAsync = promisify(execFile);

const HOOK_SCRIPT_BASENAME = "cli-monitor-hook.sh";
const AGY_HOOK_KEY = "wechat-agent-studio";

/** Freshness window for discovering pre-existing cmux working agents that lack hook files */
const CMUX_FRESH_ACTIVITY_MS = 15 * 60 * 1000;
/** Stale hook running files older than this can be auto-cleared if cmux proves the surface is idle */
const STALE_RUNNING_RECONCILE_MS = 5 * 60 * 1000;
/** Minimum time a green star stays visible when its terminal was ALREADY focused at completion */
const ALREADY_FOCUSED_GRACE_MS = 2500;
/** Confirmation window for inferred cmux working->idle transitions (eats mid-turn steering blips) */
const CMUX_IDLE_DEBOUNCE_MS = 3500;

export const CLI_MONITOR_SOUND_FILES: Record<CliMonitorSoundPreset, string> = {
  hero: "/System/Library/Sounds/Hero.aiff",
  purr: "/System/Library/Sounds/Purr.aiff",
  pop: "/System/Library/Sounds/Pop.aiff",
  tink: "/System/Library/Sounds/Tink.aiff",
  submarine: "/System/Library/Sounds/Submarine.aiff",
  funk: "/System/Library/Sounds/Funk.aiff",
  morse: "/System/Library/Sounds/Morse.aiff",
  blow: "/System/Library/Sounds/Blow.aiff",
};

/**
 * Resolve macOS alert sound for CLI monitor states.
 * Intentionally avoids Glass.aiff (used by WeChat message notifications) so users can tell them apart instantly.
 */
export function resolveCliMonitorSoundFile(
  state: CliMonitorState,
  preset: CliMonitorSoundPreset = "hero"
): string {
  if (state === "error") {
    return "/System/Library/Sounds/Basso.aiff";
  }
  const safePreset: CliMonitorSoundPreset =
    preset && preset in CLI_MONITOR_SOUND_FILES ? preset : "hero";
  if (state === "waiting") {
    return safePreset === "submarine"
      ? "/System/Library/Sounds/Ping.aiff"
      : "/System/Library/Sounds/Submarine.aiff";
  }
  return CLI_MONITOR_SOUND_FILES[safePreset];
}

export function isCliAlertState(state: CliMonitorState): boolean {
  return state === "ready" || state === "waiting" || state === "error";
}

export type TranscriptTailOutcome =
  | { outcome: "error"; reason: string; tsMs: number }
  | { outcome: "canceled"; tsMs: number }
  | { outcome: "ready"; reason: string; tsMs: number }
  | null;

const QUOTA_ERROR_RE =
  /(?:usage_limit_exceeded|quota[\s_-]?exceeded|rate[\s_-]?limit|\b429\b|billing|insufficient|credit|usage limit|resource_exhausted|额度|配额|限流)/i;

function formatCliErrorReason(rawErr: unknown): string {
  let code = "";
  let msg = "";
  if (typeof rawErr === "string") {
    msg = rawErr.trim();
  } else if (rawErr && typeof rawErr === "object") {
    const rec = rawErr as Record<string, unknown>;
    code = String(rec.codex_error_info || rec.code || rec.type || "").trim();
    msg = String(rec.message || rec.error || rec.reason || "").trim();
  }
  const cleanMsg = msg
    .replace(/\b(?:sk-[a-zA-Z0-9_-]{12,}|Bearer\s+[a-zA-Z0-9._-]{12,})\b/gi, "[REDACTED]")
    .replace(/\s+/g, " ")
    .trim();
  const combined = `${code} ${cleanMsg}`.trim();
  if (QUOTA_ERROR_RE.test(combined)) {
    return cleanMsg ? `额度/限流异常: ${cleanMsg.slice(0, 64)}` : "额度已用完";
  }
  if (cleanMsg) return cleanMsg.slice(0, 72);
  if (code) return code.slice(0, 48);
  return "运行异常停止";
}

function parseEntryTimestampMs(obj: Record<string, unknown>): number | null {
  const candidates = [obj.timestamp, obj.created_at, obj.createdAt, obj.ts];
  for (const c of candidates) {
    if (typeof c === "number" && Number.isFinite(c)) {
      return c > 1e12 ? c : c * 1000;
    }
    if (typeof c === "string" && c.trim()) {
      const parsed = Date.parse(c.trim());
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return null;
}

export function parseCodexApprovalsReviewer(text: string): string | null {
  let last: string | null = null;
  const re = /"approvals_reviewer"\s*:\s*"([^"]+)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(String(text || ""))) !== null) {
    const val = (m[1] || "").trim().toLowerCase();
    if (val) last = val;
  }
  return last;
}

export function parseCodexConfigTopLevelReviewer(tomlText: string): string | null {
  for (const rawLine of String(tomlText || "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    if (line.startsWith("[")) break;
    const m = /^approvals_reviewer\s*=\s*["']([^"']+)["']/.exec(line);
    if (m && m[1]) return m[1].trim().toLowerCase();
  }
  return null;
}

/**
 * Scan Codex rollout tail for execution activity strictly newer than `afterTsMs`.
 * Proves a previously waiting PermissionRequest has already been resolved and Codex resumed running.
 */
export function findCodexPostApprovalActivityMs(
  tailText: string,
  afterTsMs: number
): number | null {
  const lines = String(tailText || "").split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (!line || !line.startsWith("{")) continue;
    let obj: Record<string, unknown>;
    try {
      const parsed = JSON.parse(line) as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) continue;
      obj = parsed as Record<string, unknown>;
    } catch {
      continue;
    }
    const tsMs = parseEntryTimestampMs(obj);
    if (tsMs === null) continue;
    if (tsMs <= afterTsMs) break;

    if (obj.type === "token_usage_record") {
      return tsMs;
    }
    if (obj.type === "response_item" && obj.payload && typeof obj.payload === "object") {
      const pType = String((obj.payload as Record<string, unknown>).type || "").trim();
      if (
        pType === "custom_tool_call_output" ||
        pType === "function_call_output" ||
        pType === "custom_tool_call" ||
        pType === "function_call" ||
        pType === "reasoning" ||
        pType === "message"
      ) {
        return tsMs;
      }
    }
    if (obj.type === "event_msg" && obj.payload && typeof obj.payload === "object") {
      const pType = String((obj.payload as Record<string, unknown>).type || "").trim();
      if (
        pType === "raw_response_completed" ||
        pType === "item_completed" ||
        pType === "item_started" ||
        pType === "token_count" ||
        pType === "task_started" ||
        pType === "agent_reasoning_delta"
      ) {
        return tsMs;
      }
    }
  }
  return null;
}

/**
 * Pure tail parser for CLI session transcripts/rollouts (Codex / AGY / Claude).
 * Catches terminal outcomes that bypass Stop hooks: quota/billing errors, API failures, and Esc interrupts.
 */
export function inspectCliTranscriptTail(
  cli: CliMonitorTool,
  tailText: string,
  minTsMs: number
): TranscriptTailOutcome {
  const lines = String(tailText || "").split(/\r?\n/);

  if (cli === "codex") {
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i].trim();
      if (!line || !line.startsWith("{")) continue;
      let obj: Record<string, unknown>;
      try {
        const parsed = JSON.parse(line) as unknown;
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) continue;
        obj = parsed as Record<string, unknown>;
      } catch {
        continue;
      }
      const tsMs = parseEntryTimestampMs(obj);
      if (tsMs !== null && tsMs < minTsMs) break;

      if (obj.type === "event_msg" && obj.payload && typeof obj.payload === "object") {
        const payload = obj.payload as Record<string, unknown>;
        const pType = String(payload.type || "").trim();
        if (
          pType === "task_started" ||
          pType === "user_message" ||
          pType === "item_started" ||
          pType === "agent_reasoning_delta"
        ) {
          return null;
        }
        if (pType === "task_complete") {
          // Ignore sub-turn / Guardian auto-review task_complete events (turn_id !== root_turn_id)
          const turnId = typeof payload.turn_id === "string" ? payload.turn_id.trim() : "";
          const rootTurnId = typeof payload.root_turn_id === "string" ? payload.root_turn_id.trim() : "";
          if (turnId && rootTurnId && turnId !== rootTurnId) {
            continue;
          }
          const effectiveTs = tsMs ?? minTsMs;
          if (payload.error) {
            return { outcome: "error", reason: formatCliErrorReason(payload.error), tsMs: effectiveTs };
          }
          return { outcome: "ready", reason: "completed", tsMs: effectiveTs };
        }
        if (pType === "turn_aborted") {
          const effectiveTs = tsMs ?? minTsMs;
          const rStr = String(payload.reason || "");
          if (/(?:error|quota|limit|failed|billing|429)/i.test(rStr)) {
            return { outcome: "error", reason: formatCliErrorReason(rStr), tsMs: effectiveTs };
          }
          return { outcome: "canceled", tsMs: effectiveTs };
        }
        if (pType === "error") {
          const effectiveTs = tsMs ?? minTsMs;
          return { outcome: "error", reason: formatCliErrorReason(payload), tsMs: effectiveTs };
        }
      }
    }
    return null;
  }

  if (cli === "agy") {
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i].trim();
      if (!line || !line.startsWith("{")) continue;
      let obj: Record<string, unknown>;
      try {
        const parsed = JSON.parse(line) as unknown;
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) continue;
        obj = parsed as Record<string, unknown>;
      } catch {
        continue;
      }
      const tsMs = parseEntryTimestampMs(obj);
      if (tsMs !== null && tsMs < minTsMs) return null;

      const status = String(obj.status || "").trim().toUpperCase();
      const stepType = String(obj.type || "").trim().toUpperCase();
      const effectiveTs = tsMs ?? minTsMs;
      if (status === "CANCELED" || status === "CANCELLED") {
        return { outcome: "canceled", tsMs: effectiveTs };
      }
      if (
        status === "ERROR" ||
        stepType === "ERROR_MESSAGE" ||
        stepType === "SYSTEM_ERROR" ||
        (typeof obj.error === "string" && obj.error.trim().length > 0)
      ) {
        return {
          outcome: "error",
          reason: formatCliErrorReason(obj.error || obj.content || stepType),
          tsMs: effectiveTs,
        };
      }
      // Latest step is DONE or RUNNING without error — let AGY Stop hook own normal completion / subagent wait
      return null;
    }
    return null;
  }

  if (cli === "claude") {
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i].trim();
      if (!line || !line.startsWith("{")) continue;
      let obj: Record<string, unknown>;
      try {
        const parsed = JSON.parse(line) as unknown;
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) continue;
        obj = parsed as Record<string, unknown>;
      } catch {
        continue;
      }
      const tsMs = parseEntryTimestampMs(obj);
      if (tsMs !== null && tsMs < minTsMs) return null;
      const effectiveTs = tsMs ?? minTsMs;
      if (obj.isApiErrorMessage === true || obj.type === "error" || obj.error) {
        return {
          outcome: "error",
          reason: formatCliErrorReason(obj.error || obj.message || "API error"),
          tsMs: effectiveTs,
        };
      }
      const rawStr = JSON.stringify(obj);
      if (rawStr.includes("[Request interrupted by user")) {
        return { outcome: "canceled", tsMs: effectiveTs };
      }
      return null;
    }
  }

  return null;
}

export interface FocusedTerminalContext {
  bundleId: string;
  cmuxSurfaceId?: string | null;
  cmuxWorkspaceId?: string | null;
  tty?: string | null;
  windowTitle?: string | null;
}

export interface CmuxSurfaceAgentSnapshot {
  cli: CliMonitorTool;
  state: "working" | "idle";
  sessionId?: string | null;
  lastActivityMs?: number | null;
}

export interface CmuxSurfaceSnapshot {
  surfaceId: string;
  workspaceId: string;
  windowId?: string | null;
  workspaceTitle?: string | null;
  surfaceTitle?: string | null;
  selected?: boolean;
  focused?: boolean;
  agents?: CmuxSurfaceAgentSnapshot[];
}

export interface CmuxWorkspaceSidebarCliState {
  running: boolean;
  waiting: boolean;
  completed: boolean;
  idle: boolean;
  waitingReason?: string | null;
}

export interface CmuxNotificationSnapshot {
  id: string;
  cli: CliMonitorTool;
  surfaceId?: string | null;
  workspaceId?: string | null;
  tabTitle?: string | null;
  subtitle?: string | null;
  body?: string | null;
  isRead: boolean;
  createdAtMs: number;
}

export interface CmuxLiveSnapshot {
  fetchedAt: number;
  surfacesById: Map<string, CmuxSurfaceSnapshot>;
  /** workspaceId (lowercase) -> cli -> parsed sidebar status */
  sidebarByWorkspace: Map<string, Partial<Record<CliMonitorTool, CmuxWorkspaceSidebarCliState>>>;
  notifications: CmuxNotificationSnapshot[];
  socketPath?: string | null;
  cliPath?: string | null;
}

interface InternalCliSession extends CliMonitorSession {
  filePath: string | null;
  transcriptPath?: string | null;
  hookEvent?: string | null;
  focusedAtReady?: boolean;
  source?: "hook" | "cmux";
  cmuxNotificationId?: string | null;
}

export interface CliMonitorOptions {
  baseDir: string;
  homeDir?: string;
  enabled?: boolean;
  soundEnabled?: boolean;
  soundPreset?: CliMonitorSoundPreset;
  cmuxIdleDebounceMs?: number;
  onSessionsChanged?: (sessions: CliMonitorSession[]) => void;
  onSessionAlert?: (session: CliMonitorSession) => void;
  /** Test hooks for dependency injection */
  queryFocusImpl?: () => Promise<FocusedTerminalContext | null>;
  queryHidIdleSecondsImpl?: () => Promise<number | null>;
  queryCmuxSnapshotImpl?: (workspaceHintIds: string[]) => Promise<CmuxLiveSnapshot | null>;
  isPidAliveImpl?: (pid: number) => boolean;
  playSoundImpl?: (state: CliMonitorState) => void;
  focusTerminalImpl?: (session: CliMonitorSession) => Promise<boolean>;
}

function writeFileAtomic(filePath: string, content: string, mode = 0o600): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2, 8)}`;
  fs.writeFileSync(tmpPath, content, { encoding: "utf8", mode });
  try {
    fs.chmodSync(tmpPath, mode);
  } catch {
    // ignore
  }
  fs.renameSync(tmpPath, filePath);
}

function readJsonRecord(filePath: string): Record<string, unknown> {
  if (!fs.existsSync(filePath)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8")) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function backupOnce(filePath: string): void {
  if (!fs.existsSync(filePath)) return;
  const bakPath = `${filePath}.bak-was`;
  if (!fs.existsSync(bakPath)) {
    try {
      fs.copyFileSync(filePath, bakPath);
    } catch {
      // best effort
    }
  }
}

function isPidAliveDefault(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 1) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    // EPERM means process exists but owned by another user
    return code === "EPERM";
  }
}

function containsStudioHookMarker(entry: unknown): boolean {
  if (!entry || typeof entry !== "object") return false;
  const rec = entry as Record<string, unknown>;
  if (typeof rec.command === "string" && rec.command.includes(HOOK_SCRIPT_BASENAME)) {
    return true;
  }
  if (Array.isArray(rec.hooks)) {
    return rec.hooks.some((h) => containsStudioHookMarker(h));
  }
  return false;
}

function quoteForSh(raw: string): string {
  return `"${raw.replace(/(["\\$`])/g, "\\$1")}"`;
}

export function normalizeCmuxCliKind(raw?: string | null): CliMonitorTool | null {
  const s = (raw || "").trim().toLowerCase();
  if (!s) return null;
  if (s === "codex" || s.includes("codex")) return "codex";
  if (s === "claude" || s.includes("claude")) return "claude";
  if (s === "agy" || s.includes("antigravity") || s.startsWith("agy_") || s.startsWith("agy ")) {
    return "agy";
  }
  return null;
}

function isGenericSurfaceTitle(raw?: string | null): boolean {
  const t = (raw || "").trim();
  if (!t) return true;
  const low = t.toLowerCase();
  if (
    low === "agy" ||
    low === "codex" ||
    low === "claude" ||
    low === "claude code" ||
    low === "zsh" ||
    low === "bash" ||
    low === "sh" ||
    low === "fish" ||
    low.startsWith("agy --") ||
    low.startsWith("codex --") ||
    low.startsWith("claude --") ||
    low.startsWith("~/") ||
    low.startsWith("/users/") ||
    low.startsWith("/tmp")
  ) {
    return true;
  }
  return false;
}

function truncateLabel(raw: string, maxLen = 20): string {
  const clean = raw.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

export function formatCmuxSessionLabel(opts: {
  surfaceTitle?: string | null;
  workspaceTitle?: string | null;
  cwd?: string | null;
  fallback?: string | null;
  cli: CliMonitorTool;
}): string {
  const rawSurf = (opts.surfaceTitle || "").trim();
  // Codex sets surface titles like "<task summary> | workagents"
  const cleanedSurf = rawSurf.replace(/\s*\|\s*[^|]+$/, "").trim();
  if (cleanedSurf && !isGenericSurfaceTitle(cleanedSurf)) {
    return truncateLabel(cleanedSurf, 20);
  }
  const rawWs = (opts.workspaceTitle || "").trim();
  if (rawWs && !isGenericSurfaceTitle(rawWs)) {
    return truncateLabel(rawWs, 20);
  }
  const cwd = (opts.cwd || "").trim();
  if (cwd) {
    return truncateLabel(path.basename(cwd.replace(/\/+$/, "")) || cwd, 20);
  }
  if (opts.fallback && opts.fallback.trim()) {
    return truncateLabel(opts.fallback.trim(), 20);
  }
  return opts.cli.toUpperCase();
}

export function parseCmuxSidebarStateText(
  text: string
): Partial<Record<CliMonitorTool, CmuxWorkspaceSidebarCliState>> {
  const result: Partial<Record<CliMonitorTool, CmuxWorkspaceSidebarCliState>> = {};
  const ensure = (cli: CliMonitorTool): CmuxWorkspaceSidebarCliState => {
    let cur = result[cli];
    if (!cur) {
      cur = { running: false, waiting: false, completed: false, idle: false, waitingReason: null };
      result[cli] = cur;
    }
    return cur;
  };

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || !line.includes("=")) continue;
    const eqIdx = line.indexOf("=");
    const key = line.slice(0, eqIdx).trim();
    const rest = line.slice(eqIdx + 1).trim();
    if (
      key === "cwd" ||
      key === "focused_cwd" ||
      key === "focused_panel" ||
      key === "git_branch" ||
      key === "tab" ||
      key === "color" ||
      key === "pr" ||
      key === "pr_label" ||
      key === "ports" ||
      key === "progress" ||
      key === "status_count" ||
      key === "meta_block_count" ||
      key === "log_count"
    ) {
      continue;
    }

    const iconMatch = /\bicon=([^\s]+)/i.exec(rest);
    const icon = (iconMatch?.[1] || "").toLowerCase();
    const valueText = rest.replace(/\s+(?:icon|color|priority|work)=.*$/i, "").trim();
    const cli =
      normalizeCmuxCliKind(key) ||
      (key === "program_status" ? normalizeCmuxCliKind(valueText) : null);
    if (!cli) continue;

    const bucket = ensure(cli);
    const lowVal = valueText.toLowerCase();

    if (
      icon.includes("bell") ||
      lowVal.includes("needs input") ||
      lowVal.includes("approve") ||
      lowVal.includes("approval") ||
      lowVal.includes("permission") ||
      lowVal.includes("waiting")
    ) {
      bucket.waiting = true;
      // Extract clean reason after "·" if present
      const parts = valueText.split("·").map((p) => p.trim()).filter(Boolean);
      bucket.waitingReason = parts.length > 1 ? parts[parts.length - 1] : valueText || "needs input";
    } else if (
      icon.includes("bolt") ||
      lowVal === "running" ||
      lowVal.includes("处理中") ||
      /\bwork=running\b/i.test(rest)
    ) {
      bucket.running = true;
    } else if (
      icon.includes("checkmark") ||
      lowVal.includes("完成") ||
      lowVal.includes("completed")
    ) {
      bucket.completed = true;
    } else if (icon.includes("pause") || lowVal === "idle") {
      bucket.idle = true;
    }
  }

  return result;
}

function buildHookScriptContent(sessionsDir: string): string {
  const escapedDir = sessionsDir.replace(/\\/g, "\\\\").replace(/'/g, "'\\''");
  const pyCode = `import json, os, plistlib, re, subprocess, sys, time

cli = (sys.argv[1] if len(sys.argv) > 1 else "unknown").strip().lower()
action = (sys.argv[2] if len(sys.argv) > 2 else "running").strip().lower()
sessions_dir = sys.argv[3] if len(sys.argv) > 3 else ""

raw_stdin = ""
try:
    if not sys.stdin.isatty():
        raw_stdin = sys.stdin.read()
except Exception:
    raw_stdin = ""

payload = {}
if raw_stdin.strip():
    try:
        parsed = json.loads(raw_stdin)
        if isinstance(parsed, dict):
            payload = parsed
    except Exception:
        payload = {}

if cli not in ("agy", "codex", "claude") or not sessions_dir:
    sys.exit(0)

hook_event = str(payload.get("hookEventName") or payload.get("hook_event_name") or "").strip()
reason = ""

def detect_codex_approvals_reviewer(tp_hint):
    def scan_chunk(chunk):
        val = ""
        for m in re.finditer(r'"approvals_reviewer"\\s*:\\s*"([^"]+)"', chunk):
            val = m.group(1).strip().lower()
        return val

    if tp_hint and os.path.isfile(tp_hint):
        try:
            sz = os.path.getsize(tp_hint)
            with open(tp_hint, "rb") as fh:
                if sz > 65536:
                    fh.seek(max(0, sz - 65536))
                    found = scan_chunk(fh.read(65536).decode("utf-8", errors="ignore"))
                    if found:
                        return found
                    fh.seek(0)
                found = scan_chunk(fh.read(65536).decode("utf-8", errors="ignore"))
                if found:
                    return found
        except Exception:
            pass

    cfg_path = os.path.expanduser("~/.codex/config.toml")
    if os.path.isfile(cfg_path):
        try:
            with open(cfg_path, "r", encoding="utf-8", errors="ignore") as fh:
                for line in fh:
                    st = line.strip()
                    if not st or st.startswith("#"):
                        continue
                    if st.startswith("["):
                        break
                    m = re.match(r'^approvals_reviewer\\s*=\\s*["\\x27]([^"\\x27]+)["\\x27]', st)
                    if m:
                        return m.group(1).strip().lower()
        except Exception:
            pass
    return ""

if cli == "codex" and action == "pre_tool":
    if payload.get("review_only") is True:
        sys.exit(0)
    tool_name_low = str(payload.get("tool_name") or "").strip().lower()
    if tool_name_low in ("request_user_input", "ask_question", "ask_user_question"):
        action = "waiting"
        reason = tool_name_low
elif cli == "codex" and action == "waiting" and (hook_event == "PermissionRequest" or payload.get("tool_name")):
    tp_hint = str(payload.get("transcript_path") or payload.get("transcriptPath") or "").strip()
    if detect_codex_approvals_reviewer(tp_hint) == "auto_review":
        # Codex Guardian auto_review evaluates sandbox escalations autonomously without prompting the user.
        action = "running"
        reason = "auto_review"

if cli == "agy":
    if action == "ready":
        term_reason = str(payload.get("terminationReason") or "").strip()
        err_text = str(payload.get("error") or "").strip()
        fully_idle = payload.get("fullyIdle")
        if fully_idle is None and "fully_idle" in payload:
            fully_idle = payload.get("fully_idle")
        if term_reason == "USER_CANCELED":
            action = "end"
        elif err_text or term_reason in ("ERROR", "MAX_INVOCATIONS", "MAX_FORCED_INVOCATIONS", "MAX_TOKEN_BUDGET_EXCEEDED"):
            action = "error"
            reason = (err_text or term_reason)[:120]
        elif fully_idle is False:
            # Parent turn paused to wait for active subagents / background tasks — keep star yellow!
            action = "running"
            reason = "background_tasks"
        else:
            reason = term_reason or "completed"
    elif action == "waiting":
        tool_call = payload.get("toolCall")
        if isinstance(tool_call, dict) and tool_call.get("name"):
            reason = str(tool_call.get("name"))
        else:
            reason = str(payload.get("notification_type") or payload.get("type") or "waiting")
elif action == "waiting":
    if not reason:
        reason = str(
            payload.get("notification_type")
            or payload.get("notificationType")
            or ("permission" if "Permission" in hook_event else "waiting")
        )
elif action == "ready":
    raw_err = payload.get("error")
    err_str = ""
    if isinstance(raw_err, dict):
        err_str = str(raw_err.get("message") or raw_err.get("codex_error_info") or raw_err.get("code") or "").strip()
    elif isinstance(raw_err, str):
        err_str = raw_err.strip()
    raw_stop_reason = str(
        payload.get("stop_reason")
        or payload.get("terminationReason")
        or payload.get("reason")
        or ""
    ).strip()
    low_stop = raw_stop_reason.lower()
    if any(tok in low_stop for tok in ("user_canceled", "user_cancelled", "interrupt", "cancel", "abort")):
        action = "end"
    elif err_str or any(tok in low_stop for tok in ("error", "quota", "rate_limit", "usage_limit", "billing", "exceeded", "failed")):
        action = "error"
        reason = (err_str or raw_stop_reason)[:120]
    else:
        reason = raw_stop_reason or "completed"

STUDIO_BUNDLE_ID = "io.github.yaleyoou.wechat-agent-studio"

def extract_outer_app(exe_path):
    if not exe_path:
        return ""
    m = re.match(r"^(/[^\\r\\n]*?\\.app)/Contents/", exe_path.strip())
    return m.group(1) if m else ""

def read_app_bundle_info(app_path):
    if not app_path:
        return "", False
    plist_path = os.path.join(app_path, "Contents", "Info.plist")
    try:
        with open(plist_path, "rb") as fh:
            info = plistlib.load(fh)
        bid = str(info.get("CFBundleIdentifier") or "").strip()
        is_bg = bool(info.get("LSBackgroundOnly") or info.get("LSUIElement"))
        return bid, is_bg
    except Exception:
        return "", False

def inspect_ancestors():
    pid = os.getppid()
    shell_names = {"sh", "bash", "zsh", "fish", "dash", "python", "python3", "env", "cli-monitor-hook.sh"}
    found_pid = pid
    found_tty = ""
    best_cli_pid = 0
    cli_pid_locked = False
    found_app_bundle_id = ""
    found_app_path = ""
    found_app_is_bg = True
    for _ in range(16):
        if pid <= 1:
            break
        try:
            out = subprocess.check_output(
                ["/bin/ps", "-ww", "-o", "ppid=,tty=,comm=", "-p", str(pid)],
                stderr=subprocess.DEVNULL,
                text=True,
                timeout=0.4,
            ).strip()
        except Exception:
            break
        if not out:
            break
        parts = out.split(None, 2)
        if len(parts) < 3:
            break
        try:
            ppid = int(parts[0])
        except Exception:
            ppid = 0
        tty_raw = parts[1].strip()
        exe_path = parts[2].strip()
        comm = os.path.basename(exe_path).lower()
        if tty_raw and tty_raw not in ("??", "?") and not found_tty:
            found_tty = tty_raw if tty_raw.startswith("/dev/") else f"/dev/{tty_raw}"
        if not cli_pid_locked and comm not in shell_names:
            best_cli_pid = pid
            if any(tok in comm for tok in ("agy", "antigravity", "codex", "claude", "node")):
                cli_pid_locked = True
        outer_app = extract_outer_app(exe_path)
        if outer_app and not outer_app.startswith("/System/Library/"):
            bid, is_bg = read_app_bundle_info(outer_app)
            if bid and bid.lower() != STUDIO_BUNDLE_ID:
                if (not found_app_bundle_id) or (found_app_is_bg and not is_bg):
                    found_app_bundle_id = bid
                    found_app_path = outer_app
                    found_app_is_bg = is_bg
        found_pid = pid
        if ppid <= 1 or ppid == pid:
            break
        pid = ppid
    return (best_cli_pid or found_pid), found_tty, found_app_bundle_id, found_app_path

cli_pid, tty_path, ancestor_app_bundle_id, ancestor_app_path = inspect_ancestors()

cmux_surface = (os.environ.get("CMUX_SURFACE_ID") or os.environ.get("CMUX_PANEL_ID") or "").strip()
cmux_workspace = (os.environ.get("CMUX_WORKSPACE_ID") or os.environ.get("CMUX_TAB_ID") or "").strip()
cmux_socket = (os.environ.get("CMUX_SOCKET_PATH") or "").strip()
cmux_cli = (os.environ.get("CMUX_BUNDLED_CLI_PATH") or "").strip()
term_program = (os.environ.get("TERM_PROGRAM") or "").strip()

app_bundle_id = ""
app_path = ""

def resolve_codex_desktop_bundle():
    for cand in ("/Applications/Codex.app", "/Applications/ChatGPT.app"):
        bid, _ = read_app_bundle_info(cand)
        if bid.lower() == "com.openai.codex":
            return bid, cand
    return "com.openai.codex", ""

# 1) Highest specificity: explicit cmux surface
if cmux_surface:
    app_bundle_id = "com.cmuxterm.app"
    if os.path.isdir("/Applications/cmux.app"):
        app_path = "/Applications/cmux.app"

# 2) Explicit Codex Desktop App runtime / originator signals
if not app_bundle_id:
    codex_rt_app = extract_outer_app(os.environ.get("CODEX_APP_RUNTIME_CLI_PATH") or "")
    if codex_rt_app:
        bid, _ = read_app_bundle_info(codex_rt_app)
        if bid and bid.lower() != STUDIO_BUNDLE_ID:
            app_bundle_id = bid
            app_path = codex_rt_app
            if bid.lower() == "com.openai.codex":
                tty_path = ""

if not app_bundle_id and cli == "codex":
    originator = (os.environ.get("CODEX_INTERNAL_ORIGINATOR_OVERRIDE") or "").strip().lower()
    if bool(os.environ.get("CODEX_APP_TOOLS_PIPE_PATH")) or originator in ("codex", "codex desktop", "codex_desktop"):
        app_bundle_id, app_path = resolve_codex_desktop_bundle()
        tty_path = ""

# 3) Explicit Orca workspace signals
if not app_bundle_id and (
    os.environ.get("ORCA_WORKSPACE_ID")
    or os.environ.get("ORCA_WORKTREE_ID")
    or os.environ.get("ORCA_SESSION_ID")
):
    app_bundle_id = "com.stablyai.orca"
    if os.path.isdir("/Applications/Orca.app"):
        app_path = "/Applications/Orca.app"

# 4) Generic enclosing macOS .app from process ancestor chain
if not app_bundle_id and ancestor_app_bundle_id:
    app_bundle_id = ancestor_app_bundle_id
    app_path = ancestor_app_path

# 5) Headless managed codex app-server daemon fallback (no tty, no cmux, no .app ancestor)
if not app_bundle_id and cli == "codex" and not tty_path and not cmux_surface:
    is_app_server = False
    if cli_pid > 1:
        try:
            cli_args = subprocess.check_output(
                ["/bin/ps", "-ww", "-o", "args=", "-p", str(cli_pid)],
                stderr=subprocess.DEVNULL,
                text=True,
                timeout=0.3,
            ).lower()
            if "app-server" in cli_args:
                is_app_server = True
        except Exception:
            pass
    if is_app_server and term_program.lower() not in ("vscode", "cursor"):
        app_bundle_id, app_path = resolve_codex_desktop_bundle()
        if term_program.lower() in ("apple_terminal", "iterm.app"):
            term_program = ""

# 6) macOS LaunchServices __CFBundleIdentifier fallback
if not app_bundle_id:
    cf_bid = (os.environ.get("__CFBundleIdentifier") or "").strip()
    if cf_bid and cf_bid.lower() != STUDIO_BUNDLE_ID:
        app_bundle_id = cf_bid

workspace_paths = payload.get("workspacePaths")
first_ws = workspace_paths[0] if isinstance(workspace_paths, list) and workspace_paths else None
cwd = str(
    payload.get("cwd")
    or first_ws
    or os.environ.get("CMUX_AGENT_LAUNCH_CWD")
    or os.getcwd()
    or ""
).strip()
label = os.path.basename(cwd.rstrip("/")) if cwd else cli.upper()

session_id = str(
    payload.get("conversationId")
    or payload.get("session_id")
    or payload.get("sessionId")
    or payload.get("thread_id")
    or payload.get("threadId")
    or cmux_surface
    or tty_path
    or cli_pid
).strip()

safe_id = re.sub(r"[^a-zA-Z0-9._-]+", "_", session_id)[:80]
safe_key = f"{cli}-{safe_id}.json"
os.makedirs(sessions_dir, mode=0o700, exist_ok=True)
target_path = os.path.join(sessions_dir, safe_key)

if action == "end":
    try:
        if os.path.exists(target_path):
            os.unlink(target_path)
    except Exception:
        pass
    sys.exit(0)

now_ms = int(time.time() * 1000)
prev = {}
try:
    if os.path.exists(target_path):
        with open(target_path, "r", encoding="utf-8") as fh:
            loaded = json.load(fh)
            if isinstance(loaded, dict):
                prev = loaded
except Exception:
    prev = {}

# Guard against delayed PreToolUse / PostToolUse clobbering an already-finished ready/error state
if action in ("post_tool", "pre_tool"):
    if prev.get("state") in ("ready", "error"):
        sys.exit(0)
    state = "running"
elif (
    cli == "agy"
    and action == "ready"
    and hook_event == "turn-completion"
    and payload.get("fullyIdle") is not True
    and payload.get("fully_idle") is not True
    and prev.get("state") == "running"
    and prev.get("reason") == "background_tasks"
    and (now_ms - int(prev.get("updatedAt") or 0)) < 5000
):
    # Stop already marked background_tasks (fullyIdle=false); don't let a paired turn-completion event clobber it!
    sys.exit(0)
else:
    state = action if action in ("running", "ready", "waiting", "error") else "running"

transcript_path = str(
    payload.get("transcriptPath")
    or payload.get("transcript_path")
    or prev.get("transcriptPath")
    or ""
).strip()

record = {
    "id": f"{cli}:{session_id}",
    "cli": cli,
    "sessionId": session_id,
    "state": state,
    "reason": reason or None,
    "hookEvent": hook_event or None,
    "transcriptPath": transcript_path or None,
    "label": label or cli.upper(),
    "cwd": cwd or None,
    "pid": cli_pid if cli_pid > 1 else prev.get("pid"),
    "tty": tty_path or prev.get("tty") or None,
    "termProgram": term_program or prev.get("termProgram") or None,
    "appBundleId": app_bundle_id or prev.get("appBundleId") or None,
    "appPath": app_path or prev.get("appPath") or None,
    "cmuxSurfaceId": cmux_surface or prev.get("cmuxSurfaceId") or None,
    "cmuxWorkspaceId": cmux_workspace or prev.get("cmuxWorkspaceId") or None,
    "cmuxSocketPath": cmux_socket or prev.get("cmuxSocketPath") or None,
    "cmuxCliPath": cmux_cli or prev.get("cmuxCliPath") or None,
    "startedAt": prev.get("startedAt") or now_ms,
    "updatedAt": now_ms,
    "readyAt": now_ms if state in ("ready", "waiting", "error") else None,
}

tmp_path = f"{target_path}.tmp.{os.getpid()}"
with open(tmp_path, "w", encoding="utf-8") as fh:
    json.dump(record, fh, ensure_ascii=False)
os.replace(tmp_path, target_path)
`;
  const escapedPy = pyCode.replace(/'/g, "'\\''");
  return `#!/bin/sh
# Managed by WeChat Agent Studio — Terminal CLI Star Monitor Hook
# Fast-path skip Studio's own internal CLI subprocesses (< 1ms)
if [ "\${WAS_STUDIO_INTERNAL:-}" = "1" ]; then
  cat >/dev/null 2>/dev/null || true
  printf '{}\\n'
  exit 0
fi

CLI="\${1:-unknown}"
ACTION="\${2:-running}"
SESSIONS_DIR='${escapedDir}'

PY_BIN="/usr/bin/python3"
if [ ! -x "$PY_BIN" ]; then
  PY_BIN="$(command -v python3 2>/dev/null || true)"
fi

if [ -z "$PY_BIN" ]; then
  cat >/dev/null 2>/dev/null || true
  printf '{}\\n'
  exit 0
fi

"$PY_BIN" -c '${escapedPy}' "$CLI" "$ACTION" "$SESSIONS_DIR" 2>/dev/null || true

printf '{}\\n'
exit 0
`;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(raw?: string | null): boolean {
  return Boolean(raw && UUID_RE.test(raw.trim()));
}

export function normalizeBundleIdForTermProgram(termProgram?: string | null): string[] {
  const lower = (termProgram || "").trim().toLowerCase();
  if (!lower) return [];
  if (lower.includes("apple_terminal")) return ["com.apple.terminal"];
  if (lower.includes("iterm")) return ["com.googlecode.iterm2"];
  if (lower.includes("ghostty")) return ["com.cmuxterm.app", "com.mitchellh.ghostty"];
  if (lower.includes("warp")) return ["dev.warp.warp-stable", "dev.warp.warp"];
  if (lower.includes("wezterm")) return ["com.github.wez.wezterm"];
  if (lower.includes("vscode")) return ["com.microsoft.vscode", "com.todesktop.230313mzl4w4u92"];
  if (lower.includes("cursor")) return ["com.todesktop.230313mzl4w4u92"];
  if (lower.includes("orca")) return ["com.stablyai.orca"];
  if (lower.includes("zed")) return ["dev.zed.zed"];
  if (lower.includes("windsurf")) return ["com.exafunction.windsurf"];
  if (lower.includes("kitty")) return ["net.kovidgoyal.kitty"];
  return [];
}

export function resolveSessionBundleIds(
  session: Pick<CliMonitorSession, "cli" | "appBundleId" | "termProgram" | "cmuxSurfaceId" | "tty">
): string[] {
  const out: string[] = [];
  const push = (bid?: string | null) => {
    const clean = (bid || "").trim().toLowerCase();
    if (clean && !out.includes(clean)) out.push(clean);
  };
  if (session.cmuxSurfaceId) {
    push("com.cmuxterm.app");
  }
  if (session.appBundleId) {
    push(session.appBundleId);
  }
  for (const b of normalizeBundleIdForTermProgram(session.termProgram)) {
    push(b);
  }
  // Headless desktop app fallback (e.g. Codex Desktop App / managed daemon without tty or cmux)
  if (out.length === 0 && !session.cmuxSurfaceId && !session.tty && !session.termProgram) {
    if (session.cli === "codex") push("com.openai.codex");
    else if (session.cli === "claude") push("com.anthropic.claudefordesktop");
  }
  return out;
}

export function matchesFocusedTerminal(
  session: CliMonitorSession,
  focus: FocusedTerminalContext | null,
  allReadyInSameAppCount = 1
): boolean {
  if (!focus || !focus.bundleId) return false;
  const bundle = focus.bundleId.trim().toLowerCase();

  // 1) cmux exact surface match (highest precision — differentiates individual tabs & split panes!)
  if (session.cmuxSurfaceId) {
    if (bundle !== "com.cmuxterm.app") return false;
    if (!focus.cmuxSurfaceId) return false;
    return focus.cmuxSurfaceId.trim().toLowerCase() === session.cmuxSurfaceId.trim().toLowerCase();
  }

  const expectedBundles = resolveSessionBundleIds(session);

  // 2) Terminal.app / iTerm2 exact tty match
  if (bundle === "com.apple.terminal" || bundle === "com.googlecode.iterm2") {
    if (session.tty && focus.tty) {
      return session.tty.trim().toLowerCase() === focus.tty.trim().toLowerCase();
    }
    if (expectedBundles.includes(bundle) && allReadyInSameAppCount <= 1) {
      return true;
    }
    return false;
  }

  // 3) Desktop GUI apps & other terminals/IDEs (Codex Desktop App, Orca, Cursor, VS Code, Ghostty, Warp, WezTerm, etc.)
  if (!expectedBundles.includes(bundle)) return false;

  const winTitle = (focus.windowTitle || "").trim().toLowerCase();
  const label = (session.label || "").trim().toLowerCase();
  if (winTitle && label && winTitle.includes(label)) {
    return true;
  }
  return allReadyInSameAppCount <= 1;
}

export class CliMonitorManager {
  private readonly baseDir: string;
  private readonly homeDir: string;
  private readonly sessionsDir: string;
  private readonly hooksDir: string;
  private readonly scriptPath: string;
  private readonly monitorCreatedAt: number = Date.now();

  private enabled: boolean;
  private soundEnabled: boolean;
  private soundPreset: CliMonitorSoundPreset;
  private readonly cmuxIdleDebounceMs: number;
  private readonly onSessionsChanged?: (sessions: CliMonitorSession[]) => void;
  private readonly onSessionAlert?: (session: CliMonitorSession) => void;
  private readonly queryFocusImpl: () => Promise<FocusedTerminalContext | null>;
  private readonly queryHidIdleSecondsImpl: () => Promise<number | null>;
  private readonly queryCmuxSnapshotImpl: (workspaceHintIds: string[]) => Promise<CmuxLiveSnapshot | null>;
  private readonly isPidAliveImpl: (pid: number) => boolean;
  private readonly playSoundImpl: (state: CliMonitorState) => void;
  private readonly focusTerminalImpl: (session: CliMonitorSession) => Promise<boolean>;

  private readonly sessions = new Map<string, InternalCliSession>();
  /** Tracks (sessionId -> updatedAt) already dismissed/read by user */
  private readonly acknowledgedUpdatedAt = new Map<string, number>();
  /** Tracks (cli:surfaceIdLower -> timestamp) recently acknowledged to prevent cached cmux snapshots re-spawning dismissed stars */
  private readonly acknowledgedSurfaceCliAt = new Map<string, number>();
  /** Tracks cmux notification IDs already acknowledged/dismissed */
  private readonly acknowledgedNotificationIds = new Set<string>();
  /** Tracks (sessionId -> updatedAt) that already played alert chime */
  private readonly alertedUpdatedAt = new Map<string, number>();
  /** Tracks (cli:surfaceIdLower -> startedAt) observed running via cmux so idle transitions flip yellow->green */
  private readonly observedCmuxRunning = new Map<
    string,
    { cli: CliMonitorTool; surfaceId: string; workspaceId: string; label: string; startedAt: number; lastSeenAt: number }
  >();
  /** Tracks (cli:surfaceIdLower -> timestamp) when cmux sidebar waiting state first began (prevents re-alerting after dismiss) */
  private readonly observedCmuxWaitingSince = new Map<string, number>();
  /** Tracks (cli:surfaceIdLower -> firstIdleAt) for debouncing transient cmux working->idle blips */
  private readonly pendingCmuxIdleSince = new Map<string, number>();
  /** Tracks (cli:surfaceIdLower -> timestamp) when sibling/subagent sessions shared a surface (shields parent from child stop blips) */
  private readonly recentSubagentSurfaceAt = new Map<string, number>();
  /** Caches discovered Codex rollout JSONL file path by sessionId */
  private readonly codexRolloutPathCache = new Map<string, { filePath: string | null; checkedAt: number }>();
  /** Tracks synthetic cmux ready/waiting sessions until focused/dismissed */
  private readonly syntheticCmuxSessions = new Map<string, InternalCliSession>();

  private lastCmuxSnapshot: CmuxLiveSnapshot | null = null;
  private lastCmuxFetchAt = 0;
  private lastCmuxNotifFetchAt = 0;
  private cachedCmuxNotifications: CmuxNotificationSnapshot[] = [];

  private watcher: fs.FSWatcher | null = null;
  private scanDebounceTimer: NodeJS.Timeout | null = null;
  private livenessTimer: NodeJS.Timeout | null = null;
  private focusTimer: NodeJS.Timeout | null = null;
  private focusChecking = false;
  private rescanInFlight = false;
  private rescanQueued = false;
  private lastSoundAt = 0;
  private lastEmittedJson = "";
  private started = false;

  constructor(opts: CliMonitorOptions) {
    this.baseDir = path.resolve(opts.baseDir);
    this.homeDir = path.resolve(opts.homeDir || os.homedir());
    this.sessionsDir = path.join(this.baseDir, "cli-sessions");
    this.hooksDir = path.join(this.baseDir, "hooks");
    this.scriptPath = path.join(this.hooksDir, HOOK_SCRIPT_BASENAME);
    this.enabled = opts.enabled !== false;
    this.soundEnabled = opts.soundEnabled !== false;
    this.soundPreset =
      opts.soundPreset && opts.soundPreset in CLI_MONITOR_SOUND_FILES ? opts.soundPreset : "hero";
    this.cmuxIdleDebounceMs =
      typeof opts.cmuxIdleDebounceMs === "number" && Number.isFinite(opts.cmuxIdleDebounceMs)
        ? Math.max(0, opts.cmuxIdleDebounceMs)
        : CMUX_IDLE_DEBOUNCE_MS;
    this.onSessionsChanged = opts.onSessionsChanged;
    this.onSessionAlert = opts.onSessionAlert;
    this.queryFocusImpl = opts.queryFocusImpl ?? (() => this.queryFocusedTerminalMac());
    this.queryHidIdleSecondsImpl = opts.queryHidIdleSecondsImpl ?? (() => this.queryHidIdleSecondsMac());
    const isRealUserHome = this.homeDir === path.resolve(os.homedir());
    this.queryCmuxSnapshotImpl =
      opts.queryCmuxSnapshotImpl ??
      (isRealUserHome ? (wsIds) => this.queryCmuxSnapshotMac(wsIds) : async () => null);
    this.isPidAliveImpl = opts.isPidAliveImpl ?? isPidAliveDefault;
    this.playSoundImpl = opts.playSoundImpl ?? ((st) => this.playAlertSoundMac(st));
    this.focusTerminalImpl = opts.focusTerminalImpl ?? ((s) => this.focusTerminalMac(s));
  }

  getSessionsDir(): string {
    return this.sessionsDir;
  }

  getScriptPath(): string {
    return this.scriptPath;
  }

  setConfig(cfg: {
    enabled?: boolean;
    soundEnabled?: boolean;
    soundPreset?: CliMonitorSoundPreset;
  }): void {
    const prevEnabled = this.enabled;
    if (typeof cfg.enabled === "boolean") this.enabled = cfg.enabled;
    if (typeof cfg.soundEnabled === "boolean") this.soundEnabled = cfg.soundEnabled;
    if (cfg.soundPreset && cfg.soundPreset in CLI_MONITOR_SOUND_FILES) {
      this.soundPreset = cfg.soundPreset;
    }

    if (prevEnabled !== this.enabled) {
      if (!this.enabled) {
        this.stopFocusLoop();
        this.emitSnapshot(true);
      } else {
        void this.rescan();
      }
    }
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    fs.mkdirSync(this.sessionsDir, { recursive: true, mode: 0o700 });

    try {
      this.watcher = fs.watch(this.sessionsDir, () => {
        this.scheduleRescan(40);
      });
      this.watcher.on("error", () => {
        // Fallback polling timer remains active
      });
    } catch {
      this.watcher = null;
    }

    this.livenessTimer = setInterval(() => {
      void this.rescan();
    }, 2000);
    this.livenessTimer.unref?.();

    void this.rescan();
  }

  stop(): void {
    this.started = false;
    if (this.watcher) {
      try {
        this.watcher.close();
      } catch {
        // ignore
      }
      this.watcher = null;
    }
    if (this.scanDebounceTimer) {
      clearTimeout(this.scanDebounceTimer);
      this.scanDebounceTimer = null;
    }
    if (this.livenessTimer) {
      clearInterval(this.livenessTimer);
      this.livenessTimer = null;
    }
    this.stopFocusLoop();
  }

  getSessions(): CliMonitorSession[] {
    if (!this.enabled) return [];
    return Array.from(this.sessions.values())
      .map(
        ({
          filePath: _fp,
          transcriptPath: _tp,
          hookEvent: _he,
          focusedAtReady: _fr,
          source: _src,
          cmuxNotificationId: _nid,
          ...pub
        }) => pub
      )
      .sort((a, b) => {
        // Error red stars first, then waiting/ready green stars, then running yellow stars
        const rank = (s: CliMonitorState) =>
          s === "error" ? 0 : s === "waiting" ? 1 : s === "ready" ? 2 : 3;
        const dr = rank(a.state) - rank(b.state);
        if (dr !== 0) return dr;
        return a.startedAt - b.startedAt;
      });
  }

  private scheduleRescan(delayMs = 50): void {
    if (this.scanDebounceTimer) clearTimeout(this.scanDebounceTimer);
    this.scanDebounceTimer = setTimeout(() => {
      this.scanDebounceTimer = null;
      void this.rescan();
    }, delayMs);
    this.scanDebounceTimer.unref?.();
  }

  private emitSnapshot(force = false): void {
    const list = this.getSessions();
    const encoded = JSON.stringify(
      list.map((s) => ({
        id: s.id,
        cli: s.cli,
        state: s.state,
        label: s.label,
        reason: s.reason || null,
        appBundleId: s.appBundleId || null,
        updatedAt: s.updatedAt,
      }))
    );
    if (!force && encoded === this.lastEmittedJson) return;
    this.lastEmittedJson = encoded;
    this.onSessionsChanged?.(list);
  }

  async rescan(): Promise<CliMonitorSession[]> {
    if (this.rescanInFlight) {
      this.rescanQueued = true;
      return this.getSessions();
    }
    this.rescanInFlight = true;
    try {
      do {
        this.rescanQueued = false;
        await this.rescanOnce();
      } while (this.rescanQueued);
      return this.getSessions();
    } finally {
      this.rescanInFlight = false;
    }
  }

  private persistHookStateUpdate(session: InternalCliSession, nextState: CliMonitorState, reason: string | null, now: number): void {
    if (!session.filePath || !fs.existsSync(session.filePath)) return;
    try {
      const existing = readJsonRecord(session.filePath);
      const nextRec = {
        ...existing,
        state: nextState,
        reason,
        cmuxWorkspaceId: session.cmuxWorkspaceId || existing.cmuxWorkspaceId || null,
        label: session.label || existing.label,
        updatedAt: now,
        readyAt: isCliAlertState(nextState) ? now : null,
      };
      writeFileAtomic(session.filePath, JSON.stringify(nextRec), 0o600);
    } catch {
      // best effort
    }
  }

  private readHeadSafe(filePath: string, maxBytes = 65536): string {
    try {
      const st = fs.statSync(filePath);
      if (st.size <= 0) return "";
      const len = Math.min(st.size, maxBytes);
      const fd = fs.openSync(filePath, "r");
      try {
        const buf = Buffer.alloc(len);
        fs.readSync(fd, buf, 0, len, 0);
        return buf.toString("utf8");
      } finally {
        fs.closeSync(fd);
      }
    } catch {
      return "";
    }
  }

  private resolveCodexRolloutBySessionId(sessionId: string | null | undefined, now: number): string | null {
    const cleanId = (sessionId || "").trim();
    if (!cleanId) return null;
    const cached = this.codexRolloutPathCache.get(cleanId);
    if (cached && cached.filePath && fs.existsSync(cached.filePath)) {
      return cached.filePath;
    }
    const sessionsRoot = path.join(this.homeDir, ".codex", "sessions");
    if (!fs.existsSync(sessionsRoot)) {
      this.codexRolloutPathCache.set(cleanId, { filePath: null, checkedAt: now });
      return null;
    }
    let found: string | null = null;
    const needle = `${cleanId}.jsonl`;
    const walk = (dir: string, depth: number) => {
      if (found || depth > 4) return;
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      entries.sort((a, b) => b.name.localeCompare(a.name));
      for (const ent of entries) {
        if (found) return;
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) {
          walk(full, depth + 1);
        } else if (ent.isFile() && ent.name.endsWith(needle)) {
          found = full;
          return;
        }
      }
    };
    walk(sessionsRoot, 0);
    this.codexRolloutPathCache.set(cleanId, { filePath: found, checkedAt: now });
    return found;
  }

  private isCodexAutoReview(filePath: string | null): boolean {
    if (filePath && fs.existsSync(filePath)) {
      const tailVal = parseCodexApprovalsReviewer(this.readTailSafe(filePath, 65536));
      if (tailVal) return tailVal === "auto_review";
      const headVal = parseCodexApprovalsReviewer(this.readHeadSafe(filePath, 65536));
      if (headVal) return headVal === "auto_review";
    }
    const cfgPath = path.join(this.homeDir, ".codex", "config.toml");
    if (fs.existsSync(cfgPath)) {
      try {
        const cfgVal = parseCodexConfigTopLevelReviewer(fs.readFileSync(cfgPath, "utf8"));
        if (cfgVal) return cfgVal === "auto_review";
      } catch {
        // ignore
      }
    }
    return false;
  }

  private resolveTranscriptFile(session: InternalCliSession, now: number): string | null {
    if (session.transcriptPath && fs.existsSync(session.transcriptPath)) {
      return session.transcriptPath;
    }
    if (session.cli === "agy") {
      const cand = path.join(
        this.homeDir,
        ".gemini",
        "antigravity-cli",
        "brain",
        session.sessionId,
        ".system_generated",
        "logs",
        "transcript.jsonl"
      );
      return fs.existsSync(cand) ? cand : null;
    }
    if (session.cli === "codex" && session.sessionId) {
      return this.resolveCodexRolloutBySessionId(session.sessionId, now);
    }
    return null;
  }

  private readTailSafe(filePath: string, maxBytes = 24576): string {
    try {
      const st = fs.statSync(filePath);
      if (st.size <= 0) return "";
      const start = Math.max(0, st.size - maxBytes);
      const len = st.size - start;
      const fd = fs.openSync(filePath, "r");
      try {
        const buf = Buffer.alloc(len);
        fs.readSync(fd, buf, 0, len, start);
        return buf.toString("utf8");
      } finally {
        fs.closeSync(fd);
      }
    } catch {
      return "";
    }
  }

  /**
   * Inspect transcript/rollout tail for running hook sessions to catch Esc interrupts & quota/API errors
   * that terminate a CLI turn without invoking its Stop hook.
   */
  private inspectRunningSessionTranscript(
    session: InternalCliSession,
    now: number
  ): TranscriptTailOutcome {
    if (session.state !== "running") return null;
    if (session.reason === "background_tasks") return null;
    const filePath = this.resolveTranscriptFile(session, now);
    if (!filePath) return null;
    const tail = this.readTailSafe(filePath, 24576);
    if (!tail) return null;
    return inspectCliTranscriptTail(session.cli, tail, session.updatedAt - 3000);
  }

  private async rescanOnce(): Promise<void> {
    fs.mkdirSync(this.sessionsDir, { recursive: true, mode: 0o700 });
    let files: string[] = [];
    try {
      files = fs.readdirSync(this.sessionsDir).filter((f) => f.endsWith(".json"));
    } catch {
      files = [];
    }

    const now = Date.now();
    const rawHookSessions: InternalCliSession[] = [];
    const workspaceHintSet = new Set<string>();

    for (const file of files) {
      const fullPath = path.join(this.sessionsDir, file);
      let raw: Record<string, unknown>;
      try {
        const parsed = JSON.parse(fs.readFileSync(fullPath, "utf8")) as unknown;
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) continue;
        raw = parsed as Record<string, unknown>;
      } catch {
        continue;
      }

      const cli = raw.cli === "agy" || raw.cli === "codex" || raw.cli === "claude" ? raw.cli : null;
      const id = typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : null;
      const sessionId =
        typeof raw.sessionId === "string" && raw.sessionId.trim() ? raw.sessionId.trim() : null;
      const state: CliMonitorState =
        raw.state === "ready" ||
        raw.state === "waiting" ||
        raw.state === "error" ||
        raw.state === "running"
          ? raw.state
          : "running";
      if (!cli || !id || !sessionId) continue;

      const pid = typeof raw.pid === "number" && Number.isInteger(raw.pid) && raw.pid > 1 ? raw.pid : null;
      const updatedAt = typeof raw.updatedAt === "number" && Number.isFinite(raw.updatedAt) ? raw.updatedAt : now;
      const startedAt = typeof raw.startedAt === "number" && Number.isFinite(raw.startedAt) ? raw.startedAt : updatedAt;

      // Auto-clean dead terminal CLI processes (Ctrl+C / window closed)
      if (pid && !this.isPidAliveImpl(pid)) {
        try {
          fs.unlinkSync(fullPath);
        } catch {
          // ignore
        }
        continue;
      }

      // Safety expiry for orphan records without a valid PID
      if (!pid && now - updatedAt > 60 * 60 * 1000) {
        try {
          fs.unlinkSync(fullPath);
        } catch {
          // ignore
        }
        continue;
      }

      // Skip already-acknowledged alert stars until a newer event arrives
      const ackAt = this.acknowledgedUpdatedAt.get(id) || 0;
      if (isCliAlertState(state) && updatedAt <= ackAt) {
        continue;
      }

      // If transitioning back to running with newer timestamp, clear old acknowledgment
      if (state === "running" && updatedAt > ackAt) {
        this.acknowledgedUpdatedAt.delete(id);
      }

      const cmuxWsId = typeof raw.cmuxWorkspaceId === "string" ? raw.cmuxWorkspaceId : null;
      if (cmuxWsId) workspaceHintSet.add(cmuxWsId);

      const prev = this.sessions.get(id);
      const hookSession: InternalCliSession = {
        id,
        cli,
        sessionId,
        state,
        reason: typeof raw.reason === "string" ? raw.reason : null,
        label:
          typeof raw.label === "string" && raw.label.trim()
            ? raw.label.trim()
            : typeof raw.cwd === "string" && raw.cwd.trim()
              ? path.basename(raw.cwd.trim())
              : cli.toUpperCase(),
        cwd: typeof raw.cwd === "string" ? raw.cwd : null,
        pid,
        tty: typeof raw.tty === "string" ? raw.tty : null,
        termProgram: typeof raw.termProgram === "string" ? raw.termProgram : null,
        appBundleId: typeof raw.appBundleId === "string" ? raw.appBundleId : null,
        appPath: typeof raw.appPath === "string" ? raw.appPath : null,
        cmuxSurfaceId: typeof raw.cmuxSurfaceId === "string" ? raw.cmuxSurfaceId : null,
        cmuxWorkspaceId: cmuxWsId,
        cmuxWindowId: typeof raw.cmuxWindowId === "string" ? raw.cmuxWindowId : null,
        cmuxSocketPath: typeof raw.cmuxSocketPath === "string" ? raw.cmuxSocketPath : null,
        cmuxCliPath: typeof raw.cmuxCliPath === "string" ? raw.cmuxCliPath : null,
        startedAt: prev?.startedAt ?? startedAt,
        updatedAt,
        readyAt:
          isCliAlertState(state)
            ? prev && isCliAlertState(prev.state) && prev.updatedAt === updatedAt
              ? prev.readyAt ?? now
              : now
            : null,
        filePath: fullPath,
        transcriptPath: typeof raw.transcriptPath === "string" ? raw.transcriptPath : null,
        hookEvent: typeof raw.hookEvent === "string" ? raw.hookEvent : null,
        focusedAtReady:
          prev && isCliAlertState(prev.state) && prev.updatedAt === updatedAt
            ? prev.focusedAtReady
            : undefined,
        source: "hook",
      };

      // Inspect transcript/rollout tail for running & waiting sessions:
      // 1) Catch Esc interrupts & quota/API errors that bypass Stop hooks.
      // 2) Recover Codex sessions falsely stuck in waiting (Guardian auto_review OR post-approval execution without PostToolUse).
      if (hookSession.state === "running") {
        const tailOutcome = this.inspectRunningSessionTranscript(hookSession, now);
        if (tailOutcome?.outcome === "canceled") {
          try {
            if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
          } catch {
            // ignore
          }
          continue;
        } else if (tailOutcome?.outcome === "error") {
          hookSession.state = "error";
          hookSession.reason = tailOutcome.reason;
          hookSession.updatedAt = Math.max(hookSession.updatedAt, tailOutcome.tsMs);
          hookSession.readyAt = now;
          if (hookSession.updatedAt <= ackAt) continue;
          this.persistHookStateUpdate(hookSession, "error", tailOutcome.reason, hookSession.updatedAt);
        } else if (tailOutcome?.outcome === "ready") {
          hookSession.state = "ready";
          hookSession.reason = tailOutcome.reason;
          hookSession.updatedAt = Math.max(hookSession.updatedAt, tailOutcome.tsMs);
          hookSession.readyAt = now;
          if (hookSession.updatedAt <= ackAt) continue;
          this.persistHookStateUpdate(hookSession, "ready", tailOutcome.reason, hookSession.updatedAt);
        }
      } else if (hookSession.state === "waiting" && hookSession.cli === "codex") {
        const rolloutFile = this.resolveTranscriptFile(hookSession, now);
        const tailText = rolloutFile ? this.readTailSafe(rolloutFile, 24576) : "";
        const tailOutcome = tailText
          ? inspectCliTranscriptTail("codex", tailText, hookSession.updatedAt - 3000)
          : null;
        if (tailOutcome?.outcome === "canceled") {
          try {
            if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
          } catch {
            // ignore
          }
          continue;
        } else if (tailOutcome?.outcome === "error") {
          hookSession.state = "error";
          hookSession.reason = tailOutcome.reason;
          hookSession.updatedAt = Math.max(hookSession.updatedAt, tailOutcome.tsMs);
          hookSession.readyAt = now;
          if (hookSession.updatedAt <= ackAt) continue;
          this.persistHookStateUpdate(hookSession, "error", tailOutcome.reason, hookSession.updatedAt);
        } else if (tailOutcome?.outcome === "ready") {
          hookSession.state = "ready";
          hookSession.reason = tailOutcome.reason;
          hookSession.updatedAt = Math.max(hookSession.updatedAt, tailOutcome.tsMs);
          hookSession.readyAt = now;
          if (hookSession.updatedAt <= ackAt) continue;
          this.persistHookStateUpdate(hookSession, "ready", tailOutcome.reason, hookSession.updatedAt);
        } else {
          const postApprovalTs = tailText
            ? findCodexPostApprovalActivityMs(tailText, hookSession.updatedAt + 800)
            : null;
          const isAutoReviewPerm =
            (hookSession.hookEvent === "PermissionRequest" || hookSession.reason === "permission") &&
            this.isCodexAutoReview(rolloutFile);
          if (postApprovalTs !== null || isAutoReviewPerm) {
            hookSession.state = "running";
            hookSession.reason = isAutoReviewPerm && postApprovalTs === null ? "auto_review" : null;
            hookSession.readyAt = null;
            if (postApprovalTs !== null) {
              hookSession.updatedAt = Math.max(hookSession.updatedAt, postApprovalTs);
            }
            this.acknowledgedUpdatedAt.delete(id);
            this.persistHookStateUpdate(hookSession, "running", hookSession.reason ?? null, hookSession.updatedAt);
          }
        }
      }

      rawHookSessions.push(hookSession);
    }

    // Include previously known active cmux workspaces in sidebar query hints
    for (const s of this.sessions.values()) {
      if (s.cmuxWorkspaceId) workspaceHintSet.add(s.cmuxWorkspaceId);
    }
    for (const obs of this.observedCmuxRunning.values()) {
      if (obs.workspaceId) workspaceHintSet.add(obs.workspaceId);
    }

    // Fetch live cmux snapshot (throttled inside queryCmuxSnapshotMac; immediate in tests)
    const cmuxSnapshot = await this.queryCmuxSnapshotImpl(Array.from(workspaceHintSet)).catch(() => null);
    if (cmuxSnapshot) {
      this.lastCmuxSnapshot = cmuxSnapshot;
    }

    // 1) Collapse multiple hook sessions sharing the same (cli, cmuxSurfaceId) — prevents AGY/Codex subagent ghost stars!
    const collapsedHooks = this.collapseSurfaceSessions(rawHookSessions, now);

    // 2) Reconcile hook sessions with live cmux state (fixes moved tabs, real workspace titles, stuck yellow stars, closed tabs!)
    const mergedMap = new Map<string, InternalCliSession>();
    const coveredCmuxSurfaceCli = new Set<string>();

    for (const s of collapsedHooks) {
      if (cmuxSnapshot && s.cmuxSurfaceId && cmuxSnapshot.surfacesById.size > 0) {
        const surfKey = s.cmuxSurfaceId.trim().toLowerCase();
        const surfInfo = cmuxSnapshot.surfacesById.get(surfKey);
        if (!surfInfo) {
          // Hook-backed sessions are owned by their CLI lifecycle. A cmux tab disappearing
          // cannot complete or delete the session before Stop / Interrupt / SessionEnd arrives.
          if (s.source === "hook") {
            mergedMap.set(s.id, s);
            continue;
          }
          // Tab/pane was closed in cmux -> clean up synthetic fallback session.
          if (s.filePath && fs.existsSync(s.filePath)) {
            try {
              fs.unlinkSync(s.filePath);
            } catch {
              // ignore
            }
          }
          continue;
        }

        // Sync live workspace/window/label (fixes dragged/moved tabs & generic "workagents" labels!)
        s.cmuxWorkspaceId = surfInfo.workspaceId;
        if (surfInfo.windowId) s.cmuxWindowId = surfInfo.windowId;
        if (cmuxSnapshot.socketPath && !s.cmuxSocketPath) s.cmuxSocketPath = cmuxSnapshot.socketPath;
        if (cmuxSnapshot.cliPath && !s.cmuxCliPath) s.cmuxCliPath = cmuxSnapshot.cliPath;
        s.label = formatCmuxSessionLabel({
          surfaceTitle: surfInfo.surfaceTitle,
          workspaceTitle: surfInfo.workspaceTitle,
          cwd: s.cwd,
          fallback: s.label,
          cli: s.cli,
        });

        const wsSidebar = cmuxSnapshot.sidebarByWorkspace.get(surfInfo.workspaceId.toLowerCase())?.[s.cli];
        const surfAgent = (surfInfo.agents || []).find((a) => a.cli === s.cli) || null;
        const surfNotif = cmuxSnapshot.notifications.find(
          (n) =>
            !n.isRead &&
            n.cli === s.cli &&
            n.surfaceId &&
            n.surfaceId.toLowerCase() === surfKey &&
            !this.acknowledgedNotificationIds.has(n.id)
        );
        const obsKey = `${s.cli}:${surfKey}`;

        // Count how many hook/active sessions of this CLI exist in this workspace (avoid cross-tab sidebar bleed)
        const sameCliInWsCount = collapsedHooks.filter((other) => {
          if (other.cli !== s.cli || !other.cmuxSurfaceId) return false;
          const otherInfo = cmuxSnapshot.surfacesById.get(other.cmuxSurfaceId.toLowerCase());
          return otherInfo?.workspaceId.toLowerCase() === surfInfo.workspaceId.toLowerCase();
        }).length;

        // Hook-backed sessions are authoritative. cmux is only a fallback for synthetic
        // pre-existing terminals and must never turn a completed hook session yellow again.
        if (s.source === "hook") {
          mergedMap.set(s.id, s);
          coveredCmuxSurfaceCli.add(obsKey);
          continue;
        }

        if (s.state === "running") {
          const snapshotIsNewerThanHook = cmuxSnapshot.fetchedAt > s.updatedAt + 1500;
          const isCmuxActivelyWorking =
            Boolean(
              surfAgent?.state === "working" &&
                (!surfAgent.lastActivityMs || now - surfAgent.lastActivityMs <= CMUX_FRESH_ACTIVITY_MS)
            ) ||
            Boolean(
              !surfAgent &&
                now - s.updatedAt <= CMUX_FRESH_ACTIVITY_MS &&
                wsSidebar?.running &&
                !wsSidebar?.waiting &&
                !wsSidebar?.completed
            );

          if (isCmuxActivelyWorking && cmuxSnapshot.fetchedAt >= s.updatedAt) {
            this.observedCmuxRunning.set(obsKey, {
              cli: s.cli,
              surfaceId: surfInfo.surfaceId,
              workspaceId: surfInfo.workspaceId,
              label: s.label,
              startedAt: s.startedAt,
              lastSeenAt: cmuxSnapshot.fetchedAt,
            });
          }

          const obs = this.observedCmuxRunning.get(obsKey);
          const observedDuringThisTurn = Boolean(obs && obs.lastSeenAt >= s.updatedAt);
          const subagentShieldUntil = (this.recentSubagentSurfaceAt.get(obsKey) || 0) + 15_000;
          const hasSubagentActivity =
            s.reason === "background_tasks" ||
            now < subagentShieldUntil ||
            Boolean(
              surfAgent?.sessionId &&
                s.sessionId &&
                surfAgent.sessionId.trim().toLowerCase() !== s.sessionId.trim().toLowerCase()
            );
          const cmuxStillShowsRunning = Boolean(wsSidebar?.running && !wsSidebar?.waiting);

          // A hook file can survive after the terminal session disappeared from cmux.
          // Clear that stale yellow state instead of trusting the workspace-level running flag.
          if (
            !hasSubagentActivity &&
            !isCmuxActivelyWorking &&
            !surfNotif &&
            !wsSidebar?.running &&
            !wsSidebar?.waiting &&
            (wsSidebar?.idle || wsSidebar?.completed) &&
            now - s.updatedAt > STALE_RUNNING_RECONCILE_MS
          ) {
            this.observedCmuxRunning.delete(obsKey);
            if (s.filePath && fs.existsSync(s.filePath)) {
              try {
                fs.unlinkSync(s.filePath);
              } catch {
                // ignore
              }
            }
            continue;
          }

          // Case A: Waiting for user decision/approval in cmux (even if old process didn't fire our PermissionRequest hook!)
          if (wsSidebar?.waiting && sameCliInWsCount === 1 && snapshotIsNewerThanHook) {
            s.state = "waiting";
            s.reason = wsSidebar.waitingReason || "needs input";
            s.updatedAt = now;
            s.readyAt = now;
            this.observedCmuxRunning.delete(obsKey);
            this.persistHookStateUpdate(s, "waiting", s.reason, now);
          } else if (
            // Case B: Unread completion notification from cmux strictly newer than our hook running start!
            // Skip when parent is explicitly waiting on background subagents, sidebar still shows running, or a child subagent just stopped.
            !hasSubagentActivity &&
            !cmuxStillShowsRunning &&
            surfNotif &&
            surfNotif.createdAtMs > s.updatedAt
          ) {
            s.state = "ready";
            s.reason = surfNotif.subtitle || "completed";
            s.updatedAt = Math.max(now, surfNotif.createdAtMs);
            s.readyAt = now;
            s.cmuxNotificationId = surfNotif.id;
            this.observedCmuxRunning.delete(obsKey);
            this.persistHookStateUpdate(s, "ready", s.reason, s.updatedAt);
          } else if (
            // Case C: cmux current explicitly shows this exact surface flipped from working -> idle after hook started!
            !hasSubagentActivity &&
            !cmuxStillShowsRunning &&
            surfAgent &&
            surfAgent.state === "idle" &&
            surfAgent.lastActivityMs &&
            surfAgent.lastActivityMs > s.updatedAt + 1000
          ) {
            const finishedRecently = now - surfAgent.lastActivityMs <= 60_000;
            this.observedCmuxRunning.delete(obsKey);
            if (observedDuringThisTurn || finishedRecently) {
              s.state = "ready";
              s.reason = "completed";
              s.updatedAt = Math.max(surfAgent.lastActivityMs, now);
              s.readyAt = now;
              this.persistHookStateUpdate(s, "ready", "completed", s.updatedAt);
            } else {
              // Stale zombie running file from hours ago when surface is already long-idle -> auto-clean!
              if (s.filePath && fs.existsSync(s.filePath)) {
                try {
                  fs.unlinkSync(s.filePath);
                } catch {
                  // ignore
                }
              }
              continue;
            }
          } else if (
            // Case D: Fresh cmux sidebar explicitly shows idle/completed with NO running bolt, AFTER hook started!
            !hasSubagentActivity &&
            wsSidebar &&
            !wsSidebar.running &&
            (wsSidebar.idle || wsSidebar.completed) &&
            sameCliInWsCount === 1 &&
            snapshotIsNewerThanHook
          ) {
            if (observedDuringThisTurn) {
              this.observedCmuxRunning.delete(obsKey);
              s.state = "ready";
              s.reason = "completed";
              s.updatedAt = now;
              s.readyAt = now;
              this.persistHookStateUpdate(s, "ready", "completed", now);
            } else if (now - s.updatedAt > STALE_RUNNING_RECONCILE_MS) {
              if (s.filePath && fs.existsSync(s.filePath)) {
                try {
                  fs.unlinkSync(s.filePath);
                } catch {
                  // ignore
                }
              }
              continue;
            }
          }
        } else if (s.state === "waiting") {
          this.observedCmuxRunning.delete(obsKey);
          // If user already approved inside cmux and fresh sidebar flipped back to running (no bell), flip back to yellow!
          if (
            wsSidebar &&
            wsSidebar.running &&
            !wsSidebar.waiting &&
            sameCliInWsCount === 1 &&
            cmuxSnapshot.fetchedAt > s.updatedAt + 1500
          ) {
            s.state = "running";
            s.reason = null;
            s.readyAt = null;
            s.updatedAt = now;
            this.persistHookStateUpdate(s, "running", null, now);
          }
        } else if (s.state === "ready") {
          // Direct hook already delivered ready; clear running marker so next turn starts cleanly
          this.observedCmuxRunning.delete(obsKey);
        }

        coveredCmuxSurfaceCli.add(obsKey);
      }

      mergedMap.set(s.id, s);
    }

    // 3) Synthesize fresh pre-existing cmux sessions (tabs opened BEFORE hooks were installed!)
    if (cmuxSnapshot && cmuxSnapshot.surfacesById.size > 0) {
      this.reconcileSyntheticCmuxSessions(cmuxSnapshot, coveredCmuxSurfaceCli, mergedMap, now);
    }

    // 4) Detect newly-ready / newly-waiting / newly-error sessions & trigger chime + focus snapshot
    const newlyReady: InternalCliSession[] = [];
    for (const [id, next] of mergedMap.entries()) {
      const prev = this.sessions.get(id);
      if (
        prev &&
        isCliAlertState(prev.state) &&
        isCliAlertState(next.state) &&
        prev.updatedAt === next.updatedAt
      ) {
        next.readyAt = prev.readyAt ?? next.readyAt ?? now;
        next.focusedAtReady = prev.focusedAtReady;
      }

      const prevAlertedAt = this.alertedUpdatedAt.get(id) || 0;
      const alertWindowMs = next.state === "error" ? 120_000 : 30_000;
      if (
        isCliAlertState(next.state) &&
        next.updatedAt > prevAlertedAt &&
        now - next.updatedAt <= alertWindowMs
      ) {
        this.alertedUpdatedAt.set(id, next.updatedAt);
        newlyReady.push(next);
      }
    }

    this.sessions.clear();
    for (const [id, s] of mergedMap.entries()) {
      this.sessions.set(id, s);
    }

    if (newlyReady.length > 0 && this.enabled) {
      const currentFocus = await this.queryFocusImpl().catch(() => null);
      for (const s of newlyReady) {
        const sameAppCount = this.countGreenInSameApp(s);
        s.focusedAtReady = matchesFocusedTerminal(s, currentFocus, sameAppCount);
        this.onSessionAlert?.(s);
        if (this.soundEnabled) {
          this.triggerAlertSound(s.state);
        }
      }
    }

    this.syncFocusLoopState();
    this.emitSnapshot();
  }

  /**
   * Collapse multiple hook records on the same terminal surface into a single star.
   * Prevents AGY / Codex subagents (which inherit the parent's CMUX_SURFACE_ID) from creating
   * duplicate stars or prematurely turning the parent's star green while the parent is still running.
   */
  private collapseSurfaceSessions(
    list: InternalCliSession[],
    now: number
  ): InternalCliSession[] {
    const groups = new Map<string, InternalCliSession[]>();
    const standalone: InternalCliSession[] = [];

    for (const s of list) {
      const surfaceKey = s.cmuxSurfaceId
        ? `${s.cli}:surf:${s.cmuxSurfaceId.toLowerCase()}`
        : s.tty
          ? `${s.cli}:tty:${s.tty.toLowerCase()}`
          : s.cli === "agy" && s.pid
            ? `${s.cli}:pid:${s.pid}`
            : null;
      if (!surfaceKey) {
        standalone.push(s);
        continue;
      }
      const arr = groups.get(surfaceKey) || [];
      arr.push(s);
      groups.set(surfaceKey, arr);
    }

    const result: InternalCliSession[] = [...standalone];
    for (const arr of groups.values()) {
      if (arr.length === 1) {
        result.push(arr[0]);
        continue;
      }
      // Multiple sessions share this exact terminal surface / TTY / PID (parent + subagents!)
      for (const item of arr) {
        if (item.cmuxSurfaceId) {
          this.recentSubagentSurfaceAt.set(
            `${item.cli}:${item.cmuxSurfaceId.trim().toLowerCase()}`,
            now
          );
        }
      }
      // Sort earliest startedAt first so parent session precedes child subagents
      arr.sort((a, b) => a.startedAt - b.startedAt);
      const activeParentRunning =
        arr.find(
          (s) =>
            s.state === "running" &&
            s.reason === "background_tasks" &&
            now - s.updatedAt <= CMUX_FRESH_ACTIVITY_MS
        ) ||
        arr.find(
          (s) => s.state === "running" && now - s.updatedAt <= CMUX_FRESH_ACTIVITY_MS
        );
      if (activeParentRunning) {
        // Keep parent running star; clean up any completed sibling/subagent files on the same surface
        for (const other of arr) {
          if (other.id !== activeParentRunning.id && other.state === "ready") {
            if (other.filePath && fs.existsSync(other.filePath)) {
              try {
                fs.unlinkSync(other.filePath);
              } catch {
                // ignore
              }
            }
          }
        }
        result.push(activeParentRunning);
        continue;
      }
      // Otherwise pick the most recently updated session on this surface
      arr.sort((a, b) => b.updatedAt - a.updatedAt);
      result.push(arr[0]);
    }
    return result;
  }

  /**
   * Track pre-existing cmux terminals (opened before Studio installed hooks) ONLY when they have
   * fresh activity or fresh unread notifications — never turning 2-week-old idle tabs into stars.
   */
  private reconcileSyntheticCmuxSessions(
    snapshot: CmuxLiveSnapshot,
    coveredSurfaceCli: Set<string>,
    mergedMap: Map<string, InternalCliSession>,
    now: number
  ): void {
    // 1) Check fresh working agents from `cmux current`
    const freshWorkingKeys = new Set<string>();
    for (const surf of snapshot.surfacesById.values()) {
      const surfKey = surf.surfaceId.toLowerCase();
      const wsSidebar = snapshot.sidebarByWorkspace.get(surf.workspaceId.toLowerCase());
      for (const ag of surf.agents || []) {
        const key = `${ag.cli}:${surfKey}`;
        if (coveredSurfaceCli.has(key)) continue;

        const isFresh = Boolean(ag.lastActivityMs && now - ag.lastActivityMs <= CMUX_FRESH_ACTIVITY_MS);
        const ackSurfAt = this.acknowledgedSurfaceCliAt.get(key) || 0;
        if (ackSurfAt > 0 && (!ag.lastActivityMs || ag.lastActivityMs <= ackSurfAt) && snapshot.fetchedAt <= ackSurfAt + 1500) {
          continue;
        }
        const label = formatCmuxSessionLabel({
          surfaceTitle: surf.surfaceTitle,
          workspaceTitle: surf.workspaceTitle,
          cli: ag.cli,
        });
        const synthId = `cmux:${ag.cli}:${surf.surfaceId}`;
        const cliSidebar = wsSidebar?.[ag.cli];

        if (ag.state === "working" && isFresh) {
          freshWorkingKeys.add(key);
          this.pendingCmuxIdleSince.delete(key);
          const prevObs = this.observedCmuxRunning.get(key);
          const labelStartedAt = prevObs?.startedAt ?? ag.lastActivityMs ?? now;
          let isWaiting = Boolean(cliSidebar?.waiting);
          if (isWaiting && ag.cli === "codex") {
            const rolloutForSynth = this.resolveCodexRolloutBySessionId(ag.sessionId, now);
            if (this.isCodexAutoReview(rolloutForSynth)) {
              isWaiting = false;
            }
          }

          if (isWaiting) {
            if (!this.observedCmuxWaitingSince.has(key)) {
              this.observedCmuxWaitingSince.set(key, Math.max(ag.lastActivityMs ?? now, now));
            }
          } else {
            this.observedCmuxWaitingSince.delete(key);
          }

          this.observedCmuxRunning.set(key, {
            cli: ag.cli,
            surfaceId: surf.surfaceId,
            workspaceId: surf.workspaceId,
            label,
            startedAt: labelStartedAt,
            lastSeenAt: now,
          });
          this.syntheticCmuxSessions.delete(synthId);

          const ackAt = this.acknowledgedUpdatedAt.get(synthId) || 0;
          const state: CliMonitorState = isWaiting ? "waiting" : "running";
          const updatedAt = isWaiting
            ? this.observedCmuxWaitingSince.get(key) ?? ag.lastActivityMs ?? now
            : ag.lastActivityMs ?? now;
          if (state === "waiting" && updatedAt <= ackAt) {
            continue;
          }
          if (state === "running" && updatedAt > ackAt) {
            this.acknowledgedUpdatedAt.delete(synthId);
          }

          mergedMap.set(synthId, {
            id: synthId,
            cli: ag.cli,
            sessionId: ag.sessionId || surf.surfaceId,
            state,
            reason: isWaiting ? cliSidebar?.waitingReason || "needs input" : null,
            label,
            cwd: null,
            pid: null,
            tty: null,
            termProgram: "ghostty",
            cmuxSurfaceId: surf.surfaceId,
            cmuxWorkspaceId: surf.workspaceId,
            cmuxWindowId: surf.windowId || null,
            cmuxSocketPath: snapshot.socketPath || null,
            cmuxCliPath: snapshot.cliPath || null,
            startedAt: prevObs?.startedAt ?? ag.lastActivityMs ?? now,
            updatedAt,
            readyAt: isWaiting ? now : null,
            filePath: null,
            source: "cmux",
          });
        } else if (ag.state === "idle" && this.observedCmuxRunning.has(key)) {
          // Debounce transient cmux working->idle blips (e.g. mid-turn user steering on old processes without hooks)
          const obs = this.observedCmuxRunning.get(key)!;
          let firstIdleAt = this.pendingCmuxIdleSince.get(key);
          if (firstIdleAt === undefined) {
            firstIdleAt = now;
            this.pendingCmuxIdleSince.set(key, firstIdleAt);
          }
          if (this.cmuxIdleDebounceMs > 0 && now - firstIdleAt < this.cmuxIdleDebounceMs) {
            // Hold steady yellow star until idle persists past the confirmation window
            mergedMap.set(synthId, {
              id: synthId,
              cli: ag.cli,
              sessionId: ag.sessionId || surf.surfaceId,
              state: "running",
              reason: null,
              label,
              cwd: null,
              pid: null,
              tty: null,
              termProgram: "ghostty",
              appBundleId: "com.cmuxterm.app",
              cmuxSurfaceId: surf.surfaceId,
              cmuxWorkspaceId: surf.workspaceId,
              cmuxWindowId: surf.windowId || null,
              cmuxSocketPath: snapshot.socketPath || null,
              cmuxCliPath: snapshot.cliPath || null,
              startedAt: obs.startedAt,
              updatedAt: obs.lastSeenAt,
              readyAt: null,
              filePath: null,
              source: "cmux",
            });
            continue;
          }

          this.pendingCmuxIdleSince.delete(key);
          this.observedCmuxRunning.delete(key);
          const doneAt = Math.max(ag.lastActivityMs ?? now, now);
          const ackAt = this.acknowledgedUpdatedAt.get(synthId) || 0;
          if (doneAt > ackAt) {
            const readySession: InternalCliSession = {
              id: synthId,
              cli: ag.cli,
              sessionId: ag.sessionId || surf.surfaceId,
              state: "ready",
              reason: "completed",
              label,
              cwd: null,
              pid: null,
              tty: null,
              termProgram: "ghostty",
              appBundleId: "com.cmuxterm.app",
              cmuxSurfaceId: surf.surfaceId,
              cmuxWorkspaceId: surf.workspaceId,
              cmuxWindowId: surf.windowId || null,
              cmuxSocketPath: snapshot.socketPath || null,
              cmuxCliPath: snapshot.cliPath || null,
              startedAt: obs.startedAt,
              updatedAt: doneAt,
              readyAt: now,
              filePath: null,
              source: "cmux",
            };
            this.syntheticCmuxSessions.set(synthId, readySession);
          }
        }
      }
    }

    // 2) Check fresh unread cmux notifications (catches pre-existing AGY/Codex/Claude completions & approvals!)
    for (const n of snapshot.notifications) {
      if (n.isRead) {
        this.acknowledgedNotificationIds.add(n.id);
        continue;
      }
      if (this.acknowledgedNotificationIds.has(n.id)) continue;
      // Only consider notifications created after Studio started (with 2-min grace)
      if (n.createdAtMs < this.monitorCreatedAt - 120_000) continue;
      if (!n.surfaceId) continue;

      const surfKey = n.surfaceId.toLowerCase();
      const surfInfo = snapshot.surfacesById.get(surfKey);
      if (!surfInfo) continue;

      const key = `${n.cli}:${surfKey}`;
      if (coveredSurfaceCli.has(key) || freshWorkingKeys.has(key)) continue;

      const synthId = `cmux:${n.cli}:${surfInfo.surfaceId}`;
      const ackAt = this.acknowledgedUpdatedAt.get(synthId) || 0;
      if (n.createdAtMs <= ackAt) continue;

      const lowSub = `${n.subtitle || ""} ${n.body || ""}`.toLowerCase();
      const isWaiting =
        lowSub.includes("approve") ||
        lowSub.includes("approval") ||
        lowSub.includes("needs input") ||
        lowSub.includes("permission");
      const label = formatCmuxSessionLabel({
        surfaceTitle: surfInfo.surfaceTitle || n.tabTitle,
        workspaceTitle: surfInfo.workspaceTitle || n.tabTitle,
        cli: n.cli,
      });

      const prevSynth = this.syntheticCmuxSessions.get(synthId);
      if (!prevSynth || n.createdAtMs > prevSynth.updatedAt) {
        this.syntheticCmuxSessions.set(synthId, {
          id: synthId,
          cli: n.cli,
          sessionId: surfInfo.surfaceId,
          state: isWaiting ? "waiting" : "ready",
          reason: n.subtitle || (isWaiting ? "needs input" : "completed"),
          label,
          cwd: null,
          pid: null,
          tty: null,
          termProgram: "ghostty",
          cmuxSurfaceId: surfInfo.surfaceId,
          cmuxWorkspaceId: surfInfo.workspaceId,
          cmuxWindowId: surfInfo.windowId || null,
          cmuxSocketPath: snapshot.socketPath || null,
          cmuxCliPath: snapshot.cliPath || null,
          startedAt: prevSynth?.startedAt ?? n.createdAtMs,
          updatedAt: n.createdAtMs,
          readyAt: now,
          filePath: null,
          source: "cmux",
          cmuxNotificationId: n.id,
        });
      }
    }

    // 3) Emit retained synthetic green stars (clearing any whose cmux surface closed or notification was read)
    for (const [synthId, synth] of Array.from(this.syntheticCmuxSessions.entries())) {
      const surfKey = synth.cmuxSurfaceId?.toLowerCase() || "";
      const key = `${synth.cli}:${surfKey}`;
      if (coveredSurfaceCli.has(key) || !snapshot.surfacesById.has(surfKey)) {
        this.syntheticCmuxSessions.delete(synthId);
        continue;
      }
      if (synth.cmuxNotificationId) {
        const notif = snapshot.notifications.find((n) => n.id === synth.cmuxNotificationId);
        if (notif && notif.isRead) {
          this.acknowledgedNotificationIds.add(notif.id);
          this.acknowledgedUpdatedAt.set(synthId, synth.updatedAt);
          this.syntheticCmuxSessions.delete(synthId);
          continue;
        }
      }
      if (!mergedMap.has(synthId)) {
        mergedMap.set(synthId, synth);
      }
    }

    // Prune stale entries from observedCmuxRunning / observedCmuxWaitingSince if surface closed
    for (const [key, obs] of Array.from(this.observedCmuxRunning.entries())) {
      if (!snapshot.surfacesById.has(obs.surfaceId.toLowerCase())) {
        this.observedCmuxRunning.delete(key);
        this.observedCmuxWaitingSince.delete(key);
        this.pendingCmuxIdleSince.delete(key);
      }
    }
  }

  private countGreenInSameApp(target: CliMonitorSession): number {
    const targetBundles = resolveSessionBundleIds(target);
    let count = 0;
    for (const s of this.sessions.values()) {
      if (!isCliAlertState(s.state)) continue;
      if (target.cmuxSurfaceId && s.cmuxSurfaceId) {
        count++;
        continue;
      }
      const b = resolveSessionBundleIds(s);
      if (targetBundles.some((tb) => b.includes(tb))) {
        count++;
      }
    }
    return Math.max(1, count);
  }

  private hasGreenStars(): boolean {
    if (!this.enabled) return false;
    for (const s of this.sessions.values()) {
      if (isCliAlertState(s.state)) return true;
    }
    return false;
  }

  private syncFocusLoopState(): void {
    if (this.hasGreenStars()) {
      if (!this.focusTimer && this.started) {
        this.focusTimer = setInterval(() => {
          void this.checkFocusedTerminalAndDismiss();
        }, 650);
        this.focusTimer.unref?.();
      }
    } else {
      this.stopFocusLoop();
    }
  }

  private stopFocusLoop(): void {
    if (this.focusTimer) {
      clearInterval(this.focusTimer);
      this.focusTimer = null;
    }
  }

  async checkFocusedTerminalAndDismiss(): Promise<string[]> {
    if (!this.hasGreenStars() || this.focusChecking) return [];
    this.focusChecking = true;
    const dismissed: string[] = [];
    try {
      const focus = await this.queryFocusImpl().catch(() => null);
      if (!focus) return dismissed;

      const greenSessions = Array.from(this.sessions.values()).filter((s) =>
        isCliAlertState(s.state)
      );
      if (greenSessions.length === 0) return dismissed;

      let hidIdleSec: number | null | undefined = undefined;
      const now = Date.now();

      for (const s of greenSessions) {
        const sameAppCount = this.countGreenInSameApp(s);
        const focusedNow = matchesFocusedTerminal(s, focus, sameAppCount);
        if (!focusedNow) {
          if (s.focusedAtReady) {
            s.focusedAtReady = false;
          }
          continue;
        }

        if (!s.focusedAtReady) {
          // User explicitly switched / clicked into this terminal after completion!
          this.acknowledgeSessionInternal(s);
          dismissed.push(s.id);
          continue;
        }

        // Terminal was already focused when AI finished: keep star visible for grace period, then clear on user input
        const elapsedMs = now - (s.readyAt ?? s.updatedAt);
        if (elapsedMs >= ALREADY_FOCUSED_GRACE_MS) {
          if (hidIdleSec === undefined) {
            hidIdleSec = await this.queryHidIdleSecondsImpl().catch(() => null);
          }
          if (hidIdleSec !== null && hidIdleSec < elapsedMs / 1000 - 0.25) {
            this.acknowledgeSessionInternal(s);
            dismissed.push(s.id);
          }
        }
      }

      if (dismissed.length > 0) {
        this.syncFocusLoopState();
        this.emitSnapshot();
      }
      return dismissed;
    } finally {
      this.focusChecking = false;
    }
  }

  private acknowledgeSessionInternal(session: InternalCliSession): void {
    const ackTs = Math.max(Date.now(), session.updatedAt);
    this.acknowledgedUpdatedAt.set(session.id, session.updatedAt);
    if (session.cmuxSurfaceId) {
      const obsKey = `${session.cli}:${session.cmuxSurfaceId.toLowerCase()}`;
      this.observedCmuxRunning.delete(obsKey);
      this.pendingCmuxIdleSince.delete(obsKey);
      this.acknowledgedSurfaceCliAt.set(obsKey, ackTs);
      this.acknowledgedUpdatedAt.set(`cmux:${session.cli}:${session.cmuxSurfaceId}`, ackTs);
      if (session.state === "waiting") {
        this.observedCmuxWaitingSince.set(obsKey, ackTs);
      }
    }
    if (session.cmuxNotificationId) {
      this.acknowledgedNotificationIds.add(session.cmuxNotificationId);
    }
    this.syntheticCmuxSessions.delete(session.id);
    this.sessions.delete(session.id);
    try {
      if (session.filePath && fs.existsSync(session.filePath)) {
        fs.unlinkSync(session.filePath);
      }
    } catch {
      // ignore
    }
  }

  dismissSession(sessionId: string): boolean {
    const s = this.sessions.get(sessionId);
    if (!s) return false;
    this.acknowledgeSessionInternal(s);
    this.syncFocusLoopState();
    this.emitSnapshot();
    return true;
  }

  dismissAllReady(): number {
    let count = 0;
    for (const s of Array.from(this.sessions.values())) {
      if (isCliAlertState(s.state)) {
        this.acknowledgeSessionInternal(s);
        count++;
      }
    }
    if (count > 0) {
      this.syncFocusLoopState();
      this.emitSnapshot();
    }
    return count;
  }

  dismissAllRunning(): number {
    let count = 0;
    for (const s of Array.from(this.sessions.values())) {
      if (s.state === "running") {
        this.acknowledgeSessionInternal(s);
        count++;
      }
    }
    if (count > 0) {
      this.syncFocusLoopState();
      this.emitSnapshot();
    }
    return count;
  }

  async focusAndAcknowledge(sessionId: string): Promise<{ ok: boolean }> {
    const s = this.sessions.get(sessionId);
    if (!s) return { ok: false };
    const snapshot: CliMonitorSession = { ...s };
    if (isCliAlertState(s.state)) {
      this.acknowledgeSessionInternal(s);
      this.syncFocusLoopState();
      this.emitSnapshot();
    }
    const ok = await this.focusTerminalImpl(snapshot).catch(() => false);
    return { ok };
  }

  /** Trigger a short synthetic preview cycle (yellow -> green + chime) for testing in Settings */
  async triggerTestDemo(): Promise<void> {
    fs.mkdirSync(this.sessionsDir, { recursive: true, mode: 0o700 });
    const id = "codex:studio-demo";
    const filePath = path.join(this.sessionsDir, "codex-studio-demo.json");
    const now = Date.now();
    const base = {
      id,
      cli: "codex",
      sessionId: "studio-demo",
      label: "演示终端",
      cwd: this.baseDir,
      pid: process.pid,
      startedAt: now,
      updatedAt: now,
    };
    writeFileAtomic(filePath, JSON.stringify({ ...base, state: "running", reason: null }), 0o600);
    await this.rescan();

    const t1 = setTimeout(() => {
      const doneAt = Date.now();
      try {
        writeFileAtomic(
          filePath,
          JSON.stringify({ ...base, state: "ready", reason: "completed", updatedAt: doneAt, readyAt: doneAt }),
          0o600
        );
      } catch {
        // ignore
      }
      void this.rescan();
    }, 1800);
    t1.unref?.();

    const t2 = setTimeout(() => {
      this.dismissSession(id);
    }, 9500);
    t2.unref?.();
  }

  private triggerAlertSound(state: CliMonitorState): void {
    const now = Date.now();
    if (now - this.lastSoundAt < 600) return;
    this.lastSoundAt = now;
    try {
      this.playSoundImpl(state);
    } catch {
      // ignore sound errors
    }
  }

  previewSound(preset?: CliMonitorSoundPreset, state: "ready" | "waiting" = "ready"): void {
    const targetPreset =
      preset && preset in CLI_MONITOR_SOUND_FILES ? preset : this.soundPreset;
    this.playAlertSoundMac(state, targetPreset);
  }

  private playAlertSoundMac(state: CliMonitorState, overridePreset?: CliMonitorSoundPreset): void {
    if (process.platform !== "darwin") return;
    const soundFile = resolveCliMonitorSoundFile(state, overridePreset ?? this.soundPreset);
    if (!fs.existsSync(soundFile)) return;
    try {
      const child = spawn("/usr/bin/afplay", ["-v", "0.65", soundFile], {
        stdio: "ignore",
        detached: true,
      });
      child.unref();
    } catch {
      // ignore
    }
  }

  private resolveCmuxCli(preferred?: string | null): string | null {
    const candidates = [
      preferred || "",
      "/Applications/cmux.app/Contents/Resources/bin/cmux",
      "/usr/local/bin/cmux",
      "/opt/homebrew/bin/cmux",
    ].filter(Boolean);
    for (const c of candidates) {
      try {
        fs.accessSync(c, fs.constants.X_OK);
        return c;
      } catch {
        // next
      }
    }
    return null;
  }

  private resolveCmuxSocket(preferred?: string | null): string | null {
    const candidates = [
      preferred || "",
      path.join(this.homeDir, ".local", "state", "cmux", "cmux.sock"),
    ].filter(Boolean);
    for (const sock of candidates) {
      try {
        if (fs.existsSync(sock)) return sock;
      } catch {
        // next
      }
    }
    return null;
  }

  private async queryCmuxSnapshotMac(workspaceHintIds: string[]): Promise<CmuxLiveSnapshot | null> {
    if (process.platform !== "darwin") return null;
    const now = Date.now();
    if (this.lastCmuxSnapshot && now - this.lastCmuxFetchAt < 1200) {
      return this.lastCmuxSnapshot;
    }

    const anyCmuxSession = Array.from(this.sessions.values()).find((s) => s.cmuxCliPath || s.cmuxSocketPath);
    const cmuxBin = this.resolveCmuxCli(anyCmuxSession?.cmuxCliPath);
    const socketPath = this.resolveCmuxSocket(anyCmuxSession?.cmuxSocketPath);
    if (!cmuxBin || !socketPath) return null;

    this.lastCmuxFetchAt = now;
    const env = { ...process.env, CMUX_QUIET: "1" };
    const baseArgs = ["--socket", socketPath, "--id-format", "both"];

    const runCmux = async (subArgs: string[], timeout = 1500): Promise<string | null> => {
      try {
        const { stdout } = await execFileAsync(cmuxBin, [...baseArgs, ...subArgs], { timeout, env });
        return stdout;
      } catch {
        return null;
      }
    };

    const shouldFetchNotifs = now - this.lastCmuxNotifFetchAt >= 2400;
    const [treeRaw, currentRaw, notifsRaw] = await Promise.all([
      runCmux(["tree", "--all", "--json"], 1500),
      runCmux(["current", "--json"], 1500),
      shouldFetchNotifs ? runCmux(["list-notifications", "--json"], 1800) : Promise.resolve(null),
    ]);

    if (!treeRaw) return this.lastCmuxSnapshot;

    const surfacesById = new Map<string, CmuxSurfaceSnapshot>();
    const validWorkspaceIds = new Set<string>();
    try {
      const parsedTree = JSON.parse(treeRaw) as {
        windows?: Array<{
          id?: string;
          workspaces?: Array<{
            id?: string;
            title?: string;
            selected?: boolean;
            panes?: Array<{
              surfaces?: Array<{
                id?: string;
                title?: string;
                selected?: boolean;
                focused?: boolean;
              }>;
            }>;
          }>;
        }>;
      };
      for (const win of parsedTree.windows || []) {
        for (const ws of win.workspaces || []) {
          if (!ws.id) continue;
          validWorkspaceIds.add(ws.id);
          for (const pane of ws.panes || []) {
            for (const sf of pane.surfaces || []) {
              if (!sf.id) continue;
              surfacesById.set(sf.id.toLowerCase(), {
                surfaceId: sf.id,
                workspaceId: ws.id,
                windowId: win.id || null,
                workspaceTitle: ws.title || null,
                surfaceTitle: sf.title || null,
                selected: Boolean(sf.selected),
                focused: Boolean(sf.focused),
                agents: [],
              });
            }
          }
        }
      }
    } catch {
      return this.lastCmuxSnapshot;
    }

    const activeWorkspaceIdsForSidebar = new Set<string>();
    for (const wid of workspaceHintIds) {
      if (validWorkspaceIds.has(wid)) activeWorkspaceIdsForSidebar.add(wid);
    }

    if (currentRaw) {
      try {
        const parsedCurrent = JSON.parse(currentRaw) as {
          items?: Array<{
            agents?: Array<{
              kind?: string;
              state?: string;
              session_id?: string;
              last_activity_at?: string;
            }>;
            projections?: Array<{ panel_id?: string; workspace_id?: string }>;
          }>;
        };
        for (const item of parsedCurrent.items || []) {
          const panelId = item.projections?.[0]?.panel_id;
          if (!panelId) continue;
          const surf = surfacesById.get(panelId.toLowerCase());
          if (!surf) continue;

          // Keep latest non-ended record per CLI kind on this surface
          const latestByCli = new Map<CliMonitorTool, CmuxSurfaceAgentSnapshot>();
          for (const ag of item.agents || []) {
            if (!ag || ag.state === "ended") continue;
            const cli = normalizeCmuxCliKind(ag.kind);
            if (!cli) continue;
            const state: "working" | "idle" = ag.state === "working" ? "working" : "idle";
            const parsedMs = ag.last_activity_at ? Date.parse(ag.last_activity_at) : NaN;
            const lastActivityMs = Number.isFinite(parsedMs) ? parsedMs : null;
            const prev = latestByCli.get(cli);
            if (!prev || (lastActivityMs ?? 0) > (prev.lastActivityMs ?? 0)) {
              latestByCli.set(cli, {
                cli,
                state,
                sessionId: ag.session_id || null,
                lastActivityMs,
              });
            }
          }
          surf.agents = Array.from(latestByCli.values());
          for (const ag of surf.agents) {
            if (ag.lastActivityMs && now - ag.lastActivityMs <= CMUX_FRESH_ACTIVITY_MS) {
              activeWorkspaceIdsForSidebar.add(surf.workspaceId);
            }
          }
        }
      } catch {
        // ignore current parse failure
      }
    }

    if (shouldFetchNotifs) {
      this.lastCmuxNotifFetchAt = now;
      if (notifsRaw) {
        try {
          const arr = JSON.parse(notifsRaw) as Array<{
            id?: string;
            title?: string;
            subtitle?: string;
            body?: string;
            surface_id?: string;
            workspace_id?: string;
            tab_title?: string;
            is_read?: boolean;
            created_at?: string;
          }>;
          const nextNotifs: CmuxNotificationSnapshot[] = [];
          for (const n of Array.isArray(arr) ? arr : []) {
            if (!n?.id) continue;
            const cli = normalizeCmuxCliKind(n.title);
            if (!cli) continue;
            const createdMs = n.created_at ? Date.parse(n.created_at) : NaN;
            if (!Number.isFinite(createdMs)) continue;
            nextNotifs.push({
              id: n.id,
              cli,
              surfaceId: n.surface_id || null,
              workspaceId: n.workspace_id || null,
              tabTitle: n.tab_title || null,
              subtitle: n.subtitle || null,
              body: n.body || null,
              isRead: Boolean(n.is_read),
              createdAtMs: createdMs,
            });
          }
          this.cachedCmuxNotifications = nextNotifs;
        } catch {
          // keep previous notifications
        }
      }
    }

    // Fetch sidebar-state ONLY for the handful of workspaces that have active/recent sessions (fast, ~25ms total)
    const sidebarByWorkspace = new Map<string, Partial<Record<CliMonitorTool, CmuxWorkspaceSidebarCliState>>>();
    const targetWsIds = Array.from(activeWorkspaceIdsForSidebar).slice(0, 6);
    if (targetWsIds.length > 0) {
      const sbResults = await Promise.all(
        targetWsIds.map(async (wid) => {
          const text = await runCmux(["sidebar-state", "--workspace", wid], 1200);
          return { wid, text };
        })
      );
      for (const { wid, text } of sbResults) {
        if (!text) continue;
        sidebarByWorkspace.set(wid.toLowerCase(), parseCmuxSidebarStateText(text));
      }
    }

    return {
      fetchedAt: now,
      surfacesById,
      sidebarByWorkspace,
      notifications: this.cachedCmuxNotifications,
      socketPath,
      cliPath: cmuxBin,
    };
  }

  private async queryHidIdleSecondsMac(): Promise<number | null> {
    if (process.platform !== "darwin") return null;
    try {
      const { stdout } = await execFileAsync(
        "/usr/sbin/ioreg",
        ["-c", "IOHIDSystem", "-d", "4"],
        { timeout: 1000 }
      );
      const match = /"HIDIdleTime"\s*=\s*(\d+)/.exec(stdout);
      if (!match) return null;
      const ns = Number(match[1]);
      return Number.isFinite(ns) ? ns / 1e9 : null;
    } catch {
      return null;
    }
  }

  private async queryFocusedTerminalMac(): Promise<FocusedTerminalContext | null> {
    if (process.platform !== "darwin") return null;
    let bundleId = "";
    try {
      const { stdout } = await execFileAsync(
        "/usr/bin/osascript",
        [
          "-e",
          'tell application "System Events" to get bundle identifier of first application process whose frontmost is true',
        ],
        { timeout: 1000 }
      );
      bundleId = stdout.trim();
    } catch {
      return null;
    }
    if (!bundleId) return null;
    const lower = bundleId.toLowerCase();

    if (lower === "com.cmuxterm.app") {
      const anyCmuxSession = Array.from(this.sessions.values()).find((s) => s.cmuxCliPath || s.cmuxSocketPath);
      const cmuxBin = this.resolveCmuxCli(anyCmuxSession?.cmuxCliPath);
      const socketPath = this.resolveCmuxSocket(anyCmuxSession?.cmuxSocketPath);
      if (cmuxBin) {
        try {
          const args = ["--id-format", "both", "identify", "--no-caller"];
          if (socketPath) {
            args.unshift("--socket", socketPath);
          }
          const { stdout } = await execFileAsync(cmuxBin, args, {
            timeout: 1200,
            env: { ...process.env, CMUX_QUIET: "1" },
          });
          const parsed = JSON.parse(stdout) as {
            focused?: { surface_id?: string; workspace_id?: string };
          };
          return {
            bundleId,
            cmuxSurfaceId: parsed?.focused?.surface_id || null,
            cmuxWorkspaceId: parsed?.focused?.workspace_id || null,
          };
        } catch {
          return { bundleId };
        }
      }
      return { bundleId };
    }

    if (lower === "com.apple.terminal") {
      try {
        const { stdout } = await execFileAsync(
          "/usr/bin/osascript",
          ["-e", 'tell application "Terminal" to get tty of selected tab of front window'],
          { timeout: 1000 }
        );
        return { bundleId, tty: stdout.trim() || null };
      } catch {
        return { bundleId };
      }
    }

    if (lower === "com.googlecode.iterm2") {
      try {
        const { stdout } = await execFileAsync(
          "/usr/bin/osascript",
          ["-e", 'tell application "iTerm2" to get tty of current session of current window'],
          { timeout: 1000 }
        );
        return { bundleId, tty: stdout.trim() || null };
      } catch {
        return { bundleId };
      }
    }

    const otherTerminalBundles = new Set([
      "com.mitchellh.ghostty",
      "dev.warp.warp-stable",
      "dev.warp.warp",
      "com.github.wez.wezterm",
      "com.microsoft.vscode",
      "com.todesktop.230313mzl4w4u92",
      "com.stablyai.orca",
      "dev.zed.zed",
      "com.exafunction.windsurf",
      "net.kovidgoyal.kitty",
    ]);
    if (otherTerminalBundles.has(lower)) {
      try {
        const { stdout } = await execFileAsync(
          "/usr/bin/osascript",
          [
            "-e",
            'tell application "System Events" to get name of front window of (first application process whose frontmost is true)',
          ],
          { timeout: 1000 }
        );
        return { bundleId, windowTitle: stdout.trim() || null };
      } catch {
        return { bundleId };
      }
    }

    return { bundleId };
  }

  private async activateMacApp(bundleId?: string | null, appPath?: string | null): Promise<boolean> {
    let activated = false;
    const cleanBundle = (bundleId || "").trim();
    const cleanPath = (appPath || "").trim();

    if (cleanBundle) {
      try {
        await execFileAsync("/usr/bin/open", ["-b", cleanBundle], { timeout: 2500 });
        activated = true;
      } catch {
        // try appPath / AppleScript fallback
      }
    }

    if (!activated && cleanPath && fs.existsSync(cleanPath)) {
      try {
        await execFileAsync("/usr/bin/open", ["-a", cleanPath], { timeout: 2500 });
        activated = true;
      } catch {
        // try AppleScript fallback
      }
    }

    if (cleanBundle) {
      const safeBid = cleanBundle.replace(/["\\]/g, "");
      try {
        await execFileAsync(
          "/usr/bin/osascript",
          ["-e", `tell application id "${safeBid}" to activate`],
          { timeout: 2000 }
        );
        activated = true;
      } catch {
        // best effort
      }
    }
    return activated;
  }

  private async focusTerminalMac(session: CliMonitorSession): Promise<boolean> {
    if (process.platform !== "darwin") return false;

    if (session.cmuxSurfaceId) {
      try {
        await this.activateMacApp("com.cmuxterm.app", session.appPath || "/Applications/cmux.app");
        const cmuxBin = this.resolveCmuxCli(session.cmuxCliPath);
        const socketPath = this.resolveCmuxSocket(session.cmuxSocketPath);
        if (cmuxBin) {
          const env = { ...process.env, CMUX_QUIET: "1" };
          const baseArgs: string[] = [];
          if (socketPath) {
            baseArgs.push("--socket", socketPath);
          }
          // Prefer live window/workspace ID from latest cmux tree (handles tabs moved across workspaces/windows!)
          const liveSurf = this.lastCmuxSnapshot?.surfacesById.get(session.cmuxSurfaceId.toLowerCase());
          const targetWinId = liveSurf?.windowId || session.cmuxWindowId;
          const targetWsId = liveSurf?.workspaceId || session.cmuxWorkspaceId;
          if (targetWinId) {
            await execFileAsync(
              cmuxBin,
              [...baseArgs, "focus-window", "--window", targetWinId],
              { timeout: 2000, env }
            ).catch(() => {});
          }
          if (targetWsId) {
            await execFileAsync(
              cmuxBin,
              [...baseArgs, "select-workspace", "--workspace", targetWsId],
              { timeout: 2000, env }
            ).catch(() => {});
          }
          await execFileAsync(
            cmuxBin,
            [
              ...baseArgs,
              "focus-panel",
              "--panel",
              session.cmuxSurfaceId,
              ...(targetWsId ? ["--workspace", targetWsId] : []),
            ],
            { timeout: 2000, env }
          ).catch(() => {});
        }
        return true;
      } catch {
        return false;
      }
    }

    const bundles = resolveSessionBundleIds(session);
    if (bundles.includes("com.apple.terminal") && session.tty) {
      const safeTty = session.tty.replace(/"/g, "");
      const script = `tell application "Terminal"
  activate
  repeat with w in windows
    repeat with t in tabs of w
      if tty of t is "${safeTty}" then
        set miniaturized of w to false
        set selected of t to true
        set index of w to 1
        return
      end if
    end repeat
  end repeat
end tell`;
      try {
        await execFileAsync("/usr/bin/osascript", ["-e", script], { timeout: 2000 });
        return true;
      } catch {
        return false;
      }
    }

    if (bundles.includes("com.googlecode.iterm2") && session.tty) {
      const safeTty = session.tty.replace(/"/g, "");
      const script = `tell application "iTerm2"
  activate
  repeat with w in windows
    repeat with t in tabs of w
      repeat with s in sessions of t
        if tty of s is "${safeTty}" then
          select w
          select t
          select s
          return
        end if
      end repeat
    end repeat
  end repeat
end tell`;
      try {
        await execFileAsync("/usr/bin/osascript", ["-e", script], { timeout: 2000 });
        return true;
      } catch {
        return false;
      }
    }

    // Codex Desktop App (com.openai.codex): jump straight to exact thread via codex://threads/<uuid> when available!
    if (bundles.includes("com.openai.codex")) {
      if (isValidUuid(session.sessionId)) {
        try {
          await execFileAsync(
            "/usr/bin/open",
            ["-b", "com.openai.codex", `codex://threads/${session.sessionId.trim()}`],
            { timeout: 2500 }
          );
          await execFileAsync(
            "/usr/bin/osascript",
            ["-e", 'tell application id "com.openai.codex" to activate'],
            { timeout: 1500 }
          ).catch(() => {});
          return true;
        } catch {
          // fall through to generic bundle/path activation
        }
      }
      if (await this.activateMacApp("com.openai.codex", session.appPath)) {
        return true;
      }
    }

    // Generic macOS desktop app activation (Orca, Cursor, VS Code, Claude Desktop, Antigravity IDE, Ghostty, Warp, etc.)
    if (session.appBundleId || session.appPath) {
      if (await this.activateMacApp(session.appBundleId, session.appPath)) {
        return true;
      }
    }

    const appNameMap: Record<string, string> = {
      "com.apple.terminal": "Terminal",
      "com.googlecode.iterm2": "iTerm",
      "com.cmuxterm.app": "cmux",
      "com.mitchellh.ghostty": "Ghostty",
      "dev.warp.warp-stable": "Warp",
      "com.github.wez.wezterm": "WezTerm",
      "com.microsoft.vscode": "Visual Studio Code",
      "com.todesktop.230313mzl4w4u92": "Cursor",
      "com.stablyai.orca": "Orca",
      "com.openai.codex": "ChatGPT",
      "com.anthropic.claudefordesktop": "Claude",
      "net.kovidgoyal.kitty": "kitty",
    };
    for (const b of bundles) {
      if (await this.activateMacApp(b, null)) {
        return true;
      }
      const name = appNameMap[b];
      if (!name) continue;
      try {
        await execFileAsync("/usr/bin/open", ["-a", name], { timeout: 2000 });
        return true;
      } catch {
        // try next
      }
    }
    return false;
  }

  // --- Global Hook Management (AGY, Codex, Claude Code) ---

  private getHookConfigPaths(): { agy: string; codex: string; claude: string } {
    return {
      agy: path.join(this.homeDir, ".gemini", "config", "hooks.json"),
      codex: path.join(this.homeDir, ".codex", "hooks.json"),
      claude: path.join(this.homeDir, ".claude", "settings.json"),
    };
  }

  ensureHookScript(): string {
    const content = buildHookScriptContent(this.sessionsDir);
    let needsWrite = true;
    try {
      if (fs.existsSync(this.scriptPath)) {
        const cur = fs.readFileSync(this.scriptPath, "utf8");
        if (cur === content) needsWrite = false;
      }
    } catch {
      needsWrite = true;
    }
    if (needsWrite) {
      writeFileAtomic(this.scriptPath, content, 0o755);
    } else {
      try {
        fs.chmodSync(this.scriptPath, 0o755);
      } catch {
        // ignore
      }
    }
    return this.scriptPath;
  }

  getHookStatus(): CliHookInstallStatus {
    const paths = this.getHookConfigPaths();
    const scriptInstalled = fs.existsSync(this.scriptPath);

    const agyJson = readJsonRecord(paths.agy);
    const agyInstalled =
      scriptInstalled &&
      Boolean(agyJson[AGY_HOOK_KEY]) &&
      JSON.stringify(agyJson[AGY_HOOK_KEY]).includes(HOOK_SCRIPT_BASENAME);

    const codexJson = readJsonRecord(paths.codex);
    const codexHooks =
      codexJson.hooks && typeof codexJson.hooks === "object"
        ? (codexJson.hooks as Record<string, unknown>)
        : {};
    const codexInstalled =
      scriptInstalled &&
      Object.values(codexHooks).some(
        (arr) => Array.isArray(arr) && arr.some((item) => containsStudioHookMarker(item))
      );

    const claudeJson = readJsonRecord(paths.claude);
    const claudeHooks =
      claudeJson.hooks && typeof claudeJson.hooks === "object"
        ? (claudeJson.hooks as Record<string, unknown>)
        : {};
    const claudeInstalled =
      scriptInstalled &&
      Object.values(claudeHooks).some(
        (arr) => Array.isArray(arr) && arr.some((item) => containsStudioHookMarker(item))
      );

    return {
      scriptPath: this.scriptPath,
      scriptInstalled,
      agy: {
        installed: agyInstalled,
        configPath: paths.agy,
        available: fs.existsSync(path.join(this.homeDir, ".gemini")),
      },
      codex: {
        installed: codexInstalled,
        configPath: paths.codex,
        available: fs.existsSync(path.join(this.homeDir, ".codex")),
      },
      claude: {
        installed: claudeInstalled,
        configPath: paths.claude,
        available: fs.existsSync(path.join(this.homeDir, ".claude")),
      },
    };
  }

  installHooks(): CliHookInstallStatus {
    const script = this.ensureHookScript();
    const paths = this.getHookConfigPaths();
    const quoted = quoteForSh(script);

    // 1) AGY CLI (~/.gemini/config/hooks.json) — independent top-level named hook, coexists cleanly with cmux!
    if (fs.existsSync(path.join(this.homeDir, ".gemini"))) {
      backupOnce(paths.agy);
      const agyJson = readJsonRecord(paths.agy);
      agyJson[AGY_HOOK_KEY] = {
        PreInvocation: [{ type: "command", command: `${quoted} agy running`, timeout: 5 }],
        PreToolUse: [
          {
            matcher: "ask_question",
            hooks: [{ type: "command", command: `${quoted} agy waiting`, timeout: 5 }],
          },
        ],
        Notification: [{ type: "command", command: `${quoted} agy waiting`, timeout: 5 }],
        Stop: [{ type: "command", command: `${quoted} agy ready`, timeout: 5 }],
        "turn-completion": [{ type: "command", command: `${quoted} agy ready`, timeout: 5 }],
        SessionEnd: [{ type: "command", command: `${quoted} agy end`, timeout: 5 }],
      };
      writeFileAtomic(paths.agy, JSON.stringify(agyJson, null, 2) + "\n", 0o644);
    }

    // 2) Codex CLI (~/.codex/hooks.json) — synchronous + timeout: 3 (zero Codex warnings, strict ordering!)
    if (fs.existsSync(path.join(this.homeDir, ".codex"))) {
      backupOnce(paths.codex);
      const codexJson = readJsonRecord(paths.codex);
      const hooksObj: Record<string, unknown[]> =
        codexJson.hooks && typeof codexJson.hooks === "object" && !Array.isArray(codexJson.hooks)
          ? { ...(codexJson.hooks as Record<string, unknown[]>) }
          : {};
      const codexSpec: Array<{ event: string; action: string }> = [
        { event: "UserPromptSubmit", action: "running" },
        { event: "PreToolUse", action: "pre_tool" },
        { event: "PostToolUse", action: "post_tool" },
        { event: "PermissionRequest", action: "waiting" },
        { event: "Stop", action: "ready" },
        { event: "Interrupt", action: "end" },
        { event: "SessionEnd", action: "end" },
      ];
      for (const { event, action } of codexSpec) {
        const existing = Array.isArray(hooksObj[event])
          ? hooksObj[event].filter((item) => !containsStudioHookMarker(item))
          : [];
        existing.push({
          hooks: [
            {
              type: "command",
              command: `${quoted} codex ${action}`,
              timeout: 3,
            },
          ],
        });
        hooksObj[event] = existing;
      }
      codexJson.hooks = hooksObj;
      writeFileAtomic(paths.codex, JSON.stringify(codexJson, null, 2) + "\n", 0o644);
    }

    // 3) Claude Code CLI (~/.claude/settings.json) — synchronous + timeout: 3 (strict ordering!)
    if (fs.existsSync(path.join(this.homeDir, ".claude"))) {
      backupOnce(paths.claude);
      const claudeJson = readJsonRecord(paths.claude);
      const hooksObj: Record<string, unknown[]> =
        claudeJson.hooks && typeof claudeJson.hooks === "object" && !Array.isArray(claudeJson.hooks)
          ? { ...(claudeJson.hooks as Record<string, unknown[]>) }
          : {};
      const claudeSpec: Array<{ event: string; action: string; matcher?: string }> = [
        { event: "UserPromptSubmit", action: "running" },
        { event: "PostToolUse", action: "post_tool" },
        { event: "PermissionRequest", action: "waiting" },
        {
          event: "Notification",
          action: "waiting",
          matcher: "permission_prompt|elicitation_dialog|idle_prompt",
        },
        { event: "Stop", action: "ready" },
        // Claude Code emits Interrupt for an explicit Esc/user cancel. Stop can still report
        // normal completion, so the dedicated interrupt hook must clear the yellow star first.
        { event: "Interrupt", action: "end" },
        { event: "SessionEnd", action: "end" },
      ];
      for (const { event, action, matcher } of claudeSpec) {
        const existing = Array.isArray(hooksObj[event])
          ? hooksObj[event].filter((item) => !containsStudioHookMarker(item))
          : [];
        existing.push({
          ...(matcher ? { matcher } : {}),
          hooks: [
            {
              type: "command",
              command: `${quoted} claude ${action}`,
              timeout: 3,
            },
          ],
        });
        hooksObj[event] = existing;
      }
      claudeJson.hooks = hooksObj;
      writeFileAtomic(paths.claude, JSON.stringify(claudeJson, null, 2) + "\n", 0o600);
    }

    return this.getHookStatus();
  }

  uninstallHooks(): CliHookInstallStatus {
    const paths = this.getHookConfigPaths();

    // 1) AGY
    if (fs.existsSync(paths.agy)) {
      const agyJson = readJsonRecord(paths.agy);
      if (AGY_HOOK_KEY in agyJson) {
        delete agyJson[AGY_HOOK_KEY];
        writeFileAtomic(paths.agy, JSON.stringify(agyJson, null, 2) + "\n", 0o644);
      }
    }

    // 2) Codex
    if (fs.existsSync(paths.codex)) {
      const codexJson = readJsonRecord(paths.codex);
      if (codexJson.hooks && typeof codexJson.hooks === "object" && !Array.isArray(codexJson.hooks)) {
        const nextHooks: Record<string, unknown[]> = {};
        for (const [ev, list] of Object.entries(codexJson.hooks as Record<string, unknown>)) {
          if (!Array.isArray(list)) continue;
          const filtered = list.filter((item) => !containsStudioHookMarker(item));
          if (filtered.length > 0) nextHooks[ev] = filtered;
        }
        if (Object.keys(nextHooks).length === 0 && Object.keys(codexJson).length === 1) {
          try {
            fs.unlinkSync(paths.codex);
          } catch {
            // ignore
          }
        } else {
          codexJson.hooks = nextHooks;
          writeFileAtomic(paths.codex, JSON.stringify(codexJson, null, 2) + "\n", 0o644);
        }
      }
    }

    // 3) Claude Code
    if (fs.existsSync(paths.claude)) {
      const claudeJson = readJsonRecord(paths.claude);
      if (claudeJson.hooks && typeof claudeJson.hooks === "object" && !Array.isArray(claudeJson.hooks)) {
        const nextHooks: Record<string, unknown[]> = {};
        for (const [ev, list] of Object.entries(claudeJson.hooks as Record<string, unknown>)) {
          if (!Array.isArray(list)) continue;
          const filtered = list.filter((item) => !containsStudioHookMarker(item));
          if (filtered.length > 0) nextHooks[ev] = filtered;
        }
        if (Object.keys(nextHooks).length === 0) {
          delete claudeJson.hooks;
        } else {
          claudeJson.hooks = nextHooks;
        }
        writeFileAtomic(paths.claude, JSON.stringify(claudeJson, null, 2) + "\n", 0o600);
      }
    }

    return this.getHookStatus();
  }
}
