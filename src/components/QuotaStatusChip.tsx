import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Gauge, RefreshCw } from "lucide-react";
import type { HarnessUsageSnapshot } from "@shared/types";

interface QuotaStatusChipProps {
  usage?: HarnessUsageSnapshot[];
  onRefresh?: (force?: boolean) => Promise<void>;
}

function formatResetCountdown(iso?: string | null): string {
  if (!iso) return "";
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "";
  const diffMin = Math.max(0, Math.round((ts - Date.now()) / 60_000));
  if (diffMin < 60) return `${diffMin}m 后重置`;
  const hrs = Math.floor(diffMin / 60);
  if (hrs < 48) return `${hrs}h 后重置`;
  const days = Math.floor(hrs / 24);
  return `${days}d 后重置`;
}

function shortenWindowLabel(label: string): string {
  if (/five hour/i.test(label)) return "5h";
  if (/weekly/i.test(label)) return "周";
  return label.slice(0, 8);
}

export const QuotaStatusChip: React.FC<QuotaStatusChipProps> = ({ usage = [], onRefresh }) => {
  const [open, setOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const handleRefresh = useCallback(
    async (force = true) => {
      if (refreshing) return;
      setRefreshing(true);
      try {
        if (onRefresh) {
          await onRefresh(force);
        } else {
          await window.studio?.getHarnessUsage?.(force);
        }
      } finally {
        setRefreshing(false);
      }
    },
    [onRefresh, refreshing]
  );

  const summary = useMemo(() => {
    const agy = usage.find((u) => u.harness === "agy");
    const geminiFive = agy?.windows.find(
      (w) => /gemini/i.test(w.group) && /five hour/i.test(w.label)
    );
    const geminiWeek = agy?.windows.find(
      (w) => /gemini/i.test(w.group) && /weekly/i.test(w.label)
    );
    const allRemaining = usage
      .flatMap((u) => u.windows)
      .map((w) => w.remainingPct)
      .filter((n): n is number => typeof n === "number");
    const minRemaining = allRemaining.length ? Math.min(...allRemaining) : null;
    const hasRecentLimit = usage.some(
      (u) => u.lastRateLimitedAt && Date.now() - u.lastRateLimitedAt < 60 * 60 * 1000
    );
    const warning = hasRecentLimit || (minRemaining !== null && minRemaining <= 20);
    const label =
      geminiFive || geminiWeek
        ? [
            geminiFive?.remainingPct !== null && geminiFive?.remainingPct !== undefined
              ? `5h ${geminiFive.remainingPct}%`
              : "",
            geminiWeek?.remainingPct !== null && geminiWeek?.remainingPct !== undefined
              ? `周 ${geminiWeek.remainingPct}%`
              : "",
          ]
            .filter(Boolean)
            .join(" · ")
        : hasRecentLimit
          ? "近期触发限流"
          : "实时额度";
    return { label, warning, minRemaining };
  }, [usage]);

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next && usage.length === 0) {
            void handleRefresh(false);
          }
        }}
        className={`no-drag w-full px-2.5 py-1.5 rounded-xl border transition-colors flex items-center justify-between gap-2 text-left ${
          summary.warning
            ? "bg-[var(--amber-soft)] border-amber-500/35 text-amber-tone"
            : "bg-surface/80 hover:bg-surface-2/80 border-hairline text-muted hover:text-primary"
        }`}
        title="查看各引擎本地实时额度与限流状态"
      >
        <span className="inline-flex items-center gap-1.5 min-w-0">
          {summary.warning ? (
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <Gauge className="w-3.5 h-3.5 shrink-0 opacity-75" />
          )}
          <span className="text-[11.5px] font-mono tabular-nums truncate">
            {summary.label}
          </span>
        </span>
        {summary.minRemaining !== null && (
          <span className="w-10 h-1.5 rounded-full bg-surface-3 overflow-hidden shrink-0">
            <span
              className={`block h-full rounded-full transition-all ${
                summary.minRemaining <= 20
                  ? "bg-rose-500"
                  : summary.minRemaining <= 40
                    ? "bg-amber-500"
                    : "bg-emerald-500"
              }`}
              style={{ width: `${Math.max(4, Math.min(100, summary.minRemaining))}%` }}
            />
          </span>
        )}
      </button>

      {open && (
        <div
          className="no-drag absolute left-0 bottom-full mb-2 w-[264px] rounded-2xl bg-surface border border-strong p-3 z-50 space-y-2.5 animate-fade-up"
          style={{ boxShadow: "var(--shadow-modal)" }}
        >
          <div className="flex items-center justify-between">
            <span className="text-[12.5px] font-semibold text-primary">引擎实时额度</span>
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void handleRefresh(true)}
              className="h-6 px-2 rounded-md bg-surface-2 hover:bg-surface-3 text-[11px] text-secondary inline-flex items-center gap-1 transition-colors"
            >
              <RefreshCw className={`w-3 h-3 ${refreshing ? "animate-spin" : ""}`} />
              <span>刷新</span>
            </button>
          </div>

          <div className="space-y-2">
            {(usage.length > 0
              ? usage
              : [
                  {
                    harness: "agy" as const,
                    available: false,
                    source: "unavailable" as const,
                    statusText: "点击刷新读取 agy usage",
                    windows: [],
                    fetchedAt: 0,
                  },
                ]
            ).map((snap) => (
              <div
                key={snap.harness}
                className="p-2 rounded-xl bg-surface-2/60 border border-hairline space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11.5px] font-semibold uppercase font-mono text-primary">
                    {snap.harness}
                  </span>
                  <span className="text-[10.5px] text-faint truncate">
                    {snap.available ? "本地 CLI 实时" : snap.statusText || "未上报"}
                  </span>
                </div>

                {snap.windows.length > 0 ? (
                  <div className="space-y-1">
                    {snap.windows.map((w, idx) => {
                      const rem = w.remainingPct ?? 0;
                      const resetText = formatResetCountdown(w.resetsAt);
                      return (
                        <div key={`${w.group}-${w.label}-${idx}`} className="space-y-0.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-secondary truncate pr-1">
                              {w.group.replace(/ models?/i, "")} · {shortenWindowLabel(w.label)}
                            </span>
                            <span
                              className={`font-mono tabular-nums shrink-0 ${
                                rem <= 20
                                  ? "text-rose-tone font-semibold"
                                  : rem <= 40
                                    ? "text-amber-tone"
                                    : "text-primary"
                              }`}
                            >
                              余 {rem}%{resetText ? ` (${resetText})` : ""}
                            </span>
                          </div>
                          <div className="h-1 rounded-full bg-surface-3 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                rem <= 20
                                  ? "bg-rose-500"
                                  : rem <= 40
                                    ? "bg-amber-500"
                                    : "bg-emerald-500"
                              }`}
                              style={{ width: `${Math.max(3, Math.min(100, rem))}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : snap.lastRateLimitMessage ? (
                  <div className="text-[11px] text-amber-tone leading-snug break-words">
                    {snap.lastRateLimitMessage}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
