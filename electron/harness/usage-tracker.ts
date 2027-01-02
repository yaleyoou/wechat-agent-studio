import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type {
  HarnessBalanceInfo,
  HarnessId,
  HarnessQuotaWindow,
  HarnessUsageSnapshot,
} from "../../shared/types.js";
import { resolveAgyBinary } from "./agy-runner.js";
import { buildRichPath, readLocalCodexConfig } from "./codex-runner.js";

const CACHE_TTL_MS = 3 * 60 * 1000;
const RELAY_FETCH_TIMEOUT_MS = 6500;
const NEW_API_QUOTA_PER_USD = 500_000;

const RATE_LIMIT_RE =
  /(?:\b429\b|rate[\s_-]?limit|too many requests|quota[\s_-]?exceeded|weekly limit|five hour limit|hit your limit|usage limit|resource_exhausted|overloaded|capacity exhausted|限流|配额已满|额度已用完)/i;

export interface ActiveUsageProviderInfo {
  name?: string;
  baseUrl?: string;
  apiKey?: string;
  useSystemDefault?: boolean;
}

export interface HarnessUsageTrackerOptions {
  resolveActiveProvider?: (harness: "codex" | "claude") => ActiveUsageProviderInfo | null;
  fetchImpl?: typeof fetch;
  homeDir?: string;
}

export function isRateLimitError(errorMsg: string): boolean {
  return RATE_LIMIT_RE.test(String(errorMsg || ""));
}

/**
 * Pure parser for `agy usage` CLI tab-separated output (zero credential access):
 * Example lines:
 *   Gemini Models\tWeekly Limit Remaining\t49%\t2027-01-06T15:10:08Z
 *   Gemini Models\tFive Hour Limit Remaining\t63%\t2026-12-31T09:52:39Z
 *   Claude and GPT models\tFive Hour Limit Remaining\t100%\t
 */
export function parseAgyUsageOutput(stdout: string): HarnessQuotaWindow[] {
  const windows: HarnessQuotaWindow[] = [];
  for (const rawLine of String(stdout || "").split(/\r?\n/)) {
    const line = rawLine.trimEnd();
    if (!line.trim()) continue;
    const cols = line.includes("\t")
      ? line.split("\t").map((c) => c.trim())
      : line.split(/\s{2,}/).map((c) => c.trim());
    if (cols.length < 3) continue;
    const group = cols[0];
    const label = cols[1];
    const pctMatch = cols[2].match(/(\d+(?:\.\d+)?)\s*%/);
    if (!group || !label || !pctMatch) continue;
    const num = Math.max(0, Math.min(100, Math.round(Number(pctMatch[1]))));
    const isRemaining = /remaining|left|剩余/i.test(label);
    const remainingPct = isRemaining ? num : 100 - num;
    const usedPct = 100 - remainingPct;
    const resetsAt = cols[3] && cols[3].trim() ? cols[3].trim() : null;
    windows.push({
      group,
      label,
      remainingPct,
      usedPct,
      resetsAt,
    });
  }
  return windows;
}

function asFiniteNumber(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim()) {
    const n = Number(v.trim());
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Pure parser for common API relay / official balance endpoints:
 * - Sub2API / MLSysAPI / CC-Switch `/v1/usage`
 * - DeepSeek `/user/balance`
 * - OpenAI / One-API / New-API `/v1/dashboard/billing/subscription` (+ optional usage cents)
 * - New-API `/api/usage/token/`
 */
export function parseRelayUsagePayload(
  raw: unknown,
  usedUsdOverride?: number | null
): HarnessBalanceInfo | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  // 1) DeepSeek `/user/balance`: { is_available: true, balance_infos: [{ currency, total_balance }] }
  if (Array.isArray(obj.balance_infos) && obj.balance_infos.length > 0) {
    const first = obj.balance_infos.find(
      (b) => b && typeof b === "object" && asFiniteNumber((b as Record<string, unknown>).total_balance) !== null
    ) as Record<string, unknown> | undefined;
    if (first) {
      const rem = asFiniteNumber(first.total_balance);
      if (rem !== null) {
        return {
          remaining: roundMoney(rem),
          unit: typeof first.currency === "string" && first.currency.trim() ? first.currency.trim() : "CNY",
          planName: "DeepSeek 余额",
        };
      }
    }
  }

  // 2) Sub2API / MLSysAPI / CC-Switch `/v1/usage`
  const quotaObj =
    obj.quota && typeof obj.quota === "object" && !Array.isArray(obj.quota)
      ? (obj.quota as Record<string, unknown>)
      : null;
  const usageObj =
    obj.usage && typeof obj.usage === "object" && !Array.isArray(obj.usage)
      ? (obj.usage as Record<string, unknown>)
      : null;
  const todayObj =
    usageObj?.today && typeof usageObj.today === "object" && !Array.isArray(usageObj.today)
      ? (usageObj.today as Record<string, unknown>)
      : null;
  const todayCost =
    asFiniteNumber(todayObj?.actual_cost) ?? asFiniteNumber(todayObj?.cost) ?? null;

  const directRemaining =
    asFiniteNumber(obj.remaining) ??
    asFiniteNumber(quotaObj?.remaining) ??
    asFiniteNumber(obj.balance) ??
    asFiniteNumber(obj.total_available) ??
    asFiniteNumber(obj.soft_limit_usd_remaining);

  const quotaLimit =
    asFiniteNumber(quotaObj?.limit) ??
    asFiniteNumber(quotaObj?.total) ??
    asFiniteNumber(obj.total_granted) ??
    asFiniteNumber(obj.hard_limit_usd) ??
    asFiniteNumber(obj.system_hard_limit_usd);

  const quotaUsed =
    asFiniteNumber(quotaObj?.used) ??
    asFiniteNumber(obj.total_used) ??
    (usedUsdOverride !== undefined && usedUsdOverride !== null ? usedUsdOverride : null);

  const unitRaw =
    (typeof obj.unit === "string" && obj.unit.trim()) ||
    (typeof quotaObj?.unit === "string" && quotaObj.unit.trim()) ||
    "USD";
  const planName =
    typeof obj.planName === "string" && obj.planName.trim()
      ? obj.planName.trim()
      : typeof obj.plan_name === "string" && obj.plan_name.trim()
        ? obj.plan_name.trim()
        : null;

  if (directRemaining !== null) {
    const total = quotaLimit !== null && quotaLimit > 0 ? roundMoney(quotaLimit) : null;
    const used =
      quotaUsed !== null && quotaUsed >= 0
        ? roundMoney(quotaUsed)
        : total !== null
          ? roundMoney(Math.max(0, total - directRemaining))
          : null;
    return {
      remaining: roundMoney(Math.max(0, directRemaining)),
      total,
      used,
      todayCost: todayCost !== null && todayCost >= 0 ? roundMoney(todayCost) : null,
      unit: unitRaw,
      planName,
      unlimited: obj.unlimited_quota === true,
    };
  }

  // 3) OpenAI / One-API / New-API `/v1/dashboard/billing/subscription` with hard_limit_usd (+ optional usage)
  if (quotaLimit !== null && quotaLimit > 0) {
    const used = quotaUsed !== null && quotaUsed >= 0 ? quotaUsed : 0;
    return {
      remaining: roundMoney(Math.max(0, quotaLimit - used)),
      total: roundMoney(quotaLimit),
      used: roundMoney(used),
      todayCost: todayCost !== null && todayCost >= 0 ? roundMoney(todayCost) : null,
      unit: unitRaw,
      planName,
    };
  }

  // 4) New-API `/api/usage/token/`: { code: true, data: { total_available, total_granted, total_used, unlimited_quota } }
  if (obj.data && typeof obj.data === "object" && !Array.isArray(obj.data)) {
    const d = obj.data as Record<string, unknown>;
    if (d.unlimited_quota === true) {
      return {
        remaining: 0,
        unit: "USD",
        planName: typeof d.name === "string" ? d.name : "无限额度",
        unlimited: true,
      };
    }
    const rawAvail = asFiniteNumber(d.total_available);
    const rawGrant = asFiniteNumber(d.total_granted);
    const rawUsed = asFiniteNumber(d.total_used);
    if (rawAvail !== null || rawGrant !== null) {
      // New-API returns token quota units (500,000 = $1 USD) when numbers are large
      const scale =
        (rawGrant !== null && rawGrant >= 10_000) || (rawAvail !== null && rawAvail >= 10_000)
          ? NEW_API_QUOTA_PER_USD
          : 1;
      const total = rawGrant !== null && rawGrant > 0 ? roundMoney(rawGrant / scale) : null;
      const used = rawUsed !== null && rawUsed >= 0 ? roundMoney(rawUsed / scale) : null;
      const remaining =
        rawAvail !== null
          ? roundMoney(Math.max(0, rawAvail / scale))
          : total !== null && used !== null
            ? roundMoney(Math.max(0, total - used))
            : 0;
      return {
        remaining,
        total,
        used,
        unit: "USD",
        planName: typeof d.name === "string" && d.name.trim() ? d.name.trim() : null,
      };
    }
  }

  return null;
}

/**
 * Pure parser for Official Codex rollout JSONL `token_count.rate_limits` lines.
 */
export function parseCodexRolloutRateLimits(rawJsonl: string): HarnessQuotaWindow[] {
  const lines = String(rawJsonl || "").split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (!line || !line.includes("rate_limits")) continue;
    try {
      const parsed = JSON.parse(line) as {
        type?: string;
        payload?: {
          type?: string;
          rate_limits?: {
            primary?: { used_percent?: number; window_minutes?: number; resets_at?: number };
            secondary?: { used_percent?: number; window_minutes?: number; resets_at?: number };
          };
        };
      };
      const rl = parsed?.payload?.rate_limits;
      if (!rl || typeof rl !== "object") continue;
      const out: HarnessQuotaWindow[] = [];
      const pushWin = (
        bucket: { used_percent?: number; window_minutes?: number; resets_at?: number } | undefined,
        fallbackLabel: string
      ) => {
        if (!bucket || typeof bucket.used_percent !== "number" || !Number.isFinite(bucket.used_percent)) {
          return;
        }
        const usedPct = Math.max(0, Math.min(100, Math.round(bucket.used_percent)));
        const remainingPct = 100 - usedPct;
        const mins = bucket.window_minutes;
        const label =
          mins === 300
            ? "Five Hour Limit Remaining"
            : mins === 10080
              ? "Weekly Limit Remaining"
              : fallbackLabel;
        const resetsAt =
          typeof bucket.resets_at === "number" && Number.isFinite(bucket.resets_at)
            ? new Date(bucket.resets_at > 1e12 ? bucket.resets_at : bucket.resets_at * 1000).toISOString()
            : null;
        out.push({
          group: "Codex",
          label,
          remainingPct,
          usedPct,
          resetsAt,
        });
      };
      pushWin(rl.primary, "Five Hour Limit Remaining");
      pushWin(rl.secondary, "Weekly Limit Remaining");
      if (out.length > 0) return out;
    } catch {
      // ignore malformed line
    }
  }
  return [];
}

function normalizeRelayOrigin(baseUrl: string): string | null {
  const clean = (baseUrl || "").trim().replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(clean)) return null;
  return clean.replace(/\/v\d+(?:beta\d*)?$/i, "");
}

function readLocalClaudeSettingsFallback(homeDir: string): { baseUrl: string; apiKey: string } {
  const p = path.join(homeDir, ".claude", "settings.json");
  if (!fs.existsSync(p)) return { baseUrl: "", apiKey: "" };
  try {
    const raw = JSON.parse(fs.readFileSync(p, "utf8")) as Record<string, unknown>;
    const envObj =
      raw.env && typeof raw.env === "object" && !Array.isArray(raw.env)
        ? (raw.env as Record<string, unknown>)
        : {};
    const baseUrl = typeof envObj.ANTHROPIC_BASE_URL === "string" ? envObj.ANTHROPIC_BASE_URL.trim() : "";
    const apiKey =
      (typeof envObj.ANTHROPIC_AUTH_TOKEN === "string" && envObj.ANTHROPIC_AUTH_TOKEN.trim()) ||
      (typeof envObj.ANTHROPIC_API_KEY === "string" && envObj.ANTHROPIC_API_KEY.trim()) ||
      "";
    return { baseUrl, apiKey };
  } catch {
    return { baseUrl: "", apiKey: "" };
  }
}

function readTailBytes(filePath: string, maxBytes = 65536): string {
  try {
    const stat = fs.statSync(filePath);
    const size = stat.size;
    if (size <= 0) return "";
    const start = Math.max(0, size - maxBytes);
    const len = size - start;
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

function findLatestCodexRolloutRateLimits(homeDir: string): HarnessQuotaWindow[] {
  const sessionsRoot = path.join(homeDir, ".codex", "sessions");
  if (!fs.existsSync(sessionsRoot)) return [];
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  const candidates: Array<{ filePath: string; mtimeMs: number }> = [];
  const walk = (dir: string, depth: number) => {
    if (depth > 4) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        walk(full, depth + 1);
      } else if (ent.isFile() && ent.name.endsWith(".jsonl") && ent.name.startsWith("rollout-")) {
        try {
          const st = fs.statSync(full);
          if (st.mtimeMs >= cutoff) {
            candidates.push({ filePath: full, mtimeMs: st.mtimeMs });
          }
        } catch {
          // ignore
        }
      }
    }
  };
  walk(sessionsRoot, 0);
  candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
  for (const cand of candidates.slice(0, 4)) {
    const tail = readTailBytes(cand.filePath, 65536);
    const wins = parseCodexRolloutRateLimits(tail);
    if (wins.length > 0) return wins;
  }
  return [];
}

function redactUsageError(raw: string): string {
  return String(raw || "")
    .replace(/\b(?:sk-[a-zA-Z0-9_-]{12,}|Bearer\s+[a-zA-Z0-9._-]{12,})\b/gi, "[REDACTED]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
}

export class HarnessUsageTracker {
  private readonly resolveActiveProvider?: (harness: "codex" | "claude") => ActiveUsageProviderInfo | null;
  private readonly fetchImpl: typeof fetch;
  private readonly homeDir: string;
  private cachedSnapshots: HarnessUsageSnapshot[] | null = null;
  private lastFetchedAt = 0;
  private readonly rateLimitObs = new Map<HarnessId, { ts: number; message: string }>();

  constructor(opts: HarnessUsageTrackerOptions = {}) {
    this.resolveActiveProvider = opts.resolveActiveProvider;
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.homeDir = opts.homeDir || os.homedir();
  }

  invalidateCache(): void {
    this.lastFetchedAt = 0;
    this.cachedSnapshots = null;
  }

  recordRateLimit(harness: HarnessId, rawMessage: string): void {
    this.rateLimitObs.set(harness, {
      ts: Date.now(),
      message: redactUsageError(rawMessage),
    });
    // Invalidate cache so next UI check immediately reflects the observation
    this.lastFetchedAt = 0;
  }

  getLastRateLimit(harness: HarnessId): { ts: number; message: string } | null {
    return this.rateLimitObs.get(harness) || null;
  }

  private async fetchJsonSafe(url: string, apiKey: string): Promise<Record<string, unknown> | null> {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), RELAY_FETCH_TIMEOUT_MS);
    try {
      const resp = await this.fetchImpl(url, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: "application/json",
          "User-Agent": "WeChat-Agent-Studio/1.0",
        },
        signal: ac.signal,
      });
      if (!resp.ok) return null;
      const contentType = resp.headers.get("content-type") || "";
      const text = await resp.text();
      if (!text.trim() || text.trimStart().startsWith("<")) return null;
      if (contentType && !contentType.includes("json") && !text.trimStart().startsWith("{")) {
        return null;
      }
      const parsed = JSON.parse(text) as unknown;
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  private async queryRelayBalance(baseUrl: string, apiKey: string): Promise<HarnessBalanceInfo | null> {
    const origin = normalizeRelayOrigin(baseUrl);
    if (!origin || !apiKey) return null;

    const isDeepSeek = /deepseek\.com/i.test(origin);
    if (isDeepSeek) {
      const dsData = await this.fetchJsonSafe(`${origin}/user/balance`, apiKey);
      const parsed = parseRelayUsagePayload(dsData);
      if (parsed) return parsed;
    }

    // 1) Sub2API / MLSysAPI / CC-Switch `/v1/usage`
    const v1Usage = await this.fetchJsonSafe(`${origin}/v1/usage`, apiKey);
    const parsedV1 = parseRelayUsagePayload(v1Usage);
    if (parsedV1) return parsedV1;

    // 2) OpenAI / One-API / New-API `/v1/dashboard/billing/subscription`
    const subData = await this.fetchJsonSafe(`${origin}/v1/dashboard/billing/subscription`, apiKey);
    if (subData) {
      let usedUsdOverride: number | null = null;
      const hasDirectRemaining =
        asFiniteNumber(subData.total_available) !== null ||
        asFiniteNumber(subData.soft_limit_usd_remaining) !== null ||
        asFiniteNumber(subData.remaining) !== null;
      if (!hasDirectRemaining && asFiniteNumber(subData.hard_limit_usd) !== null) {
        const end = new Date();
        const start = new Date(end.getTime() - 99 * 24 * 60 * 60 * 1000);
        const fmt = (d: Date) => d.toISOString().slice(0, 10);
        const usageData = await this.fetchJsonSafe(
          `${origin}/v1/dashboard/billing/usage?start_date=${fmt(start)}&end_date=${fmt(end)}`,
          apiKey
        );
        const totalCents = asFiniteNumber(usageData?.total_usage);
        if (totalCents !== null && totalCents >= 0) {
          usedUsdOverride = totalCents / 100;
        }
      }
      const parsedSub = parseRelayUsagePayload(subData, usedUsdOverride);
      if (parsedSub) return parsedSub;
    }

    // 3) New-API `/api/usage/token/`
    const tokenUsage = await this.fetchJsonSafe(`${origin}/api/usage/token/`, apiKey);
    const parsedToken = parseRelayUsagePayload(tokenUsage);
    if (parsedToken) return parsedToken;

    return null;
  }

  private async fetchAgyUsage(): Promise<HarnessUsageSnapshot> {
    const fetchedAt = Date.now();
    const obs = this.rateLimitObs.get("agy");
    const agyBin = resolveAgyBinary();
    if (!agyBin) {
      return {
        harness: "agy",
        available: false,
        source: "unavailable",
        statusText: "未检测到 agy CLI",
        windows: [],
        lastRateLimitedAt: obs?.ts ?? null,
        lastRateLimitMessage: obs?.message ?? null,
        fetchedAt,
      };
    }

    return new Promise<HarnessUsageSnapshot>((resolve) => {
      execFile(
        agyBin,
        ["usage"],
        {
          cwd: this.homeDir,
          env: { ...process.env, PATH: buildRichPath(process.env.PATH) },
          timeout: 8000,
          maxBuffer: 512 * 1024,
        },
        (err, stdout, stderr) => {
          if (err) {
            resolve({
              harness: "agy",
              available: false,
              source: obs ? "turn_observation" : "unavailable",
              statusText: redactUsageError(stderr || stdout || err.message) || "agy usage 未上报",
              windows: [],
              lastRateLimitedAt: obs?.ts ?? null,
              lastRateLimitMessage: obs?.message ?? null,
              fetchedAt,
            });
            return;
          }
          const windows = parseAgyUsageOutput(String(stdout || ""));
          resolve({
            harness: "agy",
            available: windows.length > 0,
            source: windows.length > 0 ? "cli" : "unavailable",
            statusText: windows.length > 0 ? "实时额度 (agy usage)" : "未上报",
            windows,
            lastRateLimitedAt: obs?.ts ?? null,
            lastRateLimitMessage: obs?.message ?? null,
            fetchedAt,
          });
        }
      );
    });
  }

  private async fetchProviderUsage(harness: "codex" | "claude"): Promise<HarnessUsageSnapshot> {
    const fetchedAt = Date.now();
    const obs = this.rateLimitObs.get(harness);
    const recentObs = obs && fetchedAt - obs.ts < 6 * 60 * 60 * 1000 ? obs : null;

    const active = this.resolveActiveProvider?.(harness) || null;
    let baseUrl = (active?.baseUrl || "").trim();
    let apiKey = (active?.apiKey || "").trim();
    const providerName = (active?.name || "").trim() || null;

    // Inherit local CLI config when System Default is active
    if (active?.useSystemDefault && (!baseUrl || !apiKey)) {
      if (harness === "codex" && this.homeDir === os.homedir()) {
        const local = readLocalCodexConfig();
        if (!baseUrl && local.baseUrl) baseUrl = local.baseUrl.trim();
        if (!apiKey && local.apiKey) apiKey = local.apiKey.trim();
      } else if (harness === "claude") {
        const local = readLocalClaudeSettingsFallback(this.homeDir);
        if (!baseUrl && local.baseUrl) baseUrl = local.baseUrl;
        if (!apiKey && local.apiKey) apiKey = local.apiKey;
      }
    }

    // 1) Query relay / provider balance API if an HTTP(S) baseUrl + apiKey are configured
    const isOfficialHost =
      /^https?:\/\/api\.(?:openai|anthropic)\.com(?:\/|$)/i.test(baseUrl);
    if (baseUrl && apiKey && !isOfficialHost) {
      const balance = await this.queryRelayBalance(baseUrl, apiKey);
      if (balance) {
        const windows: HarnessQuotaWindow[] = [];
        if (balance.total && balance.total > 0 && !balance.unlimited) {
          const remainingPct = Math.max(
            0,
            Math.min(100, Math.round((balance.remaining / balance.total) * 100))
          );
          windows.push({
            group: providerName || harness.toUpperCase(),
            label: balance.planName || "余额额度",
            remainingPct,
            usedPct: 100 - remainingPct,
            resetsAt: null,
          });
        }
        return {
          harness,
          available: true,
          source: "relay_api",
          providerName,
          statusText: providerName ? `${providerName} · 实时余额` : "中转站实时余额",
          balance,
          windows,
          lastRateLimitedAt: recentObs?.ts ?? null,
          lastRateLimitMessage: recentObs?.message ?? null,
          fetchedAt,
        };
      }
    }

    // 2) For Official Codex without relay balance, check latest local rollout rate_limits
    if (harness === "codex" && (!baseUrl || isOfficialHost)) {
      const rolloutWindows = findLatestCodexRolloutRateLimits(this.homeDir);
      if (rolloutWindows.length > 0) {
        return {
          harness,
          available: true,
          source: "rollout",
          providerName,
          statusText: "Codex 最近会话限额",
          balance: null,
          windows: rolloutWindows,
          lastRateLimitedAt: recentObs?.ts ?? null,
          lastRateLimitMessage: recentObs?.message ?? null,
          fetchedAt,
        };
      }
    }

    return {
      harness,
      available: false,
      source: recentObs ? "turn_observation" : "unavailable",
      providerName,
      statusText: recentObs
        ? "最近触发限流（CLI 实时观测）"
        : baseUrl && !isOfficialHost
          ? "中转站未开放余额接口"
          : "未上报（CLI 仅实时观测限流）",
      balance: null,
      windows: [],
      lastRateLimitedAt: recentObs?.ts ?? null,
      lastRateLimitMessage: recentObs?.message ?? null,
      fetchedAt,
    };
  }

  async getUsage(forceRefresh = false): Promise<HarnessUsageSnapshot[]> {
    const now = Date.now();
    if (!forceRefresh && this.cachedSnapshots && now - this.lastFetchedAt < CACHE_TTL_MS) {
      return this.cachedSnapshots.map((s) => ({
        ...s,
        ...(s.balance ? { balance: { ...s.balance } } : {}),
        windows: s.windows.map((w) => ({ ...w })),
      }));
    }

    const [agy, codex, claude] = await Promise.all([
      this.fetchAgyUsage(),
      this.fetchProviderUsage("codex"),
      this.fetchProviderUsage("claude"),
    ]);

    this.cachedSnapshots = [agy, codex, claude];
    this.lastFetchedAt = now;
    return this.cachedSnapshots.map((s) => ({
      ...s,
      ...(s.balance ? { balance: { ...s.balance } } : {}),
      windows: s.windows.map((w) => ({ ...w })),
    }));
  }
}
