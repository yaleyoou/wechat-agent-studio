import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { HarnessDetection, HarnessId, ProviderProfile } from "../../shared/types.js";
import type {
  HarnessRunRequest,
  HarnessRunResult,
  HarnessTokenUsage,
  IHarnessRunner,
} from "./interface.js";

export interface LocalCodexConfigInfo {
  configExists: boolean;
  authExists: boolean;
  modelProvider: string;
  providerDisplayName: string;
  model: string;
  reasoningEffort: ProviderProfile["reasoningEffort"];
  baseUrl: string;
  wireApi: "responses" | "chat";
  apiKey: string;
}

function isExecutableFile(filePath: string): boolean {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return false;
    fs.accessSync(filePath, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function buildRichPath(basePath?: string): string {
  const home = os.homedir();
  const preferred = [
    path.join(home, ".local", "bin"),
    "/opt/homebrew/bin",
    "/usr/local/bin",
    "/usr/bin",
    "/bin",
    "/usr/sbin",
    "/sbin",
  ];
  const existing = (basePath ?? "").split(path.delimiter).filter(Boolean);
  const seen = new Set<string>();
  const result: string[] = [];
  for (const dir of [...preferred, ...existing]) {
    if (!seen.has(dir)) {
      seen.add(dir);
      result.push(dir);
    }
  }
  return result.join(path.delimiter);
}

export function resolveCodexBinary(): string | null {
  const home = os.homedir();
  const fixedCandidates = [
    path.join(home, ".local", "bin", "codex"),
    "/opt/homebrew/bin/codex",
    "/usr/local/bin/codex",
  ];
  for (const candidate of fixedCandidates) {
    if (isExecutableFile(candidate)) return candidate;
  }

  const pathDirs = (process.env.PATH ?? "").split(path.delimiter).filter(Boolean);
  const fallbackShims: string[] = [];
  for (const dir of pathDirs) {
    const candidate = path.join(dir, "codex");
    if (!isExecutableFile(candidate)) continue;
    if (dir.includes(".cmuxterm") || dir.includes("cmux-cli-shims")) {
      fallbackShims.push(candidate);
      continue;
    }
    return candidate;
  }
  return fallbackShims[0] ?? null;
}

function stripTomlComment(rawLine: string): string {
  let inSingle = false;
  let inDouble = false;
  let escaped = false;
  for (let i = 0; i < rawLine.length; i += 1) {
    const ch = rawLine[i];
    if (inDouble) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inDouble = false;
      }
      continue;
    }
    if (inSingle) {
      if (ch === "'") {
        inSingle = false;
      }
      continue;
    }
    if (ch === '"') {
      inDouble = true;
    } else if (ch === "'") {
      inSingle = true;
    } else if (ch === "#") {
      return rawLine.slice(0, i);
    }
  }
  return rawLine;
}

function parseTomlSectionSegments(header: string): string[] {
  const segments: string[] = [];
  let current = "";
  let inQuote: '"' | "'" | null = null;
  let escaped = false;

  for (let i = 0; i < header.length; i += 1) {
    const ch = header[i];
    if (inQuote) {
      if (inQuote === '"' && escaped) {
        current += ch;
        escaped = false;
      } else if (inQuote === '"' && ch === "\\") {
        escaped = true;
      } else if (ch === inQuote) {
        inQuote = null;
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      inQuote = ch;
    } else if (ch === ".") {
      const trimmed = current.trim();
      if (trimmed) segments.push(trimmed);
      current = "";
    } else {
      current += ch;
    }
  }
  const tail = current.trim();
  if (tail) segments.push(tail);
  return segments;
}

function parseTomlValue(rawValue: string): unknown {
  const val = rawValue.trim();
  if (!val) return "";
  if (val.startsWith('"') && val.endsWith('"') && val.length >= 2) {
    try {
      return JSON.parse(val);
    } catch {
      return val.slice(1, -1);
    }
  }
  if (val.startsWith("'") && val.endsWith("'") && val.length >= 2) {
    return val.slice(1, -1);
  }
  if (val === "true") return true;
  if (val === "false") return false;
  if (/^-?\d+(\.\d+)?$/.test(val)) return Number(val);
  return val;
}

export function parseSimpleToml(text: string): Record<string, unknown> {
  const root: Record<string, unknown> = {};
  let current: Record<string, unknown> = root;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = stripTomlComment(rawLine).trim();
    if (!line) continue;

    if (line.startsWith("[") && line.endsWith("]") && !line.startsWith("[[")) {
      const sectionBody = line.slice(1, -1).trim();
      const parts = parseTomlSectionSegments(sectionBody);
      current = root;
      for (const part of parts) {
        const existing = current[part];
        if (existing && typeof existing === "object" && !Array.isArray(existing)) {
          current = existing as Record<string, unknown>;
        } else {
          const next: Record<string, unknown> = {};
          current[part] = next;
          current = next;
        }
      }
      continue;
    }

    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) continue;

    let key = line.slice(0, eqIdx).trim();
    if (
      (key.startsWith('"') && key.endsWith('"')) ||
      (key.startsWith("'") && key.endsWith("'"))
    ) {
      key = key.slice(1, -1);
    }
    if (!key) continue;

    const rawValue = line.slice(eqIdx + 1);
    current[key] = parseTomlValue(rawValue);
  }

  return root;
}

function unwrapShellCommand(rawCmd: string): string {
  let cmd = String(rawCmd || "").trim();
  const shellWrap = /^(?:\/(?:usr\/)?bin\/)?(?:zsh|bash|sh)\s+-(?:[a-zA-Z]*c)\s+([\s\S]+)$/.exec(cmd);
  if (shellWrap) {
    let inner = shellWrap[1].trim();
    if (
      (inner.startsWith('"') && inner.endsWith('"')) ||
      (inner.startsWith("'") && inner.endsWith("'"))
    ) {
      inner = inner.slice(1, -1);
    }
    cmd = inner.replace(/\\"/g, '"').replace(/\\'/g, "'");
  }
  return cmd.replace(/\s+/g, " ").trim();
}

function asString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeEffort(value: string): ProviderProfile["reasoningEffort"] {
  const v = value.trim().toLowerCase();
  if (v === "low" || v === "medium" || v === "high" || v === "xhigh") {
    return v;
  }
  return "";
}

export function extractCodexConfigFromToml(
  tomlText: string,
  authObj?: Record<string, unknown> | null
): Omit<LocalCodexConfigInfo, "configExists" | "authExists"> {
  const parsed = parseSimpleToml(tomlText);
  const modelProvider = asString(parsed.model_provider);
  const model = asString(parsed.model);
  const reasoningEffort = normalizeEffort(asString(parsed.model_reasoning_effort));

  let providerTable: Record<string, unknown> = {};
  const providersMap = parsed.model_providers;
  if (providersMap && typeof providersMap === "object" && !Array.isArray(providersMap)) {
    const mapRec = providersMap as Record<string, unknown>;
    const candidate =
      (modelProvider ? mapRec[modelProvider] : undefined) ??
      mapRec.custom ??
      Object.values(mapRec).find((v) => v && typeof v === "object" && !Array.isArray(v));
    if (candidate && typeof candidate === "object" && !Array.isArray(candidate)) {
      providerTable = candidate as Record<string, unknown>;
    }
  }

  const providerDisplayName = asString(providerTable.name) || modelProvider || "custom";
  const baseUrl =
    asString(providerTable.base_url) ||
    asString(providerTable.BASE_URL) ||
    asString(parsed.base_url) ||
    asString(parsed.BASE_URL);

  const rawWireApi = asString(providerTable.wire_api).toLowerCase();
  const wireApi: "responses" | "chat" = rawWireApi === "chat" ? "chat" : "responses";

  let apiKey =
    asString(providerTable.experimental_bearer_token) ||
    asString(providerTable.api_key) ||
    asString(providerTable.API_KEY) ||
    asString(providerTable.OPENAI_API_KEY) ||
    asString(parsed.experimental_bearer_token) ||
    asString(parsed.api_key) ||
    asString(parsed.API_KEY) ||
    asString(parsed.OPENAI_API_KEY);

  if (!apiKey && authObj) {
    apiKey =
      asString(authObj.OPENAI_API_KEY) ||
      asString(authObj.api_key) ||
      asString(authObj.API_KEY);
  }

  return {
    modelProvider,
    providerDisplayName,
    model,
    reasoningEffort,
    baseUrl,
    wireApi,
    apiKey,
  };
}

export function readLocalCodexConfig(): LocalCodexConfigInfo {
  const codexDir = path.join(os.homedir(), ".codex");
  const configPath = path.join(codexDir, "config.toml");
  const authPath = path.join(codexDir, "auth.json");

  const configExists = fs.existsSync(configPath);
  const authExists = fs.existsSync(authPath);

  let tomlText = "";
  if (configExists) {
    try {
      tomlText = fs.readFileSync(configPath, "utf8");
    } catch {
      tomlText = "";
    }
  }

  let authObj: Record<string, unknown> | null = null;
  if (authExists) {
    try {
      const raw = JSON.parse(fs.readFileSync(authPath, "utf8")) as unknown;
      if (raw && typeof raw === "object" && !Array.isArray(raw)) {
        authObj = raw as Record<string, unknown>;
      }
    } catch {
      authObj = null;
    }
  }

  const extracted = extractCodexConfigFromToml(tomlText, authObj);
  return {
    configExists,
    authExists,
    ...extracted,
  };
}

function escapeTomlString(value: string): string {
  return JSON.stringify(value);
}

function redactSecret(text: string, secret?: string): string {
  if (!secret || secret.length < 4) return text;
  return text.split(secret).join("[REDACTED]");
}

interface SubprocessOutput {
  code: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  aborted?: boolean;
}

function spawnCommand(
  binary: string,
  args: string[],
  options: {
    cwd: string;
    env: NodeJS.ProcessEnv;
    stdinText?: string;
    timeoutMs: number;
    signal?: AbortSignal;
    onStdoutLine?: (line: string) => void;
  }
): Promise<SubprocessOutput> {
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      resolve({ code: null, signal: "SIGTERM", stdout: "", stderr: "", timedOut: false, aborted: true });
      return;
    }
    const child = spawn(binary, args, {
      cwd: options.cwd,
      env: options.env,
      stdio: ["pipe", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let aborted = false;
    let settled = false;
    let killTimer: NodeJS.Timeout | undefined;

    const killChild = () => {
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
      }, 2000);
      killTimer.unref?.();
    };

    const onAbort = () => {
      aborted = true;
      killChild();
    };
    options.signal?.addEventListener("abort", onAbort, { once: true });

    const hasTimeout = Number.isFinite(options.timeoutMs) && options.timeoutMs > 0;
    const timer = hasTimeout
      ? setTimeout(() => {
          timedOut = true;
          killChild();
        }, Math.max(1000, options.timeoutMs))
      : null;
    timer?.unref?.();

    const cleanupTimers = () => {
      if (timer) clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);
      options.signal?.removeEventListener("abort", onAbort);
    };

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    let stdoutLineBuf = "";
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
      if (options.onStdoutLine) {
        stdoutLineBuf += chunk;
        const lines = stdoutLineBuf.split(/\r?\n/);
        stdoutLineBuf = lines.pop() ?? "";
        for (const rawLine of lines) {
          const trimmed = rawLine.trim();
          if (trimmed) {
            try {
              options.onStdoutLine(trimmed);
            } catch {
              // Ignore progress listener errors
            }
          }
        }
      }
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });

    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      cleanupTimers();
      reject(err);
    });

    child.on("close", (code, signal) => {
      if (settled) return;
      settled = true;
      cleanupTimers();
      resolve({ code, signal, stdout, stderr, timedOut, aborted });
    });

    if (options.stdinText !== undefined) {
      child.stdin.on("error", () => {
        // Child may exit early before consuming stdin
      });
      child.stdin.end(options.stdinText, "utf8");
    } else {
      child.stdin.end();
    }
  });
}

function parseCodexJsonl(stdout: string): {
  threadId: string | null;
  fallbackReply: string;
  usage?: HarnessTokenUsage;
} {
  let threadId: string | null = null;
  let fallbackReply = "";
  let usage: HarnessTokenUsage | undefined;

  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || !line.startsWith("{")) continue;
    try {
      const obj = JSON.parse(line) as Record<string, unknown>;
      if (obj.type === "thread.started" && typeof obj.thread_id === "string" && obj.thread_id) {
        threadId = obj.thread_id;
      }
      if (
        obj.type === "item.completed" &&
        obj.item &&
        typeof obj.item === "object" &&
        !Array.isArray(obj.item)
      ) {
        const item = obj.item as Record<string, unknown>;
        if (item.type === "agent_message" && typeof item.text === "string" && item.text.trim()) {
          fallbackReply = item.text.trim();
        }
      }
      if (typeof obj.last_agent_message === "string" && obj.last_agent_message.trim()) {
        fallbackReply = obj.last_agent_message.trim();
      }
      const u =
        obj.usage && typeof obj.usage === "object" && !Array.isArray(obj.usage)
          ? (obj.usage as Record<string, unknown>)
          : null;
      if (u) {
        const input = Number(u.input_tokens ?? u.prompt_tokens ?? 0);
        const hasCachedField =
          u.cached_input_tokens !== undefined || u.cache_read_input_tokens !== undefined;
        const cachedRaw = hasCachedField
          ? Number(u.cached_input_tokens ?? u.cache_read_input_tokens)
          : NaN;
        const hasOutputField = u.output_tokens !== undefined || u.completion_tokens !== undefined;
        const outputRaw = hasOutputField ? Number(u.output_tokens ?? u.completion_tokens) : NaN;
        if (Number.isFinite(input) && input > 0) {
          const totalInput = Math.floor(input);
          const cached =
            hasCachedField && Number.isFinite(cachedRaw) && cachedRaw >= 0
              ? Math.floor(cachedRaw)
              : undefined;
          const output =
            hasOutputField && Number.isFinite(outputRaw) && outputRaw >= 0
              ? Math.floor(outputRaw)
              : undefined;
          usage = {
            contextTokens: totalInput,
            ...(cached !== undefined
              ? {
                  cachedTokens: cached,
                  nonCachedInputTokens: Math.max(0, totalInput - cached),
                }
              : {}),
            ...(output !== undefined ? { outputTokens: output } : {}),
            reported: true,
          };
        }
      }
    } catch {
      // Ignore non-JSON lines
    }
  }

  return { threadId, fallbackReply, usage };
}

export class CodexRunner implements IHarnessRunner {
  readonly harness: HarnessId = "codex";
  private readonly isolatedRoot: string;

  constructor(isolatedRoot?: string) {
    this.isolatedRoot =
      isolatedRoot ?? path.join(os.homedir(), ".wechat-agent-studio", "isolated");
  }

  async detect(): Promise<HarnessDetection> {
    const binaryPath = resolveCodexBinary();
    if (!binaryPath) {
      return {
        harness: "codex",
        installed: false,
        binaryPath: null,
        version: null,
        authNote: "未检测到 codex CLI（请确认已安装至 ~/.local/bin/codex 或 PATH）",
      };
    }

    let version: string | null = null;
    try {
      const res = await spawnCommand(binaryPath, ["--version"], {
        cwd: os.homedir(),
        env: { ...process.env, PATH: buildRichPath(process.env.PATH) },
        timeoutMs: 5000,
      });
      const firstLine = (res.stdout || res.stderr)
        .split(/\r?\n/)
        .map((l) => l.trim())
        .find(Boolean);
      version = firstLine ?? null;
    } catch {
      version = null;
    }

    const localCfg = readLocalCodexConfig();
    let authNote: string;
    if (localCfg.configExists && (localCfg.baseUrl || localCfg.apiKey)) {
      const modelNote = localCfg.model ? `，默认模型 ${localCfg.model}` : "";
      authNote = `已检测到 ~/.codex/config.toml${modelNote}（支持独立 Provider 隔离）`;
    } else if (localCfg.authExists) {
      authNote = "已检测到 ~/.codex/auth.json 凭证（支持独立 Provider 隔离）";
    } else {
      authNote = "未检测到 ~/.codex 凭据，可在 Studio 中配置独立 Provider";
    }

    return {
      harness: "codex",
      installed: true,
      binaryPath,
      version,
      authNote,
    };
  }

  private syncSymlink(source: string, target: string, type: "file" | "dir"): void {
    if (!fs.existsSync(source)) return;
    try {
      const existing = fs.lstatSync(target);
      if (existing.isSymbolicLink() && fs.readlinkSync(target) === source) {
        return;
      }
      fs.rmSync(target, { recursive: true, force: true });
    } catch {
      // Target does not exist yet
    }
    try {
      fs.symlinkSync(source, target, type);
    } catch {
      // Best-effort symlink
    }
  }

  private ensureCleanSystemCodexHome(): string {
    const userCodexDir = path.join(os.homedir(), ".codex");
    const cleanDir = path.join(this.isolatedRoot, "codex", "system-chat-clean");
    fs.mkdirSync(cleanDir, { recursive: true, mode: 0o700 });
    fs.chmodSync(cleanDir, 0o700);

    // Ensure ~/.codex/sessions exists so thread resume remains shared seamlessly
    const userSessionsDir = path.join(userCodexDir, "sessions");
    try {
      fs.mkdirSync(userSessionsDir, { recursive: true, mode: 0o700 });
    } catch {
      // Ignore if ~/.codex is not writable
    }

    // Mirror auth/config/sessions WITHOUT AGENTS.md or coding skills
    this.syncSymlink(path.join(userCodexDir, "config.toml"), path.join(cleanDir, "config.toml"), "file");
    this.syncSymlink(path.join(userCodexDir, "auth.json"), path.join(cleanDir, "auth.json"), "file");
    this.syncSymlink(userSessionsDir, path.join(cleanDir, "sessions"), "dir");
    this.syncSymlink(
      path.join(userCodexDir, "models_cache.json"),
      path.join(cleanDir, "models_cache.json"),
      "file"
    );

    for (const blocked of ["AGENTS.md", "AGENTS.override.md", "skills"]) {
      const blockedPath = path.join(cleanDir, blocked);
      try {
        fs.rmSync(blockedPath, { recursive: true, force: true });
      } catch {
        // Ignore cleanup errors
      }
    }

    return cleanDir;
  }

  private ensureIsolatedCodexHome(
    provider: ProviderProfile,
    isolateCodingInstructions = false
  ): string {
    const safeId = provider.id.replace(/[^a-zA-Z0-9._-]/g, "_") || "custom";
    const isolatedDir = path.join(
      this.isolatedRoot,
      "codex",
      isolateCodingInstructions ? `${safeId}-chat-clean` : safeId
    );
    fs.mkdirSync(isolatedDir, { recursive: true, mode: 0o700 });
    fs.chmodSync(isolatedDir, 0o700);

    const wireApi = provider.wireApi === "chat" ? "chat" : "responses";
    const lines: string[] = ['model_provider = "custom"'];
    if (provider.model?.trim()) {
      lines.push(`model = ${escapeTomlString(provider.model.trim())}`);
    }
    lines.push("");
    lines.push("[model_providers.custom]");
    lines.push('name = "Custom"');
    lines.push(`base_url = ${escapeTomlString(provider.baseUrl.trim())}`);
    lines.push(`wire_api = ${escapeTomlString(wireApi)}`);
    lines.push("requires_openai_auth = false");
    if (provider.apiKey?.trim()) {
      lines.push(`experimental_bearer_token = ${escapeTomlString(provider.apiKey.trim())}`);
    }
    lines.push("");

    const writePrivateAtomic = (targetPath: string, content: string) => {
      const tmp = `${targetPath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}.tmp`;
      fs.writeFileSync(tmp, content, { encoding: "utf8", mode: 0o600 });
      fs.chmodSync(tmp, 0o600);
      fs.renameSync(tmp, targetPath);
      fs.chmodSync(targetPath, 0o600);
    };

    const configPath = path.join(isolatedDir, "config.toml");
    writePrivateAtomic(configPath, lines.join("\n"));

    const authPath = path.join(isolatedDir, "auth.json");
    const authPayload = JSON.stringify({ OPENAI_API_KEY: provider.apiKey?.trim() ?? "" }, null, 2);
    writePrivateAtomic(authPath, `${authPayload}\n`);

    const isolatedSkillsDir = path.join(isolatedDir, "skills");
    if (isolateCodingInstructions) {
      try {
        fs.rmSync(isolatedSkillsDir, { recursive: true, force: true });
      } catch {
        // Ignore cleanup errors
      }
    } else {
      const userSkillsDir = path.join(os.homedir(), ".codex", "skills");
      this.syncSymlink(userSkillsDir, isolatedSkillsDir, "dir");
    }

    return isolatedDir;
  }

  private buildArgs(
    req: HarnessRunRequest,
    outFile: string,
    resumeSessionId: string | null
  ): string[] {
    const args: string[] = ["exec"];
    const isFullAccess = req.sandboxMode === "danger-full-access";
    if (resumeSessionId) {
      args.push("resume");
    } else {
      args.push("--cd", req.workspaceDir);
      if (!isFullAccess) {
        args.push("--sandbox", req.sandboxMode);
      }
    }

    args.push("--skip-git-repo-check", "--json");
    if (isFullAccess) {
      args.push("--dangerously-bypass-approvals-and-sandbox");
    } else {
      args.push("-c", `sandbox_mode="${req.sandboxMode}"`);
      if (req.sandboxMode === "workspace-write" && req.networkAccess) {
        args.push("-c", "sandbox_workspace_write.network_access=true");
      }
    }
    if (req.isolateCodingInstructions) {
      args.push("-c", "project_doc_max_bytes=0");
      if (!resumeSessionId) {
        args.push("--no-subagents");
      }
    }
    if (req.provider.reasoningEffort) {
      args.push("-c", `model_reasoning_effort="${req.provider.reasoningEffort}"`);
    }
    if (req.provider.model?.trim()) {
      args.push("--model", req.provider.model.trim());
    }
    if (req.ephemeral) {
      args.push("--ephemeral");
    }
    if (req.imagePaths?.length) {
      for (const imgPath of req.imagePaths) {
        args.push("--image", imgPath);
      }
    }

    args.push("-o", outFile);
    if (resumeSessionId) {
      args.push(resumeSessionId);
    }
    args.push("-");
    return args;
  }

  private async runOnce(
    binaryPath: string,
    req: HarnessRunRequest,
    env: NodeJS.ProcessEnv,
    resumeSessionId: string | null
  ): Promise<{ reply: string; sessionId: string | null; usage?: HarnessTokenUsage }> {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "was-codex-"));
    const outFile = path.join(tmpDir, "last-message.txt");
    try {
      const args = this.buildArgs(req, outFile, resumeSessionId);
      const handleProgressLine = req.onProgress
        ? (line: string) => {
            if (!line.startsWith("{")) return;
            try {
              const obj = JSON.parse(line) as Record<string, unknown>;
              const evtType = typeof obj.type === "string" ? obj.type : "";
              if (evtType === "turn.started") {
                req.onProgress?.({ kind: "status", label: "开始推理" });
                return;
              }
              if (evtType === "item.started" || evtType === "item.updated" || evtType === "item.completed") {
                const item =
                  obj.item && typeof obj.item === "object"
                    ? (obj.item as Record<string, unknown>)
                    : null;
                if (!item) return;
                const itemId = typeof item.id === "string" && item.id ? item.id : undefined;
                const isDone = evtType === "item.completed";
                const itemType = String(item.type || "").toLowerCase();

                if (itemType === "todo_list" || itemType === "plan") {
                  const rawItems = Array.isArray(item.items)
                    ? item.items
                    : Array.isArray(item.steps)
                      ? item.steps
                      : [];
                  const plan = rawItems
                    .map((entry) => {
                      if (!entry || typeof entry !== "object") return null;
                      const rec = entry as Record<string, unknown>;
                      const title = String(rec.text ?? rec.title ?? rec.step ?? "").trim();
                      if (!title) return null;
                      const rawStatus = String(rec.status ?? "").toLowerCase();
                      const status =
                        rec.completed === true || rawStatus === "done" || rawStatus === "completed"
                          ? ("done" as const)
                          : rawStatus === "in_progress" || rawStatus === "running"
                            ? ("in_progress" as const)
                            : rawStatus === "failed" || rawStatus === "error"
                              ? ("failed" as const)
                              : ("pending" as const);
                      return { title: title.slice(0, 120), status };
                    })
                    .filter((x): x is { title: string; status: "pending" | "in_progress" | "done" | "failed" } => Boolean(x));
                  if (plan.length > 0) {
                    const doneCount = plan.filter((p) => p.status === "done").length;
                    req.onProgress?.({
                      kind: "plan",
                      itemId: itemId || "codex-plan",
                      label: `执行计划 (${doneCount}/${plan.length})`,
                      done: doneCount === plan.length,
                      plan,
                    });
                  }
                  return;
                }

                if (itemType === "command_execution") {
                  const cmd = unwrapShellCommand(typeof item.command === "string" ? item.command : "");
                  if (evtType === "item.started") {
                    req.onProgress?.({
                      kind: "command",
                      itemId,
                      label: "执行命令",
                      detail: cmd.slice(0, 240) || undefined,
                      done: false,
                    });
                  } else if (isDone) {
                    const exitCode = typeof item.exit_code === "number" ? item.exit_code : null;
                    req.onProgress?.({
                      kind: exitCode !== null && exitCode !== 0 ? "error" : "command",
                      itemId,
                      label: exitCode !== null && exitCode !== 0 ? `命令退出 (${exitCode})` : "已执行命令",
                      detail: cmd.slice(0, 240) || undefined,
                      done: true,
                    });
                  }
                } else if (itemType === "web_search") {
                  const q =
                    typeof item.query === "string"
                      ? item.query.trim()
                      : typeof item.text === "string"
                        ? item.text.trim()
                        : "";
                  req.onProgress?.({
                    kind: "search",
                    itemId,
                    label: isDone ? "已检索网页" : "联网检索",
                    detail: q.slice(0, 200) || undefined,
                    done: isDone,
                  });
                } else if (itemType === "file_change") {
                  const changes = Array.isArray(item.changes) ? item.changes : [];
                  const paths = changes
                    .map((c) =>
                      c && typeof c === "object" && typeof (c as Record<string, unknown>).path === "string"
                        ? String((c as Record<string, unknown>).path)
                        : ""
                    )
                    .filter(Boolean)
                    .slice(0, 4);
                  req.onProgress?.({
                    kind: "tool",
                    itemId,
                    label: isDone ? "已修改文件" : "修改文件",
                    detail: paths.join(", ") || undefined,
                    done: isDone,
                  });
                } else if (itemType === "mcp_tool_call") {
                  const toolName =
                    [item.server, item.tool].filter((x) => typeof x === "string" && x).join("/") ||
                    "MCP 工具";
                  req.onProgress?.({
                    kind: "tool",
                    itemId,
                    label: isDone ? `已调用 ${toolName}` : `调用 ${toolName}`,
                    done: isDone,
                  });
                } else if (itemType === "reasoning") {
                  const summary = typeof item.text === "string" ? item.text.trim() : "";
                  if (summary || evtType === "item.started") {
                    req.onProgress?.({
                      kind: "thinking",
                      itemId,
                      label: isDone ? "思考" : "正在思考",
                      detail: summary ? summary.replace(/\s+/g, " ").slice(0, 420) : undefined,
                      done: isDone,
                    });
                  }
                } else if (itemType === "agent_message" && (evtType === "item.updated" || isDone)) {
                  const txt = typeof item.text === "string" ? item.text.trim() : "";
                  if (txt) {
                    req.onProgress?.({
                      kind: "text",
                      itemId,
                      label: isDone ? "已生成答复" : "正在撰写答复",
                      detail: txt.replace(/\s+/g, " ").slice(0, 200),
                      done: isDone,
                    });
                  }
                }
              }
            } catch {
              // Ignore non-JSONL lines
            }
          }
        : undefined;

      const res = await spawnCommand(binaryPath, args, {
        cwd: req.workspaceDir,
        env,
        stdinText: req.prompt,
        timeoutMs: req.timeoutMs,
        signal: req.signal,
        onStdoutLine: handleProgressLine,
      });

      if (res.aborted) {
        throw new Error("ABORTED_BY_USER");
      }
      if (res.timedOut) {
        throw new Error(`Codex CLI 执行超时（>${Math.round(req.timeoutMs / 1000)}s）`);
      }

      const { threadId, fallbackReply, usage } = parseCodexJsonl(res.stdout);
      let reply = "";
      if (fs.existsSync(outFile)) {
        try {
          reply = fs.readFileSync(outFile, "utf8").trim();
        } catch {
          reply = "";
        }
      }
      if (!reply) {
        reply = fallbackReply;
      }

      if (res.code !== 0) {
        const detail = redactSecret((res.stderr || res.stdout).trim(), req.provider.apiKey).slice(
          0,
          800
        );
        throw new Error(
          `Codex CLI 退出码 ${res.code ?? "null"}${detail ? `: ${detail}` : ""}`
        );
      }

      return {
        reply,
        sessionId: threadId ?? resumeSessionId,
        ...(usage ? { usage } : {}),
      };
    } finally {
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup error
      }
    }
  }

  async run(req: HarnessRunRequest): Promise<HarnessRunResult> {
    const binaryPath = resolveCodexBinary();
    if (!binaryPath) {
      throw new Error("未找到 codex CLI 可执行文件，请先安装 Codex CLI。");
    }

    const started = Date.now();
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      PATH: buildRichPath(process.env.PATH),
      WAS_STUDIO_INTERNAL: "1",
      ...(req.extraEnv ?? {}),
    };

    if (!req.provider.useSystemDefault) {
      const isolatedDir = this.ensureIsolatedCodexHome(
        req.provider,
        Boolean(req.isolateCodingInstructions)
      );
      env.CODEX_HOME = isolatedDir;
    } else if (req.isolateCodingInstructions) {
      env.CODEX_HOME = this.ensureCleanSystemCodexHome();
    }

    const wantResume = Boolean(req.sessionId && !req.ephemeral);
    if (wantResume && req.sessionId) {
      try {
        const resumed = await this.runOnce(binaryPath, req, env, req.sessionId);
        return {
          reply: resumed.reply,
          sessionId: resumed.sessionId,
          elapsedMs: Date.now() - started,
          harness: "codex",
          ...(resumed.usage ? { usage: resumed.usage } : {}),
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (
          req.allowInternalResumeFallback === false ||
          msg.includes("超时") ||
          msg.includes("ABORTED_BY_USER")
        ) {
          throw err;
        }
        // Automatically retry once as a fresh session on resume failure when caller allows it
      }
    }

    const fresh = await this.runOnce(binaryPath, req, env, null);
    return {
      reply: fresh.reply,
      sessionId: req.ephemeral ? null : fresh.sessionId,
      elapsedMs: Date.now() - started,
      harness: "codex",
      ...(fresh.usage ? { usage: fresh.usage } : {}),
    };
  }
}
