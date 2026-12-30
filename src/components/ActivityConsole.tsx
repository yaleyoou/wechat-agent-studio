import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownToLine,
  ArrowUpRight,
  BookOpenText,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FolderOpen,
  Loader2,
  MoreHorizontal,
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
  onJumpToThread?: (threadId: string) => void;
  onOpenPersonMemory?: (threadId: string) => void;
  onNotify?: (level: "info" | "success" | "warn" | "error", text: string) => void;
}

type CategoryFilter = "all" | ActivityEvent["category"];
type LevelFilter = "all" | ActivityEvent["level"];

const CATEGORY_LABELS: Record<ActivityEvent["category"], string> = {
  chat: "对话",
  harness: "引擎",
  proactive: "主动",
  schedule: "定时",
  moments: "朋友圈",
  sticker: "表情",
  hub: "网关",
  image: "生图",
  system: "系统",
};

const CATEGORY_TABS: Array<{ id: CategoryFilter; label: string }> = [
  { id: "all", label: "全部" },
  { id: "chat", label: "对话" },
  { id: "harness", label: "引擎" },
  { id: "proactive", label: "主动" },
  { id: "schedule", label: "定时" },
  { id: "moments", label: "朋友圈" },
  { id: "sticker", label: "表情" },
  { id: "hub", label: "网关" },
  { id: "image", label: "生图" },
  { id: "system", label: "系统" },
];

const LEVEL_STYLES: Record<
  ActivityEvent["level"],
  { dot: string; softPill: string; label: string }
> = {
  info: {
    dot: "bg-sky-500",
    softPill: "bg-sky-500/12 text-cyan-tone",
    label: "信息",
  },
  success: {
    dot: "bg-emerald-500",
    softPill: "bg-[var(--emerald-soft)] text-emerald-tone",
    label: "成功",
  },
  warn: {
    dot: "bg-amber-500",
    softPill: "bg-[var(--amber-soft)] text-amber-tone",
    label: "警告",
  },
  error: {
    dot: "bg-rose-500",
    softPill: "bg-[var(--rose-soft)] text-rose-tone",
    label: "错误",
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
  onJumpToThread,
  onOpenPersonMemory,
  onNotify,
}) => {
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [level, setLevel] = useState<LevelFilter>("all");
  const [query, setQuery] = useState("");
  const [autoScroll, setAutoScroll] = useState(true);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [diagMenuOpen, setDiagMenuOpen] = useState(false);
  const [openingLogsDir, setOpeningLogsDir] = useState(false);
  const [exportingDiag, setExportingDiag] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const diagMenuRef = useRef<HTMLDivElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const threadAliases = agentConfig?.threadAliases;

  useEffect(() => {
    if (!diagMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        diagMenuRef.current &&
        !diagMenuRef.current.contains(e.target as Node)
      ) {
        setDiagMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDiagMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [diagMenuOpen]);

  const filteredLogs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter((ev) => {
      if (category !== "all" && ev.category !== category) return false;
      if (level !== "all" && ev.level !== level) return false;
      if (!q) return true;
      const alias = ev.threadId
        ? (threadAliases?.[ev.threadId] || "").toLowerCase()
        : "";
      const cnCategory = (CATEGORY_LABELS[ev.category] || "").toLowerCase();
      return (
        ev.title.toLowerCase().includes(q) ||
        (ev.detail || "").toLowerCase().includes(q) ||
        (ev.threadId || "").toLowerCase().includes(q) ||
        alias.includes(q) ||
        (ev.harness || "").toLowerCase().includes(q) ||
        ev.category.toLowerCase().includes(q) ||
        cnCategory.includes(q)
      );
    });
  }, [logs, category, level, query, threadAliases]);

  const handleOpenLogsDir = async () => {
    setDiagMenuOpen(false);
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
    setDiagMenuOpen(false);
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

  const handleStreamScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distanceFromBottom > 64 && autoScroll) {
      setAutoScroll(false);
    } else if (distanceFromBottom <= 20 && !autoScroll) {
      setAutoScroll(true);
    }
  };

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const isFiltered = category !== "all" || level !== "all" || Boolean(query.trim());
  const errorCount = useMemo(
    () => logs.filter((ev) => ev.level === "error").length,
    [logs],
  );

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full bg-canvas">
      {/* Unified 52px Header */}
      <header className="page-header px-6 border-b border-hairline flex items-center justify-between gap-4 titlebar-drag">
        <div className="no-drag flex items-center gap-2.5 min-w-0">
          <h2 className="text-[15px] font-semibold text-primary">运行日志</h2>
          <span className="text-[13px] font-mono tabular-nums text-muted">
            {isFiltered ? `${filteredLogs.length} / ${logs.length}` : logs.length}
          </span>
          {errorCount > 0 && (
            <button
              type="button"
              onClick={() => setLevel((cur) => (cur === "error" ? "all" : "error"))}
              className={`px-2 py-0.5 rounded-full text-[12px] font-medium tabular-nums transition-colors ${
                level === "error"
                  ? "bg-rose-500 text-white"
                  : "bg-[var(--rose-soft)] text-rose-tone hover:opacity-85"
              }`}
              title={level === "error" ? "点击恢复显示全部级别" : "点击仅查看错误日志"}
            >
              {errorCount} 条错误
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0 no-drag">
          <button
            type="button"
            onClick={() => setAutoScroll((v) => !v)}
            className={`studio-btn h-8 px-3 text-[12.5px] border ${
              autoScroll
                ? "bg-[var(--accent-soft)] border-[var(--accent-border)] text-accent"
                : "studio-btn-secondary text-muted"
            }`}
          >
            <ArrowDownToLine className="w-3.5 h-3.5" />
            <span>自动滚动</span>
          </button>

          <button
            type="button"
            onClick={onClearView}
            className="studio-btn studio-btn-secondary h-8 px-3 text-[12.5px]"
          >
            <Trash2 className="w-3.5 h-3.5 text-muted" />
            <span>清空</span>
          </button>

          {/* Diagnostics Dropdown */}
          <div className="relative" ref={diagMenuRef}>
            <button
              type="button"
              onClick={() => setDiagMenuOpen((v) => !v)}
              className="studio-btn studio-btn-secondary h-8 px-3 text-[12.5px]"
            >
              {openingLogsDir || exportingDiag ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
              ) : (
                <MoreHorizontal className="w-3.5 h-3.5 text-muted" />
              )}
              <span>诊断</span>
            </button>

            {diagMenuOpen && (
              <div
                className="absolute right-0 top-full mt-1.5 w-52 rounded-xl bg-surface border border-strong p-1.5 z-40 animate-fade-up"
                style={{ boxShadow: "var(--shadow-modal)" }}
              >
                <button
                  type="button"
                  onClick={handleOpenLogsDir}
                  disabled={openingLogsDir}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] text-primary hover:bg-[var(--bg-hover)] transition-colors text-left"
                >
                  <FolderOpen className="w-4 h-4 text-muted shrink-0" />
                  <span>打开日志目录</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportDiagnostics}
                  disabled={exportingDiag}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] text-primary hover:bg-[var(--bg-hover)] transition-colors text-left"
                >
                  <Download className="w-4 h-4 text-accent shrink-0" />
                  <span>导出脱敏诊断</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Filter Bar */}
      <div className="px-6 py-2.5 border-b border-hairline flex flex-wrap items-center justify-between gap-3 shrink-0">
        {/* Chinese Category Tabs */}
        <div className="flex flex-wrap items-center gap-1">
          {CATEGORY_TABS.map((c) => {
            const active = category === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategory(c.id)}
                className={`px-2.5 py-1 rounded-lg text-[12.5px] transition-colors ${
                  active
                    ? "bg-[var(--bg-active)] text-primary font-medium"
                    : "text-muted hover:text-primary hover:bg-[var(--bg-hover)]"
                }`}
              >
                {c.label}
              </button>
            );
          })}
        </div>

        {/* Level + Search */}
        <div className="flex items-center gap-2 flex-1 min-w-[230px] max-w-md justify-end">
          <select
            value={level}
            onChange={(e) => setLevel(e.target.value as LevelFilter)}
            className="studio-input h-8 px-2.5 text-[12.5px] shrink-0"
          >
            <option value="all">全部级别</option>
            <option value="info">信息</option>
            <option value="success">成功</option>
            <option value="warn">警告</option>
            <option value="error">错误</option>
          </select>

          <div className="relative flex-1 max-w-[240px]">
            <Search className="w-3.5 h-3.5 text-faint absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="筛选标题、备注或错误…"
              className="studio-input w-full h-8 pl-8 pr-7 text-[12.5px]"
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

      {/* Trace Stream */}
      <div className="flex-1 overflow-y-auto px-5 py-3" onScroll={handleStreamScroll}>
        {filteredLogs.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center py-16 space-y-2">
            <Terminal className="w-7 h-7 text-faint" />
            <p className="text-[14px] font-medium text-secondary">暂无匹配的运行事件</p>
            <p className="text-[13px] text-faint">
              微信消息收发、模型推理、主动聊天与朋友圈巡检记录会实时推送到这里。
            </p>
          </div>
        ) : (
          <div className="space-y-0.5">
            {filteredLogs.map((ev) => {
              const style = LEVEL_STYLES[ev.level] || LEVEL_STYLES.info;
              const hasExtra = Boolean(
                ev.detail ||
                  ev.threadId ||
                  ev.harness ||
                  (ev.meta && Object.keys(ev.meta).length > 0),
              );
              const expanded = Boolean(expandedIds[ev.id]);
              const alias = ev.threadId
                ? threadAliases?.[ev.threadId]?.trim() || ev.threadId
                : null;
              const isAlert = ev.level === "warn" || ev.level === "error";

              return (
                <div
                  key={ev.id}
                  className={`rounded-xl transition-colors ${
                    expanded
                      ? "bg-surface border border-hairline my-1"
                      : "hover:bg-[var(--bg-hover)]"
                  }`}
                >
                  <div className="px-3 py-2 flex items-start gap-3">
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
                      className={`flex-1 min-w-0 flex items-start gap-3 ${
                        hasExtra ? "cursor-pointer" : ""
                      }`}
                    >
                      {/* Status dot + expand chevron */}
                      <span className="w-5 h-5 flex items-center justify-center shrink-0 mt-0.5 gap-1">
                        {hasExtra ? (
                          expanded ? (
                            <ChevronDown className="w-3.5 h-3.5 text-muted" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5 text-faint" />
                          )
                        ) : (
                          <span className="w-3.5" />
                        )}
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${style.dot}`} />
                      </span>

                      {/* Timestamp */}
                      <span className="text-[12px] font-mono tabular-nums text-faint shrink-0 pt-0.5 w-[88px]">
                        {formatTraceTime(ev.ts)}
                      </span>

                      {/* Category */}
                      <span className="text-[12px] text-muted shrink-0 pt-0.5 w-[48px]">
                        {CATEGORY_LABELS[ev.category] || ev.category}
                      </span>

                      {/* Title + inline preview */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-baseline gap-2 min-w-0">
                          {isAlert && (
                            <span
                              className={`px-1.5 py-0.5 rounded text-[12px] font-medium shrink-0 ${style.softPill}`}
                            >
                              {style.label}
                            </span>
                          )}
                          <span className="text-[13px] text-primary break-words">
                            {ev.title}
                          </span>
                        </div>
                        {!expanded && ev.detail && (
                          <div className="text-[12px] text-muted truncate mt-0.5">
                            {ev.detail}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Right clean alias badge (sibling button — not nested inside interactive role="button") */}
                    {alias &&
                      (onJumpToThread && ev.threadId ? (
                        <button
                          type="button"
                          onClick={() => {
                            if (ev.threadId) onJumpToThread(ev.threadId);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-surface-2 hover:bg-[var(--accent-soft)] text-[12px] text-secondary hover:text-accent shrink-0 max-w-[152px] transition-colors"
                          title={`点击直达「${alias}」聊天会话 (${ev.threadId})`}
                        >
                          <span className="truncate">{alias}</span>
                          <ArrowUpRight className="w-3 h-3 shrink-0 opacity-70" />
                        </button>
                      ) : (
                        <span
                          className="px-2 py-0.5 rounded-md bg-surface-2 text-[12px] text-secondary shrink-0 max-w-[140px] truncate"
                          title={
                            ev.threadId && alias !== ev.threadId
                              ? `${alias} (${ev.threadId})`
                              : alias
                          }
                        >
                          {alias}
                        </span>
                      ))}
                  </div>

                  {/* Expanded Trace Details */}
                  {expanded && hasExtra && (
                    <div className="px-4 pb-3.5 pt-2 ml-[40px] mr-3 space-y-2 border-t border-hairline">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] font-mono text-muted">
                          <span>级别：{style.label}</span>
                          <span>分类：{CATEGORY_LABELS[ev.category] || ev.category}</span>
                          {ev.harness && <span>引擎：{ev.harness}</span>}
                          {ev.threadId && <span>会话：{ev.threadId}</span>}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {ev.threadId && onJumpToThread && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onJumpToThread(ev.threadId!);
                              }}
                              className="studio-btn studio-btn-ghost h-7 px-2 text-[11.5px] text-secondary hover:text-accent"
                              title="跳转到该会话聊天窗口"
                            >
                              <ArrowUpRight className="w-3.5 h-3.5" />
                              <span>去聊天</span>
                            </button>
                          )}
                          {ev.threadId && onOpenPersonMemory && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenPersonMemory(ev.threadId!);
                              }}
                              className="studio-btn studio-btn-ghost h-7 px-2 text-[11.5px] text-secondary hover:text-accent"
                              title="打开该联系人的专属记忆"
                            >
                              <BookOpenText className="w-3.5 h-3.5" />
                              <span>专属记忆</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={async (e) => {
                            e.stopPropagation();
                            const payload = [
                              `[${ev.ts}] [${ev.level.toUpperCase()}] [${ev.category}] ${ev.title}`,
                              ev.detail ? ev.detail : "",
                              ev.meta ? JSON.stringify(ev.meta, null, 2) : "",
                            ]
                              .filter(Boolean)
                              .join("\n");
                            try {
                              if (!navigator.clipboard?.writeText) {
                                throw new Error("剪贴板不可用");
                              }
                              await navigator.clipboard.writeText(payload);
                              setCopiedId(ev.id);
                              if (copyTimerRef.current !== null) {
                                window.clearTimeout(copyTimerRef.current);
                              }
                              copyTimerRef.current = window.setTimeout(() => {
                                copyTimerRef.current = null;
                                setCopiedId((cur) => (cur === ev.id ? null : cur));
                              }, 1600);
                            } catch {
                              onNotify?.("error", "复制日志详情失败");
                            }
                          }}
                          className="studio-btn studio-btn-ghost h-7 px-2 text-[11.5px] text-muted hover:text-primary"
                          title="复制本条日志详情"
                        >
                          {copiedId === ev.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-tone" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedId === ev.id ? "已复制" : "复制"}</span>
                        </button>
                        </div>
                      </div>
                      {ev.detail && (
                        <pre className="text-[12.5px] font-mono text-secondary whitespace-pre-wrap break-words leading-relaxed bg-surface-2/70 p-3 rounded-lg border border-hairline">
                          {ev.detail}
                        </pre>
                      )}
                      {ev.meta && Object.keys(ev.meta).length > 0 && (
                        <pre className="text-[12px] font-mono text-muted whitespace-pre-wrap break-words bg-surface-2/50 p-3 rounded-lg border border-hairline overflow-x-auto">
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
