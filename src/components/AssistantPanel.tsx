import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import wolfLambIdleImg from "../assets/pets/wolf-lamb-idle.png";
import { spawnMemoShatterEffect } from "../utils/memo-shatter";
import {
  ArrowDown,
  ArrowUp,
  Bell,
  BookOpenText,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  GitFork,
  GripVertical,
  HelpCircle,
  Image as ImageIcon,
  Loader2,
  PanelRightClose,
  PanelRightOpen,
  Paperclip,
  Pause,
  Pencil,
  Pin,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Square,
  Star,
  StickyNote,
  Terminal,
  Timer,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import {
  ASSISTANT_THREAD_ID,
  type AgentConfig,
  type AgentRuntimeState,
  type AssistantAttachment,
  type AssistantMessage,
  type AssistantTopicSession,
  type DesktopPetFocusTimerSnapshot,
  type HarnessId,
  type LookAroundSuggestion,
  type MemoColor,
  type MemoNote,
  type MemoRepeat,
  type PetBoardState,
  type PetBoardTab,
  type ProviderProfile,
  type ScheduledTask,
  type ThreadModelOverride,
} from "@shared/types";
import { HARNESS_LABELS } from "./Sidebar";
import { ModelCombobox } from "./ModelCombobox";
import { MediaLightbox, type LightboxMedia } from "./MediaLightbox";
import {
  AssistantLiveProgressView,
  AssistantTraceSummary,
} from "./AssistantProgressView";

interface AssistantPanelProps {
  agentConfig: AgentConfig;
  agentState: AgentRuntimeState;
  providers: ProviderProfile[];
  messages: AssistantMessage[];
  sessions?: AssistantTopicSession[];
  lookAroundSuggestions?: LookAroundSuggestion[];
  memos: MemoNote[];
  scheduledTasks: ScheduledTask[];
  petFocusTimer?: DesktopPetFocusTimerSnapshot | null;
  petBoardState?: PetBoardState;
  onUpdateAgentConfig: (patch: Partial<AgentConfig>) => Promise<boolean | void>;
  onOpenSubagentDrawer: (threadId?: string) => void;
  onOpenPetPersona?: () => void;
  onOpenPetBoard: (opts?: { tab?: PetBoardTab; pinned?: boolean; toggle?: boolean }) => Promise<void>;
  onStartPetTimer: (minutes: number, label?: string) => Promise<void>;
  onNotify: (level: "info" | "success" | "warn" | "error", text: string) => void;
}

interface QueuedFollowUpItem {
  id: string;
  text: string;
  attachments: AssistantAttachment[];
}

const MEMO_COLORS: Array<{ id: MemoColor; hex: string | null; label: string }> = [
  { id: "default", hex: null, label: "无标签" },
  { id: "amber", hex: "#f59e0b", label: "琥珀" },
  { id: "sky", hex: "#38bdf8", label: "天空" },
  { id: "emerald", hex: "#10b981", label: "翡翠" },
  { id: "rose", hex: "#f43f5e", label: "玫瑰" },
  { id: "violet", hex: "#a78bfa", label: "紫罗兰" },
];

const MEMO_EMOJIS = [
  "📌", "⚡", "🔥", "💡", "📝", "📅",
  "📞", "💻", "📦", "🎯", "☕", "🏃",
  "💊", "🛒", "✈️", "🎉", "💬", "🔒",
];

const REPEAT_OPTIONS: Array<{ id: MemoRepeat; label: string }> = [
  { id: "none", label: "不重复" },
  { id: "daily", label: "每天" },
  { id: "weekdays", label: "工作日" },
  { id: "weekly", label: "每周" },
  { id: "monthly", label: "每月" },
];

const REPEAT_LABELS: Record<MemoRepeat, string> = {
  none: "不重复",
  daily: "每天",
  weekdays: "工作日",
  weekly: "每周",
  monthly: "每月",
};

const QUICK_STARTER_CHIPS: Array<{
  label: string;
  prefill: string;
  icon: React.ReactNode;
}> = [
  {
    label: "专注计时",
    prefill: "开一个 25 分钟倒计时，标题：",
    icon: <Timer className="w-3.5 h-3.5 text-muted" />,
  },
  {
    label: "记条提醒",
    prefill: "提醒我：",
    icon: <Bell className="w-3.5 h-3.5 text-muted" />,
  },
  {
    label: "定时摘要",
    prefill: "每天早上 8:30 帮我",
    icon: <Repeat className="w-3.5 h-3.5 text-muted" />,
  },
  {
    label: "本机检查",
    prefill: "检查一下当前磁盘空间和占用端口",
    icon: <Terminal className="w-3.5 h-3.5 text-muted" />,
  },
];

const TIMER_IDLE_QUICK = [15, 25, 45] as const;
const TIMER_CUSTOM_PRESETS = [5, 15, 25, 45, 60] as const;
const QUICK_TIME_CHIPS = ["09:00", "12:00", "15:00", "18:00", "20:00"] as const;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function startOfLocalDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function toLocalDateStr(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function toLocalTimeStr(d: Date): string {
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function formatHhMm(ts: number): string {
  const d = new Date(ts);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function formatClock(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) return formatHhMm(ts);
  return `${pad2(d.getMonth() + 1)}/${pad2(d.getDate())} ${formatHhMm(ts)}`;
}

function formatRelativeDue(ts: number, nowMs: number): string {
  const d = new Date(ts);
  const now = new Date(nowMs);
  const dayDiff = Math.round((startOfLocalDay(d) - startOfLocalDay(now)) / 86_400_000);
  const hm = formatHhMm(ts);
  if (dayDiff === 0) return `今天 ${hm}`;
  if (dayDiff === 1) return `明天 ${hm}`;
  if (dayDiff === 2) return `后天 ${hm}`;
  const md = `${pad2(d.getMonth() + 1)}/${pad2(d.getDate())}`;
  if (d.getFullYear() === now.getFullYear()) return `${md} ${hm}`;
  return `${d.getFullYear()}/${md} ${hm}`;
}

function formatTimerReadout(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}:${pad2(m)}:${pad2(s)}`;
  return `${pad2(m)}:${pad2(s)}`;
}

function formatMinutesReadout(minutes: number): string {
  const clamped = Math.max(1, Math.min(240, Math.round(minutes)));
  if (clamped >= 60) {
    const h = Math.floor(clamped / 60);
    const m = clamped % 60;
    return `${h}:${pad2(m)}:00`;
  }
  return `${pad2(clamped)}:00`;
}

function formatShortModel(harness?: HarnessId, model?: string): string {
  const clean = (model || "").trim();
  if (clean) {
    return clean.includes("/") ? clean.split("/").pop() || clean : clean;
  }
  if (harness) return HARNESS_LABELS[harness]?.short || harness;
  return "";
}

function getNextHalfHourSlot(nowMs = Date.now()): Date {
  const d = new Date(nowMs);
  d.setSeconds(0, 0);
  if (d.getMinutes() < 30) {
    d.setMinutes(30);
  } else {
    d.setHours(d.getHours() + 1, 0, 0, 0);
  }
  if (d.getTime() <= nowMs + 60_000) {
    d.setMinutes(d.getMinutes() + 30);
  }
  return d;
}

function parseLocalDateTime(dateStr: string, timeStr: string): number | null {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  const tm = /^(\d{2}):(\d{2})$/.exec(timeStr.trim());
  if (!dm || !tm) return null;
  const d = new Date(
    Number(dm[1]),
    Number(dm[2]) - 1,
    Number(dm[3]),
    Number(tm[1]),
    Number(tm[2]),
    0,
    0,
  );
  const ts = d.getTime();
  return Number.isFinite(ts) ? ts : null;
}

function useClampedPopoverStyle(
  anchorRect: DOMRect | null,
  popoverRef: React.RefObject<HTMLDivElement | null>,
  width: number,
): React.CSSProperties {
  const [pos, setPos] = useState<{ top: number; left: number; ready: boolean }>({
    top: -9999,
    left: -9999,
    ready: false,
  });

  useLayoutEffect(() => {
    if (!anchorRect) return;
    const pad = 8;
    const update = () => {
      const h = popoverRef.current?.offsetHeight || 240;
      const w = popoverRef.current?.offsetWidth || width;
      const maxLeft = Math.max(pad, window.innerWidth - w - pad);
      const preferredLeft = anchorRect.right - w;
      const left = Math.max(pad, Math.min(preferredLeft, maxLeft));

      const spaceBelow = window.innerHeight - anchorRect.bottom - pad;
      const spaceAbove = anchorRect.top - pad;
      let top: number;
      if (spaceBelow >= h + 6 || spaceBelow >= spaceAbove) {
        top = Math.min(anchorRect.bottom + 6, Math.max(pad, window.innerHeight - h - pad));
      } else {
        top = Math.max(pad, anchorRect.top - h - 6);
      }
      setPos({ top, left, ready: true });
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [anchorRect, popoverRef, width]);

  return {
    position: "fixed",
    top: pos.top,
    left: pos.left,
    width,
    maxHeight: "calc(100vh - 16px)",
    visibility: pos.ready ? "visible" : "hidden",
    boxShadow: "var(--shadow-modal)",
  };
}

interface ReminderPickerPopoverProps {
  anchorRect: DOMRect;
  initialRemindAt: number | null;
  initialRepeat: MemoRepeat;
  isOverdue?: boolean;
  onConfirm: (next: { remindAt: number | null; repeat: MemoRepeat }) => void | Promise<void>;
  onSnooze?: (minutes: number) => void | Promise<void>;
  onClose: () => void;
}

const ReminderPickerPopover: React.FC<ReminderPickerPopoverProps> = ({
  anchorRect,
  initialRemindAt,
  initialRepeat,
  isOverdue,
  onConfirm,
  onSnooze,
  onClose,
}) => {
  const popRef = useRef<HTMLDivElement | null>(null);
  const style = useClampedPopoverStyle(anchorRect, popRef, 296);

  const initialSlot = useMemo(() => {
    const now = Date.now();
    if (initialRemindAt && initialRemindAt > now) {
      return new Date(initialRemindAt);
    }
    return getNextHalfHourSlot(now);
  }, [initialRemindAt]);

  const [dateStr, setDateStr] = useState(() => toLocalDateStr(initialSlot));
  const [timeStr, setTimeStr] = useState(() => toLocalTimeStr(initialSlot));
  const [repeat, setRepeat] = useState<MemoRepeat>(initialRepeat || "none");
  const [error, setError] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const t = window.setInterval(() => setNowTick(Date.now()), 15_000);
    return () => window.clearInterval(t);
  }, []);

  const quickRelativeOptions = useMemo(() => {
    const roundUpMinute = (deltaMin: number) =>
      Math.ceil((nowTick + deltaMin * 60_000) / 60_000) * 60_000;
    return [
      { id: "15m", label: "15 分钟后", ts: roundUpMinute(15) },
      { id: "30m", label: "30 分钟后", ts: roundUpMinute(30) },
      { id: "60m", label: "1 小时后", ts: roundUpMinute(60) },
    ];
  }, [nowTick]);

  const smartDayOptions = useMemo(() => {
    const now = new Date(nowTick);
    const makeDayTime = (offsetDays: number, hour: number, minute: number) => {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays, hour, minute, 0, 0);
      return d.getTime();
    };
    const candidates = [
      { id: "today-14", label: "今天下午", timeLabel: "14:00", ts: makeDayTime(0, 14, 0) },
      { id: "today-18", label: "今天傍晚", timeLabel: "18:00", ts: makeDayTime(0, 18, 0) },
      { id: "today-20", label: "今晚", timeLabel: "20:00", ts: makeDayTime(0, 20, 0) },
      { id: "tomorrow-09", label: "明天", timeLabel: "09:00", ts: makeDayTime(1, 9, 0) },
    ];
    return candidates.filter((c) => c.ts > nowTick + 60_000);
  }, [nowTick]);

  const dayShortcuts = useMemo(() => {
    const base = new Date(nowTick);
    return [0, 1, 2].map((offset) => {
      const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset);
      return {
        label: offset === 0 ? "今天" : offset === 1 ? "明天" : "后天",
        date: toLocalDateStr(d),
      };
    });
  }, [nowTick]);

  const applyTimestampToInputs = (ts: number) => {
    const d = new Date(ts);
    setDateStr(toLocalDateStr(d));
    setTimeStr(toLocalTimeStr(d));
    setError(null);
  };

  const selectedTs = parseLocalDateTime(dateStr, timeStr);

  const handleConfirm = async () => {
    const ts = parseLocalDateTime(dateStr, timeStr);
    if (!ts || ts <= Date.now()) {
      setError("请选择未来时间");
      return;
    }
    setError(null);
    await onConfirm({ remindAt: ts, repeat });
    onClose();
  };

  const handleClear = async () => {
    setError(null);
    await onConfirm({ remindAt: null, repeat: "none" });
    onClose();
  };

  return (
    <>
      <div className="fixed inset-0 z-[60]" onMouseDown={onClose} />
      <div
        ref={popRef}
        style={style}
        className="z-[61] rounded-2xl bg-surface border border-strong overflow-y-auto p-3 space-y-2.5 animate-fade-up"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            onClose();
          } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void handleConfirm();
          }
        }}
      >
        {/* Overdue Quick Snooze */}
        {isOverdue && onSnooze && (
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-[var(--rose-soft)] border border-rose-500/20">
            <span className="text-[11.5px] font-medium text-rose-tone">已逾期 · 推迟</span>
            <div className="flex items-center gap-1">
              {[10, 30].map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={async () => {
                    await onSnooze(mins);
                    onClose();
                  }}
                  className="px-2 py-0.5 rounded-md bg-surface text-[11px] font-mono tabular-nums text-primary hover:text-accent border border-hairline transition-colors"
                >
                  +{mins}m
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Quick Relative */}
        <div className="space-y-0.5">
          <div className="px-1.5 text-[10.5px] font-medium text-faint">快速提醒</div>
          <div className="grid grid-cols-1 gap-0.5">
            {quickRelativeOptions.map((opt) => {
              const active = selectedTs !== null && Math.abs(selectedTs - opt.ts) < 60_000;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => applyTimestampToInputs(opt.ts)}
                  className={`w-full px-2 py-1.5 rounded-lg flex items-center justify-between text-[12px] transition-colors ${
                    active
                      ? "bg-[var(--accent-soft)] text-accent font-medium"
                      : "text-primary hover:bg-[var(--bg-hover)]"
                  }`}
                >
                  <span>{opt.label}</span>
                  <span className="font-mono text-[11.5px] tabular-nums opacity-75">
                    {formatHhMm(opt.ts)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Smart Time-of-Day */}
        <div className="space-y-1 pt-1 border-t border-hairline">
          <div className="px-1.5 text-[10.5px] font-medium text-faint">稍后时段</div>
          <div className="grid grid-cols-2 gap-1">
            {smartDayOptions.map((opt) => {
              const active = selectedTs !== null && Math.abs(selectedTs - opt.ts) < 60_000;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => applyTimestampToInputs(opt.ts)}
                  className={`px-2 py-1.5 rounded-lg border text-[11.5px] flex items-center justify-between gap-1 transition-colors ${
                    active
                      ? "bg-[var(--accent-soft)] border-[var(--accent-border)] text-accent font-medium"
                      : "bg-surface-2/60 border-hairline text-secondary hover:text-primary hover:border-strong"
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  <span className="font-mono text-[11px] tabular-nums opacity-75 shrink-0">
                    {opt.timeLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Custom Date & Time */}
        <div className="space-y-1.5 pt-1 border-t border-hairline">
          <div className="px-1.5 text-[10.5px] font-medium text-faint">自定义时间</div>
          <div className="flex items-center gap-1">
            {dayShortcuts.map((d) => (
              <button
                key={d.date}
                type="button"
                onClick={() => {
                  setDateStr(d.date);
                  setError(null);
                }}
                className={`px-2 h-7 rounded-lg text-[11.5px] border transition-colors shrink-0 ${
                  dateStr === d.date
                    ? "bg-[var(--accent-soft)] border-[var(--accent-border)] text-accent font-medium"
                    : "bg-surface-2/60 border-hairline text-muted hover:text-primary"
                }`}
              >
                {d.label}
              </button>
            ))}
            <input
              type="date"
              value={dateStr}
              onChange={(e) => {
                if (e.target.value) {
                  setDateStr(e.target.value);
                  setError(null);
                }
              }}
              className="studio-input flex-1 min-w-0 h-7 px-1.5 text-[11.5px] font-mono tabular-nums"
            />
          </div>

          <div className="flex items-center gap-1 flex-wrap">
            {QUICK_TIME_CHIPS.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setTimeStr(t);
                  setError(null);
                }}
                className={`px-1.5 h-6 rounded-md text-[11px] font-mono tabular-nums border transition-colors ${
                  timeStr === t
                    ? "bg-[var(--accent-soft)] border-[var(--accent-border)] text-accent font-medium"
                    : "bg-surface-2/60 border-hairline text-muted hover:text-primary"
                }`}
              >
                {t}
              </button>
            ))}
            <input
              type="time"
              value={timeStr}
              onChange={(e) => {
                if (e.target.value) {
                  setTimeStr(e.target.value);
                  setError(null);
                }
              }}
              className="studio-input flex-1 min-w-[74px] h-6 px-1.5 text-[11.5px] font-mono tabular-nums"
            />
          </div>
        </div>

        {/* Repeat Rules */}
        <div className="space-y-1 pt-1 border-t border-hairline">
          <div className="px-1.5 text-[10.5px] font-medium text-faint">重复</div>
          <div className="grid grid-cols-5 gap-1">
            {REPEAT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRepeat(opt.id)}
                className={`py-1 rounded-lg text-[11px] border transition-colors ${
                  repeat === opt.id
                    ? "bg-[var(--accent-soft)] border-[var(--accent-border)] text-accent font-medium"
                    : "bg-surface-2/60 border-hairline text-muted hover:text-primary"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="px-1.5 text-[11.5px] text-rose-tone font-medium">{error}</div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between pt-1.5 border-t border-hairline">
          <button
            type="button"
            onClick={() => void handleClear()}
            className="studio-btn studio-btn-ghost h-7 px-2 text-[11.5px] text-muted hover:text-rose-tone"
          >
            清除提醒
          </button>
          <button
            type="button"
            onClick={() => void handleConfirm()}
            className="studio-btn studio-btn-primary h-7 px-3.5 text-[12px]"
          >
            确定
          </button>
        </div>
      </div>
    </>
  );
};

interface EmojiPickerPopoverProps {
  anchorRect: DOMRect;
  value: string;
  onSelect: (emoji: string) => void;
  onClose: () => void;
}

const EmojiPickerPopover: React.FC<EmojiPickerPopoverProps> = ({
  anchorRect,
  value,
  onSelect,
  onClose,
}) => {
  const popRef = useRef<HTMLDivElement | null>(null);
  const style = useClampedPopoverStyle(anchorRect, popRef, 224);

  return (
    <>
      <div className="fixed inset-0 z-[60]" onMouseDown={onClose} />
      <div
        ref={popRef}
        style={style}
        className="z-[61] rounded-xl bg-surface border border-strong p-2 space-y-2 animate-fade-up"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="grid grid-cols-6 gap-1">
          {MEMO_EMOJIS.map((em) => (
            <button
              key={em}
              type="button"
              onClick={() => {
                onSelect(em);
                onClose();
              }}
              className={`h-7 rounded-lg text-[15px] flex items-center justify-center transition-colors ${
                value === em
                  ? "bg-[var(--accent-soft)] ring-1 ring-[var(--accent-border)]"
                  : "hover:bg-[var(--bg-hover)]"
              }`}
            >
              {em}
            </button>
          ))}
        </div>
        {value && (
          <button
            type="button"
            onClick={() => {
              onSelect("");
              onClose();
            }}
            className="w-full py-1 rounded-lg text-[11.5px] text-muted hover:text-primary hover:bg-[var(--bg-hover)] transition-colors"
          >
            清除图标
          </button>
        )}
      </div>
    </>
  );
};

interface ColorPickerPopoverProps {
  anchorRect: DOMRect;
  value: MemoColor;
  onSelect: (color: MemoColor) => void;
  onClose: () => void;
}

const ColorPickerPopover: React.FC<ColorPickerPopoverProps> = ({
  anchorRect,
  value,
  onSelect,
  onClose,
}) => {
  const popRef = useRef<HTMLDivElement | null>(null);
  const style = useClampedPopoverStyle(anchorRect, popRef, 176);

  return (
    <>
      <div className="fixed inset-0 z-[60]" onMouseDown={onClose} />
      <div
        ref={popRef}
        style={style}
        className="z-[61] rounded-xl bg-surface border border-strong p-2 flex items-center justify-between gap-1 animate-fade-up"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {MEMO_COLORS.map((c) => {
          const active = value === c.id;
          return (
            <button
              key={c.id}
              type="button"
              title={c.label}
              onClick={() => {
                onSelect(c.id);
                onClose();
              }}
              className={`w-6 h-6 rounded-full flex items-center justify-center transition-transform ${
                active ? "ring-2 ring-primary/70 scale-110" : "hover:scale-110"
              }`}
            >
              {c.hex ? (
                <span
                  className="w-3.5 h-3.5 rounded-full"
                  style={{ backgroundColor: c.hex }}
                />
              ) : (
                <span className="w-3.5 h-3.5 rounded-full border-[1.5px] border-strong bg-transparent" />
              )}
            </button>
          );
        })}
      </div>
    </>
  );
};

function renderInlineMarkdown(text: string): React.ReactNode {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded-md bg-surface-2 border border-hairline font-mono text-[12.5px] text-primary"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-primary">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

const AssistantMarkdown: React.FC<{
  text: string;
  onCopyCode: (code: string) => void;
}> = ({ text, onCopyCode }) => {
  const lines = text.split("\n");
  const nodes: React.ReactNode[] = [];
  let codeBuf: string[] | null = null;
  let codeLang = "";

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trim().startsWith("```")) {
      if (codeBuf !== null) {
        const snippet = codeBuf.join("\n");
        nodes.push(
          <div
            key={`code-${i}`}
            className="my-2.5 rounded-xl bg-surface-2/85 border border-hairline overflow-hidden"
          >
            <div className="px-3 py-1.5 border-b border-hairline flex items-center justify-between text-[11px] font-mono text-muted">
              <span>{codeLang || "code"}</span>
              <button
                type="button"
                onClick={() => onCopyCode(snippet)}
                className="inline-flex items-center gap-1 hover:text-primary transition-colors"
              >
                <Copy className="w-3 h-3" />
                <span>复制</span>
              </button>
            </div>
            <pre className="p-3 text-[12.5px] font-mono text-primary overflow-x-auto leading-relaxed">
              {snippet}
            </pre>
          </div>,
        );
        codeBuf = null;
        codeLang = "";
      } else {
        codeBuf = [];
        codeLang = line.trim().slice(3).trim();
      }
      continue;
    }
    if (codeBuf !== null) {
      codeBuf.push(line);
      continue;
    }
    if (line.startsWith("### ")) {
      nodes.push(
        <h4 key={i} className="text-[14px] font-semibold text-primary pt-2">
          {renderInlineMarkdown(line.slice(4))}
        </h4>,
      );
    } else if (line.startsWith("## ")) {
      nodes.push(
        <h3 key={i} className="text-[15px] font-semibold text-primary pt-2.5 pb-1 border-b border-hairline">
          {renderInlineMarkdown(line.slice(3))}
        </h3>,
      );
    } else if (line.startsWith("# ")) {
      nodes.push(
        <h2 key={i} className="text-[16px] font-semibold text-primary pt-2">
          {renderInlineMarkdown(line.slice(2))}
        </h2>,
      );
    } else if (/^\s*[-*]\s+/.test(line)) {
      nodes.push(
        <div key={i} className="flex items-start gap-2 pl-1">
          <span className="mt-2.5 w-1 h-1 rounded-full bg-muted shrink-0" />
          <span className="flex-1 min-w-0 break-words [overflow-wrap:anywhere]">
            {renderInlineMarkdown(line.replace(/^\s*[-*]\s+/, ""))}
          </span>
        </div>,
      );
    } else if (/^\s*\d+\.\s+/.test(line)) {
      const m = line.match(/^\s*(\d+\.)\s+(.*)$/);
      nodes.push(
        <div key={i} className="flex items-start gap-2 pl-1">
          <span className="font-mono text-[12.5px] text-muted shrink-0">{m?.[1]}</span>
          <span className="flex-1 min-w-0 break-words [overflow-wrap:anywhere]">
            {renderInlineMarkdown(m?.[2] || line)}
          </span>
        </div>,
      );
    } else if (!line.trim()) {
      nodes.push(<div key={i} className="h-1.5" />);
    } else {
      nodes.push(
        <p key={i} className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
          {renderInlineMarkdown(line)}
        </p>,
      );
    }
  }

  if (codeBuf !== null) {
    const snippet = codeBuf.join("\n");
    nodes.push(
      <pre
        key="code-tail"
        className="my-2.5 p-3 rounded-xl bg-surface-2/85 border border-hairline text-[12.5px] font-mono text-primary overflow-x-auto"
      >
        {snippet}
      </pre>,
    );
  }

  return <div className="space-y-1.5 text-[14px] leading-[1.72] text-primary">{nodes}</div>;
};

type ReminderPopoverTarget =
  | { kind: "quick-add"; anchorRect: DOMRect }
  | { kind: "memo"; memo: MemoNote; anchorRect: DOMRect }
  | { kind: "edit-draft"; memo: MemoNote; anchorRect: DOMRect };

type EmojiPopoverTarget =
  | { kind: "quick-add"; anchorRect: DOMRect }
  | { kind: "edit-draft"; anchorRect: DOMRect };

type ColorPopoverTarget =
  | { kind: "quick-add"; anchorRect: DOMRect }
  | { kind: "edit-draft"; anchorRect: DOMRect };

export const AssistantPanel: React.FC<AssistantPanelProps> = ({
  agentConfig,
  agentState,
  providers,
  messages,
  sessions = [],
  lookAroundSuggestions = [],
  memos,
  scheduledTasks,
  petFocusTimer,
  petBoardState,
  onUpdateAgentConfig,
  onOpenSubagentDrawer,
  onOpenPetPersona,
  onOpenPetBoard,
  onStartPetTimer,
  onNotify,
}) => {
  // Multi-topic session state ("home" maps to __assistant__)
  const [activeSessionId, setActiveSessionId] = useState<string>("home");
  const [topicMessages, setTopicMessages] = useState<AssistantMessage[]>([]);
  const [sessionMenuOpen, setSessionMenuOpen] = useState(false);
  const [renamingSessionId, setRenamingSessionId] = useState<string | null>(null);
  const [renameSessionDraft, setRenameSessionDraft] = useState("");
  const sessionMenuRef = useRef<HTMLDivElement | null>(null);

  // Follow-up Queue / Hold state (Orca-inspired)
  const [followUpQueue, setFollowUpQueue] = useState<QueuedFollowUpItem[]>([]);
  const [queueHeld, setQueueHeld] = useState(false);
  const [editingQueueId, setEditingQueueId] = useState<string | null>(null);
  const [editingQueueDraft, setEditingQueueDraft] = useState("");

  // Read-only Look-around state
  const [runningLookAround, setRunningLookAround] = useState(false);
  const [localSuggestions, setLocalSuggestions] = useState<LookAroundSuggestion[]>(lookAroundSuggestions);

  const [composerText, setComposerText] = useState("");
  const [pendingAttachments, setPendingAttachments] = useState<AssistantAttachment[]>([]);
  const [sendingLocal, setSendingLocal] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [lightboxMedia, setLightboxMedia] = useState<LightboxMedia | null>(null);
  const [attContextMenu, setAttContextMenu] = useState<{
    att: AssistantAttachment;
    top: number;
    left: number;
  } | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);

  const [rightOpen, setRightOpen] = useState(true);
  const [rightView, setRightView] = useState<"todo" | "schedule" | "archive">("todo");
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Apple-style minimal timer state
  const [timerExpanded, setTimerExpanded] = useState(false);
  const [timerMinutes, setTimerMinutes] = useState(25);
  const [editingTimerMin, setEditingTimerMin] = useState(false);
  const [timerMinDraft, setTimerMinDraft] = useState("25");
  const [timerLabel, setTimerLabel] = useState("");

  // YYNote quick-add memo state
  const [quickAddActive, setQuickAddActive] = useState(false);
  const [memoTitle, setMemoTitle] = useState("");
  const [memoContent, setMemoContent] = useState("");
  const [memoEmoji, setMemoEmoji] = useState("");
  const [memoColor, setMemoColor] = useState<MemoColor>("default");
  const [memoRemindAt, setMemoRemindAt] = useState<number | null>(null);
  const [memoRepeat, setMemoRepeat] = useState<MemoRepeat>("none");
  const [memoShowNotes, setMemoShowNotes] = useState(false);
  const [savingMemo, setSavingMemo] = useState(false);

  // Drag-and-drop reorder state for pending memos
  const [draggingMemoId, setDraggingMemoId] = useState<string | null>(null);
  const [memoDropTarget, setMemoDropTarget] = useState<{
    id: string;
    position: "before" | "after";
  } | null>(null);
  const [shatteringMemos, setShatteringMemos] = useState<
    Record<string, "snap" | "dissolve" | "collapse">
  >({});
  const [memoUndoToast, setMemoUndoToast] = useState<{
    id: number;
    label: string;
    undo: () => Promise<void> | void;
  } | null>(null);
  const memoUndoTimerRef = useRef<number | null>(null);

  const showMemoUndo = useCallback((label: string, undo: () => Promise<void> | void) => {
    if (memoUndoTimerRef.current !== null) {
      window.clearTimeout(memoUndoTimerRef.current);
      memoUndoTimerRef.current = null;
    }
    const toastId = Date.now();
    setMemoUndoToast({ id: toastId, label, undo });
    memoUndoTimerRef.current = window.setTimeout(() => {
      setMemoUndoToast((cur) => (cur && cur.id === toastId ? null : cur));
      memoUndoTimerRef.current = null;
    }, 5200);
  }, []);

  const triggerMemoUndo = useCallback(async () => {
    if (!memoUndoToast) return;
    const fn = memoUndoToast.undo;
    if (memoUndoTimerRef.current !== null) {
      window.clearTimeout(memoUndoTimerRef.current);
      memoUndoTimerRef.current = null;
    }
    setMemoUndoToast(null);
    await fn();
  }, [memoUndoToast]);

  useEffect(() => {
    if (!memoUndoToast) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === "z") {
        const tag = (document.activeElement?.tagName || "").toUpperCase();
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        e.preventDefault();
        void triggerMemoUndo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [memoUndoToast, triggerMemoUndo]);

  useEffect(() => {
    return () => {
      if (memoUndoTimerRef.current !== null) {
        window.clearTimeout(memoUndoTimerRef.current);
      }
    };
  }, []);

  // Inline memo detail editor state
  const [editingMemoId, setEditingMemoId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editContent, setEditContent] = useState("");
  const [editEmoji, setEditEmoji] = useState("");
  const [editColor, setEditColor] = useState<MemoColor>("default");
  const [editPinned, setEditPinned] = useState(false);
  const [editRemindAt, setEditRemindAt] = useState<number | null>(null);
  const [editRepeat, setEditRepeat] = useState<MemoRepeat>("none");
  const [savingEdit, setSavingEdit] = useState(false);

  // Shared floating popovers
  const [reminderPopover, setReminderPopover] = useState<ReminderPopoverTarget | null>(null);
  const [emojiPopover, setEmojiPopover] = useState<EmojiPopoverTarget | null>(null);
  const [colorPopover, setColorPopover] = useState<ColorPopoverTarget | null>(null);

  // Per-assistant model override popover
  const [modelPopoverOpen, setModelPopoverOpen] = useState(false);
  const [ovMode, setOvMode] = useState<"inherit" | "custom">("inherit");
  const [ovHarness, setOvHarness] = useState<HarnessId>(agentConfig.activeHarness);
  const [ovProviderId, setOvProviderId] = useState("");
  const [ovModel, setOvModel] = useState("");
  const [ovEffort, setOvEffort] = useState<"" | "low" | "medium" | "high" | "xhigh">("");
  const [savingOv, setSavingOv] = useState(false);
  const [petAvatarUrl, setPetAvatarUrl] = useState<string | null>(null);

  const activePetIdentity = useMemo(() => {
    const charId = agentConfig.desktopPet?.character || "cyber-cat";
    const customPet = (agentConfig.desktopPet?.customPets || []).find((p) => p.id === charId);
    const defaultName =
      customPet?.name ||
      (charId === "wolf-lamb"
        ? "披狼皮懒羊羊"
        : charId === "mochi-spirit"
          ? "糯米团子"
          : charId === "aurora-fox"
            ? "极光小狐"
            : "赛博黑猫");
    const emoji =
      charId === "wolf-lamb"
        ? "🐑"
        : charId === "mochi-spirit"
          ? "🍡"
          : charId === "aurora-fox"
            ? "🦊"
            : "🐱";
    return {
      charId,
      name: (agentConfig.petPersona?.name || "").trim() || defaultName,
      species: defaultName,
      emoji,
      idleImageFile: customPet?.idleImageFile || null,
    };
  }, [agentConfig.desktopPet, agentConfig.petPersona?.name]);

  useEffect(() => {
    let alive = true;
    const file = activePetIdentity.idleImageFile;
    if (!file) {
      setPetAvatarUrl(activePetIdentity.charId === "wolf-lamb" ? wolfLambIdleImg : null);
      return;
    }
    if (!window.studio?.getCustomAssetDataUrl) {
      setPetAvatarUrl(null);
      return;
    }
    void window.studio
      .getCustomAssetDataUrl(file)
      .then((res) => {
        if (alive) setPetAvatarUrl(res?.ok && res.dataUrl ? res.dataUrl : null);
      })
      .catch(() => {
        if (alive) setPetAvatarUrl(null);
      });
    return () => {
      alive = false;
    };
  }, [activePetIdentity.idleImageFile]);

  const timelineEndRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const timerMinInputRef = useRef<HTMLInputElement | null>(null);

  const activeSessionMeta = useMemo(
    () =>
      sessions.find((s) => s.id === activeSessionId) || {
        id: "home",
        threadId: ASSISTANT_THREAD_ID,
        title: "总台对话",
        isHome: true,
        messageCount: messages.length,
        createdAt: 0,
        updatedAt: 0,
      },
    [sessions, activeSessionId, messages.length],
  );
  const activeSessionThreadId = activeSessionMeta.threadId || ASSISTANT_THREAD_ID;
  const displayedMessages = activeSessionId === "home" ? messages : topicMessages;

  const isBusy =
    sendingLocal || agentState.inFlightThreads.includes(activeSessionThreadId);
  const activeAssistantSubagents = useMemo(
    () =>
      (agentState.activeSubagents || []).filter(
        (s) =>
          s.threadId === ASSISTANT_THREAD_ID ||
          s.threadId.startsWith(`${ASSISTANT_THREAD_ID}:`),
      ),
    [agentState.activeSubagents],
  );
  const needsYouSubagents = useMemo(
    () =>
      (agentState.recentSubagents || []).filter(
        (s) => s.status === "needs_you" && s.needsYou && !s.needsYou.answeredAt,
      ),
    [agentState.recentSubagents],
  );

  // Sync Look-around suggestions pushed from main
  useEffect(() => {
    setLocalSuggestions(lookAroundSuggestions);
  }, [lookAroundSuggestions]);

  // Load messages when viewing a non-home topic session
  const refreshTopicMessages = useCallback(async (sid: string) => {
    if (sid === "home" || !window.studio?.listAssistantMessages) return;
    try {
      const list = await window.studio.listAssistantMessages(sid);
      setTopicMessages(Array.isArray(list) ? list : []);
    } catch {
      // ignore load failure
    }
  }, []);

  useEffect(() => {
    if (activeSessionId === "home") return;
    if (sessions.length > 0 && !sessions.some((s) => s.id === activeSessionId)) {
      setActiveSessionId("home");
      return;
    }
    void refreshTopicMessages(activeSessionId);
  }, [activeSessionId, sessions, refreshTopicMessages]);

  // Close session popover on outside click
  useEffect(() => {
    if (!sessionMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (sessionMenuRef.current && !sessionMenuRef.current.contains(e.target as Node)) {
        setSessionMenuOpen(false);
        setRenamingSessionId(null);
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [sessionMenuOpen]);

  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    if (!confirmClear) return;
    const t = window.setTimeout(() => setConfirmClear(false), 3500);
    return () => window.clearTimeout(t);
  }, [confirmClear]);

  useEffect(() => {
    if (!copiedMsgId) return;
    const t = window.setTimeout(() => setCopiedMsgId(null), 1600);
    return () => window.clearTimeout(t);
  }, [copiedMsgId]);

  const rawLiveProgress = agentState.assistantProgress || null;
  const liveProgress =
    rawLiveProgress &&
    (!rawLiveProgress.threadId || rawLiveProgress.threadId === activeSessionThreadId)
      ? rawLiveProgress
      : null;
  const liveProgressCount = (liveProgress?.steps?.length || 0) + (liveProgress?.plan?.length || 0);

  useEffect(() => {
    timelineEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [displayedMessages.length, isBusy, liveProgressCount, activeSessionId]);

  useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(160, Math.max(40, el.scrollHeight))}px`;
  }, [composerText]);

  useEffect(() => {
    if (editingMemoId && !memos.some((m) => m.id === editingMemoId)) {
      setEditingMemoId(null);
    }
  }, [editingMemoId, memos]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (lightboxMedia) setLightboxMedia(null);
      else if (attContextMenu) setAttContextMenu(null);
      else if (reminderPopover) setReminderPopover(null);
      else if (emojiPopover) setEmojiPopover(null);
      else if (colorPopover) setColorPopover(null);
      else if (modelPopoverOpen) setModelPopoverOpen(false);
      else if (editingMemoId) setEditingMemoId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightboxMedia, attContextMenu, reminderPopover, emojiPopover, colorPopover, modelPopoverOpen, editingMemoId]);

  // Effective assistant model label
  const assistantOv = agentConfig.threadOverrides?.[ASSISTANT_THREAD_ID];
  const ownerRoleOv = agentConfig.threadOverrides?.["role:owner"];
  const effectiveHarness: HarnessId =
    assistantOv?.harness || ownerRoleOv?.harness || agentConfig.activeHarness;
  const effectiveProviderId =
    assistantOv?.providerId ||
    ownerRoleOv?.providerId ||
    agentConfig.activeProviderIds?.[effectiveHarness];
  const effectiveProvider = providers.find((p) => p.id === effectiveProviderId);
  const effectiveModelLabel = [
    HARNESS_LABELS[effectiveHarness]?.short || effectiveHarness,
    formatShortModel(
      undefined,
      assistantOv?.model || ownerRoleOv?.model || effectiveProvider?.model || "",
    ),
    assistantOv?.reasoningEffort || ownerRoleOv?.reasoningEffort || "",
  ]
    .filter(Boolean)
    .join(" · ");

  const ovHarnessProviders = useMemo(
    () => providers.filter((p) => p.harness === ovHarness),
    [providers, ovHarness],
  );
  const ovSelectedProvider =
    ovHarnessProviders.find((p) => p.id === ovProviderId) ||
    ovHarnessProviders.find((p) => p.id === agentConfig.activeProviderIds?.[ovHarness]) ||
    ovHarnessProviders[0] ||
    null;
  const ovCandidateModels = useMemo(
    () =>
      Array.from(
        new Set(
          [
            ...(ovSelectedProvider?.availableModels || []),
            ovSelectedProvider?.model || "",
            ovSelectedProvider?.extraModels?.opus || "",
            ovSelectedProvider?.extraModels?.sonnet || "",
            ovSelectedProvider?.extraModels?.haiku || "",
          ]
            .map((m) => m.trim())
            .filter(Boolean),
        ),
      ),
    [ovSelectedProvider],
  );

  const openModelPopover = () => {
    const cur = agentConfig.threadOverrides?.[ASSISTANT_THREAD_ID];
    const hasCur = Boolean(
      cur && (cur.harness || cur.providerId || cur.model || cur.reasoningEffort),
    );
    setOvMode(hasCur ? "custom" : "inherit");
    setOvHarness(cur?.harness || effectiveHarness);
    setOvProviderId(cur?.providerId || "");
    setOvModel(cur?.model || "");
    setOvEffort(cur?.reasoningEffort || "");
    setModelPopoverOpen((v) => !v);
  };

  const handleSaveModelOverride = async (clearToInherit = false) => {
    if (savingOv) return;
    setSavingOv(true);
    try {
      const nextMap: Record<string, ThreadModelOverride> = {
        ...(agentConfig.threadOverrides || {}),
      };
      if (clearToInherit || ovMode === "inherit") {
        delete nextMap[ASSISTANT_THREAD_ID];
        await onUpdateAgentConfig({ threadOverrides: nextMap });
        onNotify("info", "已恢复默认模型");
      } else {
        const entry: ThreadModelOverride = {
          harness: ovHarness,
          ...(ovProviderId.trim() ? { providerId: ovProviderId.trim() } : {}),
          ...(ovModel.trim() ? { model: ovModel.trim() } : {}),
          ...(ovEffort ? { reasoningEffort: ovEffort } : {}),
        };
        nextMap[ASSISTANT_THREAD_ID] = entry;
        await onUpdateAgentConfig({ threadOverrides: nextMap });
        onNotify("success", "已保存模型设置");
      }
      setModelPopoverOpen(false);
    } finally {
      setSavingOv(false);
    }
  };

  const prefillComposer = useCallback((text: string) => {
    setComposerText(text);
    requestAnimationFrame(() => {
      const el = composerRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(text.length, text.length);
    });
  }, []);

  const dispatchPromptNow = useCallback(
    async (text: string, atts: AssistantAttachment[], sessionIdOverride?: string) => {
      if (!window.studio?.sendAssistantMessage) {
        onNotify("warn", "当前环境暂不支持发送");
        return false;
      }
      const targetSid = sessionIdOverride || activeSessionId;
      setSendingLocal(true);
      try {
        const res = await window.studio.sendAssistantMessage({
          text,
          sessionId: targetSid,
          attachments: atts.map((a) => ({ kind: a.kind, path: a.path, name: a.name })),
          source: "studio",
        });
        if (targetSid !== "home") {
          await refreshTopicMessages(targetSid);
        }
        if (!res.ok) {
          if (res.error && res.error !== "已中止") {
            onNotify("error", res.error);
          }
          // Hold queued follow-ups automatically on error or abort so they never fire blindly
          setFollowUpQueue((q) => {
            if (q.length > 0) setQueueHeld(true);
            return q;
          });
          return false;
        }
        return true;
      } catch (err) {
        onNotify("error", `发送失败：${err instanceof Error ? err.message : String(err)}`);
        setFollowUpQueue((q) => {
          if (q.length > 0) setQueueHeld(true);
          return q;
        });
        return false;
      } finally {
        setSendingLocal(false);
        requestAnimationFrame(() => composerRef.current?.focus());
      }
    },
    [activeSessionId, onNotify, refreshTopicMessages],
  );

  // Auto-dispatch next queued follow-up once the active turn finishes cleanly
  useEffect(() => {
    if (isBusy || queueHeld || followUpQueue.length === 0) return;
    const [next, ...rest] = followUpQueue;
    setFollowUpQueue(rest);
    void dispatchPromptNow(next.text, next.attachments);
  }, [isBusy, queueHeld, followUpQueue, dispatchPromptNow]);

  const handleSend = useCallback(async () => {
    const text = composerText.trim();
    const atts = pendingAttachments;
    if (!text && atts.length === 0) return;
    setComposerText("");
    setPendingAttachments([]);

    if (isBusy) {
      // Queue follow-up cleanly while the active turn is still running
      setFollowUpQueue((prev) => [
        ...prev,
        {
          id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          text,
          attachments: atts,
        },
      ]);
      return;
    }

    await dispatchPromptNow(text, atts);
  }, [composerText, dispatchPromptNow, isBusy, pendingAttachments]);

  const handleSendAllQueued = useCallback(async () => {
    if (isBusy || followUpQueue.length === 0) return;
    const combinedText = followUpQueue
      .map((q) => q.text.trim())
      .filter(Boolean)
      .join("\n\n");
    const combinedAtts = followUpQueue.flatMap((q) => q.attachments).slice(0, 6);
    setFollowUpQueue([]);
    setQueueHeld(false);
    if (!combinedText && combinedAtts.length === 0) return;
    await dispatchPromptNow(combinedText, combinedAtts);
  }, [dispatchPromptNow, followUpQueue, isBusy]);

  const handleAbort = async () => {
    if (followUpQueue.length > 0) setQueueHeld(true);
    await window.studio?.abortAssistantTurn?.(activeSessionId);
  };

  const handleClearChat = async () => {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setConfirmClear(false);
    await window.studio?.clearAssistantHistory?.(activeSessionId);
    if (activeSessionId !== "home") {
      setTopicMessages([]);
    }
    onNotify("info", "已清空当前专题对话");
  };

  const handleCreateTopic = async () => {
    if (!window.studio?.createAssistantSession) return;
    const created = await window.studio.createAssistantSession();
    setActiveSessionId(created.id);
    setTopicMessages([]);
    setFollowUpQueue([]);
    setQueueHeld(false);
    setSessionMenuOpen(false);
    onNotify("success", `已新建专题：${created.title}`);
  };

  const handleForkFromMessage = async (msgId: string) => {
    if (!window.studio?.forkAssistantSession) return;
    const res = await window.studio.forkAssistantSession(activeSessionId, msgId);
    if (!res.ok || !res.session) {
      onNotify("warn", res.error || "分叉失败");
      return;
    }
    setActiveSessionId(res.session.id);
    setTopicMessages(res.messages || []);
    setFollowUpQueue([]);
    setQueueHeld(false);
    onNotify("success", `已从该回复分叉出新专题：${res.session.title}`);
  };

  const handleRewindMessage = async (msgId: string) => {
    if (isBusy || !window.studio?.rewindAssistantMessage) return;
    const res = await window.studio.rewindAssistantMessage(activeSessionId, msgId);
    if (!res.ok) {
      onNotify("warn", res.error || "回退失败");
      return;
    }
    if (activeSessionId !== "home") {
      setTopicMessages(res.messages || []);
    }
    if (res.rewoundText) {
      prefillComposer(res.rewoundText);
    }
    onNotify("info", "已回退到此条提问，修改后回车重发");
  };

  const handleRunLookAround = async () => {
    if (runningLookAround || !window.studio?.runLookAround) return;
    setRunningLookAround(true);
    try {
      const list = await window.studio.runLookAround();
      setLocalSuggestions(Array.isArray(list) ? list : []);
      if (!list || list.length === 0) {
        onNotify("info", "只读巡检完成：当前无待拍板任务或异常提醒");
      } else {
        setRightOpen(true);
        setRightView("todo");
      }
    } catch (err) {
      onNotify("error", `巡检失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setRunningLookAround(false);
    }
  };

  const handleCopyMessage = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsgId(id);
    } catch {
      onNotify("error", "复制失败");
    }
  };

  const openAttachmentContextMenu = useCallback(
    (e: React.MouseEvent, att: AssistantAttachment) => {
      e.preventDefault();
      e.stopPropagation();
      const menuWidth = 192;
      const menuHeight = att.kind === "image" ? 285 : 225;
      const left = Math.max(8, Math.min(e.clientX, window.innerWidth - menuWidth - 8));
      const top = Math.max(8, Math.min(e.clientY, window.innerHeight - menuHeight - 8));
      setAttContextMenu({ att, top, left });
    },
    [],
  );

  const handleOpenLocalAttachment = useCallback(
    async (filePath: string, reveal: boolean) => {
      if (!window.studio?.openLocalFile) {
        onNotify("warn", "浏览器预览模式无法打开本地文件");
        return;
      }
      try {
        const res = await window.studio.openLocalFile(filePath, reveal);
        if (!res?.ok) {
          onNotify("error", res?.error || (reveal ? "在访达中显示失败" : "打开文件失败"));
        }
      } catch (err) {
        onNotify(
          "error",
          `${reveal ? "定位文件" : "打开文件"}失败：${err instanceof Error ? err.message : String(err)}`,
        );
      }
    },
    [onNotify],
  );

  const handleCopyLocalImage = useCallback(
    async (att: AssistantAttachment) => {
      if (!window.studio?.copyImage) {
        onNotify("warn", "浏览器预览模式暂不支持复制图片");
        return;
      }
      try {
        const res = await window.studio.copyImage({
          filePath: att.path || undefined,
          dataUrl: att.dataUrl || undefined,
        });
        if (res.ok) {
          onNotify("success", "已复制图片到剪贴板");
        } else {
          onNotify("error", res.error || "复制图片失败");
        }
      } catch (err) {
        onNotify("error", `复制图片失败：${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [onNotify],
  );

  const handleCopyLocalFile = useCallback(
    async (filePath: string) => {
      if (!window.studio?.copyLocalFile) {
        onNotify("warn", "浏览器预览模式暂不支持复制文件");
        return;
      }
      try {
        const res = await window.studio.copyLocalFile(filePath);
        if (res.ok) {
          onNotify("success", "已复制文件，可直接 ⌘V 粘贴到访达或微信");
        } else {
          onNotify("error", res.error || "复制文件失败");
        }
      } catch (err) {
        onNotify("error", `复制文件失败：${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [onNotify],
  );

  const handleSaveLocalAttachment = useCallback(
    async (att: AssistantAttachment) => {
      if (!window.studio?.saveLocalFileAs) {
        onNotify("warn", "浏览器预览模式暂不支持另存为");
        return;
      }
      try {
        const res = await window.studio.saveLocalFileAs({
          filePath: att.path || undefined,
          dataUrl: att.dataUrl || undefined,
          defaultName: att.name || undefined,
        });
        if (res.ok && res.filePath) {
          onNotify("success", `已保存到 ${res.filePath}`);
        } else if (!res.canceled && res.error) {
          onNotify("error", res.error);
        }
      } catch (err) {
        onNotify("error", `另存为失败：${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [onNotify],
  );

  const handlePickFiles = async () => {
    if (!window.studio?.pickAssistantAttachments) return;
    const res = await window.studio.pickAssistantAttachments();
    if (res.ok && res.attachments?.length) {
      setPendingAttachments((prev) => [...prev, ...res.attachments!].slice(0, 6));
    }
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(e.clipboardData?.items || []);
    const imgItem = items.find((it) => it.type.startsWith("image/"));
    if (!imgItem || !window.studio?.saveAssistantClipboardImage) return;
    e.preventDefault();
    const blob = imgItem.getAsFile();
    if (!blob) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      if (!dataUrl) return;
      const saved = await window.studio.saveAssistantClipboardImage(
        dataUrl,
        blob.name || "screenshot.png",
      );
      if (saved.ok && saved.attachment) {
        setPendingAttachments((prev) => [...prev, saved.attachment!].slice(0, 6));
      } else if (saved.error) {
        onNotify("error", saved.error);
      }
    };
    reader.readAsDataURL(blob);
  };

  // Timer handlers
  const commitTimerMinutesDraft = () => {
    const parsed = Number.parseInt(timerMinDraft.trim(), 10);
    const next = Number.isFinite(parsed) ? Math.max(1, Math.min(240, parsed)) : timerMinutes;
    setTimerMinutes(next);
    setTimerMinDraft(String(next));
    setEditingTimerMin(false);
  };

  const handleLaunchCustomTimer = async () => {
    const mins = editingTimerMin
      ? Math.max(1, Math.min(240, Number.parseInt(timerMinDraft.trim(), 10) || timerMinutes))
      : timerMinutes;
    setEditingTimerMin(false);
    setTimerMinutes(mins);
    const label = timerLabel.trim() || `${mins} 分钟专注`;
    await onStartPetTimer(mins, label);
    setTimerLabel("");
    setTimerExpanded(false);
  };

  // Memo handlers
  const handleAddMemo = async () => {
    const title = memoTitle.trim();
    if (!title || savingMemo || !window.studio?.upsertMemo) return;
    setSavingMemo(true);
    try {
      await window.studio.upsertMemo({
        title,
        content: memoContent.trim(),
        emoji: memoEmoji || null,
        remindAt: memoRemindAt,
        repeat: memoRemindAt ? memoRepeat : "none",
        color: memoColor,
        source: "manual",
      });
      setMemoTitle("");
      setMemoContent("");
      setMemoEmoji("");
      setMemoColor("default");
      setMemoRemindAt(null);
      setMemoRepeat("none");
      setMemoShowNotes(false);
      setQuickAddActive(false);
    } catch (err) {
      onNotify("error", `添加便签失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSavingMemo(false);
    }
  };

  const openMemoEditor = (m: MemoNote) => {
    if (editingMemoId === m.id) {
      setEditingMemoId(null);
      return;
    }
    setEditingMemoId(m.id);
    setEditTitle(m.title);
    setEditContent(m.content || "");
    setEditEmoji(m.emoji || "");
    setEditColor(m.color || "default");
    setEditPinned(Boolean(m.pinned));
    setEditRemindAt(m.remindAt ?? null);
    setEditRepeat(m.repeat || "none");
  };

  const handleSaveMemoEdit = async (memoId: string) => {
    const title = editTitle.trim();
    if (!title || savingEdit || !window.studio?.upsertMemo) return;
    setSavingEdit(true);
    try {
      await window.studio.upsertMemo({
        id: memoId,
        title,
        content: editContent.trim(),
        emoji: editEmoji || null,
        color: editColor,
        pinned: editPinned,
        remindAt: editRemindAt,
        repeat: editRemindAt ? editRepeat : "none",
      });
      setEditingMemoId(null);
    } catch (err) {
      onNotify("error", `保存失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSavingEdit(false);
    }
  };

  const pendingMemos = useMemo(() => memos.filter((m) => !m.done), [memos]);
  const doneMemos = useMemo(() => memos.filter((m) => m.done), [memos]);

  const handleCompleteMemoWithShatter = useCallback(
    async (
      memo: MemoNote,
      colorHex: string | null,
      buttonEl: HTMLButtonElement | null
    ) => {
      if (shatteringMemos[memo.id]) return;
      const rowEl = buttonEl?.closest("[data-memo-row]") as HTMLElement | null;
      const reduced =
        typeof window !== "undefined" &&
        window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      setShatteringMemos((prev) => ({ ...prev, [memo.id]: "snap" }));
      spawnMemoShatterEffect(rowEl, buttonEl, {
        accentHex: colorHex,
        pinned: memo.pinned,
      });

      if (reduced) {
        setShatteringMemos((prev) => ({ ...prev, [memo.id]: "collapse" }));
        await new Promise((r) => setTimeout(r, 170));
      } else {
        await new Promise((r) => setTimeout(r, 85));
        setShatteringMemos((prev) => ({ ...prev, [memo.id]: "dissolve" }));
        await new Promise((r) => setTimeout(r, 165));
        setShatteringMemos((prev) => ({ ...prev, [memo.id]: "collapse" }));
        await new Promise((r) => setTimeout(r, 185));
      }

      const snapshot = { ...memo };
      try {
        await window.studio?.toggleMemoDone?.(memo.id, true);
        const isRepeat = Boolean(snapshot.repeat && snapshot.repeat !== "none" && snapshot.remindAt);
        showMemoUndo(
          `${isRepeat ? "已完成本次" : "已完成"}「${snapshot.title.slice(0, 14)}」`,
          async () => {
            if (isRepeat) {
              await window.studio?.upsertMemo?.({
                id: snapshot.id,
                title: snapshot.title,
                done: false,
                remindAt: snapshot.remindAt ?? null,
                repeat: snapshot.repeat ?? "none",
              });
            } else {
              await window.studio?.toggleMemoDone?.(snapshot.id, false);
            }
          }
        );
      } finally {
        setShatteringMemos((prev) => {
          if (!(memo.id in prev)) return prev;
          const next = { ...prev };
          delete next[memo.id];
          return next;
        });
      }
    },
    [shatteringMemos, showMemoUndo]
  );

  const handleDeleteMemoWithUndo = useCallback(
    async (memo: MemoNote) => {
      const snapshot = { ...memo };
      await window.studio?.deleteMemo?.(memo.id);
      showMemoUndo(`已删除「${snapshot.title.slice(0, 14)}」`, async () => {
        await window.studio?.upsertMemo?.({
          title: snapshot.title,
          content: snapshot.content || "",
          emoji: snapshot.emoji || "",
          pinned: Boolean(snapshot.pinned),
          color: snapshot.color || "default",
          remindAt: snapshot.remindAt ?? null,
          repeat: snapshot.repeat ?? "none",
          source: snapshot.source || "manual",
        });
      });
    },
    [showMemoUndo]
  );

  const handleDropMemo = useCallback(
    async (sourceId: string, targetId: string, position: "before" | "after") => {
      if (!sourceId || !targetId || sourceId === targetId) return;
      const ids = pendingMemos.map((m) => m.id);
      const fromIdx = ids.indexOf(sourceId);
      if (fromIdx < 0) return;
      ids.splice(fromIdx, 1);
      let toIdx = ids.indexOf(targetId);
      if (toIdx < 0) return;
      if (position === "after") toIdx += 1;
      ids.splice(toIdx, 0, sourceId);
      await window.studio?.reorderMemos?.(ids);
    },
    [pendingMemos],
  );
  const activeSchedules = useMemo(
    () => scheduledTasks.filter((t) => t.enabled && t.status === "active"),
    [scheduledTasks],
  );

  // Focus timer computations
  const focusPaused = Boolean(petFocusTimer?.active && petFocusTimer.paused);
  const focusRemainingMs = useMemo(() => {
    if (!petFocusTimer?.active) return 0;
    if (petFocusTimer.paused) {
      if (typeof petFocusTimer.remainingMs === "number" && Number.isFinite(petFocusTimer.remainingMs)) {
        return Math.max(0, petFocusTimer.remainingMs);
      }
      if (petFocusTimer.endAt) return Math.max(0, petFocusTimer.endAt - nowMs);
      return 0;
    }
    if (petFocusTimer.endAt) return Math.max(0, petFocusTimer.endAt - nowMs);
    if (typeof petFocusTimer.remainingMs === "number") return Math.max(0, petFocusTimer.remainingMs);
    return 0;
  }, [petFocusTimer, nowMs]);

  const focusActive = Boolean(petFocusTimer?.active && (focusPaused || focusRemainingMs > 0));
  const focusTotalMs = Math.max(
    focusRemainingMs,
    (petFocusTimer?.durationMinutes || 25) * 60_000,
    1,
  );
  const focusProgress = focusActive
    ? Math.max(0, Math.min(1, focusRemainingMs / focusTotalMs))
    : 0;
  const focusEndAt = petFocusTimer?.endAt || nowMs + focusRemainingMs;
  const focusLowTime = focusActive && !focusPaused && focusRemainingMs <= 60_000;
  const focusCriticalTime = focusActive && !focusPaused && focusRemainingMs <= 15_000;

  const ringRadius = 17;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringDashOffset = ringCircumference * (1 - focusProgress);
  const ringStrokeColor = focusPaused
    ? "var(--text-faint)"
    : focusCriticalTime
      ? "var(--rose)"
      : focusLowTime
        ? "var(--amber)"
        : "var(--accent)";

  const isBoardPinned = Boolean(petBoardState?.visible && petBoardState?.pinned);
  const showQuickAddUtility =
    quickAddActive ||
    Boolean(memoTitle.trim()) ||
    Boolean(memoContent.trim()) ||
    Boolean(memoEmoji) ||
    memoColor !== "default" ||
    memoRemindAt !== null ||
    memoShowNotes ||
    reminderPopover?.kind === "quick-add" ||
    emojiPopover?.kind === "quick-add" ||
    colorPopover?.kind === "quick-add";

  const quickColorHex = MEMO_COLORS.find((c) => c.id === memoColor)?.hex || null;

  return (
    <div className="flex-1 flex min-w-0 h-full bg-canvas overflow-hidden">
      {/* Main Personal Assistant Chat Column */}
      <div className="flex-1 flex flex-col min-w-0 h-full relative">
        {/* Minimal 52px Unified Header with Multi-Topic Session Switcher */}
        <header className="page-header px-5 border-b border-hairline flex items-center justify-between gap-3 titlebar-drag shrink-0">
          <div className="no-drag flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => onOpenPetPersona?.()}
              className="w-7 h-7 rounded-full bg-surface-2 border border-hairline hover:border-strong flex items-center justify-center overflow-hidden shrink-0 transition-colors"
              title={`${activePetIdentity.name} · 点击编辑灵宠人设与记忆`}
            >
              {petAvatarUrl ? (
                <img
                  src={petAvatarUrl}
                  alt={activePetIdentity.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-[14px] leading-none">{activePetIdentity.emoji}</span>
              )}
            </button>
            <div className="relative" ref={sessionMenuRef}>
              <button
                type="button"
                onClick={() => setSessionMenuOpen((v) => !v)}
                className="h-8 px-2 rounded-lg hover:bg-[var(--bg-hover)] inline-flex items-center gap-1.5 text-[14.5px] font-semibold text-primary max-w-[240px] transition-colors"
                title="切换或新建专题对话"
              >
                <span className="truncate">
                  {activeSessionMeta.isHome ? activePetIdentity.name : activeSessionMeta.title}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-muted shrink-0" />
              </button>

              {sessionMenuOpen && (
                <div
                  className="absolute left-0 top-full mt-1.5 w-[276px] rounded-2xl bg-surface border border-strong p-1.5 z-50 space-y-1 animate-fade-up"
                  style={{ boxShadow: "var(--shadow-modal)" }}
                >
                  <div className="px-2 py-1 flex items-center justify-between">
                    <span className="text-[11px] font-medium text-faint">助手专题会话</span>
                    <button
                      type="button"
                      onClick={() => void handleCreateTopic()}
                      className="h-6 px-2 rounded-md bg-[var(--accent-soft)] text-accent hover:brightness-105 text-[11.5px] font-medium inline-flex items-center gap-1 transition-all"
                    >
                      <Plus className="w-3 h-3" />
                      <span>新建专题</span>
                    </button>
                  </div>
                  <div className="max-h-[280px] overflow-y-auto space-y-0.5">
                    {(sessions.length > 0 ? sessions : [activeSessionMeta]).map((s) => {
                      const active = s.id === activeSessionId;
                      const isRenaming = renamingSessionId === s.id;
                      return (
                        <div
                          key={s.id}
                          className={`group flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl transition-colors ${
                            active
                              ? "bg-[var(--bg-active)] text-primary"
                              : "text-secondary hover:bg-[var(--bg-hover)] hover:text-primary"
                          }`}
                        >
                          {isRenaming ? (
                            <form
                              className="flex-1 flex items-center gap-1"
                              onSubmit={async (e) => {
                                e.preventDefault();
                                if (renameSessionDraft.trim()) {
                                  await window.studio?.renameAssistantSession?.(
                                    s.id,
                                    renameSessionDraft.trim(),
                                  );
                                }
                                setRenamingSessionId(null);
                              }}
                            >
                              <input
                                type="text"
                                autoFocus
                                value={renameSessionDraft}
                                onChange={(e) => setRenameSessionDraft(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Escape") setRenamingSessionId(null);
                                }}
                                className="studio-input flex-1 h-6 px-1.5 text-[12px]"
                              />
                              <button
                                type="submit"
                                className="w-6 h-6 rounded-md bg-accent text-[var(--accent-fg)] inline-flex items-center justify-center shrink-0"
                              >
                                <Check className="w-3 h-3" />
                              </button>
                            </form>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveSessionId(s.id);
                                  setFollowUpQueue([]);
                                  setQueueHeld(false);
                                  setSessionMenuOpen(false);
                                }}
                                className="flex-1 min-w-0 text-left"
                              >
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[12.5px] font-medium truncate">
                                    {s.title}
                                  </span>
                                  <span className="text-[10.5px] font-mono text-faint tabular-nums shrink-0">
                                    {s.messageCount}
                                  </span>
                                </div>
                                {s.lastPreview && (
                                  <div className="text-[11px] text-faint truncate mt-0.5">
                                    {s.lastPreview}
                                  </div>
                                )}
                              </button>
                              {!s.isHome && (
                                <div className="opacity-0 group-hover:opacity-100 flex items-center gap-0.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setRenamingSessionId(s.id);
                                      setRenameSessionDraft(s.title);
                                    }}
                                    className="w-6 h-6 rounded-md text-muted hover:text-primary hover:bg-surface-2 inline-flex items-center justify-center"
                                    title="重命名"
                                  >
                                    <Pencil className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await window.studio?.deleteAssistantSession?.(s.id);
                                      if (activeSessionId === s.id) setActiveSessionId("home");
                                    }}
                                    className="w-6 h-6 rounded-md text-muted hover:text-rose-tone hover:bg-surface-2 inline-flex items-center justify-center"
                                    title="删除专题"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {activeAssistantSubagents.length > 0 && (
              <button
                type="button"
                onClick={() => onOpenSubagentDrawer(ASSISTANT_THREAD_ID)}
                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-surface-2 border border-hairline text-secondary hover:text-primary text-[11.5px] font-medium shrink-0 transition-colors"
              >
                <Loader2 className="w-3 h-3 animate-spin text-accent" />
                <span>后台任务 {activeAssistantSubagents.length}</span>
              </button>
            )}
            {needsYouSubagents.length > 0 && (
              <button
                type="button"
                onClick={() => onOpenSubagentDrawer(needsYouSubagents[0].threadId)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--amber-soft)] border border-amber-500/35 text-amber-tone hover:brightness-105 text-[11.5px] font-medium shrink-0 transition-all"
                title="有后台任务正在等你拍板，点击打开后台任务监视器回复"
              >
                <HelpCircle className="w-3 h-3" />
                <span>等你拍板 {needsYouSubagents.length}</span>
              </button>
            )}
          </div>

          <div className="no-drag flex items-center gap-1 shrink-0">
            {onOpenPetPersona && (
              <button
                type="button"
                onClick={() => onOpenPetPersona()}
                className="studio-btn studio-btn-ghost h-8 px-2.5 text-[12px] text-muted hover:text-primary"
                title="配置灵宠名字、性格人设与专属长期记忆（与微信分身独立隔离）"
              >
                <Sparkles className="w-3.5 h-3.5 text-accent" />
                <span>人设与记忆</span>
              </button>
            )}
            <button
              type="button"
              disabled={runningLookAround}
              onClick={() => void handleRunLookAround()}
              className={`studio-btn h-8 px-2.5 text-[12px] ${
                localSuggestions.length > 0
                  ? "bg-[var(--accent-soft)] text-accent border border-[var(--accent-border)]"
                  : "studio-btn-ghost text-muted hover:text-primary"
              }`}
              title="只读巡检建议：查看待拍板、临期便签、失败任务与即将触发日程（绝不修改文件或发送微信）"
            >
              {runningLookAround ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Compass className="w-3.5 h-3.5" />
              )}
              <span>巡检</span>
              {localSuggestions.length > 0 && (
                <span className="font-mono text-[10.5px] tabular-nums">
                  {localSuggestions.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                void onOpenPetBoard({
                  tab: "memos",
                  pinned: !isBoardPinned,
                })
              }
              className={`studio-btn h-8 px-2.5 text-[12px] ${
                isBoardPinned
                  ? "bg-surface-2 text-primary border border-hairline"
                  : "studio-btn-ghost text-muted hover:text-primary"
              }`}
              title={isBoardPinned ? "取消桌面便签固定" : "在桌面打开并固定便签"}
            >
              <Pin className={`w-3.5 h-3.5 ${isBoardPinned ? "text-amber-tone" : ""}`} />
              <span>{isBoardPinned ? "已钉住" : "桌面便签"}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleClearChat()}
              disabled={displayedMessages.length === 0 || isBusy}
              className={`studio-btn h-8 px-2.5 text-[12px] ${
                confirmClear
                  ? "bg-[var(--rose-soft)] text-rose-tone font-medium"
                  : "studio-btn-ghost text-muted hover:text-primary"
              }`}
              title="清空当前对话"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{confirmClear ? "确认清空?" : "新对话"}</span>
            </button>

            <button
              type="button"
              onClick={() => setRightOpen((v) => !v)}
              className={`studio-btn studio-btn-ghost h-8 px-2 text-[12px] ${
                rightOpen ? "text-primary" : "text-muted hover:text-primary"
              }`}
              title={rightOpen ? "收起便签栏" : "展开便签栏"}
            >
              {rightOpen ? (
                <PanelRightClose className="w-4 h-4" />
              ) : (
                <PanelRightOpen className="w-4 h-4" />
              )}
              <span className="text-[11.5px] font-mono tabular-nums text-faint">
                {pendingMemos.length}
              </span>
            </button>
          </div>
        </header>

        {/* Message Timeline */}
        <div className="flex-1 overflow-y-auto px-6 py-6">
          {displayedMessages.length === 0 && !isBusy ? (
            <div className="max-w-[660px] mx-auto h-full flex flex-col items-center justify-center gap-5 pb-10">
              <div className="flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenPetPersona?.()}
                  className="w-12 h-12 rounded-2xl bg-surface-2 border border-hairline hover:border-strong flex items-center justify-center overflow-hidden transition-all"
                  title="点击设置灵宠人设与记忆"
                >
                  {petAvatarUrl ? (
                    <img
                      src={petAvatarUrl}
                      alt={activePetIdentity.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-[24px] leading-none">{activePetIdentity.emoji}</span>
                  )}
                </button>
                <h3 className="text-[20px] font-medium tracking-[-0.02em] text-primary text-center">
                  {activeSessionMeta.isHome
                    ? `${activePetIdentity.name}在线，今天想处理什么？`
                    : `专题 · ${activeSessionMeta.title}`}
                </h3>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {QUICK_STARTER_CHIPS.map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => prefillComposer(chip.prefill)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface border border-hairline hover:border-strong text-[12.5px] text-secondary hover:text-primary transition-colors"
                  >
                    {chip.icon}
                    <span>{chip.label}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="max-w-[740px] mx-auto space-y-6 pb-4">
              {displayedMessages.map((msg) => {
                const isUser = msg.role === "user";
                const isSystem = msg.role === "system";
                if (isSystem) {
                  return (
                    <div key={msg.id} className="flex justify-center">
                      <div className="px-3.5 py-1.5 rounded-full bg-surface-2/80 border border-hairline text-[12px] text-secondary max-w-[85%] whitespace-pre-wrap">
                        {msg.text}
                      </div>
                    </div>
                  );
                }

                if (isUser) {
                  return (
                    <div key={msg.id} className="group flex flex-col items-end gap-1">
                      {msg.source === "pet" && (
                        <span className="px-1 text-[11px] text-faint">来自桌宠</span>
                      )}
                      <div className="max-w-[78%] rounded-2xl px-4 py-2.5 bg-surface-2/85 border border-hairline/70 text-primary space-y-2">
                        {msg.text && (
                          <div className="text-[14px] leading-[1.6] whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                            {msg.text}
                          </div>
                        )}
                        {msg.attachments && msg.attachments.length > 0 && (
                          <div className="flex flex-wrap gap-2 pt-0.5">
                            {msg.attachments.map((att, idx) =>
                              att.kind === "image" && att.dataUrl ? (
                                <div
                                  key={`${att.path}-${idx}`}
                                  onContextMenu={(e) => openAttachmentContextMenu(e, att)}
                                  className="relative inline-block group/img"
                                >
                                  <img
                                    src={att.dataUrl}
                                    alt={att.name}
                                    onClick={() =>
                                      setLightboxMedia({
                                        url: att.dataUrl!,
                                        filePath: att.path || null,
                                        name: att.name,
                                      })
                                    }
                                    className="max-w-[240px] max-h-[220px] rounded-xl object-contain bg-black/5 cursor-zoom-in border border-hairline"
                                  />
                                  <div className="absolute top-1.5 right-1.5 flex items-center gap-0.5 p-0.5 rounded-lg bg-black/65 backdrop-blur-md border border-white/15 text-white opacity-0 group-hover/img:opacity-100 transition-opacity">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        void handleCopyLocalImage(att);
                                      }}
                                      className="w-6 h-6 rounded-md hover:bg-white/20 flex items-center justify-center transition-colors"
                                      title="复制图片"
                                      aria-label="复制图片"
                                    >
                                      <Copy className="w-3.5 h-3.5" />
                                    </button>
                                    {att.path && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          void handleOpenLocalAttachment(att.path, true);
                                        }}
                                        className="w-6 h-6 rounded-md hover:bg-white/20 flex items-center justify-center transition-colors"
                                        title="在访达中显示"
                                        aria-label="在访达中显示"
                                      >
                                        <FolderOpen className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        void handleSaveLocalAttachment(att);
                                      }}
                                      className="w-6 h-6 rounded-md hover:bg-white/20 flex items-center justify-center transition-colors"
                                      title="另存为"
                                      aria-label="另存为"
                                    >
                                      <Download className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div
                                  key={`${att.path}-${idx}`}
                                  onContextMenu={(e) => openAttachmentContextMenu(e, att)}
                                  className="inline-flex items-center gap-2 px-2.5 py-1 rounded-xl bg-surface border border-hairline text-[12px]"
                                >
                                  <FileText className="w-3.5 h-3.5 text-muted shrink-0" />
                                  <span className="truncate max-w-[180px] text-primary" title={att.path || att.name}>
                                    {att.name}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => void handleOpenLocalAttachment(att.path, false)}
                                    className="text-secondary hover:text-primary hover:underline"
                                  >
                                    打开
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleCopyLocalFile(att.path)}
                                    className="text-muted hover:text-primary"
                                    title="复制文件（可直接 ⌘V 粘贴）"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleOpenLocalAttachment(att.path, true)}
                                    className="text-muted hover:text-primary"
                                    title="在访达中显示"
                                  >
                                    <FolderOpen className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleSaveLocalAttachment(att)}
                                    className="text-muted hover:text-primary"
                                    title="另存为"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ),
                            )}
                          </div>
                        )}
                      </div>
                      <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center gap-2 px-1 text-[11px] text-faint">
                        <span className="tabular-nums">{formatClock(msg.ts)}</span>
                        {!isBusy && (
                          <button
                            type="button"
                            onClick={() => void handleRewindMessage(msg.id)}
                            className="inline-flex items-center gap-1 hover:text-primary transition-colors"
                            title="回退到此处重新编辑发送"
                          >
                            <Undo2 className="w-3 h-3" />
                            <span>回退</span>
                          </button>
                        )}
                        {msg.text && (
                          <button
                            type="button"
                            onClick={() => void handleCopyMessage(msg.id, msg.text)}
                            className="inline-flex items-center gap-1 hover:text-primary transition-colors"
                            title="复制"
                          >
                            {copiedMsgId === msg.id ? (
                              <Check className="w-3 h-3 text-emerald-tone" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                }

                const shortModel = formatShortModel(msg.harness, msg.model);
                return (
                  <div key={msg.id} className="group flex flex-col items-start gap-2">
                    {(msg.source === "schedule" || msg.source === "subagent") && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface-2 border border-hairline text-[11px] text-muted">
                        {msg.source === "schedule" ? (
                          <>
                            <Bell className="w-3 h-3" />
                            <span>定时提醒</span>
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-3 h-3" />
                            <span>后台回传</span>
                          </>
                        )}
                      </span>
                    )}

                    <div className="w-full min-w-0 space-y-2.5">
                      {msg.thinkingTrace && (
                        <AssistantTraceSummary trace={msg.thinkingTrace} />
                      )}
                      <AssistantMarkdown
                        text={msg.text}
                        onCopyCode={async (code) => {
                          try {
                            await navigator.clipboard.writeText(code);
                            onNotify("success", "已复制代码");
                          } catch {
                            onNotify("error", "复制失败");
                          }
                        }}
                      />

                      {msg.attachments && msg.attachments.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-0.5">
                          {msg.attachments.map((att, idx) =>
                            att.kind === "image" && att.dataUrl ? (
                              <div
                                key={`${att.path}-${idx}`}
                                onContextMenu={(e) => openAttachmentContextMenu(e, att)}
                                className="relative inline-block group/img"
                              >
                                <img
                                  src={att.dataUrl}
                                  alt={att.name}
                                  onClick={() =>
                                    setLightboxMedia({
                                      url: att.dataUrl!,
                                      filePath: att.path || null,
                                      name: att.name,
                                    })
                                  }
                                  className="max-w-[280px] max-h-[240px] rounded-xl object-contain bg-black/5 cursor-zoom-in border border-hairline"
                                />
                                <div className="absolute top-1.5 right-1.5 flex items-center gap-0.5 p-0.5 rounded-lg bg-black/65 backdrop-blur-md border border-white/15 text-white opacity-0 group-hover/img:opacity-100 transition-opacity">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void handleCopyLocalImage(att);
                                    }}
                                    className="w-6 h-6 rounded-md hover:bg-white/20 flex items-center justify-center transition-colors"
                                    title="复制图片"
                                    aria-label="复制图片"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                  </button>
                                  {att.path && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        void handleOpenLocalAttachment(att.path, true);
                                      }}
                                      className="w-6 h-6 rounded-md hover:bg-white/20 flex items-center justify-center transition-colors"
                                      title="在访达中显示"
                                      aria-label="在访达中显示"
                                    >
                                      <FolderOpen className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void handleSaveLocalAttachment(att);
                                    }}
                                    className="w-6 h-6 rounded-md hover:bg-white/20 flex items-center justify-center transition-colors"
                                    title="另存为"
                                    aria-label="另存为"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div
                                key={`${att.path}-${idx}`}
                                onContextMenu={(e) => openAttachmentContextMenu(e, att)}
                                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-surface-2 border border-hairline text-[12px]"
                              >
                                <FileText className="w-3.5 h-3.5 text-muted shrink-0" />
                                <span className="truncate max-w-[220px] text-primary" title={att.path || att.name}>
                                  {att.name}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void handleOpenLocalAttachment(att.path, false)}
                                  className="text-secondary hover:text-primary hover:underline"
                                >
                                  打开
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleCopyLocalFile(att.path)}
                                  className="text-muted hover:text-primary"
                                  title="复制文件（可直接 ⌘V 粘贴）"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleOpenLocalAttachment(att.path, true)}
                                  className="text-muted hover:text-primary"
                                  title="在访达中显示"
                                >
                                  <FolderOpen className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleSaveLocalAttachment(att)}
                                  className="text-muted hover:text-primary"
                                  title="另存为"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ),
                          )}
                        </div>
                      )}

                      {msg.actions && msg.actions.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {msg.actions.map((act, idx) => (
                            <span
                              key={idx}
                              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-surface-2 text-secondary border border-hairline text-[11.5px]"
                            >
                              {act.kind === "memo" && <StickyNote className="w-3 h-3 text-muted shrink-0" />}
                              {act.kind === "timer" && <Timer className="w-3 h-3 text-muted shrink-0" />}
                              {act.kind === "schedule" && <Bell className="w-3 h-3 text-muted shrink-0" />}
                              {act.kind === "subagent" && <Sparkles className="w-3 h-3 text-muted shrink-0" />}
                              {act.kind === "memory" && <BookOpenText className="w-3 h-3 text-muted shrink-0" />}
                              <span>{act.label}</span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center gap-2.5 text-[11px] text-faint">
                      <span className="tabular-nums">{formatClock(msg.ts)}</span>
                      {shortModel && <span className="font-mono">{shortModel}</span>}
                      <button
                        type="button"
                        onClick={() => void handleForkFromMessage(msg.id)}
                        className="inline-flex items-center gap-1 hover:text-primary transition-colors"
                        title="保留截至此回复的全部上下文，分叉出新专题"
                      >
                        <GitFork className="w-3 h-3" />
                        <span>分叉</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyMessage(msg.id, msg.text)}
                        className="inline-flex items-center gap-1 hover:text-primary transition-colors"
                        title="复制消息"
                      >
                        {copiedMsgId === msg.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-tone" />
                            <span className="text-emerald-tone">已复制</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>复制</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}

              {isBusy && (
                <AssistantLiveProgressView progress={liveProgress} />
              )}
              <div ref={timelineEndRef} />
            </div>
          )}
        </div>

        {/* Calm Floating Composer with Running-Turn Follow-up Queue */}
        <div className="px-6 pb-5 pt-2 bg-canvas shrink-0 relative">
          <div className="max-w-[740px] mx-auto space-y-2">
            {followUpQueue.length > 0 && (
              <div className="rounded-xl bg-surface border border-hairline px-3 py-2 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11.5px]">
                  <span className="inline-flex items-center gap-1.5 font-medium text-secondary">
                    <span>
                      {queueHeld
                        ? `队列已暂停（上轮中断/出错 · ${followUpQueue.length} 条待发）`
                        : `待发追问队列 (${followUpQueue.length}) · 当前回合结束后自动发送`}
                    </span>
                  </span>
                  <div className="flex items-center gap-1.5">
                    {queueHeld && !isBusy && (
                      <button
                        type="button"
                        onClick={() => setQueueHeld(false)}
                        className="px-2 py-0.5 rounded-md bg-[var(--accent-soft)] text-accent font-medium hover:brightness-105"
                      >
                        继续发送
                      </button>
                    )}
                    {followUpQueue.length >= 1 && !isBusy && (
                      <button
                        type="button"
                        onClick={() => void handleSendAllQueued()}
                        className="px-2 py-0.5 rounded-md bg-surface-2 hover:bg-surface-3 text-primary"
                      >
                        合并发送
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setFollowUpQueue([]);
                        setQueueHeld(false);
                      }}
                      className="text-muted hover:text-rose-tone"
                    >
                      清空
                    </button>
                  </div>
                </div>
                <div className="space-y-1">
                  {followUpQueue.map((item, idx) => (
                    <div
                      key={item.id}
                      className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-surface-2/70 text-[12px]"
                    >
                      <span className="text-[10.5px] font-mono text-faint shrink-0">
                        #{idx + 1}
                      </span>
                      {editingQueueId === item.id ? (
                        <input
                          type="text"
                          autoFocus
                          value={editingQueueDraft}
                          onChange={(e) => setEditingQueueDraft(e.target.value)}
                          onBlur={() => {
                            if (editingQueueDraft.trim()) {
                              setFollowUpQueue((prev) =>
                                prev.map((q) =>
                                  q.id === item.id ? { ...q, text: editingQueueDraft.trim() } : q,
                                ),
                              );
                            }
                            setEditingQueueId(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              if (editingQueueDraft.trim()) {
                                setFollowUpQueue((prev) =>
                                  prev.map((q) =>
                                    q.id === item.id
                                      ? { ...q, text: editingQueueDraft.trim() }
                                      : q,
                                  ),
                                );
                              }
                              setEditingQueueId(null);
                            } else if (e.key === "Escape") {
                              setEditingQueueId(null);
                            }
                          }}
                          className="studio-input flex-1 h-6 px-1.5 text-[12px]"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingQueueId(item.id);
                            setEditingQueueDraft(item.text);
                          }}
                          className="flex-1 text-left text-primary truncate hover:underline"
                          title="点击编辑"
                        >
                          {item.text || "[附件]"}
                        </button>
                      )}
                      <div className="flex items-center gap-0.5 shrink-0">
                        {idx > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setFollowUpQueue((prev) => {
                                const next = [...prev];
                                [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                                return next;
                              })
                            }
                            className="w-5 h-5 rounded hover:bg-surface text-muted hover:text-primary inline-flex items-center justify-center"
                            title="上移"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                        )}
                        {idx < followUpQueue.length - 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setFollowUpQueue((prev) => {
                                const next = [...prev];
                                [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
                                return next;
                              })
                            }
                            className="w-5 h-5 rounded hover:bg-surface text-muted hover:text-primary inline-flex items-center justify-center"
                            title="下移"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setFollowUpQueue((prev) => prev.filter((q) => q.id !== item.id))
                          }
                          className="w-5 h-5 rounded hover:bg-surface text-muted hover:text-rose-tone inline-flex items-center justify-center"
                          title="移除"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {pendingAttachments.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {pendingAttachments.map((att, idx) => (
                  <div
                    key={`${att.path}-${idx}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-2 border border-hairline text-[12px]"
                  >
                    {att.kind === "image" ? (
                      <ImageIcon className="w-3.5 h-3.5 text-muted" />
                    ) : (
                      <FileText className="w-3.5 h-3.5 text-muted" />
                    )}
                    <span className="max-w-[160px] truncate text-primary">{att.name}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setPendingAttachments((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-muted hover:text-rose-tone"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="rounded-2xl bg-surface border border-hairline focus-within:border-strong transition-colors px-3.5 pt-3 pb-2.5 shadow-xs">
              <textarea
                ref={composerRef}
                rows={1}
                value={composerText}
                onChange={(e) => setComposerText(e.target.value)}
                onPaste={handlePaste}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder={
                  isBusy
                    ? "正在生成中…可继续输入并回车加入追问队列"
                    : "问问全权助手，⌘V 可贴图…"
                }
                className="w-full bg-transparent text-[13.5px] text-primary placeholder:text-faint outline-none resize-none leading-relaxed min-h-[40px] max-h-[160px]"
              />

              <div className="flex items-center justify-between gap-2 pt-1.5">
                <div className="flex items-center gap-1 relative min-w-0">
                  <button
                    type="button"
                    onClick={() => void handlePickFiles()}
                    className="w-8 h-8 rounded-full inline-flex items-center justify-center text-muted hover:text-primary hover:bg-[var(--bg-hover)] transition-colors shrink-0"
                    title="添加附件"
                  >
                    <Paperclip className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={openModelPopover}
                    className={`h-7 px-2.5 rounded-full inline-flex items-center gap-1.5 text-[11.5px] max-w-[240px] transition-colors ${
                      assistantOv
                        ? "bg-surface-2 text-primary border border-hairline"
                        : "text-muted hover:text-primary hover:bg-[var(--bg-hover)]"
                    }`}
                    title="选择模型"
                  >
                    <Cpu className="w-3 h-3 opacity-70 shrink-0" />
                    <span className="truncate font-mono">{effectiveModelLabel || "默认"}</span>
                    <ChevronDown className="w-3 h-3 opacity-55 shrink-0" />
                  </button>

                  {modelPopoverOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-40"
                        onClick={() => setModelPopoverOpen(false)}
                      />
                      <div
                        className="absolute bottom-full left-0 mb-2 z-50 w-[308px] rounded-2xl bg-surface border border-strong p-3.5 space-y-3 animate-fade-up"
                        style={{ boxShadow: "var(--shadow-modal)" }}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[13px] font-semibold text-primary">模型</span>
                          <button
                            type="button"
                            onClick={() => setModelPopoverOpen(false)}
                            className="studio-btn studio-btn-ghost w-7 h-7 p-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="studio-segment w-full grid grid-cols-2">
                          <button
                            type="button"
                            data-active={ovMode === "inherit"}
                            onClick={() => setOvMode("inherit")}
                            className="studio-segment-item !py-1 !text-[12px]"
                          >
                            默认
                          </button>
                          <button
                            type="button"
                            data-active={ovMode === "custom"}
                            onClick={() => setOvMode("custom")}
                            className="studio-segment-item !py-1 !text-[12px]"
                          >
                            自定义
                          </button>
                        </div>

                        {ovMode === "custom" && (
                          <div className="space-y-2.5">
                            <div className="grid grid-cols-3 gap-1.5">
                              {(["codex", "claude", "agy"] as const).map((h) => (
                                <button
                                  key={h}
                                  type="button"
                                  onClick={() => {
                                    if (h !== ovHarness) {
                                      setOvHarness(h);
                                      setOvProviderId("");
                                      setOvModel("");
                                      setOvEffort("");
                                    }
                                  }}
                                  className={`py-1.5 rounded-lg border text-[12px] font-medium transition-colors ${
                                    ovHarness === h
                                      ? "bg-[var(--accent-soft)] border-[var(--accent-border)] text-accent"
                                      : "bg-surface-2 border-hairline text-muted hover:text-primary"
                                  }`}
                                >
                                  {HARNESS_LABELS[h].short}
                                </button>
                              ))}
                            </div>

                            <select
                              value={ovProviderId}
                              onChange={(e) => setOvProviderId(e.target.value)}
                              className="studio-input w-full h-8 px-2.5 text-[12.5px]"
                            >
                              <option value="">默认 Provider</option>
                              {ovHarnessProviders.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name}
                                  {p.model ? ` (${p.model})` : ""}
                                </option>
                              ))}
                            </select>

                            <ModelCombobox
                              value={ovModel}
                              onChange={setOvModel}
                              options={ovCandidateModels}
                              placeholder={
                                ovSelectedProvider?.model
                                  ? `默认：${ovSelectedProvider.model}`
                                  : "留空使用默认模型"
                              }
                            />

                            <select
                              value={ovEffort}
                              onChange={(e) =>
                                setOvEffort(
                                  e.target.value as "" | "low" | "medium" | "high" | "xhigh",
                                )
                              }
                              className="studio-input w-full h-8 px-2.5 text-[12.5px]"
                            >
                              <option value="">默认推理强度</option>
                              <option value="low">low</option>
                              <option value="medium">medium</option>
                              <option value="high">high</option>
                              <option value="xhigh">xhigh</option>
                            </select>
                          </div>
                        )}

                        <div className="flex items-center justify-between pt-1.5 border-t border-hairline">
                          {assistantOv ? (
                            <button
                              type="button"
                              onClick={() => void handleSaveModelOverride(true)}
                              className="studio-btn studio-btn-ghost h-7 px-2 text-[12px] text-muted"
                            >
                              恢复默认
                            </button>
                          ) : (
                            <span />
                          )}
                          <button
                            type="button"
                            disabled={savingOv}
                            onClick={() => void handleSaveModelOverride(false)}
                            className="studio-btn studio-btn-primary h-7 px-3 text-[12px]"
                          >
                            保存
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {isBusy && (composerText.trim() || pendingAttachments.length > 0) && (
                    <button
                      type="button"
                      onClick={() => void handleSend()}
                      className="h-8 px-2.5 rounded-full bg-surface-2 hover:bg-surface-3 border border-hairline text-[11.5px] font-medium text-primary inline-flex items-center gap-1 transition-colors"
                      title="加入待发追问队列"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>排队</span>
                    </button>
                  )}
                  {isBusy ? (
                    <button
                      type="button"
                      onClick={() => void handleAbort()}
                      className="w-8 h-8 rounded-full bg-[var(--rose-soft)] text-rose-tone hover:opacity-90 inline-flex items-center justify-center transition-opacity"
                      title="停止"
                    >
                      <Square className="w-3 h-3 fill-current" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleSend()}
                      disabled={!composerText.trim() && pendingAttachments.length === 0}
                      className="w-8 h-8 rounded-full bg-accent text-[var(--accent-fg)] disabled:opacity-35 disabled:cursor-not-allowed hover:brightness-110 inline-flex items-center justify-center transition-all"
                      title="发送"
                    >
                      <ArrowUp className="w-4 h-4 stroke-[2.25]" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Unified 52px Right Sidebar: Apple-Style Timer + YYNote Memos & Reminders */}
      {rightOpen && (
        <aside className="w-[324px] shrink-0 h-full border-l border-hairline bg-sidebar/55 flex flex-col overflow-hidden">
          {/* 52px Aligned Header */}
          <div className="page-header px-3.5 border-b border-hairline flex items-center justify-between gap-2 titlebar-drag shrink-0">
            <div className="no-drag studio-segment flex-1 grid grid-cols-2">
              <button
                type="button"
                data-active={rightView === "todo"}
                onClick={() => setRightView("todo")}
                className="studio-segment-item !py-1 !px-2 !text-[12px]"
              >
                便签 ({pendingMemos.length})
              </button>
              <button
                type="button"
                data-active={rightView === "schedule"}
                onClick={() => setRightView("schedule")}
                className="studio-segment-item !py-1 !px-2 !text-[12px]"
              >
                定时 ({activeSchedules.length})
              </button>
            </div>
            <button
              type="button"
              aria-pressed={rightView === "archive"}
              onClick={() =>
                setRightView((v) => (v === "archive" ? "todo" : "archive"))
              }
              className={`no-drag h-7 px-2 rounded-lg text-[11.5px] inline-flex items-center gap-1 transition-colors shrink-0 ${
                rightView === "archive"
                  ? "bg-[var(--bg-active)] text-primary font-medium"
                  : "text-muted hover:text-primary hover:bg-[var(--bg-hover)]"
              }`}
              title="查看已归档便签"
            >
              <span>归档</span>
              {doneMemos.length > 0 && (
                <span className="font-mono text-[10.5px] tabular-nums opacity-70">
                  {doneMemos.length}
                </span>
              )}
            </button>
          </div>

          {/* Apple Watch / macOS Clock Minimal Focus Timer */}
          {focusActive ? (
            <div className="px-4 py-3 border-b border-hairline bg-surface/75 shrink-0">
              <div className="flex items-center gap-2.5">
                {/* 40px SVG Progress Ring */}
                <div className="relative w-10 h-10 shrink-0 flex items-center justify-center">
                  <svg className="w-10 h-10 -rotate-90" viewBox="0 0 40 40" aria-hidden="true">
                    <circle
                      cx="20"
                      cy="20"
                      r={ringRadius}
                      fill="none"
                      stroke="var(--border-strong)"
                      strokeWidth="2.5"
                      opacity="0.4"
                    />
                    <circle
                      cx="20"
                      cy="20"
                      r={ringRadius}
                      fill="none"
                      stroke={ringStrokeColor}
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringDashOffset}
                      className="transition-[stroke-dashoffset,stroke] duration-500 ease-linear"
                    />
                  </svg>
                  {focusPaused && (
                    <Pause className="w-3 h-3 text-muted absolute" />
                  )}
                </div>

                {/* Readout & Meta */}
                <div className="min-w-0 flex-1">
                  <div
                    className={`text-[21px] font-light leading-none tracking-[-0.02em] tabular-nums ${
                      focusPaused
                        ? "text-muted"
                        : focusCriticalTime
                          ? "text-rose-tone"
                          : focusLowTime
                            ? "text-amber-tone"
                            : "text-primary"
                    }`}
                  >
                    {formatTimerReadout(focusRemainingMs)}
                  </div>
                  <div className="mt-1 text-[11px] text-secondary truncate">
                    {petFocusTimer?.label || "专注"}
                  </div>
                  <div className="text-[10.5px] text-faint tabular-nums whitespace-nowrap">
                    {focusPaused ? "已暂停" : `预计 ${formatHhMm(focusEndAt)} 结束`}
                  </div>
                </div>

                {/* Compact Controls */}
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void window.studio?.pauseDesktopPetTimer?.()}
                    className="h-7 px-2 rounded-lg bg-surface-2 hover:bg-surface-3 border border-hairline text-[11px] text-secondary hover:text-primary inline-flex items-center gap-1 transition-colors"
                    title={focusPaused ? "继续倒计时" : "暂停倒计时"}
                  >
                    {focusPaused ? <Play className="w-2.5 h-2.5 fill-current" /> : <Pause className="w-2.5 h-2.5" />}
                    <span>{focusPaused ? "继续" : "暂停"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void window.studio?.extendDesktopPetTimer?.(5)}
                    className="h-7 px-1.5 rounded-lg bg-surface-2 hover:bg-surface-3 border border-hairline text-[11px] font-mono tabular-nums text-secondary hover:text-primary transition-colors"
                    title="延长 5 分钟"
                  >
                    +5m
                  </button>
                  <button
                    type="button"
                    onClick={() => void onStartPetTimer(0)}
                    className="h-7 px-1.5 rounded-lg hover:bg-[var(--rose-soft)] text-[11px] text-muted hover:text-rose-tone transition-colors"
                    title="结束倒计时"
                  >
                    结束
                  </button>
                </div>
              </div>
            </div>
          ) : timerExpanded ? (
            <div className="px-3.5 py-3 border-b border-hairline bg-surface/55 space-y-3 shrink-0">
              {/* Tier 1: Large Readout + Steppers + Presets */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-muted">
                    <Timer className="w-3.5 h-3.5" />
                    <span>自定义专注</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTimerMin(false);
                      setTimerExpanded(false);
                    }}
                    className="w-6 h-6 rounded-md text-muted hover:text-primary hover:bg-[var(--bg-hover)] inline-flex items-center justify-center transition-colors"
                    title="收起"
                  >
                    <ChevronUp className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center justify-center gap-4">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTimerMin(false);
                      setTimerMinutes((m) => Math.max(1, m - 5));
                    }}
                    className="w-8 h-8 rounded-full bg-surface-2 hover:bg-surface-3 border border-hairline text-[11.5px] font-mono tabular-nums text-secondary hover:text-primary transition-colors"
                    title="减少 5 分钟"
                  >
                    -5
                  </button>

                  {editingTimerMin ? (
                    <div className="inline-flex items-baseline gap-1">
                      <input
                        ref={timerMinInputRef}
                        type="text"
                        inputMode="numeric"
                        value={timerMinDraft}
                        onChange={(e) => setTimerMinDraft(e.target.value.replace(/[^\d]/g, "").slice(0, 3))}
                        onBlur={commitTimerMinutesDraft}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            commitTimerMinutesDraft();
                          } else if (e.key === "Escape") {
                            e.preventDefault();
                            setTimerMinDraft(String(timerMinutes));
                            setEditingTimerMin(false);
                          }
                        }}
                        className="w-[68px] h-9 text-center text-[24px] font-light tabular-nums bg-surface-2 border border-accent rounded-lg text-primary outline-none"
                      />
                      <span className="text-[11.5px] text-muted">分</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setTimerMinDraft(String(timerMinutes));
                        setEditingTimerMin(true);
                        requestAnimationFrame(() => {
                          timerMinInputRef.current?.focus();
                          timerMinInputRef.current?.select();
                        });
                      }}
                      className="px-2 py-0.5 rounded-lg hover:bg-[var(--bg-hover)] text-[26px] font-light tracking-[-0.02em] tabular-nums text-primary transition-colors"
                      title="点击输入任意分钟数 (1-240)"
                    >
                      {formatMinutesReadout(timerMinutes)}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setEditingTimerMin(false);
                      setTimerMinutes((m) => Math.min(240, m === 1 ? 5 : m + 5));
                    }}
                    className="w-8 h-8 rounded-full bg-surface-2 hover:bg-surface-3 border border-hairline text-[11.5px] font-mono tabular-nums text-secondary hover:text-primary transition-colors"
                    title="增加 5 分钟"
                  >
                    +5
                  </button>
                </div>

                <div className="grid grid-cols-5 gap-1">
                  {TIMER_CUSTOM_PRESETS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        setEditingTimerMin(false);
                        setTimerMinutes(m);
                      }}
                      className={`py-1 rounded-lg border text-[11.5px] font-mono tabular-nums transition-colors ${
                        timerMinutes === m
                          ? "bg-surface border-strong text-primary font-medium shadow-xs"
                          : "bg-transparent border-hairline text-muted hover:text-primary hover:bg-[var(--bg-hover)]"
                      }`}
                    >
                      {m}m
                    </button>
                  ))}
                </div>
              </div>

              {/* Tier 2: Full-width Title Input + Start */}
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={timerLabel}
                  onChange={(e) => setTimerLabel(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      void handleLaunchCustomTimer();
                    }
                  }}
                  placeholder="专注主题（可选）"
                  className="studio-input flex-1 min-w-0 h-8 px-2.5 text-[12px]"
                />
                <button
                  type="button"
                  onClick={() => void handleLaunchCustomTimer()}
                  className="studio-btn studio-btn-primary h-8 px-3.5 text-[12px] shrink-0"
                >
                  开始
                </button>
              </div>
            </div>
          ) : (
            <div className="px-3.5 py-2 border-b border-hairline flex items-center justify-between gap-2 shrink-0 min-h-[40px]">
              <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-secondary">
                <Timer className="w-3.5 h-3.5 text-muted" />
                <span>专注</span>
              </span>
              <div className="flex items-center gap-1">
                {TIMER_IDLE_QUICK.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => void onStartPetTimer(m, `${m} 分钟专注`)}
                    className="h-6 px-2 rounded-md bg-surface border border-hairline hover:border-strong text-[11.5px] font-mono tabular-nums text-secondary hover:text-primary transition-colors"
                  >
                    {m}m
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setTimerExpanded(true)}
                  className="h-6 px-2 rounded-md text-[11.5px] text-muted hover:text-primary hover:bg-[var(--bg-hover)] transition-colors"
                >
                  自定义
                </button>
              </div>
            </div>
          )}

          {/* YYNote Quick-Add (shown on todo tab) */}
          {rightView === "todo" && (
            <div
              className="px-3.5 py-2.5 border-b border-hairline space-y-2 shrink-0"
              onBlur={(e) => {
                if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                setQuickAddActive(false);
              }}
            >
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={memoTitle}
                  onFocus={() => setQuickAddActive(true)}
                  onChange={(e) => setMemoTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      void handleAddMemo();
                    } else if (
                      e.key === "Escape" &&
                      !memoTitle.trim() &&
                      !memoContent.trim()
                    ) {
                      setQuickAddActive(false);
                      (e.target as HTMLInputElement).blur();
                    }
                  }}
                  placeholder="添加便签…"
                  className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-surface border border-hairline focus:border-strong text-[12.5px] text-primary placeholder:text-faint outline-none transition-colors"
                />
                <button
                  type="button"
                  disabled={!memoTitle.trim() || savingMemo}
                  onClick={() => void handleAddMemo()}
                  className="w-8 h-8 rounded-lg inline-flex items-center justify-center bg-surface border border-hairline hover:border-strong text-secondary hover:text-primary disabled:opacity-35 disabled:cursor-not-allowed transition-colors shrink-0"
                  title="添加便签"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              {showQuickAddUtility && (
                <div className="space-y-2">
                  {memoShowNotes && (
                    <textarea
                      rows={2}
                      value={memoContent}
                      onChange={(e) => setMemoContent(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                          e.preventDefault();
                          void handleAddMemo();
                        }
                      }}
                      placeholder="补充备注…"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-surface border border-hairline focus:border-strong text-[12px] text-primary placeholder:text-faint outline-none resize-none leading-relaxed"
                    />
                  )}

                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1 min-w-0">
                      <button
                        type="button"
                        onClick={(e) =>
                          setReminderPopover({
                            kind: "quick-add",
                            anchorRect: e.currentTarget.getBoundingClientRect(),
                          })
                        }
                        className={`h-6 px-2 rounded-md border text-[11px] inline-flex items-center gap-1 transition-colors max-w-[148px] ${
                          memoRemindAt
                            ? "bg-[var(--amber-soft)] border-amber-500/30 text-amber-tone font-medium"
                            : "bg-surface border-hairline text-muted hover:text-primary"
                        }`}
                      >
                        <Bell className="w-3 h-3 shrink-0" />
                        <span className="truncate tabular-nums">
                          {memoRemindAt ? formatRelativeDue(memoRemindAt, nowMs) : "提醒"}
                        </span>
                        {memoRemindAt && memoRepeat !== "none" && (
                          <Repeat className="w-2.5 h-2.5 shrink-0 opacity-80" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={(e) =>
                          setEmojiPopover({
                            kind: "quick-add",
                            anchorRect: e.currentTarget.getBoundingClientRect(),
                          })
                        }
                        className="h-6 w-6 rounded-md bg-surface border border-hairline hover:border-strong inline-flex items-center justify-center text-muted hover:text-primary transition-colors shrink-0"
                        title="选择图标"
                      >
                        {memoEmoji ? (
                          <span className="text-[12.5px] leading-none">{memoEmoji}</span>
                        ) : (
                          <Smile className="w-3.5 h-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={(e) =>
                          setColorPopover({
                            kind: "quick-add",
                            anchorRect: e.currentTarget.getBoundingClientRect(),
                          })
                        }
                        className="h-6 w-6 rounded-md bg-surface border border-hairline hover:border-strong inline-flex items-center justify-center transition-colors shrink-0"
                        title="颜色标记"
                      >
                        {quickColorHex ? (
                          <span
                            className="w-2.5 h-2.5 rounded-full"
                            style={{ backgroundColor: quickColorHex }}
                          />
                        ) : (
                          <span className="w-2.5 h-2.5 rounded-full border-[1.5px] border-strong" />
                        )}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setMemoShowNotes((v) => !v)}
                      className={`h-6 px-1.5 rounded-md text-[11px] transition-colors shrink-0 ${
                        memoShowNotes || memoContent.trim()
                          ? "text-primary bg-[var(--bg-active)]"
                          : "text-muted hover:text-primary hover:bg-[var(--bg-hover)]"
                      }`}
                    >
                      备注
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* List Area */}
          <div className="flex-1 overflow-y-auto px-2 py-2 space-y-0.5">
            {/* Read-Only Look-Around Suggestions Strip (purely optional, dismissible) */}
            {rightView === "todo" && localSuggestions.length > 0 && (
              <div className="px-1.5 pb-1.5 space-y-1.5">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[11px] font-medium text-accent inline-flex items-center gap-1">
                    <Compass className="w-3 h-3" />
                    <span>巡检建议（只读）</span>
                  </span>
                </div>
                {localSuggestions.map((s) => (
                  <div
                    key={s.id}
                    className="p-2.5 rounded-xl bg-surface border border-hairline space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[12px] font-medium text-primary leading-snug">
                        {s.title}
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          const next = await window.studio?.dismissLookAroundSuggestion?.(s.id);
                          setLocalSuggestions(
                            Array.isArray(next)
                              ? next
                              : localSuggestions.filter((item) => item.id !== s.id),
                          );
                        }}
                        className="text-faint hover:text-primary shrink-0"
                        title="忽略此建议"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                    <div className="text-[11px] text-muted leading-snug line-clamp-2">
                      {s.detail}
                    </div>
                    <div className="flex items-center justify-end">
                      <button
                        type="button"
                        onClick={async () => {
                          if (s.kind === "needs_you") {
                            onOpenSubagentDrawer(ASSISTANT_THREAD_ID);
                          } else if (s.promptToRun) {
                            prefillComposer(s.promptToRun);
                          } else {
                            const next = await window.studio?.dismissLookAroundSuggestion?.(s.id);
                            setLocalSuggestions(
                              Array.isArray(next)
                                ? next
                                : localSuggestions.filter((item) => item.id !== s.id),
                            );
                          }
                        }}
                        className="h-6 px-2 rounded-md bg-[var(--accent-soft)] text-accent text-[11px] font-medium hover:brightness-105"
                      >
                        {s.actionLabel}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {rightView === "todo" && (
              pendingMemos.length === 0 ? (
                <div className="py-12 text-center text-[12px] text-faint space-y-1">
                  <p>暂无便签</p>
                </div>
              ) : (
                pendingMemos.map((m) => {
                  const isEditing = editingMemoId === m.id;
                  const overdue = Boolean(m.remindAt && m.remindAt <= nowMs);
                  const colorHex =
                    m.color && m.color !== "default"
                      ? MEMO_COLORS.find((c) => c.id === m.color)?.hex || null
                      : null;

                  if (isEditing) {
                    const editColorHex =
                      MEMO_COLORS.find((c) => c.id === editColor)?.hex || null;
                    return (
                      <div
                        key={m.id}
                        className="rounded-xl bg-surface border border-strong/75 p-2.5 my-1 space-y-2 shadow-xs"
                        onKeyDown={(e) => {
                          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                            e.preventDefault();
                            void handleSaveMemoEdit(m.id);
                          }
                        }}
                      >
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) =>
                              setEmojiPopover({
                                kind: "edit-draft",
                                anchorRect: e.currentTarget.getBoundingClientRect(),
                              })
                            }
                            className="w-7 h-7 rounded-lg bg-surface-2 border border-hairline hover:border-strong inline-flex items-center justify-center text-muted hover:text-primary shrink-0 transition-colors"
                            title="图标"
                          >
                            {editEmoji ? (
                              <span className="text-[13.5px] leading-none">{editEmoji}</span>
                            ) : (
                              <Smile className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <input
                            type="text"
                            autoFocus
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                                e.preventDefault();
                                void handleSaveMemoEdit(m.id);
                              }
                            }}
                            placeholder="便签标题"
                            className="studio-input flex-1 min-w-0 h-7 px-2 text-[12.5px] font-medium"
                          />
                        </div>

                        <textarea
                          rows={3}
                          value={editContent}
                          onChange={(e) => setEditContent(e.target.value)}
                          placeholder="添加备注…"
                          className="studio-input w-full px-2.5 py-1.5 text-[12px] leading-relaxed resize-none"
                        />

                        <div className="flex items-center justify-between gap-1.5 pt-0.5">
                          <div className="flex items-center gap-1 min-w-0">
                            <button
                              type="button"
                              onClick={(e) =>
                                setReminderPopover({
                                  kind: "edit-draft",
                                  memo: m,
                                  anchorRect: e.currentTarget.getBoundingClientRect(),
                                })
                              }
                              className={`h-6 px-2 rounded-md border text-[11px] inline-flex items-center gap-1 max-w-[132px] transition-colors ${
                                editRemindAt
                                  ? editRemindAt <= nowMs
                                    ? "bg-[var(--rose-soft)] border-rose-500/25 text-rose-tone font-medium"
                                    : "bg-[var(--amber-soft)] border-amber-500/30 text-amber-tone font-medium"
                                  : "bg-surface-2 border-hairline text-muted hover:text-primary"
                              }`}
                            >
                              <Bell className="w-3 h-3 shrink-0" />
                              <span className="truncate tabular-nums">
                                {editRemindAt
                                  ? editRemindAt <= nowMs
                                    ? "已逾期"
                                    : formatRelativeDue(editRemindAt, nowMs)
                                  : "提醒"}
                              </span>
                              {editRemindAt && editRepeat !== "none" && (
                                <Repeat className="w-2.5 h-2.5 shrink-0 opacity-80" />
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={(e) =>
                                setColorPopover({
                                  kind: "edit-draft",
                                  anchorRect: e.currentTarget.getBoundingClientRect(),
                                })
                              }
                              className="h-6 w-6 rounded-md bg-surface-2 border border-hairline hover:border-strong inline-flex items-center justify-center shrink-0"
                              title="颜色标记"
                            >
                              {editColorHex ? (
                                <span
                                  className="w-2.5 h-2.5 rounded-full"
                                  style={{ backgroundColor: editColorHex }}
                                />
                              ) : (
                                <span className="w-2.5 h-2.5 rounded-full border-[1.5px] border-strong" />
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => setEditPinned((v) => !v)}
                              className={`h-6 w-6 rounded-md border inline-flex items-center justify-center shrink-0 transition-colors ${
                                editPinned
                                  ? "bg-[var(--amber-soft)] border-amber-500/30 text-amber-tone"
                                  : "bg-surface-2 border-hairline text-muted hover:text-primary"
                              }`}
                              title={editPinned ? "取消置顶" : "置顶"}
                            >
                              <Star className={`w-3 h-3 ${editPinned ? "fill-current" : ""}`} />
                            </button>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => setEditingMemoId(null)}
                              className="studio-btn studio-btn-ghost h-6 px-2 text-[11.5px]"
                            >
                              取消
                            </button>
                            <button
                              type="button"
                              disabled={!editTitle.trim() || savingEdit}
                              onClick={() => void handleSaveMemoEdit(m.id)}
                              className="studio-btn studio-btn-primary h-6 px-2.5 text-[11.5px]"
                            >
                              保存
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  }

                  const isDragging = draggingMemoId === m.id;
                  const shatterStage = shatteringMemos[m.id];
                  const isShattering = Boolean(shatterStage);
                  const dropPos =
                    memoDropTarget && memoDropTarget.id === m.id && draggingMemoId !== m.id
                      ? memoDropTarget.position
                      : null;

                  return (
                    <div
                      key={m.id}
                      data-memo-row={m.id}
                      draggable={!isShattering}
                      onDragStart={(e) => {
                        if (isShattering) {
                          e.preventDefault();
                          return;
                        }
                        setDraggingMemoId(m.id);
                        e.dataTransfer.effectAllowed = "move";
                        try {
                          e.dataTransfer.setData("text/plain", m.id);
                        } catch {
                          // ignore restricted dataTransfer
                        }
                      }}
                      onDragOver={(e) => {
                        if (!draggingMemoId) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                        if (draggingMemoId === m.id) {
                          if (memoDropTarget) setMemoDropTarget(null);
                          return;
                        }
                        const rect = e.currentTarget.getBoundingClientRect();
                        const position: "before" | "after" =
                          e.clientY < rect.top + rect.height / 2 ? "before" : "after";
                        if (
                          !memoDropTarget ||
                          memoDropTarget.id !== m.id ||
                          memoDropTarget.position !== position
                        ) {
                          setMemoDropTarget({ id: m.id, position });
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const sourceId = draggingMemoId;
                        const pos = memoDropTarget?.id === m.id ? memoDropTarget.position : "before";
                        setDraggingMemoId(null);
                        setMemoDropTarget(null);
                        if (sourceId && sourceId !== m.id) {
                          void handleDropMemo(sourceId, m.id, pos);
                        }
                      }}
                      onDragEnd={() => {
                        setDraggingMemoId(null);
                        setMemoDropTarget(null);
                      }}
                      className={`group relative px-2.5 py-2 rounded-xl hover:bg-[var(--bg-hover)] transition-colors flex items-start gap-2 cursor-grab active:cursor-grabbing ${
                        isDragging ? "opacity-40" : ""
                      } ${
                        isShattering ? "memo-item-shattering" : ""
                      } ${
                        shatterStage === "dissolve" || shatterStage === "collapse"
                          ? "memo-item-dissolving"
                          : ""
                      } ${
                        shatterStage === "collapse" ? "memo-item-collapsing" : ""
                      } ${
                        dropPos === "before"
                          ? "shadow-[inset_0_2px_0_0_var(--accent)]"
                          : dropPos === "after"
                            ? "shadow-[inset_0_-2px_0_0_var(--accent)]"
                            : ""
                      }`}
                    >
                      <span
                        className="mt-[3px] -ml-1 text-faint/0 group-hover:text-faint/70 transition-colors shrink-0 select-none"
                        title="拖动调整顺序"
                      >
                        <GripVertical className="w-3 h-3" />
                      </span>
                      <button
                        type="button"
                        disabled={isShattering}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleCompleteMemoWithShatter(m, colorHex, e.currentTarget);
                        }}
                        style={
                          !isShattering && colorHex && !m.pinned
                            ? { borderColor: colorHex }
                            : undefined
                        }
                        className={`mt-[2px] w-[17px] h-[17px] rounded-full border-[1.5px] transition-all shrink-0 flex items-center justify-center hover:scale-110 active:scale-95 ${
                          isShattering
                            ? "bg-emerald-500 border-emerald-500 text-white memo-check-pop"
                            : m.pinned
                              ? "border-amber-500/85 hover:bg-[var(--amber-soft)]"
                              : "border-strong hover:border-emerald-500"
                        }`}
                        title={
                          m.repeat && m.repeat !== "none"
                            ? `完成本次（${REPEAT_LABELS[m.repeat]}）`
                            : "标记完成"
                        }
                      >
                        {isShattering && <Check className="w-3 h-3 stroke-[2.7]" />}
                      </button>

                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => openMemoEditor(m)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            openMemoEditor(m);
                          }
                        }}
                        className="flex-1 min-w-0 cursor-pointer outline-none"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          {m.emoji && (
                            <span className="text-[13px] leading-none shrink-0">
                              {m.emoji}
                            </span>
                          )}
                          <span className={`text-[13px] leading-snug break-words min-w-0 ${isShattering ? "line-through text-muted" : "text-primary"}`}>
                            {m.title}
                          </span>
                          {colorHex && (
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: colorHex }}
                            />
                          )}
                        </div>
                        {m.content && (
                          <div className="text-[11.5px] text-muted truncate mt-0.5 leading-snug">
                            {m.content}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0 pt-[1px]">
                        {m.remindAt && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setReminderPopover({
                                kind: "memo",
                                memo: m,
                                anchorRect: e.currentTarget.getBoundingClientRect(),
                              });
                            }}
                            className={`px-1.5 py-0.5 rounded-md text-[11px] tabular-nums inline-flex items-center gap-1 transition-colors shrink-0 ${
                              overdue
                                ? "bg-[var(--rose-soft)] text-rose-tone font-medium"
                                : "text-muted hover:text-primary hover:bg-[var(--bg-active)]"
                            }`}
                            title={`${formatRelativeDue(m.remindAt, nowMs)}${
                              m.repeat && m.repeat !== "none"
                                ? ` · ${REPEAT_LABELS[m.repeat]}`
                                : ""
                            } · 点击调整提醒`}
                          >
                            <span>{overdue ? "已逾期" : formatRelativeDue(m.remindAt, nowMs)}</span>
                            {m.repeat && m.repeat !== "none" && (
                              <Repeat className="w-2.5 h-2.5 shrink-0 opacity-80" />
                            )}
                          </button>
                        )}

                        <div className="opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto transition-opacity absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex items-center gap-0.5 pl-3 pr-1 py-0.5 rounded-lg bg-[var(--bg-surface)]/95 backdrop-blur-sm shadow-sm">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setReminderPopover({
                                kind: "memo",
                                memo: m,
                                anchorRect: e.currentTarget.getBoundingClientRect(),
                              });
                            }}
                            className={`w-6 h-6 rounded-md inline-flex items-center justify-center transition-colors ${
                              m.remindAt
                                ? "text-amber-tone hover:bg-[var(--bg-active)]"
                                : "text-muted hover:text-primary hover:bg-[var(--bg-active)]"
                            }`}
                            title={m.remindAt ? "调整提醒" : "设置提醒"}
                          >
                            <Bell className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openMemoEditor(m);
                            }}
                            className="w-6 h-6 rounded-md text-muted hover:text-primary hover:bg-[var(--bg-active)] inline-flex items-center justify-center transition-colors"
                            title="编辑详情"
                          >
                            <SlidersHorizontal className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void window.studio?.upsertMemo?.({
                                id: m.id,
                                title: m.title,
                                pinned: !m.pinned,
                              });
                            }}
                            className={`w-6 h-6 rounded-md inline-flex items-center justify-center transition-colors ${
                              m.pinned
                                ? "text-amber-tone hover:bg-[var(--bg-active)]"
                                : "text-muted hover:text-amber-tone hover:bg-[var(--bg-active)]"
                            }`}
                            title={m.pinned ? "取消置顶" : "置顶"}
                          >
                            <Star className={`w-3 h-3 ${m.pinned ? "fill-current" : ""}`} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDeleteMemoWithUndo(m);
                            }}
                            className="w-6 h-6 rounded-md text-muted hover:text-rose-tone hover:bg-[var(--bg-active)] inline-flex items-center justify-center transition-colors"
                            title="删除"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )
            )}

            {rightView === "schedule" && (
              activeSchedules.length === 0 ? (
                <div className="py-12 text-center text-[12px] text-faint">
                  暂无定时任务
                </div>
              ) : (
                activeSchedules.map((t) => (
                  <div
                    key={t.id}
                    className="px-2.5 py-2 rounded-xl hover:bg-[var(--bg-hover)] transition-colors space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-medium text-primary truncate">
                        {t.title}
                      </span>
                      <span className="px-1.5 py-0.5 rounded-md bg-surface-2 text-[10.5px] text-muted shrink-0">
                        {t.targetThreadId === ASSISTANT_THREAD_ID
                          ? "本机"
                          : t.targetLabel || "微信"}
                      </span>
                    </div>
                    {t.content && (
                      <div className="text-[11.5px] text-muted truncate">{t.content}</div>
                    )}
                    {t.nextRunAt && (
                      <div className="text-[11px] font-mono tabular-nums text-faint">
                        下次 {formatRelativeDue(t.nextRunAt, nowMs)}
                      </div>
                    )}
                  </div>
                ))
              )
            )}

            {rightView === "archive" && (
              doneMemos.length === 0 ? (
                <div className="py-12 text-center text-[12px] text-faint">
                  暂无已归档便签
                </div>
              ) : (
                doneMemos.map((m) => (
                  <div
                    key={m.id}
                    className="group px-2.5 py-2 rounded-xl hover:bg-[var(--bg-hover)] transition-colors flex items-start gap-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => void window.studio?.toggleMemoDone?.(m.id, false)}
                      className="mt-[2px] w-[17px] h-[17px] rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0"
                      title="恢复为待办"
                    >
                      <Check className="w-3 h-3 stroke-[2.5]" />
                    </button>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {m.emoji && (
                          <span className="text-[12.5px] leading-none opacity-65 shrink-0">
                            {m.emoji}
                          </span>
                        )}
                        <span className="text-[13px] text-muted line-through break-words">
                          {m.title}
                        </span>
                      </div>
                      {m.content && (
                        <div className="text-[11.5px] text-faint truncate mt-0.5">
                          {m.content}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void window.studio?.deleteMemo?.(m.id)}
                      className="opacity-0 group-hover:opacity-100 w-6 h-6 rounded-md text-muted hover:text-rose-tone hover:bg-[var(--bg-active)] inline-flex items-center justify-center transition-all shrink-0"
                      title="删除"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))
              )
            )}
          </div>
        </aside>
      )}

      {/* Shared Reminder Picker Popover */}
      {reminderPopover && (
        <ReminderPickerPopover
          anchorRect={reminderPopover.anchorRect}
          initialRemindAt={
            reminderPopover.kind === "quick-add"
              ? memoRemindAt
              : reminderPopover.kind === "edit-draft"
                ? editRemindAt
                : reminderPopover.memo.remindAt ?? null
          }
          initialRepeat={
            reminderPopover.kind === "quick-add"
              ? memoRepeat
              : reminderPopover.kind === "edit-draft"
                ? editRepeat
                : reminderPopover.memo.repeat || "none"
          }
          isOverdue={
            reminderPopover.kind === "memo"
              ? Boolean(
                  reminderPopover.memo.remindAt &&
                    reminderPopover.memo.remindAt <= nowMs,
                )
              : reminderPopover.kind === "edit-draft"
                ? Boolean(editRemindAt && editRemindAt <= nowMs)
                : false
          }
          onSnooze={
            reminderPopover.kind === "memo"
              ? async (mins) => {
                  await window.studio?.snoozeMemo?.(reminderPopover.memo.id, mins);
                }
              : reminderPopover.kind === "edit-draft"
                ? (mins) => {
                    setEditRemindAt(Date.now() + mins * 60_000);
                  }
                : undefined
          }
          onConfirm={async ({ remindAt, repeat }) => {
            if (reminderPopover.kind === "quick-add") {
              setMemoRemindAt(remindAt);
              setMemoRepeat(remindAt ? repeat : "none");
            } else if (reminderPopover.kind === "edit-draft") {
              setEditRemindAt(remindAt);
              setEditRepeat(remindAt ? repeat : "none");
            } else {
              await window.studio?.upsertMemo?.({
                id: reminderPopover.memo.id,
                title: reminderPopover.memo.title,
                remindAt,
                repeat: remindAt ? repeat : "none",
              });
            }
          }}
          onClose={() => setReminderPopover(null)}
        />
      )}

      {/* Shared Emoji Picker Popover */}
      {emojiPopover && (
        <EmojiPickerPopover
          anchorRect={emojiPopover.anchorRect}
          value={emojiPopover.kind === "quick-add" ? memoEmoji : editEmoji}
          onSelect={(em) => {
            if (emojiPopover.kind === "quick-add") setMemoEmoji(em);
            else setEditEmoji(em);
          }}
          onClose={() => setEmojiPopover(null)}
        />
      )}

      {/* Shared Color Picker Popover */}
      {colorPopover && (
        <ColorPickerPopover
          anchorRect={colorPopover.anchorRect}
          value={colorPopover.kind === "quick-add" ? memoColor : editColor}
          onSelect={(c) => {
            if (colorPopover.kind === "quick-add") setMemoColor(c);
            else setEditColor(c);
          }}
          onClose={() => setColorPopover(null)}
        />
      )}

      {/* Floating 5s Undo Toast for Memo completion/deletion */}
      {memoUndoToast && (
        <div
          key={memoUndoToast.id}
          role="status"
          aria-live="polite"
          className="fixed right-5 bottom-5 z-[75] flex items-center gap-2.5 pl-3.5 pr-2 py-2 rounded-full border border-strong bg-surface/95 backdrop-blur-md shadow-xl text-[12px] text-primary animate-fade-up"
        >
          <span className="max-w-[220px] truncate">{memoUndoToast.label}</span>
          <button
            type="button"
            onClick={() => void triggerMemoUndo()}
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--amber-soft)] text-amber-tone font-medium hover:brightness-110 transition-all"
          >
            <Undo2 className="w-3 h-3" />
            <span>撤销 ⌘Z</span>
          </button>
        </div>
      )}

      {/* Right-click context menu for local image/file attachments */}
      {attContextMenu && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setAttContextMenu(null)}
            onContextMenu={(e) => {
              e.preventDefault();
              setAttContextMenu(null);
            }}
          />
          <div
            className="fixed z-50 w-[192px] rounded-xl bg-surface border border-strong p-1.5 space-y-0.5 animate-fade-up"
            style={{
              top: attContextMenu.top,
              left: attContextMenu.left,
              boxShadow: "var(--shadow-modal)",
            }}
          >
            {attContextMenu.att.kind === "image" && attContextMenu.att.dataUrl && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const att = attContextMenu.att;
                    setAttContextMenu(null);
                    setLightboxMedia({
                      url: att.dataUrl!,
                      filePath: att.path || null,
                      name: att.name,
                    });
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12.5px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
                >
                  <ImageIcon className="w-3.5 h-3.5 text-accent shrink-0" />
                  <span>查看大图</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const att = attContextMenu.att;
                    setAttContextMenu(null);
                    void handleCopyLocalImage(att);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12.5px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
                >
                  <Copy className="w-3.5 h-3.5 text-muted shrink-0" />
                  <span>复制图片</span>
                </button>
              </>
            )}

            {attContextMenu.att.path && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const p = attContextMenu.att.path;
                    setAttContextMenu(null);
                    void handleCopyLocalFile(p);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12.5px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
                >
                  <FileText className="w-3.5 h-3.5 text-muted shrink-0" />
                  <span>复制文件</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const p = attContextMenu.att.path;
                    setAttContextMenu(null);
                    void handleOpenLocalAttachment(p, true);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12.5px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-muted shrink-0" />
                  <span>在访达中显示</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const p = attContextMenu.att.path;
                    setAttContextMenu(null);
                    void handleOpenLocalAttachment(p, false);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12.5px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-muted shrink-0" />
                  <span>用系统打开</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => {
                const att = attContextMenu.att;
                setAttContextMenu(null);
                void handleSaveLocalAttachment(att);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12.5px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
            >
              <Download className="w-3.5 h-3.5 text-muted shrink-0" />
              <span>另存为…</span>
            </button>

            {attContextMenu.att.path && (
              <button
                type="button"
                onClick={async () => {
                  const p = attContextMenu.att.path;
                  setAttContextMenu(null);
                  try {
                    await navigator.clipboard.writeText(p);
                    onNotify("success", "已复制文件路径");
                  } catch {
                    onNotify("error", "复制路径失败");
                  }
                }}
                className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12.5px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
              >
                <Copy className="w-3.5 h-3.5 text-muted shrink-0" />
                <span>复制文件路径</span>
              </button>
            )}
          </div>
        </>
      )}

      {/* Lightbox */}
      <MediaLightbox
        media={lightboxMedia}
        onClose={() => setLightboxMedia(null)}
        onNotify={onNotify}
      />
    </div>
  );
};
