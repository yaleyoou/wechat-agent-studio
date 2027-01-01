import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { HarnessDetection, HarnessId } from "../../shared/types.js";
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

export function resolveAgyBinary(): string | null {
  const home = os.homedir();
  const fixedCandidates = [
    path.join(home, ".local", "bin", "agy"),
    "/Applications/cmux.app/Contents/Resources/bin/agy",
    "/opt/homebrew/bin/agy",
    "/usr/local/bin/agy",
  ];
  for (const candidate of fixedCandidates) {
    if (isExecutableFile(candidate)) return candidate;
  }

  const pathDirs = (process.env.PATH ?? "").split(path.delimiter).filter(Boolean);
  const fallbackShims: string[] = [];
  for (const dir of pathDirs) {
    const candidate = path.join(dir, "agy");
    if (!isExecutableFile(candidate)) continue;
    if (dir.includes(".cmuxterm") || dir.includes("cmux-cli-shims")) {
      fallbackShims.push(candidate);
      continue;
    }
    return candidate;
  }
  return fallbackShims[0] ?? null;
}

export function hasAgyOAuthToken(): boolean {
  const tokenPath = path.join(
    os.homedir(),
    ".gemini",
    "antigravity-cli",
    "antigravity-oauth-token"
  );
  try {
    const stat = fs.statSync(tokenPath);
    return stat.isFile() && stat.size > 0;
  } catch {
    return false;
  }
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
      stdio: ["ignore", "pipe", "pipe"],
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
              // ignore progress errors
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
  });
}

function formatPromptWithImages(prompt: string, imagePaths?: string[]): string {
  if (!imagePaths?.length) return prompt;
  const resolved = imagePaths.map((p) => path.resolve(p));
  const imageSection = [
    "[附带图片文件 - 如需查看图片内容请读取以下绝对路径]",
    ...resolved.map((p) => `- ${p}`),
  ].join("\n");
  return `${prompt}\n\n${imageSection}`;
}

interface ParsedAgyJson {
  reply: string;
  sessionId: string | null;
  isError: boolean;
  errorMessage: string | null;
  usage?: HarnessTokenUsage;
}

function extractAgyUsage(obj: Record<string, unknown>): HarnessTokenUsage | undefined {
  const u = (obj.usage ?? obj.token_usage ?? obj.tokenUsage ?? obj.stats) as
    | Record<string, unknown>
    | undefined;
  if (!u || typeof u !== "object" || Array.isArray(u)) return undefined;
  const input = Number(
    u.input_tokens ?? u.inputTokens ?? u.prompt_tokens ?? u.promptTokens ?? u.context_tokens ?? 0
  );
  const hasCachedField =
    u.cached_input_tokens !== undefined ||
    u.cached_tokens !== undefined ||
    u.cache_read_input_tokens !== undefined;
  const cachedRaw = hasCachedField
    ? Number(u.cached_input_tokens ?? u.cached_tokens ?? u.cache_read_input_tokens)
    : NaN;
  const hasOutputField =
    u.output_tokens !== undefined || u.outputTokens !== undefined || u.completion_tokens !== undefined;
  const outputRaw = hasOutputField
    ? Number(u.output_tokens ?? u.outputTokens ?? u.completion_tokens)
    : NaN;
  if (!Number.isFinite(input) || input <= 0) return undefined;
  const totalInput = Math.floor(input);
  const cached =
    hasCachedField && Number.isFinite(cachedRaw) && cachedRaw >= 0 ? Math.floor(cachedRaw) : undefined;
  const output =
    hasOutputField && Number.isFinite(outputRaw) && outputRaw >= 0 ? Math.floor(outputRaw) : undefined;
  return {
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

function extractAgyRecord(obj: Record<string, unknown>): ParsedAgyJson {
  const sessionId =
    typeof obj.conversation_id === "string" && obj.conversation_id
      ? obj.conversation_id
      : typeof obj.conversationId === "string" && obj.conversationId
        ? obj.conversationId
        : typeof obj.session_id === "string" && obj.session_id
          ? obj.session_id
          : typeof obj.sessionId === "string" && obj.sessionId
            ? obj.sessionId
            : null;

  const rawReply =
    typeof obj.response === "string"
      ? obj.response
      : typeof obj.result === "string"
        ? obj.result
        : typeof obj.text === "string"
          ? obj.text
          : typeof obj.output === "string"
            ? obj.output
            : typeof obj.message === "string"
              ? obj.message
              : "";

  const status = typeof obj.status === "string" ? obj.status.toUpperCase() : "";
  const hasExplicitError =
    obj.is_error === true ||
    (typeof obj.error === "string" && obj.error.trim().length > 0) ||
    (status !== "" && status !== "SUCCESS" && status !== "OK");

  const errorMessage =
    typeof obj.error === "string" && obj.error.trim()
      ? obj.error.trim()
      : hasExplicitError
        ? rawReply.trim() || `status=${status || "ERROR"}`
        : null;

  const usage = extractAgyUsage(obj);

  return {
    reply: rawReply.trim(),
    sessionId,
    isError: hasExplicitError,
    errorMessage,
    ...(usage ? { usage } : {}),
  };
}

function parseAgyOutput(stdout: string): ParsedAgyJson {
  const trimmed = stdout.trim();
  if (!trimmed) {
    return { reply: "", sessionId: null, isError: false, errorMessage: null };
  }

  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return extractAgyRecord(parsed as Record<string, unknown>);
    }
  } catch {
    // Scan NDJSON stream-json lines, collecting sessionId/usage and preferring final result/response record
    const lines = trimmed.split(/\r?\n/);
    let best: ParsedAgyJson | null = null;
    let fallbackSessionId: string | null = null;
    let fallbackUsage: HarnessTokenUsage | undefined;
    let streamedText = "";
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith("{") || !line.endsWith("}")) continue;
      try {
        const rec = JSON.parse(line) as Record<string, unknown>;
        const parsed = extractAgyRecord(rec);
        if (parsed.sessionId) fallbackSessionId = parsed.sessionId;
        if (parsed.usage) fallbackUsage = parsed.usage;
        const rType = String(rec.type || "").toLowerCase();
        if (rType === "result" || rType === "final" || typeof rec.response === "string" || typeof rec.result === "string") {
          best = parsed;
        } else if (rType === "text" || rType === "delta" || rType === "assistant") {
          const chunk = typeof rec.text === "string" ? rec.text : typeof rec.content === "string" ? rec.content : "";
          if (chunk) streamedText += chunk;
        } else if (parsed.isError) {
          best = parsed;
        }
      } catch {
        // continue
      }
    }
    if (best) {
      return {
        ...best,
        reply: best.reply || streamedText.trim(),
        sessionId: best.sessionId ?? fallbackSessionId,
        usage: best.usage ?? fallbackUsage,
      };
    }
    if (streamedText.trim() || fallbackSessionId) {
      return {
        reply: streamedText.trim(),
        sessionId: fallbackSessionId,
        isError: false,
        errorMessage: null,
        ...(fallbackUsage ? { usage: fallbackUsage } : {}),
      };
    }
  }

  // Graceful fallback to plain stdout text
  return { reply: trimmed, sessionId: null, isError: false, errorMessage: null };
}

function looksLikeSharedServerError(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    lower.includes("shared server") ||
    lower.includes("cli server") ||
    lower.includes("language server") ||
    lower.includes("connection refused") ||
    lower.includes("failed to connect to server")
  );
}

export function agyModelHasBuiltInEffort(model: string | undefined): boolean {
  const clean = (model || "").trim().toLowerCase();
  if (!clean) return false;
  return /(?:-(?:none|low|medium|high|xhigh|max)|orchestrator)$/i.test(clean) || clean.includes("orchestrator");
}

function looksLikeEffortConflictError(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    lower.includes("conflicts with --effort") ||
    lower.includes("--effort is not supported") ||
    (lower.includes("invalid model selection") && lower.includes("--effort"))
  );
}

export class AgyRunner implements IHarnessRunner {
  readonly harness: HarnessId = "agy";

  async detect(): Promise<HarnessDetection> {
    const binaryPath = resolveAgyBinary();
    if (!binaryPath) {
      return {
        harness: "agy",
        installed: false,
        binaryPath: null,
        version: null,
        authNote: "未检测到 agy CLI（请确认已安装至 ~/.local/bin/agy 或 PATH）",
      };
    }

    let version: string | null = null;
    const env = { ...process.env, PATH: buildRichPath(process.env.PATH) };
    try {
      const verRes = await spawnCommand(binaryPath, ["--version"], {
        cwd: os.homedir(),
        env,
        timeoutMs: 5000,
      });
      const firstLine = (verRes.stdout || verRes.stderr)
        .split(/\r?\n/)
        .map((l) => l.trim())
        .find(Boolean);
      if (verRes.code === 0 && firstLine && !firstLine.toLowerCase().startsWith("usage")) {
        version = firstLine;
      } else {
        const helpRes = await spawnCommand(binaryPath, ["--help"], {
          cwd: os.homedir(),
          env,
          timeoutMs: 5000,
        });
        if (helpRes.code === 0 || (helpRes.stdout || helpRes.stderr).includes("Usage of agy")) {
          version = "installed";
        }
      }
    } catch {
      version = null;
    }

    const oauthReady = hasAgyOAuthToken();
    const authNote = oauthReady
      ? "已检测到 Antigravity 本机 OAuth 凭证（~/.gemini/antigravity-cli/antigravity-oauth-token）"
      : "未检测到 Antigravity OAuth 凭证，请先在终端运行 `agy login`";

    return {
      harness: "agy",
      installed: true,
      binaryPath,
      version,
      authNote,
    };
  }

  private buildArgs(
    req: HarnessRunRequest,
    resumeSessionId: string | null,
    useNoServer: boolean,
    omitEffort = false
  ): string[] {
    const mode =
      req.sandboxMode === "danger-full-access"
        ? "auto"
        : req.provider.agyMode || (req.sandboxMode === "read-only" ? "plan" : "auto");
    const hasTimeout = Number.isFinite(req.timeoutMs) && req.timeoutMs > 0;
    const timeoutSec = hasTimeout ? Math.max(5, Math.ceil(req.timeoutMs / 1000)) : 0;
    const args: string[] = [
      "--output-format",
      req.onProgress ? "stream-json" : "json",
      "--mode",
      mode,
      "--add-dir",
      req.workspaceDir,
      "--print-timeout",
      `${timeoutSec}s`,
    ];

    if (useNoServer) {
      args.push("--no-server");
    }
    if (req.sandboxMode === "danger-full-access") {
      args.push("--dangerously-skip-permissions");
    } else if (req.sandboxMode === "read-only") {
      args.push("--sandbox");
    }
    const cleanModel = req.provider.model?.trim() || "";
    if (cleanModel) {
      args.push("--model", cleanModel);
    }
    if (!omitEffort && req.provider.reasoningEffort && !agyModelHasBuiltInEffort(cleanModel)) {
      args.push("--effort", req.provider.reasoningEffort);
    }
    if (resumeSessionId) {
      args.push("--resume", resumeSessionId);
    }
    if (req.provider.extraSettingsJson?.trim()) {
      args.push("--settings", req.provider.extraSettingsJson.trim());
    }

    // In Go's flag package, `-p` / `--print` consumes a string argument;
    // passing `--print=<prompt>` ensures prompts starting with `-` or containing newlines are never misparsed.
    const finalPrompt = formatPromptWithImages(req.prompt, req.imagePaths);
    args.push(`--print=${finalPrompt}`);
    return args;
  }

  private async runOnce(
    binaryPath: string,
    req: HarnessRunRequest,
    env: NodeJS.ProcessEnv,
    resumeSessionId: string | null,
    useNoServer: boolean,
    omitEffort = false
  ): Promise<{ reply: string; sessionId: string | null; usage?: HarnessTokenUsage }> {
    const args = this.buildArgs(req, resumeSessionId, useNoServer, omitEffort);
    const handleProgressLine = req.onProgress
      ? (line: string) => {
          if (!line.startsWith("{")) return;
          try {
            const obj = JSON.parse(line) as Record<string, unknown>;
            const evtType = String(obj.type || obj.event || "").toLowerCase();
            if (evtType === "init" || evtType === "start" || evtType === "turn.started") {
              req.onProgress?.({ kind: "status", label: "开始推理" });
              return;
            }
            // Thinking / reasoning events
            const thoughtText =
              typeof obj.thinking === "string"
                ? obj.thinking
                : typeof obj.thought === "string"
                  ? obj.thought
                  : evtType.includes("think") || evtType.includes("reason")
                    ? String(obj.text ?? obj.content ?? obj.delta ?? "")
                    : "";
            if (thoughtText.trim()) {
              req.onProgress?.({
                kind: "thinking",
                itemId: typeof obj.id === "string" ? obj.id : undefined,
                label: evtType.includes("complete") || evtType.includes("end") ? "思考" : "正在思考",
                detail: thoughtText.replace(/\s+/g, " ").trim().slice(0, 420),
                done: evtType.includes("complete") || evtType.includes("end"),
              });
              return;
            }
            // Plan / steps updates
            if (Array.isArray(obj.steps)) {
              const plan = obj.steps
                .map((s) => {
                  if (!s || typeof s !== "object") return null;
                  const rec = s as Record<string, unknown>;
                  const title = String(rec.title ?? rec.text ?? "").trim();
                  if (!title) return null;
                  const st = String(rec.status || "").toLowerCase();
                  const status =
                    st === "done" || st === "completed"
                      ? ("done" as const)
                      : st === "in_progress" || st === "running"
                        ? ("in_progress" as const)
                        : st === "failed"
                          ? ("failed" as const)
                          : ("pending" as const);
                  return { title: title.slice(0, 120), status };
                })
                .filter((x): x is { title: string; status: "pending" | "in_progress" | "done" | "failed" } => Boolean(x));
              if (plan.length > 0) {
                const doneCount = plan.filter((p) => p.status === "done").length;
                req.onProgress?.({
                  kind: "plan",
                  itemId: "agy-plan",
                  label: `执行计划 (${doneCount}/${plan.length})`,
                  done: doneCount === plan.length,
                  plan,
                });
                return;
              }
            }
            // Tool calls
            const toolName = String(obj.tool ?? obj.tool_name ?? obj.name ?? "").trim();
            if (toolName && (evtType.includes("tool") || evtType.includes("call"))) {
              const argsObj =
                obj.args && typeof obj.args === "object"
                  ? (obj.args as Record<string, unknown>)
                  : obj.input && typeof obj.input === "object"
                    ? (obj.input as Record<string, unknown>)
                    : {};
              const isDone = evtType.includes("result") || evtType.includes("complete") || evtType.includes("end");
              if (toolName === "update_steps" && Array.isArray(argsObj.steps)) {
                const plan = argsObj.steps
                  .map((s) => {
                    if (!s || typeof s !== "object") return null;
                    const rec = s as Record<string, unknown>;
                    const title = String(rec.title ?? "").trim();
                    if (!title) return null;
                    const st = String(rec.status || "").toLowerCase();
                    const status =
                      st === "done" ? ("done" as const) : st === "in_progress" ? ("in_progress" as const) : st === "failed" ? ("failed" as const) : ("pending" as const);
                    return { title: title.slice(0, 120), status };
                  })
                  .filter((x): x is { title: string; status: "pending" | "in_progress" | "done" | "failed" } => Boolean(x));
                if (plan.length > 0) {
                  const doneCount = plan.filter((p) => p.status === "done").length;
                  req.onProgress?.({ kind: "plan", itemId: "agy-plan", label: `执行计划 (${doneCount}/${plan.length})`, done: doneCount === plan.length, plan });
                  return;
                }
              }
              const lowerTool = toolName.toLowerCase();
              const kind: "command" | "search" | "tool" =
                lowerTool.includes("command") || lowerTool === "bash"
                  ? "command"
                  : lowerTool.includes("search_web") || lowerTool.includes("web")
                    ? "search"
                    : "tool";
              const label =
                kind === "command"
                  ? isDone
                    ? "已执行命令"
                    : "执行命令"
                  : kind === "search"
                    ? isDone
                      ? "已检索网页"
                      : "联网检索"
                    : lowerTool.includes("read")
                      ? isDone
                        ? "已查阅文件"
                        : "查阅文件"
                      : lowerTool.includes("edit") || lowerTool.includes("write")
                        ? isDone
                          ? "已修改文件"
                          : "修改文件"
                        : isDone
                          ? `已调用 ${toolName}`
                          : `调用 ${toolName}`;
              const detail = String(
                argsObj.CommandLine ?? argsObj.command ?? argsObj.query ?? argsObj.Path ?? argsObj.file_path ?? ""
              )
                .trim()
                .slice(0, 240) || undefined;
              req.onProgress?.({
                kind,
                itemId: typeof obj.id === "string" ? obj.id : typeof obj.call_id === "string" ? obj.call_id : undefined,
                label,
                detail,
                done: isDone,
              });
            }
          } catch {
            // ignore non-JSON progress lines
          }
        }
      : undefined;

    const res = await spawnCommand(binaryPath, args, {
      cwd: req.workspaceDir,
      env,
      timeoutMs: req.timeoutMs,
      signal: req.signal,
      onStdoutLine: handleProgressLine,
    });

    if (res.aborted) {
      throw new Error("ABORTED_BY_USER");
    }
    if (res.timedOut) {
      throw new Error(`Antigravity CLI (agy) 执行超时（>${Math.round(req.timeoutMs / 1000)}s）`);
    }

    const parsed = parseAgyOutput(res.stdout);
    if (parsed.isError) {
      const detail = (parsed.errorMessage || res.stderr || res.stdout).trim().slice(0, 800);
      throw new Error(`Antigravity CLI (agy) 错误: ${detail}`);
    }

    if (res.code !== 0) {
      const detail = (res.stderr || res.stdout).trim().slice(0, 800);
      throw new Error(
        `Antigravity CLI (agy) 退出码 ${res.code ?? "null"}${detail ? `: ${detail}` : ""}`
      );
    }

    return {
      reply: parsed.reply,
      sessionId: parsed.sessionId ?? resumeSessionId,
      ...(parsed.usage ? { usage: parsed.usage } : {}),
    };
  }

  private async runWithServerFallback(
    binaryPath: string,
    req: HarnessRunRequest,
    env: NodeJS.ProcessEnv,
    resumeSessionId: string | null
  ): Promise<{ reply: string; sessionId: string | null; usage?: HarnessTokenUsage }> {
    let omitEffort = false;
    try {
      return await this.runOnce(binaryPath, req, env, resumeSessionId, false, omitEffort);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("超时") || msg.includes("ABORTED_BY_USER")) {
        throw err;
      }
      if (!omitEffort && looksLikeEffortConflictError(msg)) {
        omitEffort = true;
        try {
          return await this.runOnce(binaryPath, req, env, resumeSessionId, false, true);
        } catch (retryErr) {
          const retryMsg = retryErr instanceof Error ? retryErr.message : String(retryErr);
          if (
            !retryMsg.includes("超时") &&
            !retryMsg.includes("ABORTED_BY_USER") &&
            looksLikeSharedServerError(retryMsg)
          ) {
            return await this.runOnce(binaryPath, req, env, resumeSessionId, true, true);
          }
          throw retryErr;
        }
      }
      if (looksLikeSharedServerError(msg)) {
        return await this.runOnce(binaryPath, req, env, resumeSessionId, true, omitEffort);
      }
      throw err;
    }
  }

  async run(req: HarnessRunRequest): Promise<HarnessRunResult> {
    const binaryPath = resolveAgyBinary();
    if (!binaryPath) {
      throw new Error("未找到 agy CLI 可执行文件，请先安装 Antigravity CLI。");
    }

    const started = Date.now();
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      PATH: buildRichPath(process.env.PATH),
      WAS_STUDIO_INTERNAL: "1",
      ...(req.extraEnv ?? {}),
    };

    const wantResume = Boolean(req.sessionId && !req.ephemeral);
    if (wantResume && req.sessionId) {
      try {
        const resumed = await this.runWithServerFallback(binaryPath, req, env, req.sessionId);
        return {
          reply: resumed.reply,
          sessionId: resumed.sessionId,
          elapsedMs: Date.now() - started,
          harness: "agy",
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

    const fresh = await this.runWithServerFallback(binaryPath, req, env, null);
    return {
      reply: fresh.reply,
      sessionId: req.ephemeral ? null : fresh.sessionId,
      elapsedMs: Date.now() - started,
      harness: "agy",
      ...(fresh.usage ? { usage: fresh.usage } : {}),
    };
  }
}
