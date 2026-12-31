import { execFile, execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type {
  FetchModelsRequest,
  FetchModelsResult,
  HarnessDetection,
  HarnessId,
  ProviderProfile,
  ProviderTestResult,
} from "../../shared/types.js";
import { AgyRunner, hasAgyOAuthToken, resolveAgyBinary } from "./agy-runner.js";
import { ClaudeRunner } from "./claude-runner.js";
import {
  buildRichPath,
  CodexRunner,
  extractCodexConfigFromToml,
  readLocalCodexConfig,
} from "./codex-runner.js";
import type {
  HarnessRunRequest,
  HarnessRunResult,
  IHarnessRunner,
  IProviderManager,
} from "./interface.js";
import { isRateLimitError } from "./usage-tracker.js";

export interface ProviderManagerOptions {
  /** Directory for isolated per-provider runtime homes (e.g. <userData>/isolated) */
  isolatedRoot?: string;
  /** Optional path to persist providers.json (0600) when callbacks are not provided */
  storeFilePath?: string;
  /** Optional custom loader callback (takes precedence over storeFilePath) */
  loadProviders?: () => ProviderProfile[];
  /** Optional custom saver callback (takes precedence over storeFilePath) */
  saveProviders?: (providers: ProviderProfile[]) => void;
  /** Optional runner overrides */
  runners?: Partial<Record<HarnessId, IHarnessRunner>>;
}

const SYSTEM_DEFAULT_IDS = new Set<string>(["codex-system", "claude-system", "agy-system"]);

export function isModelIncompatibleWithHarness(
  model: string | undefined,
  harness: HarnessId
): boolean {
  const m = (model || "").trim().toLowerCase();
  if (!m) return false;
  if (harness === "agy") {
    // Antigravity OAuth CLI only accepts Gemini / Orchestrator / AGY-hosted Claude IDs
    return /^(?:gpt-|o[134](?:$|-)|codex|deepseek|qwen|kimi|glm-|llama|mistral)/i.test(m);
  }
  if (harness === "codex") {
    return /^(?:gemini-(?:4-|helium|pro-orchestrator)|claude-(?:opus|sonnet|haiku)-\d)/i.test(m);
  }
  if (harness === "claude") {
    return /^(?:gemini-(?:4-|helium|pro-orchestrator))/i.test(m);
  }
  return false;
}

export function createDefaultProviders(now = Date.now()): ProviderProfile[] {
  return [
    {
      id: "codex-system",
      harness: "codex",
      name: "Codex CLI (系统默认 ~/.codex)",
      useSystemDefault: true,
      baseUrl: "",
      apiKey: "",
      model: "",
      reasoningEffort: "",
      wireApi: "responses",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "claude-system",
      harness: "claude",
      name: "Claude Code (系统默认 ~/.claude)",
      useSystemDefault: true,
      baseUrl: "",
      apiKey: "",
      model: "",
      reasoningEffort: "",
      wireApi: "anthropic",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "agy-system",
      harness: "agy",
      name: "Antigravity (本机 OAuth)",
      useSystemDefault: true,
      baseUrl: "",
      apiKey: "",
      model: "",
      reasoningEffort: "",
      wireApi: "agy-oauth",
      agyMode: "auto",
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export const DEFAULT_PROVIDERS: ProviderProfile[] = createDefaultProviders(0);

function cloneProfile(p: ProviderProfile): ProviderProfile {
  return {
    ...p,
    ...(p.extraModels ? { extraModels: { ...p.extraModels } } : {}),
    ...(Array.isArray(p.availableModels) ? { availableModels: [...p.availableModels] } : {}),
  };
}

function normalizeModelList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const id =
      typeof item === "string"
        ? item.trim()
        : item && typeof item === "object"
          ? asTrimmedString((item as Record<string, unknown>).id) ||
            asTrimmedString((item as Record<string, unknown>).name)
          : "";
    if (id && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

function buildModelsEndpoints(rawBaseUrl: string, harness: HarnessId): string[] {
  const fallbackBase =
    harness === "claude" ? "https://api.anthropic.com" : "https://api.openai.com/v1";
  const clean = (rawBaseUrl.trim() || fallbackBase).replace(/\/+$/, "");
  if (/\/v1\/models$/i.test(clean) || /\/models$/i.test(clean)) {
    return [clean];
  }
  if (/\/v\d+(beta\d*)?$/i.test(clean)) {
    return [`${clean}/models`];
  }
  return [`${clean}/v1/models`, `${clean}/models`];
}

function readLocalClaudeEnv(): { baseUrl: string; apiKey: string; model: string } {
  const claudeSettingsPath = path.join(os.homedir(), ".claude", "settings.json");
  if (!fs.existsSync(claudeSettingsPath)) {
    return { baseUrl: "", apiKey: "", model: "" };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(claudeSettingsPath, "utf8")) as Record<string, unknown>;
    const envObj =
      raw.env && typeof raw.env === "object" && !Array.isArray(raw.env)
        ? (raw.env as Record<string, unknown>)
        : {};
    const baseUrl = asTrimmedString(envObj.ANTHROPIC_BASE_URL);
    const apiKey =
      asTrimmedString(envObj.ANTHROPIC_AUTH_TOKEN) || asTrimmedString(envObj.ANTHROPIC_API_KEY);
    const model =
      asTrimmedString(envObj.ANTHROPIC_MODEL) ||
      asTrimmedString(envObj.ANTHROPIC_DEFAULT_SONNET_MODEL) ||
      asTrimmedString(envObj.ANTHROPIC_DEFAULT_OPUS_MODEL) ||
      asTrimmedString(envObj.ANTHROPIC_DEFAULT_HAIKU_MODEL);
    return { baseUrl, apiKey, model };
  } catch {
    return { baseUrl: "", apiKey: "", model: "" };
  }
}

function normalizeUrlForCompare(url: string): string {
  return url.trim().replace(/\/+$/, "").toLowerCase();
}

function normalizeEffort(value: unknown): ProviderProfile["reasoningEffort"] {
  if (typeof value !== "string") return "";
  const v = value.trim().toLowerCase();
  if (v === "low" || v === "medium" || v === "high" || v === "xhigh") {
    return v;
  }
  return "";
}

function asTrimmedString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function redactSecret(text: string, secret?: string): string {
  if (!secret || secret.length < 4) return text;
  return text.split(secret).join("[REDACTED]");
}

function resolveSqliteBinary(): string | null {
  const candidates = ["/usr/bin/sqlite3", "/opt/homebrew/bin/sqlite3", "/usr/local/bin/sqlite3"];
  for (const candidate of candidates) {
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      return candidate;
    } catch {
      // continue
    }
  }
  return null;
}

interface CcSwitchRow {
  id: string;
  app_type: string;
  name: string;
  is_current: number | boolean;
  settings_config: string;
}

export class ProviderManager implements IProviderManager {
  private readonly storeFilePath: string;
  private readonly loadCb?: () => ProviderProfile[];
  private readonly saveCb?: (providers: ProviderProfile[]) => void;
  private readonly runners: Record<HarnessId, IHarnessRunner>;
  private providers: ProviderProfile[];

  constructor(options: ProviderManagerOptions = {}) {
    const defaultBaseDir = path.join(os.homedir(), ".wechat-agent-studio");
    const isolatedRoot = options.isolatedRoot ?? path.join(defaultBaseDir, "isolated");
    this.storeFilePath = options.storeFilePath ?? path.join(defaultBaseDir, "providers.json");
    this.loadCb = options.loadProviders;
    this.saveCb = options.saveProviders;

    this.runners = {
      codex: options.runners?.codex ?? new CodexRunner(isolatedRoot),
      claude: options.runners?.claude ?? new ClaudeRunner(isolatedRoot),
      agy: options.runners?.agy ?? new AgyRunner(),
    };

    this.providers = this.loadInitialProviders();
  }

  private loadInitialProviders(): ProviderProfile[] {
    let loaded: ProviderProfile[] = [];
    if (this.loadCb) {
      try {
        const res = this.loadCb();
        if (Array.isArray(res)) loaded = res.map(cloneProfile);
      } catch {
        loaded = [];
      }
    } else if (fs.existsSync(this.storeFilePath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(this.storeFilePath, "utf8")) as unknown;
        if (Array.isArray(parsed)) {
          loaded = (parsed as ProviderProfile[]).map(cloneProfile);
        }
      } catch {
        loaded = [];
      }
    }

    const defaults = createDefaultProviders();
    const existingIds = new Set(loaded.map((p) => p.id));
    let mutated = false;
    for (const def of defaults) {
      if (!existingIds.has(def.id)) {
        loaded.push(def);
        mutated = true;
      }
    }

    if (mutated && (this.saveCb || fs.existsSync(path.dirname(this.storeFilePath)))) {
      try {
        this.persist(loaded);
      } catch {
        // Best-effort initial seed save
      }
    }

    return loaded;
  }

  private persist(list: ProviderProfile[] = this.providers): void {
    const snapshot = list.map(cloneProfile);
    if (this.saveCb) {
      this.saveCb(snapshot);
      return;
    }

    const dir = path.dirname(this.storeFilePath);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const tmpPath = `${this.storeFilePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, `${JSON.stringify(snapshot, null, 2)}\n`, {
      encoding: "utf8",
      mode: 0o600,
    });
    fs.chmodSync(tmpPath, 0o600);
    fs.renameSync(tmpPath, this.storeFilePath);
    fs.chmodSync(this.storeFilePath, 0o600);
  }

  reload(): ProviderProfile[] {
    this.providers = this.loadInitialProviders();
    return this.listProviders();
  }

  listProviders(): ProviderProfile[] {
    return this.providers.map(cloneProfile);
  }

  getProvider(id: string): ProviderProfile | undefined {
    const found = this.providers.find((p) => p.id === id);
    return found ? cloneProfile(found) : undefined;
  }

  getActiveProvider(harness: HarnessId, activeIds: Record<HarnessId, string>): ProviderProfile {
    const wantedId = activeIds?.[harness];
    if (wantedId) {
      const exact = this.providers.find((p) => p.id === wantedId && p.harness === harness);
      if (exact) return cloneProfile(exact);
    }

    const systemId = `${harness}-system`;
    const systemDef = this.providers.find((p) => p.id === systemId && p.harness === harness);
    if (systemDef) return cloneProfile(systemDef);

    const anyForHarness = this.providers.find((p) => p.harness === harness);
    if (anyForHarness) return cloneProfile(anyForHarness);

    const fallback = createDefaultProviders().find((p) => p.harness === harness)!;
    this.providers.push(fallback);
    this.persist();
    return cloneProfile(fallback);
  }

  upsertProvider(
    profile: Omit<ProviderProfile, "createdAt" | "updatedAt"> & { createdAt?: number }
  ): ProviderProfile {
    const now = Date.now();
    const id = profile.id?.trim() || `${profile.harness}-${crypto.randomUUID().slice(0, 8)}`;
    const idx = this.providers.findIndex((p) => p.id === id);
    const existing = idx >= 0 ? this.providers[idx] : undefined;

    const cleanExtraModels =
      profile.extraModels &&
      (profile.extraModels.haiku || profile.extraModels.sonnet || profile.extraModels.opus)
        ? {
            ...(profile.extraModels.haiku?.trim()
              ? { haiku: profile.extraModels.haiku.trim() }
              : {}),
            ...(profile.extraModels.sonnet?.trim()
              ? { sonnet: profile.extraModels.sonnet.trim() }
              : {}),
            ...(profile.extraModels.opus?.trim()
              ? { opus: profile.extraModels.opus.trim() }
              : {}),
          }
        : undefined;

    const cleanAvailableModels = Array.isArray(profile.availableModels)
      ? normalizeModelList(profile.availableModels)
      : existing?.availableModels;

    const record: ProviderProfile = {
      id,
      harness: profile.harness,
      name: profile.name.trim() || id,
      useSystemDefault: Boolean(profile.useSystemDefault),
      baseUrl: (profile.baseUrl ?? "").trim(),
      apiKey: (profile.apiKey ?? "").trim(),
      model: (profile.model ?? "").trim(),
      reasoningEffort: normalizeEffort(profile.reasoningEffort),
      ...(cleanExtraModels ? { extraModels: cleanExtraModels } : {}),
      ...(profile.wireApi ? { wireApi: profile.wireApi } : {}),
      ...(profile.agyMode ? { agyMode: profile.agyMode } : {}),
      ...(profile.extraSettingsJson?.trim()
        ? { extraSettingsJson: profile.extraSettingsJson.trim() }
        : {}),
      ...(cleanAvailableModels && cleanAvailableModels.length > 0
        ? { availableModels: cleanAvailableModels }
        : {}),
      createdAt: existing?.createdAt ?? profile.createdAt ?? now,
      updatedAt: now,
    };

    if (idx >= 0) {
      this.providers[idx] = record;
    } else {
      this.providers.push(record);
    }

    this.persist();
    return cloneProfile(record);
  }

  deleteProvider(id: string): void {
    if (SYSTEM_DEFAULT_IDS.has(id)) {
      throw new Error(`不能删除内置系统默认 Provider (${id})`);
    }
    const next = this.providers.filter((p) => p.id !== id);
    if (next.length !== this.providers.length) {
      this.providers = next;
      this.persist();
    }
  }

  async detectAll(): Promise<HarnessDetection[]> {
    return Promise.all([
      this.runners.codex.detect(),
      this.runners.claude.detect(),
      this.runners.agy.detect(),
    ]);
  }

  private upsertImportedProfile(
    candidate: Omit<ProviderProfile, "id" | "createdAt" | "updatedAt"> & { preferredId?: string }
  ): ProviderProfile {
    const candidateNameLower = candidate.name.trim().toLowerCase();
    const candidateUrlNorm = normalizeUrlForCompare(candidate.baseUrl);
    const candidateModel = candidate.model.trim();

    const match = this.providers.find((existing) => {
      if (existing.harness !== candidate.harness) return false;
      if (candidate.preferredId && existing.id === candidate.preferredId) return true;
      if (existing.name.trim().toLowerCase() === candidateNameLower) return true;
      if (
        !existing.useSystemDefault &&
        !candidate.useSystemDefault &&
        candidateUrlNorm !== "" &&
        normalizeUrlForCompare(existing.baseUrl) === candidateUrlNorm &&
        existing.model.trim() === candidateModel
      ) {
        return true;
      }
      return false;
    });

    const id =
      match?.id ??
      candidate.preferredId ??
      `imported-${candidate.harness}-${crypto.randomUUID().slice(0, 8)}`;

    // Preserve existing apiKey/name if the matched record already has them and candidate left them blank
    const effectiveApiKey = candidate.apiKey.trim() || match?.apiKey || "";
    const effectiveName = match?.name || candidate.name;

    return this.upsertProvider({
      id,
      harness: candidate.harness,
      name: effectiveName,
      useSystemDefault: candidate.useSystemDefault,
      baseUrl: candidate.baseUrl,
      apiKey: effectiveApiKey,
      model: candidate.model,
      reasoningEffort: candidate.reasoningEffort,
      extraModels: candidate.extraModels ?? match?.extraModels,
      wireApi: candidate.wireApi ?? match?.wireApi,
      agyMode: candidate.agyMode ?? match?.agyMode,
      extraSettingsJson: candidate.extraSettingsJson ?? match?.extraSettingsJson,
      availableModels: candidate.availableModels ?? match?.availableModels,
      createdAt: match?.createdAt,
    });
  }

  async importFromLocalSystem(): Promise<{ imported: ProviderProfile[]; notes: string[] }> {
    const importedMap = new Map<string, ProviderProfile>();
    const notes: string[] = [];

    // 1. Non-destructively read ~/.codex/config.toml (+ optional ~/.codex/auth.json)
    try {
      const codexCfg = readLocalCodexConfig();
      if (codexCfg.configExists && (codexCfg.baseUrl || codexCfg.apiKey || codexCfg.model)) {
        const displayLabel = codexCfg.providerDisplayName || codexCfg.modelProvider || "config.toml";
        const saved = this.upsertImportedProfile({
          harness: "codex",
          name: `本机 Codex (${displayLabel})`,
          useSystemDefault: false,
          baseUrl: codexCfg.baseUrl,
          apiKey: codexCfg.apiKey,
          model: codexCfg.model,
          reasoningEffort: codexCfg.reasoningEffort,
          wireApi: codexCfg.wireApi,
        });
        importedMap.set(saved.id, saved);
        notes.push(
          `Codex: 已从 ~/.codex/config.toml 导入「${saved.name}」（model=${saved.model || "默认"}, baseUrl=${saved.baseUrl || "默认"}, 凭据=${saved.apiKey ? "已读取" : "未发现"}）`
        );
      } else {
        notes.push("Codex: 未在 ~/.codex/config.toml 发现自定义 Provider 配置");
      }
    } catch (err) {
      notes.push(`Codex: 读取 ~/.codex/config.toml 失败（${err instanceof Error ? err.message : String(err)}）`);
    }

    // 2. Non-destructively read ~/.claude/settings.json
    try {
      const claudeSettingsPath = path.join(os.homedir(), ".claude", "settings.json");
      if (fs.existsSync(claudeSettingsPath)) {
        const raw = JSON.parse(fs.readFileSync(claudeSettingsPath, "utf8")) as Record<
          string,
          unknown
        >;
        const envObj =
          raw.env && typeof raw.env === "object" && !Array.isArray(raw.env)
            ? (raw.env as Record<string, unknown>)
            : {};
        const baseUrl = asTrimmedString(envObj.ANTHROPIC_BASE_URL);
        const apiKey =
          asTrimmedString(envObj.ANTHROPIC_AUTH_TOKEN) ||
          asTrimmedString(envObj.ANTHROPIC_API_KEY);
        const haiku = asTrimmedString(envObj.ANTHROPIC_DEFAULT_HAIKU_MODEL);
        const sonnet = asTrimmedString(envObj.ANTHROPIC_DEFAULT_SONNET_MODEL);
        const opus = asTrimmedString(envObj.ANTHROPIC_DEFAULT_OPUS_MODEL);
        const primaryModel = asTrimmedString(envObj.ANTHROPIC_MODEL) || sonnet || opus || haiku;

        if (baseUrl || apiKey || primaryModel) {
          const saved = this.upsertImportedProfile({
            harness: "claude",
            name: "本机 Claude (settings.json)",
            useSystemDefault: false,
            baseUrl,
            apiKey,
            model: primaryModel,
            reasoningEffort: normalizeEffort(raw.effortLevel),
            extraModels: haiku || sonnet || opus ? { haiku, sonnet, opus } : undefined,
            wireApi: "anthropic",
          });
          importedMap.set(saved.id, saved);
          const proxyHint = baseUrl.includes("127.0.0.1") || baseUrl.includes("localhost")
            ? "（本地代理地址）"
            : "";
          notes.push(
            `Claude: 已从 ~/.claude/settings.json 导入「${saved.name}」（baseUrl=${saved.baseUrl || "默认"}${proxyHint}, model=${saved.model || "默认"}, 凭据=${saved.apiKey ? "已读取" : "未发现"}）`
          );
        } else {
          notes.push("Claude: ~/.claude/settings.json 中未发现自定义 env Provider");
        }
      } else {
        notes.push("Claude: 未发现 ~/.claude/settings.json");
      }
    } catch (err) {
      notes.push(`Claude: 读取 ~/.claude/settings.json 失败（${err instanceof Error ? err.message : String(err)}）`);
    }

    // 3. Non-destructively read ALL ~/.cc-switch/cc-switch.db claude & codex entries
    try {
      const ccSwitchDbPath = path.join(os.homedir(), ".cc-switch", "cc-switch.db");
      if (fs.existsSync(ccSwitchDbPath)) {
        const sqliteBin = resolveSqliteBinary();
        if (!sqliteBin) {
          notes.push("cc-switch: 检测到 ~/.cc-switch/cc-switch.db，但系统未安装 sqlite3 命令");
        } else {
          const sql =
            "SELECT id, app_type, name, is_current, settings_config FROM providers WHERE app_type IN ('claude', 'codex') ORDER BY is_current DESC, sort_index ASC;";
          const rawJson = execFileSync(sqliteBin, ["-readonly", "-json", ccSwitchDbPath, sql], {
            encoding: "utf8",
            timeout: 5000,
            maxBuffer: 8 * 1024 * 1024,
          }).trim();

          const rows = rawJson ? (JSON.parse(rawJson) as CcSwitchRow[]) : [];
          let ccCount = 0;

          for (const row of rows) {
            if (!row.settings_config) continue;
            let sc: Record<string, unknown>;
            try {
              const parsed = JSON.parse(row.settings_config) as unknown;
              if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) continue;
              sc = parsed as Record<string, unknown>;
            } catch {
              continue;
            }

            const rowLabel = asTrimmedString(row.name) || row.id;
            const currentTag = row.is_current ? " · 当前" : "";
            if (row.app_type === "claude") {
              const envObj =
                sc.env && typeof sc.env === "object" && !Array.isArray(sc.env)
                  ? (sc.env as Record<string, unknown>)
                  : {};
              const baseUrl = asTrimmedString(envObj.ANTHROPIC_BASE_URL);
              const apiKey =
                asTrimmedString(envObj.ANTHROPIC_AUTH_TOKEN) ||
                asTrimmedString(envObj.ANTHROPIC_API_KEY);
              const haiku = asTrimmedString(envObj.ANTHROPIC_DEFAULT_HAIKU_MODEL);
              const sonnet = asTrimmedString(envObj.ANTHROPIC_DEFAULT_SONNET_MODEL);
              const opus = asTrimmedString(envObj.ANTHROPIC_DEFAULT_OPUS_MODEL);
              const model = asTrimmedString(envObj.ANTHROPIC_MODEL) || sonnet || opus || haiku;

              if (baseUrl || apiKey || model) {
                const saved = this.upsertImportedProfile({
                  harness: "claude",
                  name: `${rowLabel} (cc-switch)`,
                  useSystemDefault: false,
                  baseUrl,
                  apiKey,
                  model,
                  reasoningEffort: normalizeEffort(sc.effortLevel),
                  extraModels: haiku || sonnet || opus ? { haiku, sonnet, opus } : undefined,
                  wireApi: "anthropic",
                });
                importedMap.set(saved.id, saved);
                ccCount += 1;
              }
            } else if (row.app_type === "codex") {
              const configToml = typeof sc.config === "string" ? sc.config : "";
              const authObj =
                sc.auth && typeof sc.auth === "object" && !Array.isArray(sc.auth)
                  ? (sc.auth as Record<string, unknown>)
                  : null;
              const extracted = extractCodexConfigFromToml(configToml, authObj);

              if (extracted.baseUrl || extracted.apiKey || extracted.model) {
                const saved = this.upsertImportedProfile({
                  harness: "codex",
                  name: `${rowLabel} (cc-switch)`,
                  useSystemDefault: false,
                  baseUrl: extracted.baseUrl,
                  apiKey: extracted.apiKey,
                  model: extracted.model,
                  reasoningEffort: extracted.reasoningEffort,
                  wireApi: extracted.wireApi,
                });
                importedMap.set(saved.id, saved);
                ccCount += 1;
              }
            }
            void currentTag;
          }

          if (ccCount > 0) {
            notes.push(`cc-switch: 已从 ~/.cc-switch/cc-switch.db 全量导入/同步 ${ccCount} 个 Claude/Codex 配置`);
          } else {
            notes.push("cc-switch: 已扫描 ~/.cc-switch/cc-switch.db，未发现有效的 claude/codex 条目");
          }
        }
      }
    } catch (err) {
      notes.push(`cc-switch: 读取 ~/.cc-switch/cc-switch.db 失败（${err instanceof Error ? err.message : String(err)}）`);
    }

    // 4. Check Antigravity (agy) OAuth status and create/update profile
    try {
      const agyDetection = await this.runners.agy.detect();
      const oauthReady = hasAgyOAuthToken();
      if (agyDetection.installed || oauthReady) {
        const saved = this.upsertImportedProfile({
          preferredId: "agy-system",
          harness: "agy",
          name: "Antigravity (本机 OAuth)",
          useSystemDefault: true,
          baseUrl: "",
          apiKey: "",
          model: "",
          reasoningEffort: "",
          wireApi: "agy-oauth",
          agyMode: "auto",
        });
        importedMap.set(saved.id, saved);
        notes.push(
          oauthReady
            ? `Antigravity: 已检测到本机 OAuth 凭证并更新「${saved.name}」`
            : `Antigravity: 已检测到 agy CLI，但尚未登录 OAuth（请运行 agy login）`
        );
      } else {
        notes.push("Antigravity: 未检测到 agy CLI 或本机 OAuth 凭证");
      }
    } catch (err) {
      notes.push(`Antigravity: 检测失败（${err instanceof Error ? err.message : String(err)}）`);
    }

    return {
      imported: Array.from(importedMap.values()),
      notes,
    };
  }

  async fetchModels(req: FetchModelsRequest): Promise<FetchModelsResult> {
    const existing = req.providerId ? this.getProvider(req.providerId) : undefined;
    const harness = req.harness || existing?.harness || "codex";

    const cacheOnExisting = (models: string[]) => {
      if (!existing || models.length === 0) return;
      this.upsertProvider({
        ...existing,
        availableModels: models,
      });
    };

    if (harness === "agy") {
      const agyBin = resolveAgyBinary();
      if (!agyBin) {
        return { ok: false, models: [], error: "未检测到 agy CLI，无法拉取 Antigravity 模型列表。" };
      }
      return new Promise<FetchModelsResult>((resolve) => {
        execFile(
          agyBin,
          ["models"],
          {
            cwd: os.homedir(),
            env: { ...process.env, PATH: buildRichPath(process.env.PATH) },
            timeout: 15_000,
            maxBuffer: 2 * 1024 * 1024,
          },
          (err, stdout, stderr) => {
            if (err) {
              const msg = (stderr || stdout || err.message).trim().slice(0, 300);
              resolve({ ok: false, models: [], error: `agy models 执行失败：${msg}` });
              return;
            }
            const parsed: string[] = [];
            const seen = new Set<string>();
            for (const rawLine of String(stdout || "").split(/\r?\n/)) {
              const line = rawLine.trim();
              if (!line || line.startsWith("Fetching ") || line.startsWith("Available ")) continue;
              const id = line.split(/\t|\s{2,}/)[0]?.trim() || "";
              if (id && /^[a-zA-Z0-9._:/-]+$/.test(id) && !seen.has(id)) {
                seen.add(id);
                parsed.push(id);
              }
            }
            if (parsed.length === 0) {
              resolve({ ok: false, models: [], error: "agy models 未返回可识别的模型 ID。" });
              return;
            }
            cacheOnExisting(parsed);
            resolve({ ok: true, models: parsed, source: "agy models" });
          }
        );
      });
    }

    const useSystem = req.useSystemDefault ?? existing?.useSystemDefault ?? false;
    let baseUrl = asTrimmedString(req.baseUrl) || asTrimmedString(existing?.baseUrl);
    let apiKey = asTrimmedString(req.apiKey) || asTrimmedString(existing?.apiKey);

    if (useSystem || (!baseUrl && !apiKey)) {
      if (harness === "codex") {
        const localCodex = readLocalCodexConfig();
        if (!baseUrl) baseUrl = localCodex.baseUrl;
        if (!apiKey) apiKey = localCodex.apiKey;
      } else if (harness === "claude") {
        const localClaude = readLocalClaudeEnv();
        if (!baseUrl) baseUrl = localClaude.baseUrl;
        if (!apiKey) apiKey = localClaude.apiKey;
      }
    }

    const endpoints = buildModelsEndpoints(baseUrl, harness);
    let lastError = "未获取到模型列表";

    for (const url of endpoints) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12_000);
      try {
        const headers: Record<string, string> = {
          Accept: "application/json",
        };
        if (apiKey) {
          headers.Authorization = `Bearer ${apiKey}`;
          if (harness === "claude") {
            headers["x-api-key"] = apiKey;
            headers["anthropic-version"] = "2023-06-01";
          }
        } else if (harness === "claude") {
          headers["anthropic-version"] = "2023-06-01";
        }

        const res = await fetch(url, {
          method: "GET",
          headers,
          signal: controller.signal,
        });

        const text = await res.text();
        if (!res.ok) {
          lastError = redactSecret(
            `HTTP ${res.status} (${url}): ${text.replace(/\s+/g, " ").trim().slice(0, 220)}`,
            apiKey
          );
          continue;
        }

        let json: unknown;
        try {
          json = JSON.parse(text);
        } catch {
          lastError = `接口返回非 JSON (${url})`;
          continue;
        }

        const obj = json && typeof json === "object" && !Array.isArray(json)
          ? (json as Record<string, unknown>)
          : null;
        const rawItems = Array.isArray(json)
          ? json
          : Array.isArray(obj?.data)
            ? obj.data
            : Array.isArray(obj?.models)
              ? obj.models
              : [];

        const models = normalizeModelList(rawItems).sort((a, b) => a.localeCompare(b));
        if (models.length === 0) {
          lastError = `接口 ${url} 响应成功但模型列表为空`;
          continue;
        }

        cacheOnExisting(models);
        return { ok: true, models, source: url };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        lastError = redactSecret(`请求 ${url} 失败：${msg}`, apiKey);
      } finally {
        clearTimeout(timer);
      }
    }

    return { ok: false, models: [], error: lastError };
  }

  async runWithHarness(
    harness: HarnessId,
    activeIds: Record<HarnessId, string>,
    req: Omit<HarnessRunRequest, "provider"> & {
      providerIdOverride?: string;
      modelOverride?: string;
      reasoningEffortOverride?: "low" | "medium" | "high" | "xhigh";
      fallbackOnRateLimit?: boolean;
      fallbackPrompt?: string;
      onRateLimit?: (info: { harness: HarnessId; providerId: string; message: string }) => void;
      onFallback?: (info: {
        harness: HarnessId;
        fromProvider: string;
        toProvider: string;
        reason: string;
      }) => void;
    }
  ): Promise<HarnessRunResult> {
    const candidateOverride = req.providerIdOverride
      ? this.getProvider(req.providerIdOverride)
      : undefined;
    const baseProvider =
      (candidateOverride && candidateOverride.harness === harness ? candidateOverride : undefined) ||
      this.getActiveProvider(harness, activeIds);
    const provider: ProviderProfile = cloneProfile(baseProvider);
    const incomingModel = req.modelOverride?.trim() || "";
    const droppedStaleModel = Boolean(
      incomingModel && isModelIncompatibleWithHarness(incomingModel, harness)
    );
    if (incomingModel && !droppedStaleModel) {
      provider.model = incomingModel;
    }
    if (req.reasoningEffortOverride && !(droppedStaleModel && harness === "agy")) {
      provider.reasoningEffort = req.reasoningEffortOverride;
    }
    const runner = this.runners[harness];
    if (!runner) {
      throw new Error(`不支持的 Harness: ${harness}`);
    }
    const {
      providerIdOverride: _p,
      modelOverride: _m,
      reasoningEffortOverride: _e,
      fallbackOnRateLimit,
      fallbackPrompt,
      onRateLimit,
      onFallback,
      ...runReq
    } = req;

    try {
      return await runner.run({
        ...runReq,
        provider,
      });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      if (isRateLimitError(errMsg) && !runReq.signal?.aborted) {
        onRateLimit?.({ harness, providerId: provider.id, message: errMsg });

        if (fallbackOnRateLimit) {
          // 1. Prefer another configured provider for the same harness
          const sameHarnessBackup = this.providers.find(
            (p) => p.harness === harness && p.id !== provider.id
          );
          // 2. Otherwise fall back to another harness's active provider when we have a safe standalone prompt
          const canSwitchHarness = !runReq.sessionId || Boolean(fallbackPrompt);
          let backupProvider: ProviderProfile | undefined = sameHarnessBackup
            ? cloneProfile(sameHarnessBackup)
            : undefined;
          let backupHarness: HarnessId = harness;

          if (!backupProvider && canSwitchHarness) {
            const altHarnesses: HarnessId[] = (["codex", "claude", "agy"] as HarnessId[]).filter(
              (h) => h !== harness
            );
            for (const altH of altHarnesses) {
              const cand = this.getActiveProvider(altH, activeIds);
              if (cand && this.runners[altH]) {
                backupProvider = cloneProfile(cand);
                backupHarness = altH;
                break;
              }
            }
          }

          if (backupProvider && (!runReq.sessionId || Boolean(fallbackPrompt))) {
            const backupRunner = this.runners[backupHarness];
            onFallback?.({
              harness: backupHarness,
              fromProvider: `${harness}/${provider.name}`,
              toProvider: `${backupHarness}/${backupProvider.name}`,
              reason: errMsg.slice(0, 140),
            });
            return backupRunner.run({
              ...runReq,
              prompt: fallbackPrompt || runReq.prompt,
              sessionId: null,
              provider: backupProvider,
            });
          }
        }
      }
      throw err;
    }
  }

  async testProvider(providerId: string, workspaceDir: string): Promise<ProviderTestResult> {
    const provider = this.getProvider(providerId);
    if (!provider) {
      return {
        ok: false,
        latencyMs: 0,
        error: `未找到 Provider: ${providerId}`,
      };
    }

    const runner = this.runners[provider.harness];
    if (!runner) {
      return {
        ok: false,
        latencyMs: 0,
        error: `不支持的 Harness: ${provider.harness}`,
      };
    }

    const started = Date.now();
    try {
      const res = await runner.run({
        provider,
        workspaceDir,
        prompt: "请只回复两个字：联通",
        sandboxMode: "read-only",
        networkAccess: false,
        timeoutMs: 30_000,
        ephemeral: true,
      });
      const preview = res.reply.replace(/\s+/g, " ").trim().slice(0, 120);
      return {
        ok: true,
        latencyMs: Date.now() - started,
        replyPreview: preview || "(空响应)",
      };
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        latencyMs: Date.now() - started,
        error: redactSecret(rawMsg, provider.apiKey).slice(0, 500),
      };
    }
  }
}
