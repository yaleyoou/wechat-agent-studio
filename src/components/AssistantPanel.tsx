import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bell,
  Bot,
  Check,
  ChevronDown,
  Clock,
  Copy,
  Cpu,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  PanelRightClose,
  PanelRightOpen,
  Paperclip,
  Pin,
  Plus,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Star,
  StickyNote,
  Timer,
  Trash2,
  X,
} from "lucide-react";
import {
  ASSISTANT_THREAD_ID,
  type AgentConfig,
  type AgentRuntimeState,
  type AssistantAttachment,
  type AssistantMessage,
  type DesktopPetFocusTimerSnapshot,
  type HarnessId,
  type MemoColor,
  type MemoNote,
  type PetBoardState,
  type PetBoardTab,
  type ProviderProfile,
  type ScheduledTask,
  type ThreadModelOverride,
} from "@shared/types";
import { HARNESS_LABELS } from "./Sidebar";
import { ModelCombobox } from "./ModelCombobox";
import { NumericInput } from "./NumericInput";

interface AssistantPanelProps {
  agentConfig: AgentConfig;
  agentState: AgentRuntimeState;
  providers: ProviderProfile[];
  messages: AssistantMessage[];
  memos: MemoNote[];
  scheduledTasks: ScheduledTask[];
  petFocusTimer?: DesktopPetFocusTimerSnapshot | null;
  petBoardState?: PetBoardState;
  onUpdateAgentConfig: (patch: Partial<AgentConfig>) => Promise<boolean | void>;
  onOpenSubagentDrawer: (threadId?: string) => void;
  onOpenPetBoard: (opts?: { tab?: PetBoardTab; pinned?: boolean; toggle?: boolean }) => Promise<void>;
  onStartPetTimer: (minutes: number, label?: string) => Promise<void>;
  onNotify: (level: "info" | "success" | "warn" | "error", text: string) => void;
}

const MEMO_COLORS: Array<{ id: MemoColor; hex: string; border: string; label: string }> = [
  { id: "default", hex: "#818cf8", border: "border-l-indigo-400", label: "默认" },
  { id: "amber", hex: "#fbbf24", border: "border-l-amber-400", label: "琥珀" },
  { id: "sky", hex: "#38bdf8", border: "border-l-sky-400", label: "天空" },
  { id: "emerald", hex: "#34d399", border: "border-l-emerald-400", label: "翡翠" },
  { id: "rose", hex: "#fb7185", border: "border-l-rose-400", label: "玫瑰" },
  { id: "violet", hex: "#a78bfa", border: "border-l-violet-400", label: "紫罗兰" },
];

const STARTER_PROMPTS = [
  {
    icon: <Timer className="w-4 h-4 text-accent" />,
    title: "开启任意时长专注倒计时",
    prompt: "帮我开一个 35 分钟的桌面倒计时，标题叫「论文冲刺」，到点让桌宠提醒我休息",
  },
  {
    icon: <StickyNote className="w-4 h-4 text-amber-tone" />,
    title: "记一条带到点提醒的便签",
    prompt: "帮我记一条便签：明早 9 点提交材料，8:30 提醒我，标成琥珀色并置顶",
  },
  {
    icon: <Bell className="w-4 h-4 text-emerald-tone" />,
    title: "设置周期性桌面定时任务",
    prompt: "每天早上 8:30 帮我搜一下过去 24 小时 AI 领域重要新闻，整理成精炼早报发到助手里",
  },
  {
    icon: <Sparkles className="w-4 h-4 text-cyan-tone" />,
    title: "执行本机全权 CLI 任务",
    prompt: "帮我检查一下当前 Mac 的磁盘剩余空间、内存占用以及正在监听的本地端口",
  },
];

function formatClock(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  if (sameDay) return `${hh}:${mm}`;
  return `${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")} ${hh}:${mm}`;
}

function formatDueTime(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  if (sameDay) return `今天 ${hh}:${mm}`;
  return `${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")} ${hh}:${mm}`;
}

function formatRemainMmSs(endAt: number, nowMs: number): string {
  const remSec = Math.max(0, Math.ceil((endAt - nowMs) / 1000));
  const m = Math.floor(remSec / 60);
  const s = remSec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function renderInlineMarkdown(text: string): React.ReactNode {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-surface-2 border border-hairline font-mono text-[12.5px] text-accent"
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
            className="my-2 rounded-xl bg-surface-2/90 border border-hairline overflow-hidden"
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
        <h2 key={i} className="text-[16px] font-bold text-primary pt-2">
          {renderInlineMarkdown(line.slice(2))}
        </h2>,
      );
    } else if (/^\s*[-*]\s+/.test(line)) {
      nodes.push(
        <div key={i} className="flex items-start gap-2 pl-1">
          <span className="mt-2 w-1.5 h-1.5 rounded-full bg-[var(--accent)] opacity-75 shrink-0" />
          <span className="flex-1 min-w-0 break-words [overflow-wrap:anywhere]">
            {renderInlineMarkdown(line.replace(/^\s*[-*]\s+/, ""))}
          </span>
        </div>,
      );
    } else if (/^\s*\d+\.\s+/.test(line)) {
      const m = line.match(/^\s*(\d+\.)\s+(.*)$/);
      nodes.push(
        <div key={i} className="flex items-start gap-2 pl-1">
          <span className="font-mono text-[12.5px] text-accent shrink-0">{m?.[1]}</span>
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
        className="my-2 p-3 rounded-xl bg-surface-2/90 border border-hairline text-[12.5px] font-mono text-primary overflow-x-auto"
      >
        {snippet}
      </pre>,
    );
  }

  return <div className="space-y-1 text-[13.5px] leading-[1.68] text-primary">{nodes}</div>;
};

export const AssistantPanel: React.FC<AssistantPanelProps> = ({
  agentConfig,
  agentState,
  providers,
  messages,
  memos,
  scheduledTasks,
  petFocusTimer,
  petBoardState,
  onUpdateAgentConfig,
  onOpenSubagentDrawer,
  onOpenPetBoard,
  onStartPetTimer,
  onNotify,
}) => {
  const [composerText, setComposerText] = useState("");
  const [pendingAttachments, setPendingAttachments] = useState<AssistantAttachment[]>([]);
  const [sendingLocal, setSendingLocal] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [rightOpen, setRightOpen] = useState(true);
  const [rightTab, setRightTab] = useState<"todo" | "schedule" | "done">("todo");
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Memo quick-add state
  const [memoTitle, setMemoTitle] = useState("");
  const [memoContent, setMemoContent] = useState("");
  const [memoShowNotes, setMemoShowNotes] = useState(false);
  const [memoRemindPreset, setMemoRemindPreset] = useState<
    "none" | "15m" | "1h" | "tonight" | "tomorrow" | "custom"
  >("none");
  const [memoCustomDt, setMemoCustomDt] = useState("");
  const [memoColor, setMemoColor] = useState<MemoColor>("default");
  const [savingMemo, setSavingMemo] = useState(false);

  // Custom timer bar state
  const [timerMinutes, setTimerMinutes] = useState(25);
  const [timerLabel, setTimerLabel] = useState("");

  // Per-assistant model override popover
  const [modelPopoverOpen, setModelPopoverOpen] = useState(false);
  const [ovMode, setOvMode] = useState<"inherit" | "custom">("inherit");
  const [ovHarness, setOvHarness] = useState<HarnessId>(agentConfig.activeHarness);
  const [ovProviderId, setOvProviderId] = useState("");
  const [ovModel, setOvModel] = useState("");
  const [ovEffort, setOvEffort] = useState<"" | "low" | "medium" | "high" | "xhigh">("");
  const [savingOv, setSavingOv] = useState(false);

  const timelineEndRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  const isBusy =
    sendingLocal || agentState.inFlightThreads.includes(ASSISTANT_THREAD_ID);
  const activeAssistantSubagents = useMemo(
    () =>
      (agentState.activeSubagents || []).filter(
        (s) => s.threadId === ASSISTANT_THREAD_ID,
      ),
    [agentState.activeSubagents],
  );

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
    timelineEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, isBusy]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (lightboxUrl) setLightboxUrl(null);
        else if (modelPopoverOpen) setModelPopoverOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightboxUrl, modelPopoverOpen]);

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
    assistantOv?.model || ownerRoleOv?.model || effectiveProvider?.model || "",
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
        onNotify("info", "个人助手已恢复继承全局 / Owner 模型配置");
      } else {
        const entry: ThreadModelOverride = {
          harness: ovHarness,
          ...(ovProviderId.trim() ? { providerId: ovProviderId.trim() } : {}),
          ...(ovModel.trim() ? { model: ovModel.trim() } : {}),
          ...(ovEffort ? { reasoningEffort: ovEffort } : {}),
        };
        nextMap[ASSISTANT_THREAD_ID] = entry;
        await onUpdateAgentConfig({ threadOverrides: nextMap });
        onNotify("success", "已保存个人助手专属模型配置");
      }
      setModelPopoverOpen(false);
    } finally {
      setSavingOv(false);
    }
  };

  const handleSend = useCallback(
    async (overridePrompt?: string) => {
      if (isBusy) return;
      const text = (overridePrompt ?? composerText).trim();
      const atts = overridePrompt ? [] : pendingAttachments;
      if (!text && atts.length === 0) return;
      if (!window.studio?.sendAssistantMessage) {
        onNotify("warn", "浏览器预览模式无法调用本机全权助手");
        return;
      }
      if (!overridePrompt) {
        setComposerText("");
        setPendingAttachments([]);
      }
      setSendingLocal(true);
      try {
        const res = await window.studio.sendAssistantMessage({
          text,
          attachments: atts.map((a) => ({ kind: a.kind, path: a.path, name: a.name })),
          source: "studio",
        });
        if (!res.ok && res.error && res.error !== "已中止") {
          onNotify("error", res.error);
        }
      } catch (err) {
        onNotify("error", `发送失败：${err instanceof Error ? err.message : String(err)}`);
      } finally {
        setSendingLocal(false);
        requestAnimationFrame(() => composerRef.current?.focus());
      }
    },
    [composerText, isBusy, onNotify, pendingAttachments],
  );

  const handleAbort = async () => {
    await window.studio?.abortAssistantTurn?.();
  };

  const handleClearChat = async () => {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setConfirmClear(false);
    await window.studio?.clearAssistantHistory?.();
    onNotify("info", "已开启全新对话");
  };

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
      const saved = await window.studio.saveAssistantClipboardImage(dataUrl, blob.name || "screenshot.png");
      if (saved.ok && saved.attachment) {
        setPendingAttachments((prev) => [...prev, saved.attachment!].slice(0, 6));
      } else if (saved.error) {
        onNotify("error", saved.error);
      }
    };
    reader.readAsDataURL(blob);
  };

  const computeMemoRemindAt = (): number | null => {
    const now = new Date();
    if (memoRemindPreset === "none") return null;
    if (memoRemindPreset === "15m") return Date.now() + 15 * 60_000;
    if (memoRemindPreset === "1h") return Date.now() + 60 * 60_000;
    if (memoRemindPreset === "tonight") {
      const d = new Date(now);
      d.setHours(20, 0, 0, 0);
      if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
      return d.getTime();
    }
    if (memoRemindPreset === "tomorrow") {
      const d = new Date(now);
      d.setDate(d.getDate() + 1);
      d.setHours(9, 0, 0, 0);
      return d.getTime();
    }
    if (memoRemindPreset === "custom" && memoCustomDt) {
      const ms = Date.parse(memoCustomDt);
      return Number.isFinite(ms) ? ms : null;
    }
    return null;
  };

  const handleAddMemo = async () => {
    const title = memoTitle.trim();
    if (!title || savingMemo || !window.studio?.upsertMemo) return;
    setSavingMemo(true);
    try {
      await window.studio.upsertMemo({
        title,
        content: memoContent.trim(),
        remindAt: computeMemoRemindAt(),
        color: memoColor,
        source: "manual",
      });
      setMemoTitle("");
      setMemoContent("");
      setMemoShowNotes(false);
      setMemoRemindPreset("none");
      setMemoCustomDt("");
      onNotify("success", `已添加便签「${title}」`);
    } catch (err) {
      onNotify("error", `添加便签失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSavingMemo(false);
    }
  };

  const pendingMemos = useMemo(() => memos.filter((m) => !m.done), [memos]);
  const doneMemos = useMemo(() => memos.filter((m) => m.done), [memos]);
  const activeSchedules = useMemo(
    () => scheduledTasks.filter((t) => t.enabled && t.status === "active"),
    [scheduledTasks],
  );
  const focusActive = Boolean(
    petFocusTimer?.active && petFocusTimer.endAt && petFocusTimer.endAt > nowMs,
  );

  return (
    <div className="flex-1 flex min-w-0 h-full bg-canvas overflow-hidden">
      {/* Main Personal Assistant Chat Column */}
      <div className="flex-1 flex flex-col min-w-0 h-full relative">
        {/* 52px Unified Header */}
        <header className="page-header px-5 border-b border-hairline flex items-center justify-between gap-3 titlebar-drag shrink-0">
          <div className="no-drag flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-[var(--accent-soft)] text-accent flex items-center justify-center shrink-0">
              <Bot className="w-4 h-4" />
            </div>
            <h2 className="text-[15px] font-semibold text-primary truncate">
              个人助手
            </h2>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--emerald-soft)] text-emerald-tone text-[11.5px] font-medium shrink-0">
              <ShieldCheck className="w-3 h-3" />
              <span>全权本机 · 独立于微信</span>
            </span>
            {activeAssistantSubagents.length > 0 && (
              <button
                type="button"
                onClick={() => onOpenSubagentDrawer(ASSISTANT_THREAD_ID)}
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--cyan-soft)] text-cyan-tone text-[12px] font-medium shrink-0"
              >
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>后台任务 {activeAssistantSubagents.length}</span>
              </button>
            )}
          </div>

          <div className="no-drag flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() =>
                void onOpenPetBoard({
                  tab: "memos",
                  pinned: !(petBoardState?.visible && petBoardState?.pinned),
                })
              }
              className={`studio-btn h-8 px-2.5 text-[12px] ${
                petBoardState?.visible && petBoardState?.pinned
                  ? "bg-[var(--amber-soft)] text-amber-tone border border-amber-500/30"
                  : "studio-btn-secondary"
              }`}
              title="将便签提醒与灵宠快聊面板固定成桌面独立悬浮窗"
            >
              <Pin className="w-3.5 h-3.5" />
              <span>{petBoardState?.visible && petBoardState?.pinned ? "已钉在桌面" : "钉出桌面便签框"}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleClearChat()}
              disabled={messages.length === 0 || isBusy}
              className={`studio-btn h-8 px-2.5 text-[12px] ${
                confirmClear
                  ? "bg-[var(--rose-soft)] text-rose-tone font-medium"
                  : "studio-btn-ghost text-muted hover:text-primary"
              }`}
              title="清空对话并开启全新的助手上下文"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{confirmClear ? "确认新建?" : "新建对话"}</span>
            </button>

            <button
              type="button"
              onClick={() => setRightOpen((v) => !v)}
              className={`studio-btn h-8 px-2.5 text-[12px] ${
                rightOpen ? "bg-[var(--accent-soft)] text-accent" : "studio-btn-ghost text-muted"
              }`}
              title={rightOpen ? "收起右侧便签与提醒栏" : "展开右侧便签与提醒栏"}
            >
              {rightOpen ? (
                <PanelRightClose className="w-4 h-4" />
              ) : (
                <PanelRightOpen className="w-4 h-4" />
              )}
              <span>便签 ({pendingMemos.length})</span>
            </button>
          </div>
        </header>

        {/* Message Timeline */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {messages.length === 0 && !isBusy ? (
            <div className="max-w-[660px] mx-auto h-full flex flex-col justify-center py-8 space-y-6">
              <div className="text-center space-y-2">
                <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] text-accent flex items-center justify-center mx-auto">
                  <Bot className="w-6 h-6" />
                </div>
                <h3 className="text-[18px] font-semibold text-primary">
                  随时吩咐你的全权桌面助手
                </h3>
                <p className="text-[13px] text-muted max-w-md mx-auto leading-relaxed">
                  不依赖微信即可独立对话；拥有与 Owner 相同的全部本机 CLI 权限，可直接设任意时长灵宠倒计时、记带提醒的便签、定时搜索汇报或操作文件。
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {STARTER_PROMPTS.map((item) => (
                  <button
                    key={item.title}
                    type="button"
                    onClick={() => void handleSend(item.prompt)}
                    className="studio-card p-3.5 text-left hover:border-[var(--accent-border)] transition-all space-y-1.5 group"
                  >
                    <div className="flex items-center gap-2 text-[13px] font-semibold text-primary group-hover:text-accent transition-colors">
                      {item.icon}
                      <span>{item.title}</span>
                    </div>
                    <p className="text-[12px] text-muted line-clamp-2 leading-relaxed">
                      {item.prompt}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="max-w-[780px] mx-auto space-y-4 pb-4">
              {messages.map((msg) => {
                const isUser = msg.role === "user";
                const isSystem = msg.role === "system";
                if (isSystem) {
                  return (
                    <div key={msg.id} className="flex justify-center">
                      <div className="px-3.5 py-2 rounded-xl bg-[var(--amber-soft)] border border-amber-500/25 text-[12.5px] text-amber-tone max-w-[85%] whitespace-pre-wrap">
                        {msg.text}
                      </div>
                    </div>
                  );
                }
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? "items-end" : "items-start"} gap-1`}
                  >
                    <div className="flex items-center gap-2 px-1 text-[11.5px] text-faint">
                      <span>
                        {isUser
                          ? msg.source === "pet"
                            ? "我（从灵宠发来）"
                            : "我"
                          : msg.source === "schedule"
                            ? "定时提醒"
                            : msg.source === "subagent"
                              ? "后台任务回传"
                              : "个人助手"}
                      </span>
                      {!isUser && (msg.harness || msg.model) && (
                        <span className="font-mono text-[11px] opacity-80">
                          {[msg.harness, msg.model].filter(Boolean).join(" · ")}
                        </span>
                      )}
                      <span className="tabular-nums">{formatClock(msg.ts)}</span>
                    </div>

                    <div
                      className={`max-w-[86%] rounded-2xl px-4 py-3 border space-y-2.5 ${
                        isUser
                          ? "rounded-tr-[6px] bg-[var(--bubble-out-bg)] border-[var(--bubble-out-border)] text-primary"
                          : "rounded-tl-[6px] bg-[var(--bubble-in-bg)] border-[var(--bubble-in-border)] text-primary"
                      }`}
                    >
                      {isUser ? (
                        <div className="text-[14px] leading-[1.6] whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                          {msg.text}
                        </div>
                      ) : (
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
                      )}

                      {/* Attachments */}
                      {msg.attachments && msg.attachments.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {msg.attachments.map((att, idx) =>
                            att.kind === "image" && att.dataUrl ? (
                              <img
                                key={`${att.path}-${idx}`}
                                src={att.dataUrl}
                                alt={att.name}
                                onClick={() => setLightboxUrl(att.dataUrl!)}
                                className="max-w-[260px] max-h-[240px] rounded-xl object-contain bg-black/5 cursor-zoom-in border border-hairline"
                              />
                            ) : (
                              <div
                                key={`${att.path}-${idx}`}
                                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-surface-2 border border-hairline text-[12px]"
                              >
                                <FileText className="w-3.5 h-3.5 text-accent shrink-0" />
                                <span className="truncate max-w-[200px] text-primary">
                                  {att.name}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void window.studio?.openLocalFile?.(att.path, false)}
                                  className="text-accent hover:underline"
                                >
                                  打开
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void window.studio?.openLocalFile?.(att.path, true)}
                                  className="text-muted hover:text-primary"
                                  title="在访达中显示"
                                >
                                  <FolderOpen className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ),
                          )}
                        </div>
                      )}

                      {/* Action Badges (Memo / Timer / Schedule / Subagent) */}
                      {msg.actions && msg.actions.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1 border-t border-hairline/70">
                          {msg.actions.map((act, idx) => (
                            <span
                              key={idx}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--accent-soft)] text-accent text-[11.5px] font-medium"
                            >
                              {act.kind === "memo" && <StickyNote className="w-3 h-3" />}
                              {act.kind === "timer" && <Timer className="w-3 h-3" />}
                              {act.kind === "schedule" && <Bell className="w-3 h-3" />}
                              {act.kind === "subagent" && <Sparkles className="w-3 h-3" />}
                              <span>{act.label}</span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {isBusy && (
                <div className="flex items-start gap-2">
                  <div className="px-4 py-2.5 rounded-2xl rounded-tl-[6px] bg-surface border border-hairline inline-flex items-center gap-2 text-[13px] text-muted">
                    <Loader2 className="w-4 h-4 animate-spin text-accent" />
                    <span>个人助手正在思考与调用工具…</span>
                  </div>
                </div>
              )}
              <div ref={timelineEndRef} />
            </div>
          )}
        </div>

        {/* Composer */}
        <div className="px-5 pb-4 pt-2 border-t border-hairline bg-canvas shrink-0 relative">
          <div className="max-w-[780px] mx-auto space-y-2">
            {pendingAttachments.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {pendingAttachments.map((att, idx) => (
                  <div
                    key={`${att.path}-${idx}`}
                    className="inline-flex items-center gap-2 px-2.5 py-1 rounded-xl bg-surface-2 border border-hairline text-[12px]"
                  >
                    {att.kind === "image" ? (
                      <ImageIcon className="w-3.5 h-3.5 text-accent" />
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

            <div className="rounded-2xl bg-surface border border-strong/70 focus-within:border-[var(--accent-border)] transition-colors p-2.5 space-y-2">
              <textarea
                ref={composerRef}
                rows={2}
                value={composerText}
                onChange={(e) => setComposerText(e.target.value)}
                onPaste={handlePaste}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder="直接和你的全权助手对话（支持 ⌘V 粘贴截图、设任意提醒/便签、调用 Codex/Claude/AGY CLI）…"
                className="w-full bg-transparent text-[13.5px] text-primary placeholder:text-faint outline-none resize-none leading-relaxed max-h-[160px]"
              />

              <div className="flex items-center justify-between gap-2 pt-1 border-t border-hairline/70">
                <div className="flex items-center gap-1.5 relative">
                  <button
                    type="button"
                    onClick={() => void handlePickFiles()}
                    className="studio-btn studio-btn-ghost w-8 h-8 p-0 text-muted hover:text-primary"
                    title="附加本地图片或文件"
                  >
                    <Paperclip className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={openModelPopover}
                    className={`studio-btn h-8 px-2.5 text-[12px] max-w-[260px] ${
                      assistantOv
                        ? "bg-[var(--accent-soft)] text-accent"
                        : "studio-btn-ghost text-muted hover:text-primary"
                    }`}
                    title="为个人助手单独选择引擎与模型"
                  >
                    <Cpu className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate font-mono">{effectiveModelLabel}</span>
                    <ChevronDown className="w-3 h-3 opacity-60 shrink-0" />
                  </button>

                  {modelPopoverOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-40"
                        onClick={() => setModelPopoverOpen(false)}
                      />
                      <div
                        className="absolute bottom-full left-0 mb-2 z-50 w-[320px] rounded-2xl bg-surface border border-strong p-3.5 space-y-3 animate-fade-up"
                        style={{ boxShadow: "var(--shadow-modal)" }}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[13px] font-semibold text-primary">
                            个人助手模型配置
                          </span>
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
                            继承 Owner 默认
                          </button>
                          <button
                            type="button"
                            data-active={ovMode === "custom"}
                            onClick={() => setOvMode("custom")}
                            className="studio-segment-item !py-1 !text-[12px]"
                          >
                            单独指定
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
                                  className={`py-1.5 rounded-lg border text-[12px] font-medium ${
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
                              恢复继承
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

                <div className="flex items-center gap-2">
                  {isBusy ? (
                    <button
                      type="button"
                      onClick={() => void handleAbort()}
                      className="studio-btn h-8 px-3.5 text-[12.5px] bg-[var(--rose-soft)] text-rose-tone"
                    >
                      <Square className="w-3 h-3 fill-current" />
                      <span>中止</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleSend()}
                      disabled={!composerText.trim() && pendingAttachments.length === 0}
                      className="studio-btn studio-btn-primary h-8 px-4 text-[12.5px]"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>发送</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Collapsible Panel: macOS Reminders-Style Memos & Custom Pet Timer */}
      {rightOpen && (
        <aside className="w-[336px] shrink-0 h-full border-l border-hairline bg-sidebar/55 flex flex-col overflow-hidden">
          {/* Custom Pet Focus Timer Strip */}
          <div className="p-3.5 border-b border-hairline space-y-2.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-primary">
                <Timer className="w-3.5 h-3.5 text-accent" />
                <span>灵宠任意倒计时</span>
              </span>
              {focusActive && (
                <button
                  type="button"
                  onClick={() => void onStartPetTimer(0)}
                  className="text-[11.5px] text-rose-tone hover:underline"
                >
                  取消计时
                </button>
              )}
            </div>

            {focusActive && petFocusTimer?.endAt ? (
              <div className="px-3 py-2 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-between gap-2">
                <span className="text-[12.5px] text-primary truncate">
                  {petFocusTimer.label || "专注倒计时"}
                </span>
                <span className="font-mono text-[14px] font-bold text-accent tabular-nums shrink-0">
                  {formatRemainMmSs(petFocusTimer.endAt, nowMs)}
                </span>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5">
                  <NumericInput
                    min={1}
                    max={240}
                    fallback={25}
                    value={timerMinutes}
                    onChange={setTimerMinutes}
                    className="studio-input w-16 h-8 px-2 text-center font-mono text-[12.5px] shrink-0"
                  />
                  <span className="text-[12px] text-muted shrink-0">分</span>
                  <input
                    type="text"
                    value={timerLabel}
                    onChange={(e) => setTimerLabel(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void onStartPetTimer(
                          timerMinutes,
                          timerLabel.trim() || `${timerMinutes} 分钟专注`,
                        );
                        setTimerLabel("");
                      }
                    }}
                    placeholder="提醒标题（可选）"
                    className="studio-input flex-1 min-w-0 h-8 px-2.5 text-[12px]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      void onStartPetTimer(
                        timerMinutes,
                        timerLabel.trim() || `${timerMinutes} 分钟专注`,
                      );
                      setTimerLabel("");
                    }}
                    className="studio-btn studio-btn-primary h-8 px-2.5 text-[12px] shrink-0"
                  >
                    开始
                  </button>
                </div>
                <div className="flex items-center gap-1">
                  {[5, 15, 25, 45, 60].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => void onStartPetTimer(m, `${m} 分钟专注`)}
                      className="flex-1 py-1 rounded-lg bg-surface hover:bg-surface-2 border border-hairline text-[11.5px] font-mono text-secondary hover:text-accent transition-colors"
                    >
                      {m}m
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Quick-Add Memo Card */}
          <div className="p-3.5 border-b border-hairline space-y-2 shrink-0">
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={memoTitle}
                onChange={(e) => setMemoTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void handleAddMemo();
                  }
                }}
                placeholder="新建便签 / 提醒事项，回车保存…"
                className="studio-input flex-1 h-8 px-2.5 text-[12.5px]"
              />
              <button
                type="button"
                disabled={!memoTitle.trim() || savingMemo}
                onClick={() => void handleAddMemo()}
                className="studio-btn studio-btn-primary h-8 px-2.5 text-[12px] shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            {memoShowNotes && (
              <textarea
                rows={2}
                value={memoContent}
                onChange={(e) => setMemoContent(e.target.value)}
                placeholder="补充详细备注（可选）…"
                className="studio-input w-full px-2.5 py-1.5 text-[12px] resize-none"
              />
            )}

            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    { id: "none", label: "不提醒" },
                    { id: "15m", label: "+15m" },
                    { id: "1h", label: "+1h" },
                    { id: "tonight", label: "今晚20点" },
                    { id: "tomorrow", label: "明早9点" },
                    { id: "custom", label: "定时" },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setMemoRemindPreset(p.id)}
                    className={`px-1.5 py-0.5 rounded-md text-[11px] border transition-colors ${
                      memoRemindPreset === p.id
                        ? "bg-[var(--amber-soft)] border-amber-500/35 text-amber-tone font-medium"
                        : "bg-surface border-hairline text-muted hover:text-primary"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setMemoShowNotes((v) => !v)}
                  className="px-1.5 py-0.5 rounded-md text-[11px] text-faint hover:text-primary"
                >
                  {memoShowNotes ? "收起备注" : "+备注"}
                </button>
              </div>

              <div className="flex items-center gap-1">
                {MEMO_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setMemoColor(c.id)}
                    title={c.label}
                    className={`w-3 h-3 rounded-full transition-transform ${
                      memoColor === c.id ? "ring-2 ring-primary scale-110" : "opacity-75 hover:opacity-100"
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                ))}
              </div>
            </div>

            {memoRemindPreset === "custom" && (
              <input
                type="datetime-local"
                value={memoCustomDt}
                onChange={(e) => setMemoCustomDt(e.target.value)}
                className="studio-input w-full h-8 px-2.5 text-[12px] font-mono"
              />
            )}
          </div>

          {/* Right Sub-Tabs */}
          <div className="px-3.5 pt-2.5 pb-1.5 shrink-0">
            <div className="studio-segment w-full grid grid-cols-3">
              <button
                type="button"
                data-active={rightTab === "todo"}
                onClick={() => setRightTab("todo")}
                className="studio-segment-item !py-1 !text-[11.5px]"
              >
                待办 ({pendingMemos.length})
              </button>
              <button
                type="button"
                data-active={rightTab === "schedule"}
                onClick={() => setRightTab("schedule")}
                className="studio-segment-item !py-1 !text-[11.5px]"
              >
                定时 ({activeSchedules.length})
              </button>
              <button
                type="button"
                data-active={rightTab === "done"}
                onClick={() => setRightTab("done")}
                className="studio-segment-item !py-1 !text-[11.5px]"
              >
                已完成 ({doneMemos.length})
              </button>
            </div>
          </div>

          {/* List Area */}
          <div className="flex-1 overflow-y-auto px-3.5 py-2 space-y-2">
            {rightTab === "todo" && (
              pendingMemos.length === 0 ? (
                <div className="py-10 text-center text-[12px] text-faint space-y-1.5">
                  <StickyNote className="w-6 h-6 mx-auto opacity-50" />
                  <p>暂无待办便签</p>
                  <p className="text-[11.5px]">可在上方添加，或直接让助手帮你记下并设提醒</p>
                </div>
              ) : (
                pendingMemos.map((m) => {
                  const colorMeta =
                    MEMO_COLORS.find((c) => c.id === m.color) || MEMO_COLORS[0];
                  const overdue = Boolean(m.remindAt && m.remindAt <= nowMs);
                  return (
                    <div
                      key={m.id}
                      className={`group p-2.5 rounded-xl bg-surface border border-hairline border-l-[3px] ${colorMeta.border} flex items-start gap-2.5`}
                    >
                      <button
                        type="button"
                        onClick={() => void window.studio?.toggleMemoDone?.(m.id, true)}
                        className="mt-0.5 w-[18px] h-[18px] rounded-full border-2 border-muted hover:border-emerald-500 transition-colors shrink-0"
                        title="标记为已完成"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-[12.5px] font-medium text-primary leading-snug break-words">
                          {m.title}
                        </div>
                        {m.content && (
                          <div className="text-[11.5px] text-muted mt-0.5 whitespace-pre-wrap break-words leading-relaxed">
                            {m.content}
                          </div>
                        )}
                        {m.remindAt && (
                          <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                            <span
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-medium ${
                                overdue
                                  ? "bg-[var(--rose-soft)] text-rose-tone"
                                  : "bg-[var(--amber-soft)] text-amber-tone"
                              }`}
                            >
                              <Clock className="w-3 h-3" />
                              <span>
                                {formatDueTime(m.remindAt)}
                                {overdue ? " · 已到点" : ""}
                              </span>
                            </span>
                            {overdue && (
                              <button
                                type="button"
                                onClick={() => void window.studio?.snoozeMemo?.(m.id, 10)}
                                className="px-1.5 py-0.5 rounded bg-surface-2 text-[10.5px] text-secondary hover:text-primary"
                              >
                                +10m 推迟
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            void window.studio?.upsertMemo?.({
                              id: m.id,
                              title: m.title,
                              pinned: !m.pinned,
                            })
                          }
                          className={`p-1 rounded transition-opacity ${
                            m.pinned
                              ? "opacity-100 text-amber-tone"
                              : "opacity-0 group-hover:opacity-100 text-muted hover:text-amber-tone"
                          }`}
                          title={m.pinned ? "取消置顶" : "置顶"}
                        >
                          <Star className={`w-3.5 h-3.5 ${m.pinned ? "fill-current" : ""}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => void window.studio?.deleteMemo?.(m.id)}
                          className="opacity-0 group-hover:opacity-100 p-1 rounded text-muted hover:text-rose-tone transition-opacity"
                          title="删除"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )
            )}

            {rightTab === "schedule" && (
              activeSchedules.length === 0 ? (
                <div className="py-10 text-center text-[12px] text-faint">
                  暂无生效中的定时任务
                </div>
              ) : (
                activeSchedules.map((t) => (
                  <div
                    key={t.id}
                    className="p-2.5 rounded-xl bg-surface border border-hairline space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12.5px] font-medium text-primary truncate">
                        {t.title}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-surface-2 text-[10.5px] text-muted shrink-0">
                        {t.targetThreadId === ASSISTANT_THREAD_ID ? "本机桌面" : t.targetLabel || "微信"}
                      </span>
                    </div>
                    <div className="text-[11.5px] text-muted truncate">{t.content}</div>
                    {t.nextRunAt && (
                      <div className="text-[11px] font-mono text-accent">
                        下次触发：{formatDueTime(t.nextRunAt)}
                      </div>
                    )}
                  </div>
                ))
              )
            )}

            {rightTab === "done" && (
              doneMemos.length === 0 ? (
                <div className="py-10 text-center text-[12px] text-faint">
                  暂无已完成的便签
                </div>
              ) : (
                doneMemos.map((m) => (
                  <div
                    key={m.id}
                    className="group p-2.5 rounded-xl bg-surface/60 border border-hairline flex items-start gap-2.5 opacity-70"
                  >
                    <button
                      type="button"
                      onClick={() => void window.studio?.toggleMemoDone?.(m.id, false)}
                      className="mt-0.5 w-[18px] h-[18px] rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0"
                      title="恢复为待办"
                    >
                      <Check className="w-3 h-3" />
                    </button>
                    <span className="flex-1 text-[12.5px] text-muted line-through break-words">
                      {m.title}
                    </span>
                    <button
                      type="button"
                      onClick={() => void window.studio?.deleteMemo?.(m.id)}
                      className="opacity-0 group-hover:opacity-100 p-1 rounded text-muted hover:text-rose-tone"
                      title="删除"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )
            )}
          </div>
        </aside>
      )}

      {/* Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[80] bg-black/85 backdrop-blur-sm flex items-center justify-center p-6 cursor-zoom-out"
          onClick={() => setLightboxUrl(null)}
        >
          <img
            src={lightboxUrl}
            alt="预览大图"
            className="max-w-[90vw] max-h-[88vh] object-contain rounded-xl shadow-2xl"
          />
        </div>
      )}
    </div>
  );
};
