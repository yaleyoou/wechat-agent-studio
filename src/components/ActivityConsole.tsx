import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownToLine,
  ChevronDown,
  ChevronRight,
  Download,
  FolderOpen,
  Loader2,
  Search,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import type { ActivityEvent, AgentConfig } from "@shared/types";

interface ActivityConsoleProps {
  logs: ActivityEvent[];
  agentConfig?: AgentConfig;
  onClearView: () => void;
  onNotify?: (level: "info" | "success" | "warn" | "error", text: string) => void;
}

type CategoryFilter = "all" | ActivityEvent["category"];
type LevelFilter = "all" | ActivityEvent["level"];

const CATEGORY_CHIPS: Array<{ id: CategoryFilter; label: string }> = [
  { id: "all", label: "全部" },
  { id: "chat", label: "chat" },
  { id: "harness", label: "harness" },
  { id: "proactive", label: "proactive" },
  { id: "moments", label: "moments" },
  { id: "sticker", label: "sticker" },
  { id: "hub", label: "hub" },
  { id: "image", label: "image" },
  { id: "system", label: "system" },
];

const LEVEL_STYLES: Record<
  ActivityEvent["level"],
  { dot: string; badge: string; label: string }
> = {
  info: {
    dot: "bg-sky-400",
    badge: "bg-sky-500/12 text-sky-400 border-sky-500/20",
    label: "INFO",
  },
  success: {
    dot: "bg-emerald-500",
    badge: "bg-emerald-500/12 text-emerald-500 border-emerald-500/20",
    label: "OK",
  },
  warn: {
    dot: "bg-amber-400",
    badge: "bg-amber-500/12 text-amber-400 border-amber-500/25",
    label: "WARN",
  },
  error: {
    dot: "bg-rose-500",
    badge: "bg-rose-500/12 text-rose-400 border-rose-500/25",
    label: "ERR",
  },
};

function formatTraceTime(ts: string): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return ts;
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  const ms = String(d.getMilliseconds()).padStart(3, "0");
  return `${hh}:${mm}:${ss}.${ms}`;
}

export const ActivityConsole: React.FC<ActivityConsoleProps> = ({
  logs,
  agentConfig,
  onClearView,
  onNotify,
}) => {
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [level, setLevel] = useState<LevelFilter>("all");
  const [query, setQuery] = useState("");
  const [autoScroll, setAutoScroll] = useState(true);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [openingLogsDir, setOpeningLogsDir] = useState(false);
  const [exportingDiag, setExportingDiag] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);

  const threadAliases = agentConfig?.threadAliases;

  const filteredLogs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter((ev) => {
      if (category !== "all" && ev.category !== category) return false;
      if (level !== "all" && ev.level !== level) return false;
      if (!q) return true;
      const alias = ev.threadId
        ? (threadAliases?.[ev.threadId] || "").toLowerCase()
        : "";
      return (
        ev.title.toLowerCase().includes(q) ||
        (ev.detail || "").toLowerCase().includes(q) ||
        (ev.threadId || "").toLowerCase().includes(q) ||
        alias.includes(q) ||
        (ev.harness || "").toLowerCase().includes(q) ||
        ev.category.toLowerCase().includes(q)
      );
    });
  }, [logs, category, level, query, threadAliases]);

  const handleOpenLogsDir = async () => {
    if (openingLogsDir) return;
    if (!window.studio) {
      onNotify?.("warn", "浏览器预览模式无法打开本地日志目录");
      return;
    }
    setOpeningLogsDir(true);
    try {
      const res = await window.studio.openLogsDir();
      if (!res.ok) {
        onNotify?.("error", "打开日志目录失败");
      } else if (res.path) {
        onNotify?.("info", `已打开日志目录：${res.path}`);
      }
    } catch (err) {
      onNotify?.(
        "error",
        `打开日志目录失败：${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      setOpeningLogsDir(false);
    }
  };

  const handleExportDiagnostics = async () => {
    if (exportingDiag) return;
    if (!window.studio) {
      onNotify?.("warn", "浏览器预览模式无法导出诊断报告");
      return;
    }
    setExportingDiag(true);
    try {
      const res = await window.studio.exportDiagnostics();
      if (res.canceled) return;
      if (res.ok && res.filePath) {
        onNotify?.("success", `脱敏诊断报告已保存至 ${res.filePath}`);
      } else if (res.ok) {
        onNotify?.("success", "脱敏诊断报告已导出");
      } else {
        onNotify?.("error", res.error || "导出脱敏诊断报告失败");
      }
    } catch (err) {
      onNotify?.(
        "error",
        `导出脱敏诊断失败：${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      setExportingDiag(false);
    }
  };

  useEffect(() => {
    if (autoScroll) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [filteredLogs.length, autoScroll]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full bg-canvas">
      {/* Header */}
      <header className="min-h-[54px] px-6 py-2 border-b border-hairline flex items-center justify-between gap-4 titlebar-drag shrink-0">
        <div className="no-drag flex items-center gap-2.5 min-w-0">
          <Terminal className="w-4 h-4 text-indigo-400 shrink-0" />
          <h2 className="text-[14.5px] font-semibold text-primary">运行日志</h2>
          <span className="px-2 py-0.5 rounded bg-surface-2 border border-hairline text-[11px] font-mono text-muted">
            {filteredLogs.length} / {logs.length}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0 no-drag">
          <button
            type="button"
            onClick={handleOpenLogsDir}
            disabled={openingLogsDir}
            className="studio-btn studio-btn-secondary px-2.5 py-1.5 text-[11.5px]"
            title="在 Finder 中打开本地持久化日志目录"
          >
            {openingLogsDir ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-muted" />
            ) : (
              <FolderOpen className="w-3.5 h-3.5 text-muted" />
            )}
            <span>打开日志目录</span>
          </button>

          <button
            type="button"
            onClick={handleExportDiagnostics}
            disabled={exportingDiag}
            className="studio-btn studio-btn-secondary px-2.5 py-1.5 text-[11.5px]"
            title="导出已自动脱敏 API Key 的运行诊断 JSON 报告"
          >
            {exportingDiag ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400" />
            ) : (
              <Download className="w-3.5 h-3.5 text-indigo-400" />
            )}
            <span>导出脱敏诊断</span>
          </button>

          <button
            type="button"
            onClick={() => setAutoScroll((v) => !v)}
            className={`studio-btn px-2.5 py-1.5 text-[11.5px] border ${
              autoScroll
                ? "bg-indigo-500/15 border-indigo-500/30 text-indigo-400"
                : "studio-btn-secondary text-muted"
            }`}
          >
            <ArrowDownToLine className="w-3.5 h-3.5" />
            <span>自动滚动：{autoScroll ? "开" : "关"}</span>
          </button>

          <button
            type="button"
            onClick={onClearView}
            className="studio-btn studio-btn-secondary px-2.5 py-1.5 text-[11.5px]"
          >
            <Trash2 className="w-3.5 h-3.5 text-muted" />
            <span>清空当前列表</span>
          </button>
        </div>
      </header>

      {/* Filter Bar */}
      <div className="px-6 py-2.5 border-b border-hairline bg-sidebar/30 space-y-2.5 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Category Chips */}
          <div className="flex flex-wrap items-center gap-1">
            {CATEGORY_CHIPS.map((c) => {
              const active = category === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategory(c.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11.5px] border transition-colors ${
                    c.id === "all" ? "" : "font-mono"
                  } ${
                    active
                      ? "bg-surface border-strong text-primary shadow-sm font-medium"
                      : "bg-transparent border-transparent text-muted hover:text-primary hover:bg-[var(--bg-hover)]"
                  }`}
                >
                  {c.label}
                </button>
              );
            })}
          </div>

          {/* Search + Level */}
          <div className="flex items-center gap-2 flex-1 min-w-[240px] max-w-md justify-end">
            <select
              value={level}
              onChange={(e) => setLevel(e.target.value as LevelFilter)}
              className="studio-input px-2.5 py-1.5 text-[11.5px] font-mono shrink-0"
            >
              <option value="all">全部级别</option>
              <option value="info">INFO</option>
              <option value="success">OK</option>
              <option value="warn">WARN</option>
              <option value="error">ERROR</option>
            </select>

            <div className="relative flex-1 max-w-[240px]">
              <Search className="w-3.5 h-3.5 text-faint absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="筛选标题、备注、threadId、错误..."
                className="studio-input w-full pl-8 pr-7 py-1.5 text-[12px]"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-faint hover:text-primary"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Trace Stream */}
      <div className="flex-1 overflow-y-auto px-4 py-3 font-mono text-[12px]">
        {filteredLogs.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center py-16 space-y-2 font-sans">
            <Terminal className="w-7 h-7 text-faint" />
            <p className="text-[13px] font-medium text-secondary">暂无匹配的运行事件</p>
            <p className="text-[11.5px] text-faint">
              微信消息收发、Harness 推理、主动聊天与朋友圈巡检记录会实时推送到这里。
            </p>
          </div>
        ) : (
          <div className="space-y-1">
            {filteredLogs.map((ev) => {
              const style = LEVEL_STYLES[ev.level] || LEVEL_STYLES.info;
              const hasExtra = Boolean(
                ev.detail || (ev.meta && Object.keys(ev.meta).length > 0),
              );
              const expanded = Boolean(expandedIds[ev.id]);

              return (
                <div
                  key={ev.id}
                  className={`rounded-lg border transition-colors ${
                    expanded
                      ? "bg-surface border-strong"
                      : "border-transparent hover:bg-[var(--bg-hover)]"
                  }`}
                >
                  <div
                    role={hasExtra ? "button" : undefined}
                    tabIndex={hasExtra ? 0 : undefined}
                    onClick={() => hasExtra && toggleExpand(ev.id)}
                    onKeyDown={(e) => {
                      if (hasExtra && (e.key === "Enter" || e.key === " ")) {
                        e.preventDefault();
                        toggleExpand(ev.id);
                      }
                    }}
                    className={`px-2.5 py-1.5 flex items-start gap-2.5 ${
                      hasExtra ? "cursor-pointer" : ""
                    }`}
                  >
                    {/* Expand Chevron */}
                    <span className="w-3.5 h-4 flex items-center justify-center text-faint shrink-0 mt-0.5">
                      {hasExtra ? (
                        expanded ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )
                      ) : (
                        <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />
                      )}
                    </span>

                    {/* Timestamp */}
                    <span className="text-[11px] text-faint shrink-0 pt-0.5 w-[84px]">
                      {formatTraceTime(ev.ts)}
                    </span>

                    {/* Level Badge */}
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border shrink-0 w-[44px] text-center ${style.badge}`}
                    >
                      {style.label}
                    </span>

                    {/* Category Chip */}
                    <span className="px-1.5 py-0.5 rounded bg-surface-2 border border-hairline text-[10.5px] text-muted shrink-0">
                      {ev.category}
                    </span>

                    {/* Harness & Thread Chips */}
                    {ev.harness && (
                      <span className="px-1.5 py-0.5 rounded bg-indigo-500/12 text-indigo-400 text-[10.5px] shrink-0">
                        {ev.harness}
                      </span>
                    )}

                    {/* Title + Inline Detail Preview */}
                    <div className="flex-1 min-w-0 font-sans">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[12.5px] text-primary break-words">
                          {ev.title}
                        </span>
                        {ev.threadId && (() => {
                          const alias = threadAliases?.[ev.threadId]?.trim();
                          return (
                            <span
                              className="inline-flex items-center gap-1 text-[10.5px] bg-surface-2 border border-hairline px-1.5 py-0.5 rounded"
                              title={alias ? `${alias} (${ev.threadId})` : ev.threadId}
                            >
                              {alias && alias !== ev.threadId && (
                                <span className="font-sans font-medium text-secondary">
                                  {alias}
                                </span>
                              )}
                              <span className="font-mono text-faint">
                                {ev.threadId}
                              </span>
                            </span>
                          );
                        })()}
                      </div>
                      {!expanded && ev.detail && (
                        <div className="text-[11.5px] text-muted truncate mt-0.5 font-mono">
                          {ev.detail}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Expanded Trace Details */}
                  {expanded && hasExtra && (
                    <div className="px-4 pb-3 pt-1 ml-[128px] space-y-2 border-t border-hairline">
                      {ev.detail && (
                        <pre className="text-[11.5px] text-secondary whitespace-pre-wrap break-words leading-relaxed bg-surface-2/70 p-2.5 rounded-lg border border-hairline">
                          {ev.detail}
                        </pre>
                      )}
                      {ev.meta && Object.keys(ev.meta).length > 0 && (
                        <pre className="text-[11px] text-muted whitespace-pre-wrap break-words bg-surface-2/50 p-2.5 rounded-lg border border-hairline overflow-x-auto">
                          {JSON.stringify(ev.meta, null, 2)}
                        </pre>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            <div ref={bottomRef} />
          </div>
        )}
      </div>
    </div>
  );
};
