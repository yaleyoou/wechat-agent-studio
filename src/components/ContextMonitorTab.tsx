import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Clock,
  Layers,
  Loader2,
  RefreshCw,
  Search,
  Shield,
} from "lucide-react";
import type {
  ContextInjectedBlockSource,
  ContextTelemetryDetail,
  ContextTelemetryEventKind,
  ContextTelemetrySummary,
  ContextTelemetryTurn,
  WeChatChat,
} from "@shared/types";
import { ContactAvatar } from "./ContactAvatar";

interface ContextMonitorTabProps {
  chats: WeChatChat[];
  onJumpToThread?: (threadId: string) => void;
  onNotify: (level: "info" | "success" | "warn" | "error", text: string) => void;
}

function fmtTok(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return "未上报";
  if (val === 0) return "0";
  if (val < 1000) return `${Math.round(val)}`;
  if (val < 100_000) return `${(val / 1000).toFixed(1)}K`;
  return `${Math.round(val / 1000)}K`;
}

function fmtRate(rate: number | null | undefined): string {
  if (rate === null || rate === undefined || !Number.isFinite(rate)) return "未上报";
  return `${(rate * 100).toFixed(1)}%`;
}

function fmtLatency(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return "未上报";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function fmtTime(ts: number | null | undefined): string {
  if (!ts || !Number.isFinite(ts)) return "—";
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${mm}-${dd} ${hh}:${mi}:${ss}`;
}

const MODE_LABELS: Record<ContextTelemetryTurn["mode"], { label: string; cls: string }> = {
  fresh: { label: "新会话", cls: "bg-sky-500/12 text-sky-400" },
  resume: { label: "续聊", cls: "bg-emerald-500/12 text-emerald-400" },
  resume_fallback: { label: "恢复兜底", cls: "bg-amber-500/14 text-amber-400" },
};

const SYNC_LABELS: Record<ContextTelemetryTurn["memorySyncKind"], { label: string; cls: string }> = {
  full_fresh: { label: "完整加载", cls: "text-secondary bg-surface-2" },
  none: { label: "零重发", cls: "text-emerald-400 bg-emerald-500/10" },
  incremental: { label: "增量同步", cls: "text-accent bg-[var(--accent-soft)]" },
  static_refresh: { label: "设定刷新", cls: "text-amber-400 bg-amber-500/12" },
};

const EVENT_LABELS: Record<ContextTelemetryEventKind, string> = {
  extract: "批量提炼",
  compact: "记忆归并",
  pre_compact: "预压缩",
  rotate: "会话轮换",
  reset_manual: "手动清空",
  reset_role: "角色重置",
  resume_fallback: "续聊兜底",
  account_changed: "账号切换",
  thread_mem_op: "显式记忆",
};

const SOURCE_LABELS: Record<ContextInjectedBlockSource, string> = {
  system: "系统设定",
  global_memory: "全局记忆",
  thread_memory: "专属记忆",
  handoff: "交接摘要",
  history_fresh: "新会话回填",
  history_delta: "漏消息补齐",
  memory_delta: "增量同步",
  subagent: "后台任务",
  cli_stars: "终端星星",
  schedule: "定时任务",
  sticker: "表情包库",
  life_state: "时段状态",
  search_history: "按需查历史",
  lookup_subagent: "回查任务",
  artifact: "归档正文",
};

export const ContextMonitorTab: React.FC<ContextMonitorTabProps> = ({
  chats,
  onJumpToThread,
  onNotify,
}) => {
  const [summaries, setSummaries] = useState<ContextTelemetrySummary[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ContextTelemetryDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [expandedTurnId, setExpandedTurnId] = useState<string | null>(null);
  const [expandedBlockKey, setExpandedBlockKey] = useState<string | null>(null);

  const chatMap = useMemo(() => {
    const map = new Map<string, WeChatChat>();
    for (const c of chats) map.set(c.id, c);
    return map;
  }, [chats]);

  const loadList = useCallback(async () => {
    if (!window.studio?.listContextTelemetry) return;
    setLoadingList(true);
    try {
      const list = await window.studio.listContextTelemetry();
      const safe = Array.isArray(list) ? list : [];
      setSummaries(safe);
      setSelectedThreadId((cur) => {
        if (cur && safe.some((s) => s.threadId === cur)) return cur;
        return safe[0]?.threadId ?? null;
      });
    } catch (err) {
      onNotify("error", `读取上下文监控失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setLoadingList(false);
    }
  }, [onNotify]);

  const loadDetail = useCallback(
    async (threadId: string) => {
      if (!window.studio?.getContextTelemetry || !threadId) return;
      setLoadingDetail(true);
      try {
        const res = await window.studio.getContextTelemetry(threadId);
        setDetail(res);
      } catch (err) {
        onNotify("error", `读取会话明细失败：${err instanceof Error ? err.message : String(err)}`);
      } finally {
        setLoadingDetail(false);
      }
    },
    [onNotify]
  );

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    if (selectedThreadId) {
      setExpandedTurnId(null);
      setExpandedBlockKey(null);
      void loadDetail(selectedThreadId);
    } else {
      setDetail(null);
    }
  }, [selectedThreadId, loadDetail]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return summaries;
    return summaries.filter((s) => {
      const name = (s.peerLabel || chatMap.get(s.threadId)?.displayName || s.threadId).toLowerCase();
      return name.includes(q) || s.threadId.toLowerCase().includes(q);
    });
  }, [summaries, query, chatMap]);

  const activeSummary = detail?.summary || summaries.find((s) => s.threadId === selectedThreadId) || null;

  return (
    <div className="flex-1 min-h-0 flex overflow-hidden">
      {/* Left contact selector */}
      <aside className="w-[260px] shrink-0 border-r border-hairline flex flex-col bg-surface/35">
        <div className="p-3 border-b border-hairline flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-faint absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="筛选联系人…"
              className="studio-input w-full h-8 pl-8 pr-2.5 text-[12.5px]"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              void loadList();
              if (selectedThreadId) void loadDetail(selectedThreadId);
            }}
            className="studio-btn studio-btn-ghost w-8 h-8 p-0 shrink-0"
            title="刷新监控数据"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? "animate-spin" : ""}`} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="px-3 py-8 text-center text-[12.5px] text-faint">
              暂无会话上下文采样记录
            </div>
          ) : (
            filtered.map((item) => {
              const chat = chatMap.get(item.threadId);
              const label = item.peerLabel || chat?.displayName || item.threadId;
              const selected = item.threadId === selectedThreadId;
              return (
                <button
                  key={item.threadId}
                  type="button"
                  onClick={() => setSelectedThreadId(item.threadId)}
                  className={`w-full px-2.5 py-2 rounded-xl text-left transition-colors flex items-center gap-2.5 ${
                    selected
                      ? "bg-[var(--accent-soft)] border border-[var(--accent-border)]"
                      : "hover:bg-[var(--bg-hover)] border border-transparent"
                  }`}
                >
                  <ContactAvatar
                    contactId={item.threadId}
                    name={label}
                    kind={item.threadId.endsWith("@chatroom") ? "group" : "direct"}
                    sizeClass="w-8 h-8 text-[12px]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[13px] font-medium text-primary truncate">{label}</span>
                      <span className="text-[11px] font-mono tabular-nums text-muted shrink-0">
                        {fmtRate(item.latestCacheHitRate)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-1.5 mt-0.5 text-[11px] text-faint">
                      <span className="truncate">
                        {item.turnCount} 轮 · {fmtTok(item.latestInputTokens)}
                      </span>
                      {item.hasHandoff && (
                        <span className="text-accent shrink-0" title="已存结构化交接">
                          交接
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Right telemetry inspector */}
      <div className="flex-1 min-w-0 overflow-y-auto px-6 py-5 space-y-5">
        {!activeSummary ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-muted gap-2">
            <Activity className="w-7 h-7 text-faint" />
            <div className="text-[13.5px]">选择一个联系人查看上下文、缓存命中与记忆注入明细</div>
            <div className="text-[12px] text-faint">
              仅展示模型或引擎实际回报的指标，未上报字段严格显示「未上报」
            </div>
          </div>
        ) : (
          <>
            {/* Header row */}
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="text-[16px] font-semibold text-primary truncate">
                    {activeSummary.peerLabel || activeSummary.threadId}
                  </h3>
                  {activeSummary.role && (
                    <span className="px-2 py-0.5 rounded-full text-[11px] bg-surface-2 text-secondary">
                      {activeSummary.role}
                    </span>
                  )}
                  <span className="text-[11.5px] font-mono text-faint truncate">
                    {activeSummary.threadId}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 mt-1 text-[12px] text-muted">
                  <span>账号：{activeSummary.accountId}</span>
                  <span>临时状态：{activeSummary.activeTempStates} 条</span>
                  <span>交接摘要：{activeSummary.hasHandoff ? "已就绪" : "无"}</span>
                  {activeSummary.historyFloorTs ? (
                    <span className="text-amber-400 flex items-center gap-1">
                      <Shield className="w-3 h-3" />
                      历史截断水位：{fmtTime(activeSummary.historyFloorTs)}
                    </span>
                  ) : null}
                </div>
              </div>

              {onJumpToThread && (
                <button
                  type="button"
                  onClick={() => onJumpToThread(activeSummary.threadId)}
                  className="studio-btn studio-btn-secondary h-8 px-3 text-[12px]"
                >
                  <span>前往聊天</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* 4 Honest KPI cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-xl bg-surface border border-hairline">
                <div className="text-[11.5px] text-muted">最近一轮输入</div>
                <div className="text-[18px] font-semibold font-mono tabular-nums text-primary mt-1">
                  {fmtTok(activeSummary.latestInputTokens)}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-surface border border-hairline">
                <div className="text-[11.5px] text-muted">最近缓存命中 / 率</div>
                <div className="text-[18px] font-semibold font-mono tabular-nums text-primary mt-1">
                  {fmtTok(activeSummary.latestCachedTokens)}
                  <span className="text-[12.5px] font-normal text-muted ml-1.5">
                    ({fmtRate(activeSummary.latestCacheHitRate)})
                  </span>
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-surface border border-hairline">
                <div className="text-[11.5px] text-muted">平均非缓存输入</div>
                <div className="text-[18px] font-semibold font-mono tabular-nums text-primary mt-1">
                  {fmtTok(activeSummary.avgNonCachedInputTokens)}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-surface border border-hairline">
                <div className="text-[11.5px] text-muted">平均响应延迟</div>
                <div className="text-[18px] font-semibold font-mono tabular-nums text-primary mt-1">
                  {fmtLatency(activeSummary.avgLatencyMs)}
                </div>
              </div>
            </div>

            {loadingDetail ? (
              <div className="py-10 flex items-center justify-center text-muted gap-2 text-[13px]">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>加载明细中…</span>
              </div>
            ) : (
              <>
                {/* Per-turn table + expandable injected memory inspector */}
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-[13.5px] font-semibold text-primary flex items-center gap-1.5">
                      <Layers className="w-4 h-4 text-accent" />
                      <span>每轮输入与注入来源（近 {detail?.turns.length ?? 0} 轮）</span>
                    </h4>
                    <span className="text-[11.5px] text-faint">点击任意轮次展开具体注入块内容</span>
                  </div>

                  {!detail?.turns.length ? (
                    <div className="p-4 rounded-xl border border-dashed border-hairline text-[12.5px] text-faint text-center">
                      该联系人暂无已记录的推理轮次
                    </div>
                  ) : (
                    <div className="rounded-xl border border-hairline overflow-hidden bg-surface">
                      <div className="divide-y divide-hairline">
                        {detail.turns.map((turn) => {
                          const expanded = expandedTurnId === turn.id;
                          const modeMeta = MODE_LABELS[turn.mode] || MODE_LABELS.resume;
                          const syncMeta = SYNC_LABELS[turn.memorySyncKind] || SYNC_LABELS.none;
                          return (
                            <div key={turn.id} className="text-[12.5px]">
                              <button
                                type="button"
                                onClick={() => setExpandedTurnId(expanded ? null : turn.id)}
                                className="w-full px-3.5 py-2.5 hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-3 text-left"
                              >
                                {expanded ? (
                                  <ChevronDown className="w-3.5 h-3.5 text-muted shrink-0" />
                                ) : (
                                  <ChevronRight className="w-3.5 h-3.5 text-muted shrink-0" />
                                )}
                                <span className="font-mono text-[11.5px] text-faint shrink-0 w-[116px]">
                                  {fmtTime(turn.ts)}
                                </span>
                                <span className={`px-1.5 py-0.5 rounded text-[11px] shrink-0 ${modeMeta.cls}`}>
                                  {modeMeta.label} #{turn.turnIndex}
                                </span>
                                <span className={`px-1.5 py-0.5 rounded text-[11px] shrink-0 ${syncMeta.cls}`}>
                                  {syncMeta.label}
                                </span>
                                <span className="font-mono tabular-nums text-primary shrink-0">
                                  入 {fmtTok(turn.inputTokens)}
                                </span>
                                <span className="font-mono tabular-nums text-secondary shrink-0">
                                  缓存 {fmtTok(turn.cachedTokens)} ({fmtRate(turn.cacheHitRate)})
                                </span>
                                <span className="font-mono tabular-nums text-muted shrink-0">
                                  非缓存 {fmtTok(turn.nonCachedInputTokens)}
                                </span>
                                <span className="font-mono tabular-nums text-faint ml-auto shrink-0">
                                  {fmtLatency(turn.latencyMs)}
                                </span>
                              </button>

                              {expanded && (
                                <div className="px-4 pb-3.5 pt-2 bg-surface-2/40 border-t border-hairline space-y-2.5">
                                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-muted font-mono">
                                    <span>引擎: {turn.harness}{turn.model ? ` / ${turn.model}` : ""}</span>
                                    <span>Session: {turn.sessionId ? turn.sessionId.slice(0, 14) : "无"}</span>
                                    <span>Prompt 字符: {turn.promptChars}</span>
                                    <span>缓存写入: {fmtTok(turn.cacheCreationTokens)}</span>
                                    <span>输出: {fmtTok(turn.outputTokens)}</span>
                                  </div>

                                  {turn.injectedBlocks.length === 0 ? (
                                    <div className="text-[12px] text-faint">
                                      本轮仅发送纯用户消息（无额外设定或记忆重发）
                                    </div>
                                  ) : (
                                    <div className="space-y-1.5">
                                      {turn.injectedBlocks.map((blk, idx) => {
                                        const bKey = `${turn.id}:${idx}`;
                                        const showFull = expandedBlockKey === bKey;
                                        return (
                                          <div
                                            key={bKey}
                                            className="rounded-lg border border-hairline bg-surface px-3 py-2"
                                          >
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setExpandedBlockKey(showFull ? null : bKey)
                                              }
                                              className="w-full flex items-center justify-between gap-2 text-left"
                                            >
                                              <div className="flex items-center gap-2 min-w-0">
                                                <span className="px-1.5 py-0.5 rounded bg-surface-2 text-[11px] text-accent shrink-0">
                                                  {SOURCE_LABELS[blk.source] || blk.source}
                                                </span>
                                                <span className="text-[12px] font-medium text-primary truncate">
                                                  {blk.label}
                                                </span>
                                              </div>
                                              <span className="text-[11px] font-mono text-faint shrink-0">
                                                {blk.chars} 字
                                                {blk.itemCount !== undefined ? ` · ${blk.itemCount} 项` : ""}
                                              </span>
                                            </button>
                                            <div className="mt-1 text-[11.5px] text-muted whitespace-pre-wrap break-words font-mono leading-relaxed">
                                              {showFull ? blk.content || blk.preview : blk.preview}
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </section>

                {/* Lifecycle Events (Compaction / Rotation / Reset / Fallback) */}
                <section className="space-y-2.5">
                  <h4 className="text-[13.5px] font-semibold text-primary flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-accent" />
                    <span>压缩、轮换与重置记录（近 {detail?.events.length ?? 0} 条）</span>
                  </h4>
                  {!detail?.events.length ? (
                    <div className="p-4 rounded-xl border border-dashed border-hairline text-[12.5px] text-faint text-center">
                      暂无压缩、轮换或重置事件
                    </div>
                  ) : (
                    <div className="rounded-xl border border-hairline bg-surface divide-y divide-hairline">
                      {detail.events.map((ev) => (
                        <div key={ev.id} className="px-3.5 py-2.5 flex items-start gap-3 text-[12.5px]">
                          <span className="font-mono text-[11.5px] text-faint shrink-0 w-[116px] pt-0.5">
                            {fmtTime(ev.ts)}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-surface-2 text-accent text-[11px] shrink-0">
                            {EVENT_LABELS[ev.kind] || ev.kind}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="text-primary">{ev.summary}</div>
                            <div className="text-[11.5px] text-faint font-mono mt-0.5">
                              原因: {ev.reason}
                              {ev.beforeTokens !== null && ev.beforeTokens !== undefined
                                ? ` · 轮换前 ${fmtTok(ev.beforeTokens)} tokens`
                                : ""}
                              {ev.beforeTurns !== null && ev.beforeTurns !== undefined
                                ? ` · ${ev.beforeTurns} 轮`
                                : ""}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
};
