import React, { useCallback, useEffect, useState } from "react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  File as FileIcon,
  FolderOpen,
  Loader2,
  X,
} from "lucide-react";

export interface LightboxMedia {
  url: string;
  filePath?: string | null;
  threadId?: string | null;
  messageId?: string | null;
  name?: string | null;
}

interface MediaLightboxProps {
  media: LightboxMedia | null;
  onClose: () => void;
  onNotify: (level: "info" | "success" | "warn" | "error", text: string) => void;
}

export const MediaLightbox: React.FC<MediaLightboxProps> = ({
  media,
  onClose,
  onNotify,
}) => {
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [copiedJustNow, setCopiedJustNow] = useState(false);

  const hasFileSource = Boolean(
    media?.filePath || (media?.threadId && media?.messageId),
  );

  const handleCopyImage = useCallback(async () => {
    if (!media || busyAction) return;
    if (!window.studio?.copyImage) {
      onNotify("warn", "浏览器预览模式暂不支持复制图片");
      return;
    }
    setBusyAction("copyImage");
    try {
      const res = await window.studio.copyImage({
        filePath: media.filePath || undefined,
        dataUrl: media.url,
      });
      if (res.ok) {
        setCopiedJustNow(true);
        window.setTimeout(() => setCopiedJustNow(false), 1800);
        onNotify("success", "已复制图片到剪贴板");
      } else if (media.threadId && media.messageId && window.studio.openMessageFile) {
        const fallback = await window.studio.openMessageFile(
          media.threadId,
          media.messageId,
          "copyImage",
        );
        if (fallback.ok) {
          setCopiedJustNow(true);
          window.setTimeout(() => setCopiedJustNow(false), 1800);
          onNotify("success", "已复制图片到剪贴板");
        } else {
          onNotify("error", fallback.error || res.error || "复制图片失败");
        }
      } else {
        onNotify("error", res.error || "复制图片失败");
      }
    } catch (err) {
      onNotify("error", `复制图片失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusyAction(null);
    }
  }, [media, busyAction, onNotify]);

  const handleCopyFile = useCallback(async () => {
    if (!media || busyAction) return;
    setBusyAction("copyFile");
    try {
      if (media.filePath && window.studio?.copyLocalFile) {
        const res = await window.studio.copyLocalFile(media.filePath);
        if (res.ok) {
          onNotify("success", "已复制文件，可直接 ⌘V 粘贴到访达或微信");
          return;
        }
        if (!(media.threadId && media.messageId)) {
          onNotify("error", res.error || "复制文件失败");
          return;
        }
      }
      if (media.threadId && media.messageId && window.studio?.openMessageFile) {
        const res = await window.studio.openMessageFile(
          media.threadId,
          media.messageId,
          "copyFile",
        );
        if (res.ok) {
          onNotify("success", "已复制文件，可直接 ⌘V 粘贴到访达或微信");
        } else {
          onNotify("error", res.error || "复制文件失败");
        }
      }
    } catch (err) {
      onNotify("error", `复制文件失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusyAction(null);
    }
  }, [media, busyAction, onNotify]);

  const handleOpenOrReveal = useCallback(
    async (reveal: boolean) => {
      if (!media || busyAction) return;
      setBusyAction(reveal ? "reveal" : "open");
      try {
        if (media.filePath && window.studio?.openLocalFile) {
          const res = await window.studio.openLocalFile(media.filePath, reveal);
          if (res.ok) return;
          if (!(media.threadId && media.messageId)) {
            onNotify("error", res.error || (reveal ? "定位文件失败" : "打开文件失败"));
            return;
          }
        }
        if (media.threadId && media.messageId && window.studio?.openMessageFile) {
          const res = await window.studio.openMessageFile(
            media.threadId,
            media.messageId,
            reveal ? "reveal" : "open",
          );
          if (!res.ok && !res.canceled) {
            onNotify("error", res.error || (reveal ? "定位文件失败" : "打开文件失败"));
          }
        }
      } catch (err) {
        onNotify(
          "error",
          `${reveal ? "定位文件" : "打开文件"}失败：${err instanceof Error ? err.message : String(err)}`,
        );
      } finally {
        setBusyAction(null);
      }
    },
    [media, busyAction, onNotify],
  );

  const handleSaveAs = useCallback(async () => {
    if (!media || busyAction) return;
    setBusyAction("saveAs");
    try {
      if (window.studio?.saveLocalFileAs) {
        const res = await window.studio.saveLocalFileAs({
          filePath: media.filePath || undefined,
          dataUrl: media.url,
          defaultName: media.name || undefined,
        });
        if (res.ok && res.filePath) {
          onNotify("success", `已保存到 ${res.filePath}`);
        } else if (!res.canceled && res.error) {
          onNotify("error", res.error);
        }
      } else if (media.threadId && media.messageId && window.studio?.openMessageFile) {
        const res = await window.studio.openMessageFile(
          media.threadId,
          media.messageId,
          "saveAs",
        );
        if (res.ok && res.filePath) {
          onNotify("success", `已保存到 ${res.filePath}`);
        } else if (!res.canceled && res.error) {
          onNotify("error", res.error);
        }
      }
    } catch (err) {
      onNotify("error", `另存为失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusyAction(null);
    }
  }, [media, busyAction, onNotify]);

  useEffect(() => {
    if (!media) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "c") {
        const sel = window.getSelection()?.toString();
        if (!sel) {
          e.preventDefault();
          void handleCopyImage();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [media, onClose, handleCopyImage]);

  if (!media) return null;

  return (
    <div
      className="fixed inset-0 z-[80] bg-black/85 backdrop-blur-sm flex flex-col items-center justify-center p-6 animate-fade-up cursor-zoom-out"
      onClick={onClose}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        className="fixed top-5 right-5 w-9 h-9 rounded-full bg-white/12 hover:bg-white/22 text-white flex items-center justify-center transition-colors"
        title="关闭预览 (Esc)"
        aria-label="关闭预览"
      >
        <X className="w-5 h-5" />
      </button>

      <img
        src={media.url}
        alt={media.name || "媒体大图预览"}
        onClick={(e) => e.stopPropagation()}
        className="max-w-[90vw] max-h-[80vh] object-contain rounded-xl shadow-2xl cursor-default select-none"
      />

      {/* Floating Glass Action Bar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="mt-4 inline-flex items-center gap-1 p-1.5 rounded-2xl bg-black/65 backdrop-blur-md border border-white/15 shadow-2xl text-[12.5px] text-white/90"
      >
        <button
          type="button"
          disabled={Boolean(busyAction)}
          onClick={() => void handleCopyImage()}
          className="px-3 py-1.5 rounded-xl hover:bg-white/15 transition-colors flex items-center gap-1.5 disabled:opacity-50"
          title="复制图片到系统剪贴板 (⌘C)"
        >
          {busyAction === "copyImage" ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : copiedJustNow ? (
            <Check className="w-3.5 h-3.5 text-emerald-400" />
          ) : (
            <Copy className="w-3.5 h-3.5" />
          )}
          <span>{copiedJustNow ? "已复制" : "复制图片"}</span>
        </button>

        {hasFileSource && (
          <>
            <div className="w-px h-4 bg-white/15" />
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => void handleCopyFile()}
              className="px-3 py-1.5 rounded-xl hover:bg-white/15 transition-colors flex items-center gap-1.5 disabled:opacity-50"
              title="复制文件对象（可直接 ⌘V 粘贴到访达或微信）"
            >
              {busyAction === "copyFile" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileIcon className="w-3.5 h-3.5" />
              )}
              <span>复制文件</span>
            </button>

            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => void handleOpenOrReveal(true)}
              className="px-3 py-1.5 rounded-xl hover:bg-white/15 transition-colors flex items-center gap-1.5 disabled:opacity-50"
              title="在访达中显示文件所在位置"
            >
              {busyAction === "reveal" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FolderOpen className="w-3.5 h-3.5" />
              )}
              <span>在访达中显示</span>
            </button>

            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => void handleOpenOrReveal(false)}
              className="px-3 py-1.5 rounded-xl hover:bg-white/15 transition-colors flex items-center gap-1.5 disabled:opacity-50"
              title="使用系统默认应用打开"
            >
              {busyAction === "open" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ExternalLink className="w-3.5 h-3.5" />
              )}
              <span>系统打开</span>
            </button>
          </>
        )}

        <div className="w-px h-4 bg-white/15" />
        <button
          type="button"
          disabled={Boolean(busyAction)}
          onClick={() => void handleSaveAs()}
          className="px-3 py-1.5 rounded-xl hover:bg-white/15 transition-colors flex items-center gap-1.5 disabled:opacity-50"
          title="另存为到指定目录"
        >
          {busyAction === "saveAs" ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Download className="w-3.5 h-3.5" />
          )}
          <span>另存为</span>
        </button>
      </div>
    </div>
  );
};
