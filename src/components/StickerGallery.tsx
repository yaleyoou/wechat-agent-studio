import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  Loader2,
  RefreshCw,
  Search,
  Send,
  Smile,
  Sparkles,
  X,
} from "lucide-react";
import type { AgentConfig, StickerEntry, WeChatChat } from "@shared/types";

interface StickerGalleryProps {
  stickers: StickerEntry[];
  chats: WeChatChat[];
  agentConfig: AgentConfig;
  onSyncStickers: () => Promise<void>;
  onUpdateAgentConfig: (patch: Partial<AgentConfig>) => Promise<void>;
  onNotify: (level: "info" | "success" | "warn" | "error", text: string) => void;
}

function formatDate(ts: number): string {
  if (!ts) return "";
  const ms = ts < 1e12 ? ts * 1000 : ts;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

export const StickerGallery: React.FC<StickerGalleryProps> = ({
  stickers,
  chats,
  agentConfig,
  onSyncStickers,
  onUpdateAgentConfig,
  onNotify,
}) => {
  const [query, setQuery] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [targetThreadId, setTargetThreadId] = useState("");
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [sentIds, setSentIds] = useState<Record<string, boolean>>({});

  // Build whitelisted chat options first, then other loaded chats
  const sendTargets = useMemo(() => {
    const whitelistSet = new Set([
      ...agentConfig.allowDirectThreads,
      ...agentConfig.allowGroupThreads,
    ]);
    const list: Array<{ id: string; label: string; whitelisted: boolean }> = [];
    const seen = new Set<string>();

    for (const c of chats) {
      const wl =
        whitelistSet.has(c.id) ||
        (c.kind !== "group" && agentConfig.allowAllDirect);
      list.push({
        id: c.id,
        label: c.displayName || c.id,
        whitelisted: wl,
      });
      seen.add(c.id);
    }

    for (const id of whitelistSet) {
      if (!seen.has(id)) {
        list.push({ id, label: id, whitelisted: true });
      }
    }

    list.sort((a, b) => Number(b.whitelisted) - Number(a.whitelisted));
    return list;
  }, [chats, agentConfig]);

  useEffect(() => {
    if (!targetThreadId && sendTargets.length > 0) {
      setTargetThreadId(sendTargets[0].id);
    }
  }, [targetThreadId, sendTargets]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return stickers;
    return stickers.filter(
      (s) =>
        s.meaning.toLowerCase().includes(q) ||
        s.from.toLowerCase().includes(q) ||
        s.tags.some((t) => t.toLowerCase().includes(q)),
    );
  }, [stickers, query]);

  const handleSync = async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      await onSyncStickers();
    } finally {
      setSyncing(false);
    }
  };

  const handleSendSticker = async (sticker: StickerEntry) => {
    if (!targetThreadId) {
      onNotify("warn", "请先在顶部选择目标会话");
      return;
    }
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法真实发送表情包");
      return;
    }
    setSendingId(sticker.id);
    try {
      const res = await window.studio.sendSticker(targetThreadId, sticker.id);
      if (res.ok) {
        setSentIds((prev) => ({ ...prev, [sticker.id]: true }));
        setTimeout(() => {
          setSentIds((prev) => ({ ...prev, [sticker.id]: false }));
        }, 1800);
        const targetLabel =
          sendTargets.find((t) => t.id === targetThreadId)?.label || targetThreadId;
        onNotify("success", `已发送表情包至「${targetLabel}」`);
      } else {
        onNotify("error", "表情包发送失败");
      }
    } catch (err) {
      onNotify("error", `发送失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSendingId(null);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full bg-canvas">
      {/* Header */}
      <header className="min-h-[54px] px-6 py-2 border-b border-hairline flex items-center justify-between gap-4 titlebar-drag shrink-0">
        <div className="no-drag flex items-center gap-2.5 min-w-0">
          <Smile className="w-4 h-4 text-indigo-400 shrink-0" />
          <h2 className="text-[14.5px] font-semibold text-primary">表情包图库</h2>
          <span className="px-2 py-0.5 rounded bg-surface-2 border border-hairline text-[11px] font-mono text-muted">
            {stickers.length} 个
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0 no-drag">
          <button
            type="button"
            onClick={() =>
              onUpdateAgentConfig({
                stickers: {
                  ...agentConfig.stickers,
                  autoSteal: !agentConfig.stickers.autoSteal,
                },
              })
            }
            className={`studio-btn px-2.5 py-1.5 text-[11.5px] border ${
              agentConfig.stickers.autoSteal
                ? "bg-emerald-500/12 border-emerald-500/25 text-emerald-500"
                : "studio-btn-secondary text-muted"
            }`}
            title="聊天中收到好友发的有趣表情包时自动收录并打标签"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              自动偷图：{agentConfig.stickers.autoSteal ? "开" : "关"}
            </span>
          </button>

          <button
            type="button"
            onClick={handleSync}
            disabled={syncing}
            className="studio-btn studio-btn-primary px-3 py-1.5 text-[12px]"
          >
            {syncing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>同步微信收藏表情</span>
          </button>
        </div>
      </header>

      {/* Toolbar: Search & Quick-Send Target */}
      <div className="px-6 py-3 border-b border-hairline flex flex-wrap items-center justify-between gap-3 bg-sidebar/30 shrink-0">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-3.5 h-3.5 text-faint absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索表情含义、标签或来源..."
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

        <div className="flex items-center gap-2">
          <span className="text-[11.5px] text-muted shrink-0">快捷发送目标：</span>
          <select
            value={targetThreadId}
            onChange={(e) => setTargetThreadId(e.target.value)}
            className="studio-input px-2.5 py-1.5 text-[12px] min-w-[200px] max-w-[280px]"
          >
            {sendTargets.length === 0 ? (
              <option value="">暂无可选白名单会话</option>
            ) : (
              sendTargets.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.whitelisted ? "★ " : ""}
                  {t.label}
                </option>
              ))
            )}
          </select>
        </div>
      </div>

      {/* Sticker Grid */}
      <div className="flex-1 overflow-y-auto px-6 py-5">
        {filtered.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center py-16 space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-surface border border-hairline flex items-center justify-center text-muted">
              <Smile className="w-6 h-6" />
            </div>
            <div className="space-y-1 max-w-sm">
              <p className="text-[13.5px] font-medium text-primary">
                {stickers.length === 0 ? "图库里还没有表情包" : "没有找到匹配的表情包"}
              </p>
              <p className="text-[12px] text-muted leading-relaxed">
                {stickers.length === 0
                  ? "点击右上角同步你的微信收藏表情，或开启「自动偷图」让 AI 在聊天中自动收录并理解语义。"
                  : "尝试更换搜索关键词或清空筛选条件。"}
              </p>
            </div>
            {stickers.length === 0 && (
              <button
                type="button"
                onClick={handleSync}
                disabled={syncing}
                className="studio-btn studio-btn-primary px-3.5 py-2 text-[12.5px]"
              >
                {syncing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>立即同步微信收藏表情</span>
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3.5">
            {filtered.map((sticker) => {
              const isSending = sendingId === sticker.id;
              const isSent = Boolean(sentIds[sticker.id]);

              return (
                <div
                  key={sticker.id}
                  className="studio-card overflow-hidden flex flex-col group hover:border-strong transition-all"
                >
                  {/* Thumbnail Stage */}
                  <div className="aspect-square sticker-stage bg-surface-2/60 border-b border-hairline flex items-center justify-center p-3 relative overflow-hidden">
                    {sticker.previewDataUrl ? (
                      <img
                        src={sticker.previewDataUrl}
                        alt={sticker.meaning}
                        loading="lazy"
                        className="max-w-full max-h-full object-contain transition-transform duration-200 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-1.5 text-faint">
                        <Smile className="w-8 h-8 opacity-50" />
                        <span className="text-[10.5px] font-mono">无预览图</span>
                      </div>
                    )}
                  </div>

                  {/* Metadata */}
                  <div className="p-3 flex-1 flex flex-col justify-between gap-2.5">
                    <div className="space-y-1.5">
                      <p
                        className="text-[12px] text-primary font-medium leading-snug line-clamp-2"
                        title={sticker.meaning}
                      >
                        {sticker.meaning || "未标注语义"}
                      </p>

                      {sticker.tags && sticker.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {sticker.tags.slice(0, 4).map((tag, idx) => (
                            <span
                              key={idx}
                              className="px-1.5 py-0.5 rounded bg-surface-2 border border-hairline text-[10px] text-muted"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-hairline">
                      <span
                        className="text-[10.5px] font-mono text-faint truncate"
                        title={`来源: ${sticker.from}`}
                      >
                        {sticker.from || "收藏"} · {formatDate(sticker.addedAt)}
                      </span>

                      <button
                        type="button"
                        onClick={() => handleSendSticker(sticker)}
                        disabled={isSending || !targetThreadId}
                        className={`studio-btn px-2 py-1 text-[11px] shrink-0 ${
                          isSent
                            ? "bg-emerald-500/15 text-emerald-500 border border-emerald-500/25"
                            : "studio-btn-secondary"
                        }`}
                        title="发送此表情包到当前选中的会话"
                      >
                        {isSending ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : isSent ? (
                          <Check className="w-3 h-3" />
                        ) : (
                          <Send className="w-3 h-3" />
                        )}
                        <span>{isSent ? "已发" : "发送"}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
