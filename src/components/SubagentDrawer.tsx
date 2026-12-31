import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Cpu,
  GitBranch,
  HelpCircle,
  Loader2,
  MessageSquare,
  Search,
  Send,
  Sparkles,
  Square,
  Terminal,
  Wrench,
  X,
  XCircle,
} from "lucide-react";
import type { ActiveSubagentInfo, SubagentStepEvent } from "@shared/types";

interface SubagentDrawerProps {
  open: boolean;
  initialThreadId?: string | null;
  activeSubagents: ActiveSubagentInfo[];
  recentSubagents: ActiveSubagentInfo[];
  onClose: () => void;
  onJumpToThread: (threadId: string) => void;
  onAbortSubagent: (subagentId: string) => Promise<void>;
}

function formatDuration(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function formatClock(ts: number): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(
    d.getSeconds(),
  ).padStart(2, "0")}`;
}

function StepIcon({ kind }: { kind: SubagentStepEvent["kind"] }) {
  switch (kind) {
    case "search":
      return <Search className="w-3.5 h-3.5 text-cyan-tone shrink-0" />;
    case "command":
      return <Terminal className="w-3.5 h-3.5 text-amber-tone shrink-0" />;
    case "thinking":
      return <Sparkles className="w-3.5 h-3.5 text-accent shrink-0" />;
    case "tool":
      return <Wrench className="w-3.5 h-3.5 text-accent shrink-0" />;
    case "text":
      return <MessageSquare className="w-3.5 h-3.5 text-emerald-tone shrink-0" />;
    case "error":
      return <AlertCircle className="w-3.5 h-3.5 text-rose-tone shrink-0" />;
    default:
      return <Activity className="w-3.5 h-3.5 text-muted shrink-0" />;
  }
}

export const SubagentDrawer: React.FC<SubagentDrawerProps> = ({
  open,
  initialThreadId,
  activeSubagents,
  recentSubagents,
  onClose,
  onJumpToThread,
  onAbortSubagent,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [abortingId, setAbortingId] = useState<string | null>(null);
  const [confirmAbortId, setConfirmAbortId] = useState<string | null>(null);
  const [followUpDraft, setFollowUpDraft] = useState("");
  const [sendingFollowUp, setSendingFollowUp] = useState(false);
  const [needsYouDraft, setNeedsYouDraft] = useState("");
  const [sendingNeedsYou, setSendingNeedsYou] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const stepsEndRef = useRef<HTMLDivElement | null>(null);
  const stepsContainerRef = useRef<HTMLDivElement | null>(null);
  const isStepsNearBottomRef = useRef(true);
  const wasOpenRef = useRef(false);
  const prevInitialThreadIdRef = useRef<string | null | undefined>(undefined);

  const allTasks = useMemo(
    () => [...activeSubagents, ...recentSubagents],
    [activeSubagents, recentSubagents],
  );

  useEffect(() => {
    if (!confirmAbortId) return;
    const t = window.setTimeout(() => setConfirmAbortId(null), 3500);
    return () => window.clearTimeout(t);
  }, [confirmAbortId]);

  // Live 1s ticking timer while drawer is open and any task is running
  useEffect(() => {
    if (!open) return;
    setNowMs(Date.now());
    if (activeSubagents.length === 0) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [open, activeSubagents.length]);

  // Escape to disarm abort confirmation or close drawer
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (confirmAbortId) {
          setConfirmAbortId(null);
          return;
        }
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, confirmAbortId, onClose]);

  // Pick initial task when opening, when initialThreadId changes, or when selected disappears
  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    const threadTargetChanged =
      open && initialThreadId !== prevInitialThreadIdRef.current && Boolean(initialThreadId);
    wasOpenRef.current = open;
    prevInitialThreadIdRef.current = initialThreadId;

    if (!open) {
      setSelectedId(null);
      setConfirmAbortId(null);
      return;
    }

    if (justOpened || threadTargetChanged) {
      isStepsNearBottomRef.current = true;
      if (initialThreadId) {
        const matchActive = activeSubagents.find((t) => t.threadId === initialThreadId);
        if (matchActive) {
          setSelectedId(matchActive.id);
          return;
        }
        const matchRecent = recentSubagents.find((t) => t.threadId === initialThreadId);
        if (matchRecent) {
          setSelectedId(matchRecent.id);
          return;
        }
      }
      setSelectedId(allTasks[0]?.id ?? null);
      return;
    }

    if (selectedId && allTasks.some((t) => t.id === selectedId)) return;
    setSelectedId(allTasks[0]?.id ?? null);
  }, [open, initialThreadId, activeSubagents, recentSubagents, allTasks, selectedId]);

  const selected = useMemo(
    () => allTasks.find((t) => t.id === selectedId) || allTasks[0] || null,
    [allTasks, selectedId],
  );

  useEffect(() => {
    isStepsNearBottomRef.current = true;
    setConfirmAbortId(null);
    setFollowUpDraft("");
    setNeedsYouDraft("");
    setActionMsg(null);
  }, [selected?.id]);

  // Auto-scroll live steps only when user hasn't scrolled up to read earlier steps
  useEffect(() => {
    if (!open || !selected || selected.status !== "running") return;
    if (!isStepsNearBottomRef.current) return;
    stepsEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [open, selected?.id, selected?.status, selected?.steps?.length]);

  if (!open) return null;

  const handleAbort = async (id: string) => {
    setConfirmAbortId(null);
    setAbortingId(id);
    try {
      await onAbortSubagent(id);
    } finally {
      setAbortingId(null);
    }
  };

  const renderTaskRow = (item: ActiveSubagentInfo) => {
    const isRunning = item.status === "running" || !item.finishedAt;
    const isNeedsYou = item.status === "needs_you";
    const active = selected?.id === item.id;
    const elapsedMs = (item.finishedAt || nowMs) - item.startedAt;
    const targetBadge =
      item.displayTarget ||
      [item.harness, item.model, item.reasoningEffort].filter(Boolean).join(" · ");

    return (
      <button
        key={item.id}
        type="button"
        onClick={() => setSelectedId(item.id)}
        className={`w-full text-left px-3 py-2.5 rounded-xl border transition-colors space-y-1.5 ${
          active
            ? "bg-[var(--bg-active)] border-accent/40"
            : isNeedsYou
              ? "bg-[var(--amber-soft)]/50 border-amber-500/35 hover:bg-[var(--amber-soft)]"
              : "bg-surface-2/40 border-hairline hover:bg-[var(--bg-hover)]"
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            {isRunning ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-tone shrink-0" />
            ) : isNeedsYou ? (
              <HelpCircle className="w-3.5 h-3.5 text-amber-tone shrink-0" />
            ) : item.status === "succeeded" ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-tone shrink-0" />
            ) : item.status === "failed" ? (
              <XCircle className="w-3.5 h-3.5 text-rose-tone shrink-0" />
            ) : (
              <Square className="w-3 h-3 text-muted shrink-0" />
            )}
            <span className="text-[12.5px] font-medium text-primary truncate">
              {item.peerLabel || item.threadId}
            </span>
            <span className="px-1.5 py-0.5 rounded text-[10.5px] font-mono bg-surface-2 text-muted shrink-0">
              {item.role}
            </span>
          </div>
          <span className="text-[11.5px] font-mono tabular-nums text-faint shrink-0">
            {formatDuration(elapsedMs)}
          </span>
        </div>

        <div className="text-[12.5px] text-secondary line-clamp-2 leading-snug break-words [overflow-wrap:anywhere]">
          {item.task}
        </div>

        <div className="flex items-center justify-between gap-2 text-[11px] text-muted">
          <span className="font-mono truncate">{targetBadge || item.harness || "subagent"}</span>
          {item.latestStep && (
            <span className="truncate max-w-[130px] text-faint">{item.latestStep}</span>
          )}
        </div>
      </button>
    );
  };

  return (
    <div
      className="fixed inset-0 z-[68] bg-[var(--bg-backdrop)] backdrop-blur-sm flex items-center justify-center p-5 animate-fade-up"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-[940px] h-[78vh] min-h-[500px] flex flex-col rounded-2xl bg-surface border border-strong overflow-hidden"
        style={{ boxShadow: "var(--shadow-modal)" }}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-hairline flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Cpu className="w-4 h-4 text-cyan-tone shrink-0" />
            <h3 className="text-[15px] font-semibold text-primary truncate">
              后台任务监视器
            </h3>
            {activeSubagents.length > 0 ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--cyan-soft)] text-cyan-tone text-[12px] font-medium tabular-nums shrink-0">
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>{activeSubagents.length} 个运行中</span>
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-full bg-surface-2 text-muted text-[12px] shrink-0">
                当前无运行任务
              </span>
            )}
            <span className="text-[12px] text-faint hidden sm:inline">
              无硬超时限制 · 随时可点开查看进展或单项中止
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="studio-btn studio-btn-ghost w-8 h-8 p-0 shrink-0"
            aria-label="关闭后台任务面板"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        {allTasks.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center px-8 gap-3 text-muted">
            <div className="w-12 h-12 rounded-2xl bg-surface-2 flex items-center justify-center text-cyan-tone">
              <Cpu className="w-5 h-5" />
            </div>
            <div className="space-y-1 max-w-md">
              <p className="text-[14px] font-medium text-primary">还没有后台任务记录</p>
              <p className="text-[12.5px] text-muted leading-relaxed">
                当微信里派发深度调研、生图/P图、写代码或长时间自动化任务时，所有后台 Subagent
                会在这里实时展示执行轨迹与耗时；你也可以直接在微信问“后台有几个任务在跑”。
              </p>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex min-h-0">
            {/* Left Task List */}
            <aside className="w-[300px] shrink-0 border-r border-hairline overflow-y-auto p-3 space-y-4 bg-sidebar/50">
              {activeSubagents.length > 0 && (
                <div className="space-y-2">
                  <div className="px-1 text-[11.5px] font-semibold uppercase tracking-wider text-cyan-tone">
                    运行中 ({activeSubagents.length})
                  </div>
                  <div className="space-y-1.5">{activeSubagents.map(renderTaskRow)}</div>
                </div>
              )}

              {recentSubagents.length > 0 && (
                <div className="space-y-2">
                  <div className="px-1 text-[11.5px] font-semibold uppercase tracking-wider text-faint">
                    最近记录 ({recentSubagents.length})
                  </div>
                  <div className="space-y-1.5">{recentSubagents.map(renderTaskRow)}</div>
                </div>
              )}
            </aside>

            {/* Right Selected Task Execution Trace */}
            <div className="flex-1 min-w-0 flex flex-col">
              {selected ? (
                <>
                  <div className="px-5 py-4 border-b border-hairline space-y-3 shrink-0 bg-canvas/40">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[12px] font-mono text-faint">{selected.id}</span>
                          <span className="px-2 py-0.5 rounded-md bg-surface-2 text-[12px] font-mono text-secondary">
                            {selected.displayTarget ||
                              [selected.harness, selected.model, selected.reasoningEffort]
                                .filter(Boolean)
                                .join(" · ")}
                          </span>
                          {selected.status === "running" || !selected.finishedAt ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--cyan-soft)] text-cyan-tone text-[12px] font-medium">
                              <Loader2 className="w-3 h-3 animate-spin" />
                              <span>运行中</span>
                            </span>
                          ) : selected.status === "needs_you" ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--amber-soft)] text-amber-tone text-[12px] font-medium">
                              <HelpCircle className="w-3 h-3" />
                              <span>等你拍板</span>
                            </span>
                          ) : selected.status === "succeeded" ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--emerald-soft)] text-emerald-tone text-[12px] font-medium">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>已完成</span>
                            </span>
                          ) : selected.status === "failed" ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--rose-soft)] text-rose-tone text-[12px] font-medium">
                              <XCircle className="w-3 h-3" />
                              <span>失败</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface-2 text-muted text-[12px] font-medium">
                              <Square className="w-3 h-3" />
                              <span>已中止</span>
                            </span>
                          )}
                          {selected.worktreeBranch && (
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-surface-2 border border-hairline text-[11.5px] font-mono text-secondary"
                              title={selected.worktreePath || selected.worktreeBranch}
                            >
                              <GitBranch className="w-3 h-3 text-accent" />
                              <span>{selected.worktreeBranch}</span>
                            </span>
                          )}
                        </div>
                        <p className="text-[14px] font-medium text-primary leading-relaxed break-words [overflow-wrap:anywhere]">
                          {selected.task}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            onJumpToThread(selected.threadId);
                            onClose();
                          }}
                          className="studio-btn studio-btn-secondary h-8 px-2.5 text-[12px]"
                        >
                          <span>前往会话</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                        {(selected.status === "running" || !selected.finishedAt) && (
                          <button
                            type="button"
                            disabled={abortingId === selected.id}
                            onClick={() => {
                              if (confirmAbortId === selected.id) {
                                void handleAbort(selected.id);
                              } else {
                                setConfirmAbortId(selected.id);
                              }
                            }}
                            className="studio-btn h-8 px-2.5 text-[12px] bg-[var(--rose-soft)] text-rose-tone hover:brightness-95"
                          >
                            {abortingId === selected.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Square className="w-3 h-3 fill-current" />
                            )}
                            <span>
                              {confirmAbortId === selected.id ? "确认中止?" : "中止任务"}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-[12px] text-muted">
                      <span className="inline-flex items-center gap-1.5">
                        <MessageSquare className="w-3.5 h-3.5 text-faint" />
                        <span>
                          所属会话：
                          <span className="text-primary font-medium">
                            {selected.peerLabel || selected.threadId}
                          </span>
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 tabular-nums">
                        <Clock className="w-3.5 h-3.5 text-faint" />
                        <span>
                          开始于 {formatClock(selected.startedAt)} ·{" "}
                          {selected.finishedAt ? "总耗时" : "已运行"}{" "}
                          <span className="font-mono text-primary font-medium">
                            {formatDuration((selected.finishedAt || nowMs) - selected.startedAt)}
                          </span>
                        </span>
                      </span>
                    </div>
                  </div>

                  {/* Execution Steps Timeline */}
                  <div
                    ref={stepsContainerRef}
                    onScroll={(e) => {
                      const el = e.currentTarget;
                      isStepsNearBottomRef.current =
                        el.scrollHeight - el.scrollTop - el.clientHeight < 80;
                    }}
                    className="flex-1 overflow-y-auto px-5 py-4 space-y-2.5"
                  >
                    <div className="text-[12px] font-medium text-muted">
                      实时执行轨迹（{selected.steps?.length || 0} 步）
                    </div>

                    {selected.steps && selected.steps.length > 0 ? (
                      <div className="space-y-2">
                        {selected.steps.map((step, idx) => (
                          <div
                            key={`${step.ts}-${idx}`}
                            className="p-3 rounded-xl bg-surface-2/50 border border-hairline space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <StepIcon kind={step.kind} />
                                <span className="text-[12.5px] font-medium text-primary truncate">
                                  {step.label}
                                </span>
                              </div>
                              <span className="text-[11px] font-mono tabular-nums text-faint shrink-0">
                                {formatClock(step.ts)}
                              </span>
                            </div>
                            {step.detail && (
                              <div
                                className={`text-[12px] leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere] pl-5.5 ${
                                  step.kind === "command" || step.kind === "search"
                                    ? "font-mono text-secondary"
                                    : step.kind === "error"
                                      ? "text-rose-tone"
                                      : "text-muted"
                                }`}
                              >
                                {step.detail}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="p-4 rounded-xl bg-surface-2/40 border border-dashed border-hairline text-[12.5px] text-faint text-center">
                        等待引擎输出执行步骤…
                      </div>
                    )}

                    {selected.status === "needs_you" && selected.needsYou && selected.memoId && (
                      <div className="mt-3 p-3.5 rounded-xl bg-[var(--amber-soft)] border border-amber-500/35 space-y-2.5">
                        <div className="text-[12px] font-semibold text-amber-tone flex items-center gap-1.5">
                          <HelpCircle className="w-3.5 h-3.5" />
                          <span>任务暂停等待你的拍板</span>
                        </div>
                        <div className="text-[13px] text-primary leading-relaxed">
                          {selected.needsYou.question}
                        </div>
                        {selected.needsYou.options && selected.needsYou.options.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {selected.needsYou.options.map((opt) => (
                              <button
                                key={opt}
                                type="button"
                                disabled={sendingNeedsYou}
                                onClick={async () => {
                                  setSendingNeedsYou(true);
                                  try {
                                    const res = await window.studio?.answerNeedsYou?.(selected.memoId!, opt);
                                    setActionMsg(res?.ok ? `已选择「${opt}」，后台任务已唤醒继续执行` : res?.error || "回复失败");
                                  } finally {
                                    setSendingNeedsYou(false);
                                  }
                                }}
                                className="studio-btn studio-btn-secondary h-7 px-2.5 text-[12px]"
                              >
                                {opt}
                              </button>
                            ))}
                          </div>
                        )}
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={needsYouDraft}
                            onChange={(e) => setNeedsYouDraft(e.target.value)}
                            onKeyDown={async (e) => {
                              if (e.key === "Enter" && needsYouDraft.trim() && !sendingNeedsYou) {
                                e.preventDefault();
                                setSendingNeedsYou(true);
                                try {
                                  const res = await window.studio?.answerNeedsYou?.(selected.memoId!, needsYouDraft.trim());
                                  if (res?.ok) {
                                    setNeedsYouDraft("");
                                    setActionMsg("已提交拍板回复，后台任务正在继续执行");
                                  } else {
                                    setActionMsg(res?.error || "回复失败");
                                  }
                                } finally {
                                  setSendingNeedsYou(false);
                                }
                              }
                            }}
                            placeholder="或输入自定义拍板回复，回车继续执行…"
                            className="studio-input flex-1 h-8 px-2.5 text-[12px]"
                          />
                          <button
                            type="button"
                            disabled={!needsYouDraft.trim() || sendingNeedsYou}
                            onClick={async () => {
                              setSendingNeedsYou(true);
                              try {
                                const res = await window.studio?.answerNeedsYou?.(selected.memoId!, needsYouDraft.trim());
                                if (res?.ok) {
                                  setNeedsYouDraft("");
                                  setActionMsg("已提交拍板回复，后台任务正在继续执行");
                                } else {
                                  setActionMsg(res?.error || "回复失败");
                                }
                              } finally {
                                setSendingNeedsYou(false);
                              }
                            }}
                            className="studio-btn studio-btn-primary h-8 px-3 text-[12px] shrink-0"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>恢复执行</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {selected.resultPreview && selected.status !== "needs_you" && (
                      <div className="mt-3 p-3.5 rounded-xl bg-[var(--emerald-soft)] border border-emerald-500/25 space-y-1.5">
                        <div className="text-[12px] font-semibold text-emerald-tone">
                          已交付回复摘要
                        </div>
                        <div className="text-[13px] text-primary whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed">
                          {selected.resultPreview}
                        </div>
                      </div>
                    )}

                    {selected.error && selected.status === "failed" && (
                      <div className="mt-3 p-3.5 rounded-xl bg-[var(--rose-soft)] border border-rose-500/25 space-y-1.5">
                        <div className="text-[12px] font-semibold text-rose-tone">错误详情</div>
                        <div className="text-[12.5px] font-mono text-rose-tone whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                          {selected.error}
                        </div>
                      </div>
                    )}

                    {selected.role === "owner" &&
                      selected.status !== "running" &&
                      selected.status !== "needs_you" &&
                      selected.finishedAt && (
                        <div className="mt-3 p-3 rounded-xl bg-surface-2/50 border border-hairline space-y-2">
                          <div className="text-[11.5px] font-medium text-muted">
                            沿用当前会话{selected.worktreeBranch ? `与 ${selected.worktreeBranch} 分支` : ""}继续追问 (Follow-up)
                          </div>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={followUpDraft}
                              onChange={(e) => setFollowUpDraft(e.target.value)}
                              onKeyDown={async (e) => {
                                if (e.key === "Enter" && followUpDraft.trim() && !sendingFollowUp) {
                                  e.preventDefault();
                                  setSendingFollowUp(true);
                                  try {
                                    const res = await window.studio?.followUpSubagent?.(selected.id, followUpDraft.trim());
                                    if (res?.ok) {
                                      setFollowUpDraft("");
                                      setActionMsg(`已沿用原上下文派发追问任务 (${res.subId})`);
                                    } else {
                                      setActionMsg(res?.error || "追问派发失败");
                                    }
                                  } finally {
                                    setSendingFollowUp(false);
                                  }
                                }
                              }}
                              placeholder="例如：顺便补个单元测试并验证下边界条件…"
                              className="studio-input flex-1 h-8 px-2.5 text-[12px]"
                            />
                            <button
                              type="button"
                              disabled={!followUpDraft.trim() || sendingFollowUp}
                              onClick={async () => {
                                setSendingFollowUp(true);
                                try {
                                  const res = await window.studio?.followUpSubagent?.(selected.id, followUpDraft.trim());
                                  if (res?.ok) {
                                    setFollowUpDraft("");
                                    setActionMsg(`已沿用原上下文派发追问任务 (${res.subId})`);
                                  } else {
                                    setActionMsg(res?.error || "追问派发失败");
                                  }
                                } finally {
                                  setSendingFollowUp(false);
                                }
                              }}
                              className="studio-btn studio-btn-primary h-8 px-3 text-[12px] shrink-0"
                            >
                              {sendingFollowUp ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Send className="w-3.5 h-3.5" />
                              )}
                              <span>继续追问</span>
                            </button>
                          </div>
                        </div>
                      )}

                    {actionMsg && (
                      <div className="mt-2 px-3 py-2 rounded-lg bg-[var(--accent-soft)] text-accent text-[12px]">
                        {actionMsg}
                      </div>
                    )}

                    <div ref={stepsEndRef} />
                  </div>
                </>
              ) : null}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
