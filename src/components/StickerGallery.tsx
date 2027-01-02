import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  FolderOpen,
  ImagePlus,
  Loader2,
  Pencil,
  RefreshCw,
  Save,
  Search,
  Send,
  Smile,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type { AgentConfig, StickerEntry, WeChatChat } from "@shared/types";
import { MediaLightbox, type LightboxMedia } from "./MediaLightbox";

interface StickerGalleryProps {
  stickers: StickerEntry[];
  chats: WeChatChat[];
  agentConfig: AgentConfig;
  onSyncStickers: () => Promise<void>;
  onUpdateAgentConfig: (patch: Partial<AgentConfig>) => Promise<boolean | void>;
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
  const [lightboxMedia, setLightboxMedia] = useState<LightboxMedia | null>(null);
  const [importing, setImporting] = useState(false);
  const [targetThreadId, setTargetThreadId] = useState("");
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [sentIds, setSentIds] = useState<Record<string, boolean>>({});
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const dragDepthRef = useRef(0);

  useEffect(() => {
    if (!confirmDeleteId) return;
    const t = window.setTimeout(() => setConfirmDeleteId(null), 3500);
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setConfirmDeleteId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", onKey);
    };
  }, [confirmDeleteId]);

  useEffect(() => {
    if (!isDraggingFiles) return;
    const clearDrag = () => {
      dragDepthRef.current = 0;
      setIsDraggingFiles(false);
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") clearDrag();
    };
    window.addEventListener("blur", clearDrag);
    window.addEventListener("dragend", clearDrag);
    window.addEventListener("drop", clearDrag);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("blur", clearDrag);
      window.removeEventListener("dragend", clearDrag);
      window.removeEventListener("drop", clearDrag);
      window.removeEventListener("keydown", onKey);
    };
  }, [isDraggingFiles]);

  // Edit sticker metadata modal states
  const [editingSticker, setEditingSticker] = useState<StickerEntry | null>(null);
  const [editMeaning, setEditMeaning] = useState("");
  const [editTagsInput, setEditTagsInput] = useState("");
  const [savingMeta, setSavingMeta] = useState(false);

  const parsedEditTags = useMemo(() => {
    const raw = editTagsInput
      .split(/[,，、\s]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    return Array.from(new Set(raw)).slice(0, 12);
  }, [editTagsInput]);

  useEffect(() => {
    if (!editingSticker) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !savingMeta) {
        setEditingSticker(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editingSticker, savingMeta]);

  // Build whitelisted chat options first, then other loaded chats
  const sendTargets = useMemo(() => {
    const whitelistSet = new Set([
      ...agentConfig.allowDirectThreads,
      ...agentConfig.allowGroupThreads,
    ]);
    const aliases = agentConfig.threadAliases || {};
    const list: Array<{ id: string; label: string; whitelisted: boolean }> = [];
    const seen = new Set<string>();

    for (const c of chats) {
      const wl =
        whitelistSet.has(c.id) ||
        (c.kind !== "group" && agentConfig.allowAllDirect);
      list.push({
        id: c.id,
        label: aliases[c.id]?.trim() || c.displayName || c.id,
        whitelisted: wl,
      });
      seen.add(c.id);
    }

    for (const id of whitelistSet) {
      if (!seen.has(id)) {
        list.push({
          id,
          label: aliases[id]?.trim() || id,
          whitelisted: true,
        });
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

  const handleImportLocal = async () => {
    if (importing) return;
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法导入本地图片");
      return;
    }
    setImporting(true);
    try {
      const res = await window.studio.importLocalSticker();
      if (res.canceled) return;
      if (res.ok) {
        if (!res.sticker) {
          await onSyncStickers();
        }
        onNotify(
          "success",
          res.sticker?.meaning
            ? `已导入表情包「${res.sticker.meaning}」`
            : "已导入本地图片到表情库",
        );
      } else {
        onNotify("error", res.error || "导入本地图片失败");
      }
    } catch (err) {
      onNotify(
        "error",
        `导入本地图片失败：${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      setImporting(false);
    }
  };

  const handleDropStickers = async (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer?.types || !Array.from(e.dataTransfer.types).includes("Files")) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDraggingFiles(false);

    if (importing) {
      onNotify("info", "当前正在导入表情包，请稍候再试");
      return;
    }
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法导入拖拽图片");
      return;
    }

    const files = Array.from(e.dataTransfer.files || []).filter(
      (f) =>
        /\.(png|jpe?g|gif|webp)$/i.test(f.name || "") ||
        /^image\/(png|jpe?g|gif|webp)$/i.test(f.type || ""),
    );
    if (files.length === 0) {
      onNotify("warn", "请拖入 PNG、JPG、GIF 或 WebP 格式的表情图片");
      return;
    }

    const batch = files.slice(0, 6);
    if (files.length > 6) {
      onNotify("info", "单次最多连续导入 6 张表情包，已截取前 6 张");
    }

    setImporting(true);
    let importedCount = 0;
    let skippedNoPath = 0;
    try {
      for (const file of batch) {
        const localPath =
          window.studio.getPathForFile?.(file) ||
          (file as File & { path?: string }).path ||
          "";
        if (!localPath) {
          skippedNoPath += 1;
          continue;
        }
        const res = await window.studio.importLocalSticker(localPath);
        if (res.ok) {
          importedCount += 1;
        } else if (res.error) {
          onNotify("error", `导入「${file.name}」失败：${res.error}`);
        }
      }
      if (importedCount > 0) {
        onNotify(
          "success",
          importedCount === 1
            ? "已导入并自动打标 1 张新表情包"
            : `已连续导入并打标 ${importedCount} 张新表情包`,
        );
      } else if (skippedNoPath > 0) {
        onNotify("warn", "暂不支持直接从浏览器网页拖入远程图片，请先保存到本地再拖入");
      }
    } catch (err) {
      onNotify("error", `拖拽导入失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setImporting(false);
    }
  };

  const openEditModal = (sticker: StickerEntry) => {
    setEditingSticker(sticker);
    setEditMeaning(sticker.meaning || "");
    setEditTagsInput((sticker.tags || []).join(", "));
  };

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSticker || savingMeta) return;
    const cleanMeaning = editMeaning.trim();
    if (!cleanMeaning) {
      onNotify("warn", "请填写表情含义描述");
      return;
    }
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法保存表情标注");
      return;
    }
    setSavingMeta(true);
    try {
      await window.studio.updateStickerMeta(editingSticker.id, {
        meaning: cleanMeaning,
        tags: parsedEditTags,
      });
      setEditingSticker(null);
      onNotify("success", "表情包标注已更新");
    } catch (err) {
      onNotify(
        "error",
        `保存标注失败：${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      setSavingMeta(false);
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
    <div
      className="flex-1 flex flex-col min-w-0 h-full bg-canvas relative"
      onDragEnter={(e) => {
        if (!e.dataTransfer?.types || !Array.from(e.dataTransfer.types).includes("Files")) return;
        e.preventDefault();
        e.stopPropagation();
        dragDepthRef.current += 1;
        if (!isDraggingFiles) setIsDraggingFiles(true);
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer?.types || !Array.from(e.dataTransfer.types).includes("Files")) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = "copy";
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        e.stopPropagation();
        const nextTarget = e.relatedTarget as Node | null;
        if (!nextTarget || !e.currentTarget.contains(nextTarget)) {
          dragDepthRef.current = 0;
          setIsDraggingFiles(false);
          return;
        }
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) setIsDraggingFiles(false);
      }}
      onDrop={(e) => void handleDropStickers(e)}
    >
      {isDraggingFiles && (
        <div className="absolute inset-3 z-40 rounded-2xl border-2 border-dashed border-[var(--accent)] bg-canvas/90 backdrop-blur-sm flex flex-col items-center justify-center gap-3 pointer-events-none animate-fade-up">
          <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center text-accent">
            <Upload className="w-6 h-6" />
          </div>
          <div className="text-center space-y-1 px-6">
            <p className="text-[15px] font-semibold text-primary">
              松开鼠标导入到微信收藏表情库
            </p>
            <p className="text-[12.5px] text-muted">
              支持 PNG / JPG / GIF / WebP（自动去重并调用多模态识图打标，单次最多 6 张）
            </p>
          </div>
        </div>
      )}
      {/* Unified 52px Header */}
      <header className="page-header px-6 border-b border-hairline flex items-center justify-between gap-4 titlebar-drag">
        <div className="no-drag flex items-center gap-2.5 min-w-0">
          <h2 className="text-[15px] font-semibold text-primary">表情包图库</h2>
          <span className="text-[13px] font-mono tabular-nums text-muted">
            {stickers.length}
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
            className={`studio-btn h-8 px-3 text-[12.5px] border ${
              agentConfig.stickers.autoSteal
                ? "bg-[var(--emerald-soft)] border-emerald-500/25 text-emerald-tone"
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
            onClick={handleImportLocal}
            disabled={importing}
            className="studio-btn studio-btn-secondary h-8 px-3 text-[12.5px]"
            title="选择本地 PNG/JPG/GIF/WebP 图片添加到微信收藏表情库"
          >
            {importing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ImagePlus className="w-3.5 h-3.5 text-accent" />
            )}
            <span>导入图片</span>
          </button>

          <button
            type="button"
            onClick={handleSync}
            disabled={syncing}
            className="studio-btn studio-btn-primary h-8 px-3.5 text-[12.5px]"
          >
            {syncing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>同步收藏</span>
          </button>
        </div>
      </header>

      {/* Toolbar: Search & Quick-Send Target */}
      <div className="px-6 py-3 border-b border-hairline flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-3.5 h-3.5 text-faint absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索表情含义、标签或来源…"
            className="studio-input w-full h-8 pl-9 pr-8 text-[13px]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-faint hover:text-primary"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[12.5px] text-muted shrink-0">发送到</span>
          <select
            value={targetThreadId}
            onChange={(e) => setTargetThreadId(e.target.value)}
            className="studio-input h-8 px-2.5 text-[12.5px] min-w-[190px] max-w-[260px]"
          >
            {sendTargets.length === 0 ? (
              <option value="">暂无可选会话</option>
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
            <div className="space-y-1.5 max-w-sm">
              <p className="text-[14px] font-medium text-primary">
                {stickers.length === 0 ? "图库里还没有表情包" : "没有找到匹配的表情包"}
              </p>
              <p className="text-[13px] text-muted leading-relaxed">
                {stickers.length === 0
                  ? "点击右上角同步你的微信收藏表情，或开启「自动偷图」在聊天中自动收录。"
                  : "尝试更换搜索关键词或清空筛选条件。"}
              </p>
            </div>
            {stickers.length === 0 && (
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleImportLocal}
                  disabled={importing}
                  className="studio-btn studio-btn-secondary h-9 px-3.5 text-[13px]"
                >
                  {importing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ImagePlus className="w-3.5 h-3.5 text-accent" />
                  )}
                  <span>导入本地图片</span>
                </button>
                <button
                  type="button"
                  onClick={handleSync}
                  disabled={syncing}
                  className="studio-btn studio-btn-primary h-9 px-3.5 text-[13px]"
                >
                  {syncing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>同步微信收藏</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
            {filtered.map((sticker) => {
              const isSending = sendingId === sticker.id;
              const isSent = Boolean(sentIds[sticker.id]);
              const isDeleting = deletingId === sticker.id;
              const isConfirmingDelete = confirmDeleteId === sticker.id;
              const keepActionsVisible = isSending || isSent || isDeleting || isConfirmingDelete;

              return (
                <div
                  key={sticker.id}
                  className="studio-card overflow-hidden flex flex-col group hover:border-strong transition-all"
                >
                  {/* Thumbnail Stage with Hover-Reveal Action Dock */}
                  <div className="aspect-square bg-surface-2/55 group-hover-sticker-stage border-b border-hairline flex items-center justify-center p-4 relative overflow-hidden">
                    {sticker.previewDataUrl ? (
                      <img
                        src={sticker.previewDataUrl}
                        alt={sticker.meaning}
                        loading="lazy"
                        onClick={() =>
                          setLightboxMedia({
                            url: sticker.previewDataUrl!,
                            filePath: sticker.previewPath || null,
                            name: `${sticker.meaning || sticker.id}.png`,
                          })
                        }
                        className="max-w-full max-h-full object-contain transition-transform duration-200 group-hover:scale-105 cursor-zoom-in"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-1.5 text-faint">
                        <Smile className="w-8 h-8 opacity-50" />
                        <span className="text-[12px]">无预览图</span>
                      </div>
                    )}

                    {/* Hover-reveal floating actions */}
                    <div
                      className={`absolute inset-x-2.5 bottom-2.5 flex items-center gap-1 p-1 rounded-xl bg-surface/92 backdrop-blur-md border border-strong shadow-sm transition-all duration-150 ${
                        keepActionsVisible
                          ? "opacity-100 translate-y-0"
                          : "opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 focus-within:opacity-100 focus-within:translate-y-0"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSendSticker(sticker)}
                        disabled={isSending || !targetThreadId}
                        className={`studio-btn flex-1 h-7 px-2 text-[12px] ${
                          isSent
                            ? "bg-[var(--emerald-soft)] text-emerald-tone"
                            : "studio-btn-primary"
                        }`}
                        title="发送此表情包到当前选中的会话"
                      >
                        {isSending ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : isSent ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                        <span>{isSent ? "已发送" : "发送"}</span>
                      </button>

                      <button
                        type="button"
                        onClick={async () => {
                          const res = await window.studio?.copyImage?.({
                            filePath: sticker.previewPath || undefined,
                            dataUrl: sticker.previewDataUrl || undefined,
                          });
                          if (res?.ok) onNotify("success", "已复制表情图片到剪贴板");
                          else onNotify("error", res?.error || "复制失败");
                        }}
                        className="studio-btn studio-btn-ghost w-7 h-7 p-0 text-secondary hover:text-primary"
                        title="复制图片"
                        aria-label="复制图片"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>

                      {sticker.previewPath && (
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await window.studio?.openLocalFile?.(
                              sticker.previewPath,
                              true,
                            );
                            if (res && !res.ok) {
                              onNotify("error", res.error || "定位文件失败");
                            }
                          }}
                          className="studio-btn studio-btn-ghost w-7 h-7 p-0 text-secondary hover:text-primary"
                          title="在访达中显示"
                          aria-label="在访达中显示"
                        >
                          <FolderOpen className="w-3.5 h-3.5" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => openEditModal(sticker)}
                        className="studio-btn studio-btn-ghost w-7 h-7 p-0 text-secondary hover:text-primary"
                        title="编辑标注"
                        aria-label="编辑标注"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={async () => {
                          if (!window.studio || deletingId) return;
                          if (confirmDeleteId !== sticker.id) {
                            setConfirmDeleteId(sticker.id);
                            return;
                          }
                          setConfirmDeleteId(null);
                          setDeletingId(sticker.id);
                          try {
                            await window.studio.removeSticker(sticker.id);
                            onNotify("info", "已删除该表情包");
                          } catch (err) {
                            onNotify(
                              "error",
                              `删除失败：${err instanceof Error ? err.message : String(err)}`,
                            );
                          } finally {
                            setDeletingId(null);
                          }
                        }}
                        className={`studio-btn h-7 p-0 transition-all ${
                          isConfirmingDelete
                            ? "px-2 bg-rose-500 text-white text-[11px] font-medium"
                            : "studio-btn-ghost w-7 text-secondary hover:text-rose-tone"
                        }`}
                        title={isConfirmingDelete ? "再次点击确认从表情库删除" : "从表情库删除"}
                        aria-label="删除表情包"
                      >
                        {isDeleting ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : isConfirmingDelete ? (
                          <span>确认?</span>
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Clean Metadata Footer */}
                  <div className="px-3.5 py-3 flex-1 flex flex-col justify-between gap-2">
                    <p
                      className="text-[13px] text-primary font-medium leading-snug line-clamp-2"
                      title={
                        sticker.tags?.length
                          ? `${sticker.meaning}\n标签：${sticker.tags.join("、")}`
                          : sticker.meaning
                      }
                    >
                      {sticker.meaning || "未标注语义"}
                    </p>

                    <div
                      className="text-[12px] text-faint truncate tabular-nums"
                      title={`来源：${sticker.from || "收藏"}`}
                    >
                      {sticker.from || "收藏"}
                      {sticker.addedAt ? ` · ${formatDate(sticker.addedAt)}` : ""}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Edit Sticker Metadata Modal */}
      {editingSticker && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-backdrop)] backdrop-blur-[2px] p-4"
          onClick={() => !savingMeta && setEditingSticker(null)}
        >
          <form
            onSubmit={handleSaveMeta}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[440px] rounded-2xl bg-surface border border-strong overflow-hidden animate-fade-up"
            style={{ boxShadow: "var(--shadow-modal)" }}
          >
            <div className="px-5 py-4 border-b border-hairline flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <Pencil className="w-4 h-4 text-accent shrink-0" />
                <h3 className="text-[14.5px] font-semibold text-primary truncate">
                  编辑表情标注
                </h3>
              </div>
              <button
                type="button"
                disabled={savingMeta}
                onClick={() => setEditingSticker(null)}
                className="studio-btn studio-btn-ghost w-8 h-8 p-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Sticker Preview Row */}
              <div className="flex items-center gap-3.5 p-3 rounded-xl bg-surface-2/60 border border-hairline">
                <div className="w-16 h-16 rounded-lg sticker-stage bg-surface border border-hairline flex items-center justify-center p-1.5 shrink-0 overflow-hidden">
                  {editingSticker.previewDataUrl ? (
                    <img
                      src={editingSticker.previewDataUrl}
                      alt={editingSticker.meaning}
                      className="max-w-full max-h-full object-contain"
                    />
                  ) : (
                    <Smile className="w-7 h-7 text-faint opacity-60" />
                  )}
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="text-[13px] text-secondary">
                    来源：{editingSticker.from || "收藏"}
                    {editingSticker.addedAt
                      ? ` · ${formatDate(editingSticker.addedAt)}`
                      : ""}
                  </div>
                  <div className="text-[12px] font-mono text-faint truncate">
                    {editingSticker.id}
                  </div>
                </div>
              </div>

              {/* Meaning */}
              <div className="space-y-1.5">
                <label className="text-[12.5px] font-medium text-secondary">
                  表情含义描述
                </label>
                <textarea
                  rows={2}
                  value={editMeaning}
                  onChange={(e) => setEditMeaning(e.target.value)}
                  placeholder="描述这个表情包的含义与适用语境，便于 AI 准确选用…"
                  autoFocus
                  className="studio-input w-full px-3 py-2 text-[13px] resize-none"
                />
              </div>

              {/* Tags */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[12.5px] font-medium text-secondary">
                    搜索标签
                  </label>
                  <span className="text-[12px] text-faint">
                    逗号或空格分隔（最多 12 个）
                  </span>
                </div>
                <input
                  type="text"
                  value={editTagsInput}
                  onChange={(e) => setEditTagsInput(e.target.value)}
                  placeholder="例如：开心, 偷笑, 撒娇, 猫咪"
                  className="studio-input w-full px-3 py-2 text-[13px]"
                />
                {parsedEditTags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {parsedEditTags.map((tag) => (
                      <span
                        key={tag}
                        className="px-2 py-0.5 rounded-md bg-[var(--accent-soft)] text-[12px] text-accent"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-hairline flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={savingMeta}
                onClick={() => setEditingSticker(null)}
                className="studio-btn studio-btn-ghost h-8 px-3 text-[12.5px]"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={savingMeta || !editMeaning.trim()}
                className="studio-btn studio-btn-primary h-8 px-4 text-[12.5px]"
              >
                {savingMeta ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>保存标注</span>
              </button>
            </div>
          </form>
        </div>
      )}

      <MediaLightbox
        media={lightboxMedia}
        onClose={() => setLightboxMedia(null)}
        onNotify={onNotify}
      />
    </div>
  );
};
