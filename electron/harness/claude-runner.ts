import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { HarnessDetection, HarnessId, ProviderProfile } from "../../shared/types.js";
import { buildRichPath } from "./codex-runner.js";
import type {
  HarnessRunRequest,
  HarnessRunResult,
  HarnessTokenUsage,
  IHarnessRunner,
} from "./interface.js";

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

export function resolveClaudeBinary(): string | null {
  const home = os.homedir();
  const fixedCandidates = [
    path.join(home, ".local", "bin", "claude"),
    "/opt/homebrew/bin/claude",
    "/usr/local/bin/claude",
  ];
  for (const candidate of fixedCandidates) {
    if (isExecutableFile(candidate)) return candidate;
  }

  const pathDirs = (process.env.PATH ?? "").split(path.delimiter).filter(Boolean);
  const fallbackShims: string[] = [];
  for (const dir of pathDirs) {
    const candidate = path.join(dir, "claude");
    if (!isExecutableFile(candidate)) continue;
    if (dir.includes(".cmuxterm") || dir.includes("cmux-cli-shims")) {
      fallbackShims.push(candidate);
      continue;
    }
    return candidate;
  }
  return fallbackShims[0] ?? null;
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
              // ignore progress handler errors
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
        // Child may exit early before reading stdin
      });
      child.stdin.end(options.stdinText, "utf8");
    } else {
      child.stdin.end();
    }
  });
}

function formatPromptWithImages(prompt: string, imagePaths?: string[]): string {
  if (!imagePaths?.length) return prompt;
  const resolved = imagePaths.map((p) => path.resolve(p));
  const imageSection = [
    "[附带图片文件 - 如需查看图片内容请使用 Read 工具读取以下绝对路径]",
    ...resolved.map((p) => `- ${p}`),
  ].join("\n");
  return `${prompt}\n\n${imageSection}`;
}

interface ParsedClaudeJson {
  reply: string;
  sessionId: string | null;
  isError: boolean;
  errorMessage: string | null;
  usage?: HarnessTokenUsage;
}

function extractClaudeUsage(obj: Record<string, unknown>): HarnessTokenUsage | undefined {
  let input = 0;
  let cacheRead = 0;
  let cacheCreate = 0;
  let output = 0;
  let hasCacheReadField = false;
  let hasCacheCreateField = false;
  let hasOutputField = false;
  let contextWindow: number | undefined;

  const u =
    obj.usage && typeof obj.usage === "object" && !Array.isArray(obj.usage)
      ? (obj.usage as Record<string, unknown>)
      : null;
  if (u) {
    input = Number(u.input_tokens ?? 0) || 0;
    if (u.cache_read_input_tokens !== undefined) {
      const cr = Number(u.cache_read_input_tokens);
      if (Number.isFinite(cr) && cr >= 0) {
        cacheRead = cr;
        hasCacheReadField = true;
      }
    }
    if (u.cache_creation_input_tokens !== undefined) {
      const cc = Number(u.cache_creation_input_tokens);
      if (Number.isFinite(cc) && cc >= 0) {
        cacheCreate = cc;
        hasCacheCreateField = true;
      }
    }
    if (u.output_tokens !== undefined) {
      const out = Number(u.output_tokens);
      if (Number.isFinite(out) && out >= 0) {
        output = out;
        hasOutputField = true;
      }
    }
  }

  // Also inspect modelUsage for contextWindow (Claude Code JSON format)
  const mu =
    obj.modelUsage && typeof obj.modelUsage === "object" && !Array.isArray(obj.modelUsage)
      ? (obj.modelUsage as Record<string, unknown>)
      : null;
  if (mu) {
    for (const val of Object.values(mu)) {
      if (!val || typeof val !== "object" || Array.isArray(val)) continue;
      const m = val as Record<string, unknown>;
      const cw = Number(m.contextWindow ?? m.context_window ?? 0);
      if (Number.isFinite(cw) && cw > 0) {
        contextWindow = Math.floor(cw);
      }
      if (input + cacheRead + cacheCreate === 0) {
        input = Number(m.inputTokens ?? m.input_tokens ?? 0) || 0;
        if (m.cacheReadInputTokens !== undefined || m.cache_read_input_tokens !== undefined) {
          const cr = Number(m.cacheReadInputTokens ?? m.cache_read_input_tokens);
          if (Number.isFinite(cr) && cr >= 0) {
            cacheRead = cr;
            hasCacheReadField = true;
          }
        }
        if (m.cacheCreationInputTokens !== undefined || m.cache_creation_input_tokens !== undefined) {
          const cc = Number(m.cacheCreationInputTokens ?? m.cache_creation_input_tokens);
          if (Number.isFinite(cc) && cc >= 0) {
            cacheCreate = cc;
            hasCacheCreateField = true;
          }
        }
        if (m.outputTokens !== undefined || m.output_tokens !== undefined) {
          const out = Number(m.outputTokens ?? m.output_tokens);
          if (Number.isFinite(out) && out >= 0) {
            output = out;
            hasOutputField = true;
          }
        }
      }
    }
  }

  const totalContext = Math.floor(input + cacheRead + cacheCreate);
  if (totalContext <= 0) return undefined;
  return {
    contextTokens: totalContext,
    ...(hasCacheReadField
      ? {
          cachedTokens: Math.floor(cacheRead),
          nonCachedInputTokens: Math.max(0, Math.floor(input + cacheCreate)),
        }
      : {}),
    ...(hasCacheCreateField ? { cacheCreationTokens: Math.floor(cacheCreate) } : {}),
    ...(hasOutputField ? { outputTokens: Math.floor(output) } : {}),
    ...(contextWindow ? { contextWindow } : {}),
    reported: true,
  };
}

function extractClaudeRecord(obj: Record<string, unknown>): ParsedClaudeJson {
  const sessionId =
    typeof obj.session_id === "string" && obj.session_id
      ? obj.session_id
      : typeof obj.sessionId === "string" && obj.sessionId
        ? obj.sessionId
        : null;

  const isError = obj.is_error === true || obj.subtype === "error";
  const resultText =
    typeof obj.result === "string"
      ? obj.result
      : typeof obj.response === "string"
        ? obj.response
        : typeof obj.text === "string"
          ? obj.text
          : "";

  const errorText =
    typeof obj.error === "string"
      ? obj.error
      : isError && resultText
        ? resultText
        : null;

  const usage = extractClaudeUsage(obj);

  return {
    reply: resultText.trim(),
    sessionId,
    isError,
    errorMessage: errorText,
    ...(usage ? { usage } : {}),
  };
}

function parseClaudeOutput(stdout: string): ParsedClaudeJson {
  const trimmed = stdout.trim();
  if (!trimmed) {
    return { reply: "", sessionId: null, isError: false, errorMessage: null };
  }

  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return extractClaudeRecord(parsed as Record<string, unknown>);
    }
    if (Array.isArray(parsed)) {
      for (let i = parsed.length - 1; i >= 0; i -= 1) {
        const entry = parsed[i];
        if (entry && typeof entry === "object" && !Array.isArray(entry)) {
          const rec = entry as Record<string, unknown>;
          if (rec.type === "result" || typeof rec.result === "string") {
            return extractClaudeRecord(rec);
          }
        }
      }
    }
  } catch {
    // NDJSON stream-json output: scan lines, prefer final `type === "result"` record and merge sessionId/usage
    const lines = trimmed.split(/\r?\n/);
    let best: ParsedClaudeJson | null = null;
    let fallbackSessionId: string | null = null;
    let fallbackText = "";
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith("{") || !line.endsWith("}")) continue;
      try {
        const rec = JSON.parse(line) as Record<string, unknown>;
        const sid =
          typeof rec.session_id === "string" && rec.session_id
            ? rec.session_id
            : typeof rec.sessionId === "string" && rec.sessionId
              ? rec.sessionId
              : null;
        if (sid) fallbackSessionId = sid;
        if (rec.type === "assistant" && rec.message && typeof rec.message === "object") {
          const msg = rec.message as Record<string, unknown>;
          if (Array.isArray(msg.content)) {
            const texts = msg.content
              .filter((b): b is Record<string, unknown> => Boolean(b && typeof b === "object" && (b as Record<string, unknown>).type === "text"))
              .map((b) => String(b.text || ""))
              .join("");
            if (texts.trim()) fallbackText = texts.trim();
          }
        }
        if (rec.type === "result" || typeof rec.result === "string") {
          best = extractClaudeRecord(rec);
        }
      } catch {
        // continue
      }
    }
    if (best) {
      return {
        ...best,
        reply: best.reply || fallbackText,
        sessionId: best.sessionId ?? fallbackSessionId,
      };
    }
    if (fallbackText || fallbackSessionId) {
      return { reply: fallbackText, sessionId: fallbackSessionId, isError: false, errorMessage: null };
    }
  }

  return { reply: trimmed, sessionId: null, isError: false, errorMessage: null };
}

export class ClaudeRunner implements IHarnessRunner {
  readonly harness: HarnessId = "claude";
  private readonly isolatedRoot: string;

  constructor(isolatedRoot?: string) {
    this.isolatedRoot =
      isolatedRoot ?? path.join(os.homedir(), ".wechat-agent-studio", "isolated");
  }

  async detect(): Promise<HarnessDetection> {
    const binaryPath = resolveClaudeBinary();
    if (!binaryPath) {
      return {
        harness: "claude",
        installed: false,
        binaryPath: null,
        version: null,
        authNote: "未检测到 claude CLI（请确认已安装至 ~/.local/bin/claude 或 PATH）",
      };
    }

    let version: string | null = null;
    try {
      const env: NodeJS.ProcessEnv = { ...process.env, PATH: buildRichPath(process.env.PATH) };
      delete env.CLAUDECODE;
      delete env.CLAUDE_CODE_ENTRYPOINT;
      const res = await spawnCommand(binaryPath, ["--version"], {
        cwd: os.homedir(),
        env,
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

    let authNote = "未检测到 ~/.claude/settings.json，可使用独立 Provider 配置";
    const settingsPath = path.join(os.homedir(), ".claude", "settings.json");
    if (fs.existsSync(settingsPath)) {
      try {
        const raw = JSON.parse(fs.readFileSync(settingsPath, "utf8")) as Record<string, unknown>;
        const envObj =
          raw.env && typeof raw.env === "object" && !Array.isArray(raw.env)
            ? (raw.env as Record<string, unknown>)
            : {};
        const baseUrl =
          typeof envObj.ANTHROPIC_BASE_URL === "string" ? envObj.ANTHROPIC_BASE_URL.trim() : "";
        const hasToken = Boolean(
          (typeof envObj.ANTHROPIC_AUTH_TOKEN === "string" && envObj.ANTHROPIC_AUTH_TOKEN.trim()) ||
            (typeof envObj.ANTHROPIC_API_KEY === "string" && envObj.ANTHROPIC_API_KEY.trim())
        );
        if (baseUrl) {
          authNote = `已检测到 ~/.claude/settings.json（${baseUrl}${hasToken ? "，含认证凭据" : ""}）`;
        } else if (hasToken) {
          authNote = "已检测到 ~/.claude/settings.json 认证凭据";
        } else {
          authNote = "已检测到 ~/.claude/settings.json（使用默认 Anthropic 或本机登录）";
        }
      } catch {
        authNote = "已检测到 ~/.claude/settings.json（解析失败，可使用独立 Provider）";
      }
    }

    return {
      harness: "claude",
      installed: true,
      binaryPath,
      version,
      authNote,
    };
  }

  private buildIsolatedEnvOverrides(provider: ProviderProfile): Record<string, string> {
    const overrides: Record<string, string> = {};
    if (provider.baseUrl?.trim()) {
      overrides.ANTHROPIC_BASE_URL = provider.baseUrl.trim();
    }
    if (provider.apiKey?.trim()) {
      overrides.ANTHROPIC_AUTH_TOKEN = provider.apiKey.trim();
      overrides.ANTHROPIC_API_KEY = provider.apiKey.trim();
    }

    const primaryModel = provider.model?.trim() || "";
    if (primaryModel) {
      overrides.ANTHROPIC_MODEL = primaryModel;
    }

    const haiku = provider.extraModels?.haiku?.trim() || primaryModel;
    const sonnet = provider.extraModels?.sonnet?.trim() || primaryModel;
    const opus = provider.extraModels?.opus?.trim() || primaryModel;

    if (haiku) {
      overrides.ANTHROPIC_DEFAULT_HAIKU_MODEL = haiku;
      overrides.ANTHROPIC_DEFAULT_HAIKU_MODEL_NAME = haiku;
    }
    if (sonnet) {
      overrides.ANTHROPIC_DEFAULT_SONNET_MODEL = sonnet;
      overrides.ANTHROPIC_DEFAULT_SONNET_MODEL_NAME = sonnet;
    }
    if (opus) {
      overrides.ANTHROPIC_DEFAULT_OPUS_MODEL = opus;
      overrides.ANTHROPIC_DEFAULT_OPUS_MODEL_NAME = opus;
    }

    return overrides;
  }

  private writeIsolatedSettingsFile(
    provider: ProviderProfile,
    envOverrides: Record<string, string>
  ): string | null {
    let extraSettings: Record<string, unknown> = {};
    if (provider.extraSettingsJson?.trim()) {
      try {
        const parsed = JSON.parse(provider.extraSettingsJson) as unknown;
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          extraSettings = parsed as Record<string, unknown>;
        }
      } catch {
        // Ignore malformed extraSettingsJson
      }
    }

    const hasEnv = Object.keys(envOverrides).length > 0;
    const hasExtra = Object.keys(extraSettings).length > 0;
    if (!hasEnv && !hasExtra) return null;

    const safeId = provider.id.replace(/[^a-zA-Z0-9._-]/g, "_") || "custom";
    const isolatedDir = path.join(this.isolatedRoot, "claude", safeId);
    fs.mkdirSync(isolatedDir, { recursive: true, mode: 0o700 });
    fs.chmodSync(isolatedDir, 0o700);

    const existingExtraEnv =
      extraSettings.env && typeof extraSettings.env === "object" && !Array.isArray(extraSettings.env)
        ? (extraSettings.env as Record<string, unknown>)
        : {};

    const merged: Record<string, unknown> = {
      ...extraSettings,
      ...(hasEnv || Object.keys(existingExtraEnv).length > 0
        ? { env: { ...existingExtraEnv, ...envOverrides } }
        : {}),
    };

    const settingsPath = path.join(isolatedDir, "settings.json");
    const tmpSettings = `${settingsPath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}.tmp`;
    fs.writeFileSync(tmpSettings, `${JSON.stringify(merged, null, 2)}\n`, {
      encoding: "utf8",
      mode: 0o600,
    });
    fs.chmodSync(tmpSettings, 0o600);
    fs.renameSync(tmpSettings, settingsPath);
    fs.chmodSync(settingsPath, 0o600);
    return settingsPath;
  }

  private buildArgs(
    req: HarnessRunRequest,
    settingsFilePath: string | null,
    resumeSessionId: string | null
  ): string[] {
    const args: string[] = req.onProgress
      ? ["-p", "--output-format", "stream-json", "--verbose"]
      : ["-p", "--output-format", "json"];

    if (req.sandboxMode === "danger-full-access") {
      args.push("--dangerously-skip-permissions");
      args.push("--permission-mode", "bypassPermissions");
    } else if (req.sandboxMode === "read-only") {
      args.push("--permission-mode", "plan");
      args.push("--allowedTools", "Read");
    } else {
      args.push("--permission-mode", "acceptEdits");
      args.push("--allowedTools", "Read,Glob,Grep,Edit,Write,Bash");
    }

    args.push("--add-dir", req.workspaceDir);

    if (req.isolateCodingInstructions) {
      // Skip both user-level (~/.claude/CLAUDE.md) and parent-dir CLAUDE.md files so WeChat chats stay human
      args.push("--setting-sources", "");
      if (req.systemPromptOverride?.trim()) {
        args.push("--system-prompt", req.systemPromptOverride.trim());
      }
    }

    if (settingsFilePath) {
      args.push("--settings", settingsFilePath);
    }
    if (req.provider.model?.trim()) {
      args.push("--model", req.provider.model.trim());
    }
    if (req.provider.reasoningEffort) {
      args.push("--effort", req.provider.reasoningEffort);
    }
    if (req.ephemeral) {
      args.push("--no-session-persistence");
    } else if (resumeSessionId) {
      args.push("--resume", resumeSessionId);
    }

    return args;
  }

  private async runOnce(
    binaryPath: string,
    req: HarnessRunRequest,
    env: NodeJS.ProcessEnv,
    settingsFilePath: string | null,
    resumeSessionId: string | null
  ): Promise<{ reply: string; sessionId: string | null; usage?: HarnessTokenUsage }> {
    const args = this.buildArgs(req, settingsFilePath, resumeSessionId);
    const stdinPrompt = formatPromptWithImages(req.prompt, req.imagePaths);
    const toolMeta = new Map<string, { kind: "command" | "search" | "tool"; label: string; detail?: string }>();
    const handleProgressLine = req.onProgress
      ? (line: string) => {
          if (!line.startsWith("{")) return;
          try {
            const obj = JSON.parse(line) as Record<string, unknown>;
            const type = String(obj.type || "");
            if (type === "system" && obj.subtype === "init") {
              req.onProgress?.({ kind: "status", label: "开始推理" });
              return;
            }
            if (type === "assistant" && obj.message && typeof obj.message === "object") {
              const msg = obj.message as Record<string, unknown>;
              const blocks = Array.isArray(msg.content) ? msg.content : [];
              for (const rawBlock of blocks) {
                if (!rawBlock || typeof rawBlock !== "object") continue;
                const b = rawBlock as Record<string, unknown>;
                const bType = String(b.type || "");
                if (bType === "thinking") {
                  const thought = String(b.thinking ?? b.text ?? "").trim();
                  if (thought) {
                    req.onProgress?.({
                      kind: "thinking",
                      label: "思考",
                      detail: thought.replace(/\s+/g, " ").slice(0, 420),
                      done: true,
                    });
                  }
                } else if (bType === "tool_use") {
                  const id = typeof b.id === "string" ? b.id : undefined;
                  const name = String(b.name || "工具");
                  const input =
                    b.input && typeof b.input === "object" && !Array.isArray(b.input)
                      ? (b.input as Record<string, unknown>)
                      : {};
                  if (name === "TodoWrite" && Array.isArray(input.todos)) {
                    const plan = input.todos
                      .map((t) => {
                        if (!t || typeof t !== "object") return null;
                        const rec = t as Record<string, unknown>;
                        const title = String(rec.content ?? rec.title ?? "").trim();
                        if (!title) return null;
                        const st = String(rec.status || "").toLowerCase();
                        const status =
                          st === "completed" || st === "done"
                            ? ("done" as const)
                            : st === "in_progress"
                              ? ("in_progress" as const)
                              : ("pending" as const);
                        return { title: title.slice(0, 120), status };
                      })
                      .filter((x): x is { title: string; status: "pending" | "in_progress" | "done" } => Boolean(x));
                    if (plan.length > 0) {
                      const doneCount = plan.filter((p) => p.status === "done").length;
                      req.onProgress?.({
                        kind: "plan",
                        itemId: "claude-plan",
                        label: `执行计划 (${doneCount}/${plan.length})`,
                        done: doneCount === plan.length,
                        plan,
                      });
                    }
                    continue;
                  }
                  let kind: "command" | "search" | "tool" = "tool";
                  let label = `调用 ${name}`;
                  let detail: string | undefined;
                  if (name === "Bash") {
                    kind = "command";
                    label = "执行命令";
                    detail = String(input.command || "").trim().slice(0, 240) || undefined;
                  } else if (name === "WebSearch" || name === "WebFetch") {
                    kind = "search";
                    label = "联网检索";
                    detail = String(input.query || input.url || "").trim().slice(0, 200) || undefined;
                  } else if (name === "Read" || name === "Glob" || name === "Grep") {
                    label = name === "Read" ? "查阅文件" : "搜索代码";
                    detail = String(input.file_path || input.pattern || input.path || "").trim().slice(0, 200) || undefined;
                  } else if (name === "Edit" || name === "Write" || name === "MultiEdit") {
                    label = "修改文件";
                    detail = String(input.file_path || "").trim().slice(0, 200) || undefined;
                  }
                  if (id) toolMeta.set(id, { kind, label, detail });
                  req.onProgress?.({ kind, itemId: id, label, detail, done: false });
                } else if (bType === "text") {
                  const txt = String(b.text || "").trim();
                  if (txt) {
                    req.onProgress?.({
                      kind: "text",
                      label: "生成答复",
                      detail: txt.replace(/\s+/g, " ").slice(0, 200),
                      done: true,
                    });
                  }
                }
              }
            } else if (type === "user" && obj.message && typeof obj.message === "object") {
              const msg = obj.message as Record<string, unknown>;
              const blocks = Array.isArray(msg.content) ? msg.content : [];
              for (const rawBlock of blocks) {
                if (!rawBlock || typeof rawBlock !== "object") continue;
                const b = rawBlock as Record<string, unknown>;
                if (b.type === "tool_result" && typeof b.tool_use_id === "string") {
                  const meta = toolMeta.get(b.tool_use_id);
                  if (meta) {
                    req.onProgress?.({
                      kind: b.is_error ? "error" : meta.kind,
                      itemId: b.tool_use_id,
                      label: b.is_error ? `${meta.label}失败` : `已${meta.label}`,
                      detail: meta.detail,
                      done: true,
                    });
                  }
                }
              }
            }
          } catch {
            // ignore non-JSON progress lines
          }
        }
      : undefined;

    const res = await spawnCommand(binaryPath, args, {
      cwd: req.workspaceDir,
      env,
      stdinText: stdinPrompt,
      timeoutMs: req.timeoutMs,
      signal: req.signal,
      onStdoutLine: handleProgressLine,
    });

    if (res.aborted) {
      throw new Error("ABORTED_BY_USER");
    }
    if (res.timedOut) {
      throw new Error(`Claude Code CLI 执行超时（>${Math.round(req.timeoutMs / 1000)}s）`);
    }

    const parsed = parseClaudeOutput(res.stdout);
    if (parsed.isError) {
      const detail = redactSecret(
        parsed.errorMessage || parsed.reply || res.stderr || "Claude Code 返回错误",
        req.provider.apiKey
      ).slice(0, 800);
      throw new Error(`Claude Code CLI 错误: ${detail}`);
    }

    if (res.code !== 0) {
      const detail = redactSecret((res.stderr || res.stdout).trim(), req.provider.apiKey).slice(
        0,
        800
      );
      throw new Error(
        `Claude Code CLI 退出码 ${res.code ?? "null"}${detail ? `: ${detail}` : ""}`
      );
    }

    return {
      reply: parsed.reply,
      sessionId: parsed.sessionId ?? resumeSessionId,
      ...(parsed.usage ? { usage: parsed.usage } : {}),
    };
  }

  async run(req: HarnessRunRequest): Promise<HarnessRunResult> {
    const binaryPath = resolveClaudeBinary();
    if (!binaryPath) {
      throw new Error("未找到 claude CLI 可执行文件，请先安装 Claude Code。");
    }

    const started = Date.now();
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      PATH: buildRichPath(process.env.PATH),
      WAS_STUDIO_INTERNAL: "1",
      ...(req.extraEnv ?? {}),
    };
    delete env.CLAUDECODE;
    delete env.CLAUDE_CODE_ENTRYPOINT;

    let settingsFilePath: string | null = null;
    if (!req.provider.useSystemDefault) {
      const overrides = this.buildIsolatedEnvOverrides(req.provider);
      Object.assign(env, overrides);
      // Also layer overrides via a 0600 --settings file so ~/.claude/settings.json
      // (e.g. a local proxy URL) cannot shadow this provider's isolated env vars,
      // while never modifying ~/.claude/settings.json or putting keys in argv.
      settingsFilePath = this.writeIsolatedSettingsFile(req.provider, overrides);
    } else if (req.provider.extraSettingsJson?.trim()) {
      settingsFilePath = this.writeIsolatedSettingsFile(req.provider, {});
    } else if (req.isolateCodingInstructions) {
      // When skipping user-level CLAUDE.md via --setting-sources project,
      // explicitly load ~/.claude/settings.json so system-default API proxy/auth still applies.
      const userSettingsPath = path.join(os.homedir(), ".claude", "settings.json");
      if (fs.existsSync(userSettingsPath)) {
        settingsFilePath = userSettingsPath;
      }
    }

    const wantResume = Boolean(req.sessionId && !req.ephemeral);
    if (wantResume && req.sessionId) {
      try {
        const resumed = await this.runOnce(binaryPath, req, env, settingsFilePath, req.sessionId);
        return {
          reply: resumed.reply,
          sessionId: resumed.sessionId,
          elapsedMs: Date.now() - started,
          harness: "claude",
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

    const fresh = await this.runOnce(binaryPath, req, env, settingsFilePath, null);
    return {
      reply: fresh.reply,
      sessionId: req.ephemeral ? null : fresh.sessionId,
      elapsedMs: Date.now() - started,
      harness: "claude",
      ...(fresh.usage ? { usage: fresh.usage } : {}),
    };
  }
}
