import React, { useCallback, useEffect, useState } from "react";
import { History, Loader2, RotateCcw, ShieldCheck, X } from "lucide-react";
import type { MemoryHistoryAuthor, MemoryHistoryRow } from "@shared/types";

interface MemoryHistoryModalProps {
  open: boolean;
  scope: string;
  scopeLabel: string;
  onClose: () => void;
  onUndone: (result: { memoryText?: string; threadId?: string }) => void | Promise<void>;
  onNotify: (level: "info" | "success" | "warn" | "error", text: string) => void;
}

const AUTHOR_LABELS: Record<MemoryHistoryAuthor, { label: string; cls: string }> = {
  manual: { label: "手动编辑", cls: "bg-surface-2 text-secondary" },
  explicit: { label: "对话写入", cls: "bg-[var(--accent-soft)] text-accent" },
  auto: { label: "自动提炼", cls: "bg-[var(--cyan-soft)] text-cyan-tone" },
  compact: { label: "智能归并", cls: "bg-[var(--amber-soft)] text-amber-tone" },
  undo: { label: "已撤销回滚", cls: "bg-[var(--emerald-soft)] text-emerald-tone" },
};

function formatTime(ts: number): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const MemoryHistoryModal: React.FC<MemoryHistoryModalProps> = ({
  open,
  scope,
  scopeLabel,
  onClose,
  onUndone,
  onNotify,
}) => {
  const [rows, setRows] = useState<MemoryHistoryRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [undoingId, setUndoingId] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    if (!window.studio?.listMemoryHistory) return;
    setLoading(true);
    try {
      const list = await window.studio.listMemoryHistory(scope);
      setRows(Array.isArray(list) ? list : []);
    } catch (err) {
      onNotify("error", `加载变更历史失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setLoading(false);
    }
  }, [scope, onNotify]);

  useEffect(() => {
    if (!open) return;
    void loadHistory();
  }, [open, loadHistory]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleUndo = async (row: MemoryHistoryRow) => {
    if (!window.studio?.undoMemoryHistory || undoingId) return;
    setUndoingId(row.id);
    try {
      const res = await window.studio.undoMemoryHistory(scope, row.id);
      if (!res.ok) {
        onNotify("warn", res.error || "撤销失败");
        return;
      }
      onNotify("success", "已撤销该条记忆变更");
      await onUndone({
        memoryText: res.memoryText,
        threadId: scope === "global" ? undefined : scope,
      });
      await loadHistory();
    } catch (err) {
      onNotify("error", `撤销失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setUndoingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-[var(--bg-backdrop)] backdrop-blur-sm flex items-center justify-center p-5 animate-fade-up"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-[680px] max-h-[80vh] flex flex-col rounded-2xl bg-surface border border-strong overflow-hidden"
        style={{ boxShadow: "var(--shadow-modal)" }}
      >
        <div className="px-5 py-3.5 border-b border-hairline flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <History className="w-4 h-4 text-accent shrink-0" />
            <h3 className="text-[14.5px] font-semibold text-primary truncate">
              记忆变更历史与撤销 · {scopeLabel}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="studio-btn studio-btn-ghost w-8 h-8 p-0 shrink-0"
            aria-label="关闭"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-2.5 border-b border-hairline bg-surface-2/40 flex items-center gap-2 text-[12px] text-muted shrink-0">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-tone shrink-0" />
          <span>
            独立存储于工作区外的追加审计日志 · 已开启 14 天删改防复活守卫（被拦截条目自动备份至 archive 保险箱）
          </span>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-2.5">
          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-[12.5px] text-muted">
              <Loader2 className="w-4 h-4 animate-spin text-accent" />
              <span>正在加载变更历史…</span>
            </div>
          ) : rows.length === 0 ? (
            <div className="py-12 text-center text-[12.5px] text-faint">
              暂无变更记录。每次手动保存、对话写入、自动提炼或归并整理都会自动记入此处，支持一键撤销。
            </div>
          ) : (
            rows.map((row) => {
              const badge = AUTHOR_LABELS[row.by] || AUTHOR_LABELS.manual;
              const isUndone = Boolean(row.undoneById);
              return (
                <div
                  key={row.id}
                  className={`rounded-xl border p-3.5 space-y-2 ${
                    isUndone
                      ? "bg-surface-2/30 border-hairline opacity-65"
                      : "bg-surface-2/50 border-hairline"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-medium shrink-0 ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                      <span className="text-[12.5px] font-medium text-primary truncate">
                        {row.reason || "记忆变更"}
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-faint shrink-0">
                        {formatTime(row.ts)}
                      </span>
                    </div>

                    {isUndone ? (
                      <span className="text-[11px] text-faint shrink-0">已撤销</span>
                    ) : row.by !== "undo" ? (
                      <button
                        type="button"
                        disabled={undoingId === row.id}
                        onClick={() => void handleUndo(row)}
                        className="studio-btn studio-btn-secondary h-7 px-2.5 text-[11.5px] shrink-0"
                        title="恢复到这次变更之前的状态"
                      >
                        {undoingId === row.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <RotateCcw className="w-3 h-3" />
                        )}
                        <span>撤销</span>
                      </button>
                    ) : null}
                  </div>

                  <div className="space-y-1 font-mono text-[11.5px] leading-relaxed">
                    {row.added.map((line, idx) => (
                      <div
                        key={`a-${idx}`}
                        className="px-2 py-0.5 rounded bg-[var(--emerald-soft)] text-emerald-tone break-words [overflow-wrap:anywhere]"
                      >
                        + {line}
                      </div>
                    ))}
                    {row.removed.map((line, idx) => (
                      <div
                        key={`r-${idx}`}
                        className="px-2 py-0.5 rounded bg-[var(--rose-soft)] text-rose-tone break-words [overflow-wrap:anywhere]"
                      >
                        - {line}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
