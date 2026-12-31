import { execFile } from "node:child_process";
import os from "node:os";
import type {
  HarnessId,
  HarnessQuotaWindow,
  HarnessUsageSnapshot,
} from "../../shared/types.js";
import { resolveAgyBinary } from "./agy-runner.js";
import { buildRichPath } from "./codex-runner.js";

const CACHE_TTL_MS = 3 * 60 * 1000;

const RATE_LIMIT_RE =
  /(?:\b429\b|rate[\s_-]?limit|too many requests|quota[\s_-]?exceeded|weekly limit|five hour limit|hit your limit|usage limit|resource_exhausted|overloaded|capacity exhausted|限流|配额已满|额度已用完)/i;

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

function redactUsageError(raw: string): string {
  return String(raw || "")
    .replace(/\b(?:sk-[a-zA-Z0-9_-]{12,}|Bearer\s+[a-zA-Z0-9._-]{12,})\b/gi, "[REDACTED]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
}

export class HarnessUsageTracker {
  private cachedSnapshots: HarnessUsageSnapshot[] | null = null;
  private lastFetchedAt = 0;
  private readonly rateLimitObs = new Map<HarnessId, { ts: number; message: string }>();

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
          cwd: os.homedir(),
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

  private buildObservedOnlySnapshot(harness: "codex" | "claude"): HarnessUsageSnapshot {
    const fetchedAt = Date.now();
    const obs = this.rateLimitObs.get(harness);
    const recentObs = obs && fetchedAt - obs.ts < 6 * 60 * 60 * 1000 ? obs : null;
    return {
      harness,
      available: false,
      source: recentObs ? "turn_observation" : "unavailable",
      statusText: recentObs
        ? "最近触发限流（CLI 实时观测）"
        : "未上报（CLI 仅实时观测限流）",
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
        windows: s.windows.map((w) => ({ ...w })),
      }));
    }

    const [agy, codex, claude] = await Promise.all([
      this.fetchAgyUsage(),
      Promise.resolve(this.buildObservedOnlySnapshot("codex")),
      Promise.resolve(this.buildObservedOnlySnapshot("claude")),
    ]);

    this.cachedSnapshots = [agy, codex, claude];
    this.lastFetchedAt = now;
    return this.cachedSnapshots.map((s) => ({
      ...s,
      windows: s.windows.map((w) => ({ ...w })),
    }));
  }
}
