import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Ban,
  BellOff,
  Check,
  ChevronDown,
  Copy,
  Crown,
  FileText,
  Film,
  Image as ImageIcon,
  Link2,
  Loader2,
  MessageCircle,
  MessageSquare,
  Mic,
  Pin,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Shield,
  ShieldCheck,
  Smile,
  Sparkles,
  Users,
  Wand2,
  X,
} from "lucide-react";
import type {
  AgentConfig,
  AgentRuntimeState,
  HubStatus,
  ThreadRole,
  WeChatAccount,
  WeChatChat,
  WeChatMessage,
} from "@shared/types";
import { HARNESS_LABELS } from "./Sidebar";

export type RbacRoleState = "ignore" | ThreadRole;

export const RBAC_OPTIONS: Array<{
  value: RbacRoleState;
  short: string;
  label: string;
  desc: string;
  pillClass: string;
  dotClass: string;
}> = [
  {
    value: "ignore",
    short: "忽略",
    label: "忽略",
    desc: "不自动回复此会话，移出白名单",
    pillClass: "bg-surface-2 border-hairline text-muted hover:text-primary",
    dotClass: "bg-zinc-500/60",
  },
  {
    value: "guest",
    short: "Guest",
    label: "纯聊天 (Guest)",
    desc: "只读无网纯聊天，不读写文件与外部工具",
    pillClass:
      "bg-slate-500/15 border-slate-500/30 text-slate-600 dark:text-slate-300",
    dotClass: "bg-slate-400",
  },
  {
    value: "friend",
    short: "Friend",
    label: "信任好友 (Friend)",
    desc: "独立目录可 P 图/查资料，禁查他人聊天",
    pillClass:
      "bg-emerald-500/15 border-emerald-500/30 text-emerald-600 dark:text-emerald-400",
    dotClass: "bg-emerald-500",
  },
  {
    value: "owner",
    short: "Owner",
    label: "主人 (Owner)",
    desc: "全工作区 + 可指挥 wx 查他人聊天、改记忆、跨会话代发",
    pillClass:
      "bg-amber-500/15 border-amber-500/35 text-amber-600 dark:text-amber-400",
    dotClass: "bg-amber-400",
  },
];

export const RBAC_META: Record<
  RbacRoleState,
  (typeof RBAC_OPTIONS)[number]
> = {
  ignore: RBAC_OPTIONS[0],
  guest: RBAC_OPTIONS[1],
  friend: RBAC_OPTIONS[2],
  owner: RBAC_OPTIONS[3],
};

function isGroupThreadId(threadId: string, kind?: string): boolean {
  return kind === "group" || threadId.endsWith("@chatroom");
}

function renderRoleIcon(role: RbacRoleState, cls = "w-3 h-3"): React.ReactNode {
  switch (role) {
    case "owner":
      return <Crown className={cls} />;
    case "friend":
      return <ShieldCheck className={cls} />;
    case "guest":
      return <MessageCircle className={cls} />;
    default:
      return <Ban className={cls} />;
  }
}

interface ChatWorkbenchProps {
  hubStatus: HubStatus;
  accounts: WeChatAccount[];
  agentConfig: AgentConfig;
  agentState: AgentRuntimeState;
  chats: WeChatChat[];
  loadingChats: boolean;
  lastCommitted: { threadId: string; messageId: string; seq: number } | null;
  onRefreshChats: () => Promise<void>;
  onUpdateAgentConfig: (patch: Partial<AgentConfig>) => Promise<void>;
  onOpenAuthModal: () => void;
  onNotify: (level: "info" | "success" | "warn" | "error", text: string) => void;
}

type ChatFilterTab = "all" | "direct" | "group";

function parseMessageTimeMs(ts?: string | null): number {
  if (!ts) return 0;
  const parsed = Date.parse(ts);
  if (Number.isFinite(parsed)) return parsed;
  const num = Number(ts);
  if (Number.isFinite(num) && num > 0) {
    return num < 1e12 ? num * 1000 : num;
  }
  return 0;
}

function extractLocalId(id?: string | null): number | null {
  if (!id || !id.startsWith("msg_")) return null;
  try {
    const decoded = atob(id.slice(4));
    const parsed = JSON.parse(decoded) as { localId?: string | number };
    const n = Number(parsed?.localId);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

function sortMessagesChronological(list: WeChatMessage[]): WeChatMessage[] {
  return list.slice().sort((a, b) => {
    const ta = parseMessageTimeMs(a.createdAt);
    const tb = parseMessageTimeMs(b.createdAt);
    if (ta !== tb) return ta - tb;
    const la = extractLocalId(a.id);
    const lb = extractLocalId(b.id);
    if (la !== null && lb !== null && la !== lb) return la - lb;
    return 0;
  });
}

function formatShortTime(ts?: string | null): string {
  if (!ts) return "";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) {
    const num = Number(ts);
    if (!Number.isNaN(num) && num > 0) {
      const ms = num < 1e12 ? num * 1000 : num;
      return formatDateObj(new Date(ms));
    }
    return "";
  }
  return formatDateObj(d);
}

function formatDateObj(d: Date): string {
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  if (sameDay) return `${hh}:${mm}`;
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${m}/${day} ${hh}:${mm}`;
}

function formatLastMessagePreview(last?: WeChatChat["lastMessage"]): string {
  if (!last) return "暂无消息";
  const text = (last.text || "").trim();
  if (text) return text;
  switch (last.type) {
    case 3:
      return "[图片]";
    case 34:
      return "[语音]";
    case 43:
    case 62:
      return "[视频]";
    case 47:
      return "[表情包]";
    case 49:
      return "[链接 / 文件]";
    case 10000:
      return "[系统提示]";
    default:
      return "[消息]";
  }
}

function getInitials(name: string): string {
  const clean = (name || "?").trim();
  if (!clean) return "?";
  const chars = Array.from(clean);
  if (/[\u4e00-\u9fa5]/.test(chars[0])) {
    return chars.slice(0, 1).join("");
  }
  return chars.slice(0, 2).join("").toUpperCase();
}

function renderMediaBadge(msg: WeChatMessage): React.ReactNode {
  const badges: Array<{ icon: React.ReactNode; label: string }> = [];

  if (msg.media && msg.media.length > 0) {
    for (const m of msg.media) {
      const kind = (m.kind || m.contentType || "").toLowerCase();
      if (kind.includes("image") || kind.includes("img")) {
        badges.push({ icon: <ImageIcon className="w-3.5 h-3.5" />, label: m.filename ? `[图片] ${m.filename}` : "[图片]" });
      } else if (kind.includes("voice") || kind.includes("audio")) {
        badges.push({ icon: <Mic className="w-3.5 h-3.5" />, label: "[语音]" });
      } else if (kind.includes("sticker") || kind.includes("emoji")) {
        badges.push({ icon: <Smile className="w-3.5 h-3.5" />, label: "[表情包]" });
      } else if (kind.includes("video")) {
        badges.push({ icon: <Film className="w-3.5 h-3.5" />, label: "[视频]" });
      } else {
        badges.push({
          icon: <FileText className="w-3.5 h-3.5" />,
          label: m.filename ? `[文件] ${m.filename}` : "[文件]",
        });
      }
    }
  } else {
    if (msg.type === 3) {
      badges.push({ icon: <ImageIcon className="w-3.5 h-3.5" />, label: "[图片]" });
    } else if (msg.type === 34) {
      badges.push({ icon: <Mic className="w-3.5 h-3.5" />, label: "[语音]" });
    } else if (msg.type === 47) {
      badges.push({ icon: <Smile className="w-3.5 h-3.5" />, label: "[表情包]" });
    } else if (msg.type === 43 || msg.type === 62) {
      badges.push({ icon: <Film className="w-3.5 h-3.5" />, label: "[视频]" });
    } else if (msg.type === 49 && !msg.link && !msg.body) {
      badges.push({ icon: <FileText className="w-3.5 h-3.5" />, label: "[文件 / 卡片]" });
    }
  }

  if (badges.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-1.5">
      {badges.map((b, idx) => (
        <span
          key={idx}
          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-surface-2 border border-hairline text-[12px] text-secondary"
        >
          <span className="text-muted">{b.icon}</span>
          <span>{b.label}</span>
        </span>
      ))}
    </div>
  );
}

export const ChatWorkbench: React.FC<ChatWorkbenchProps> = ({
  hubStatus,
  accounts,
  agentConfig,
  agentState,
  chats,
  loadingChats,
  lastCommitted,
  onRefreshChats,
  onUpdateAgentConfig,
  onOpenAuthModal,
  onNotify,
}) => {
  const [filterTab, setFilterTab] = useState<ChatFilterTab>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<WeChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [composerText, setComposerText] = useState("");
  const [sending, setSending] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [proactiveLoading, setProactiveLoading] = useState(false);
  const [resettingSession, setResettingSession] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [aiPreview, setAiPreview] = useState<{
    source: "reply" | "proactive";
    text: string;
  } | null>(null);
  const [roleMenu, setRoleMenu] = useState<{
    chat: WeChatChat;
    top: number;
    left: number;
  } | null>(null);

  const timelineEndRef = useRef<HTMLDivElement | null>(null);
  const lastScrolledThreadRef = useRef<string | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  const activeAccount =
    accounts.find((a) => a.id === hubStatus.activeAccountId) ||
    accounts.find((a) => a.authenticated) ||
    null;
  const isWeChatReady = Boolean(hubStatus.healthy && activeAccount?.authenticated);

  const getThreadRole = useCallback(
    (chat: WeChatChat): RbacRoleState => {
      const isGroup = isGroupThreadId(chat.id, chat.kind);
      const inExplicitList = isGroup
        ? agentConfig.allowGroupThreads.includes(chat.id)
        : agentConfig.allowDirectThreads.includes(chat.id);
      if (inExplicitList) {
        return agentConfig.threadRoles?.[chat.id] || (isGroup ? "guest" : "friend");
      }
      if (!isGroup && agentConfig.allowAllDirect) {
        return agentConfig.threadRoles?.[chat.id] || "guest";
      }
      return "ignore";
    },
    [agentConfig],
  );

  // Close role popover on Escape or outside click
  useEffect(() => {
    if (!roleMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setRoleMenu(null);
    };
    const onScrollOrResize = () => setRoleMenu(null);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onScrollOrResize);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [roleMenu]);

  const openRoleMenu = (chat: WeChatChat, e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (roleMenu && roleMenu.chat.id === chat.id) {
      setRoleMenu(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 286;
    const menuHeight = 252;
    const left = Math.max(
      12,
      Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 12),
    );
    const spaceBelow = window.innerHeight - rect.bottom;
    const top =
      spaceBelow >= menuHeight + 12
        ? rect.bottom + 6
        : Math.max(12, rect.top - menuHeight - 6);
    setRoleMenu({ chat, top, left });
  };

  const filteredChats = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return chats.filter((chat) => {
      if (filterTab === "direct" && chat.kind === "group") return false;
      if (filterTab === "group" && chat.kind !== "group") return false;
      if (!q) return true;
      return (
        chat.displayName.toLowerCase().includes(q) ||
        chat.id.toLowerCase().includes(q) ||
        (chat.lastMessage?.text || "").toLowerCase().includes(q)
      );
    });
  }, [chats, filterTab, searchQuery]);

  const counts = useMemo(() => {
    let direct = 0;
    let group = 0;
    for (const c of chats) {
      if (c.kind === "group") group++;
      else direct++;
    }
    return { all: chats.length, direct, group };
  }, [chats]);

  // Select first chat automatically if none selected or active account changed
  useEffect(() => {
    if (chats.length === 0) {
      if (selectedThreadId !== null) setSelectedThreadId(null);
      return;
    }
    if (!selectedThreadId || !chats.some((c) => c.id === selectedThreadId)) {
      setSelectedThreadId(chats[0].id);
    }
  }, [chats, selectedThreadId]);

  const selectedChat = useMemo(
    () => chats.find((c) => c.id === selectedThreadId) || null,
    [chats, selectedThreadId],
  );

  const loadMessages = useCallback(
    async (threadId: string, silent = false) => {
      if (!window.studio) {
        setMessages([]);
        return;
      }
      if (!silent) setLoadingMessages(true);
      try {
        const list = await window.studio.listMessages(threadId, 60);
        setMessages(Array.isArray(list) ? sortMessagesChronological(list) : []);
      } catch (err) {
        if (!silent) {
          onNotify("error", `拉取消息失败：${err instanceof Error ? err.message : String(err)}`);
        }
      } finally {
        if (!silent) setLoadingMessages(false);
      }
    },
    [onNotify],
  );

  useEffect(() => {
    setAiPreview(null);
    if (selectedThreadId && isWeChatReady) {
      loadMessages(selectedThreadId);
    } else if (!selectedThreadId) {
      setMessages([]);
    }
  }, [selectedThreadId, isWeChatReady, loadMessages]);

  // React to live committed messages for active thread
  useEffect(() => {
    if (lastCommitted && lastCommitted.threadId === selectedThreadId) {
      loadMessages(selectedThreadId, true);
    }
  }, [lastCommitted, selectedThreadId, loadMessages]);

  useEffect(() => {
    if (!selectedThreadId || messages.length === 0) return;
    const isThreadSwitch = lastScrolledThreadRef.current !== selectedThreadId;
    lastScrolledThreadRef.current = selectedThreadId;
    timelineEndRef.current?.scrollIntoView({
      behavior: isThreadSwitch ? "auto" : "smooth",
    });
  }, [messages.length, selectedThreadId]);

  const handleSetThreadRole = async (chat: WeChatChat, nextRole: RbacRoleState) => {
    setRoleMenu(null);
    const isGroup = isGroupThreadId(chat.id, chat.kind);
    const nextRoles: Record<string, ThreadRole> = {
      ...(agentConfig.threadRoles || {}),
    };

    if (nextRole === "ignore") {
      delete nextRoles[chat.id];
      const nextDirect = agentConfig.allowDirectThreads.filter((id) => id !== chat.id);
      const nextGroup = agentConfig.allowGroupThreads.filter((id) => id !== chat.id);
      await onUpdateAgentConfig({
        allowDirectThreads: nextDirect,
        allowGroupThreads: nextGroup,
        threadRoles: nextRoles,
      });
      if (!isGroup && agentConfig.allowAllDirect) {
        onNotify(
          "info",
          `已移出独立白名单；当前仍开启「允许全部私聊」，可在自动化面板关闭该全局开关。`,
        );
      } else {
        onNotify("info", `已将「${chat.displayName || chat.id}」设为忽略`);
      }
      return;
    }

    nextRoles[chat.id] = nextRole;
    const nextDirect = isGroup
      ? agentConfig.allowDirectThreads.filter((id) => id !== chat.id)
      : agentConfig.allowDirectThreads.includes(chat.id)
        ? agentConfig.allowDirectThreads
        : [...agentConfig.allowDirectThreads, chat.id];
    const nextGroup = isGroup
      ? agentConfig.allowGroupThreads.includes(chat.id)
        ? agentConfig.allowGroupThreads
        : [...agentConfig.allowGroupThreads, chat.id]
      : agentConfig.allowGroupThreads.filter((id) => id !== chat.id);

    await onUpdateAgentConfig({
      allowDirectThreads: nextDirect,
      allowGroupThreads: nextGroup,
      threadRoles: nextRoles,
    });
    onNotify(
      "success",
      `已将「${chat.displayName || chat.id}」权限设为 ${RBAC_META[nextRole].label}`,
    );
  };

  const handleSendText = async (overrideText?: string) => {
    const text = (overrideText ?? composerText).trim();
    if (!text || !selectedChat || sending) return;
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法真实发送微信消息");
      return;
    }
    setSending(true);
    try {
      const res = await window.studio.sendText(selectedChat.id, text);
      if (res.ok) {
        if (overrideText === undefined) setComposerText("");
        setAiPreview(null);
        await loadMessages(selectedChat.id, true);
      } else {
        onNotify("error", "消息发送失败");
      }
    } catch (err) {
      onNotify("error", `发送失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSending(false);
    }
  };

  const handleGenerateReply = async () => {
    if (!selectedChat || generating) return;
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法调用本地 Harness");
      return;
    }
    setGenerating(true);
    try {
      const promptHint = composerText.trim() || undefined;
      const res = await window.studio.generateReplyOnce(selectedChat.id, promptHint);
      if (!res.ok) {
        onNotify("error", res.error || "AI 回复生成失败");
      } else {
        if (res.reply && res.reply.trim()) {
          setAiPreview({ source: "reply", text: res.reply.trim() });
          onNotify("success", agentConfig.dryRun ? "已生成演练回复（未真实发送）" : "AI 已完成回复生成");
        } else {
          onNotify("info", "AI 判断本轮无需回复（NO_REPLY）");
        }
        await loadMessages(selectedChat.id, true);
      }
    } catch (err) {
      onNotify("error", `调用 AI 失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setGenerating(false);
    }
  };

  const handleProactiveNow = async () => {
    if (!selectedChat || proactiveLoading) return;
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法触发主动聊天");
      return;
    }
    setProactiveLoading(true);
    try {
      const res = await window.studio.triggerProactiveNow(selectedChat.id, agentConfig.dryRun);
      if (!res.ok) {
        onNotify("error", res.error || "主动冒泡失败");
      } else {
        if (res.preview) {
          setAiPreview({ source: "proactive", text: res.preview });
        }
        onNotify(
          "success",
          agentConfig.dryRun ? "已演练生成一条主动消息" : "已触发主动冒泡",
        );
        await loadMessages(selectedChat.id, true);
      }
    } catch (err) {
      onNotify("error", `主动冒泡异常：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setProactiveLoading(false);
    }
  };

  const handleResetSession = async () => {
    if (!selectedChat || resettingSession) return;
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无本地会话记忆");
      return;
    }
    setResettingSession(true);
    try {
      await window.studio.resetSession(selectedChat.id);
      onNotify("success", `已清空「${selectedChat.displayName}」的短期会话记忆`);
    } catch (err) {
      onNotify("error", `清空会话记忆失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setResettingSession(false);
    }
  };

  const handleCopyThreadId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1400);
    } catch {
      onNotify("info", `Thread ID: ${id}`);
    }
  };

  const activeThreadInFlight = selectedChat
    ? agentState.inFlightThreads.includes(selectedChat.id)
    : false;
  const activeThreadDebouncing = selectedChat
    ? agentState.debouncingThreads.includes(selectedChat.id)
    : false;

  return (
    <div className="flex-1 flex min-w-0 h-full bg-canvas">
      {/* Left Chats Column (280px) */}
      <div className="w-[280px] shrink-0 h-full border-r border-hairline flex flex-col bg-sidebar/40">
        {/* Top drag strip aligned with window titlebar */}
        <div className="h-10 px-3 flex items-center justify-between titlebar-drag shrink-0 border-b border-hairline">
          <span className="text-[12px] font-medium text-secondary">会话列表</span>
          <button
            type="button"
            onClick={onRefreshChats}
            disabled={loadingChats}
            className="no-drag studio-btn studio-btn-ghost w-7 h-7 p-0"
            title="刷新会话列表"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingChats ? "animate-spin" : ""}`} />
          </button>
        </div>

        {/* Search & Filter Tabs */}
        <div className="p-2.5 space-y-2 border-b border-hairline shrink-0">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-faint absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索联系人、群聊或 wxid..."
              className="studio-input w-full pl-8 pr-7 py-1.5 text-[12px]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-faint hover:text-primary"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-surface-2 border border-hairline">
            {(
              [
                { id: "all", label: "全部", count: counts.all },
                { id: "direct", label: "私聊", count: counts.direct },
                { id: "group", label: "群聊", count: counts.group },
              ] as const
            ).map((t) => {
              const active = filterTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setFilterTab(t.id)}
                  className={`py-1 px-1.5 rounded-md text-[11.5px] font-medium transition-colors flex items-center justify-center gap-1 ${
                    active
                      ? "bg-surface text-primary shadow-sm"
                      : "text-muted hover:text-primary"
                  }`}
                >
                  <span>{t.label}</span>
                  <span className="text-[10px] font-mono text-faint">{t.count}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Chat List */}
        <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
          {!isWeChatReady && chats.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-5 py-10 space-y-3">
              <div className="w-10 h-10 rounded-xl bg-surface border border-hairline flex items-center justify-center text-muted">
                <QrCode className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <p className="text-[13px] font-medium text-primary">微信尚未连接</p>
                <p className="text-[11.5px] text-muted leading-relaxed">
                  启动内置引擎扫码登录，或直连本机现有 Hub 后即可查看并接管会话。
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenAuthModal}
                className="studio-btn studio-btn-primary px-3 py-1.5 text-[12px]"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>打开扫码登录</span>
              </button>
            </div>
          ) : filteredChats.length === 0 ? (
            <div className="py-12 px-4 text-center text-[12px] text-muted">
              {loadingChats ? "正在同步会话..." : "没有匹配的会话"}
            </div>
          ) : (
            filteredChats.map((chat) => {
              const selected = chat.id === selectedThreadId;
              const role = getThreadRole(chat);
              const roleMeta = RBAC_META[role];
              const busy = agentState.inFlightThreads.includes(chat.id);
              const debouncing = agentState.debouncingThreads.includes(chat.id);

              return (
                <div
                  key={chat.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedThreadId(chat.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedThreadId(chat.id);
                    }
                  }}
                  className={`group w-full px-2.5 py-2.5 rounded-xl cursor-pointer transition-colors border flex items-start gap-2.5 ${
                    selected
                      ? "bg-surface border-strong shadow-sm"
                      : "border-transparent hover:bg-[var(--bg-hover)]"
                  }`}
                >
                  {/* Avatar */}
                  <div className="relative shrink-0 mt-0.5">
                    <div
                      className={`w-9 h-9 rounded-lg flex items-center justify-center text-[12px] font-semibold border ${
                        chat.kind === "group"
                          ? "bg-indigo-500/10 text-indigo-400 border-indigo-500/20"
                          : "bg-surface-2 text-secondary border-hairline"
                      }`}
                    >
                      {chat.kind === "group" ? (
                        <Users className="w-4 h-4" />
                      ) : (
                        getInitials(chat.displayName)
                      )}
                    </div>
                    {role !== "ignore" && (
                      <span
                        className={`absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-surface border border-hairline flex items-center justify-center ${
                          role === "owner"
                            ? "text-amber-400"
                            : role === "friend"
                              ? "text-emerald-500"
                              : "text-slate-400"
                        }`}
                        title={roleMeta.label}
                      >
                        {renderRoleIcon(role, "w-2.5 h-2.5")}
                      </span>
                    )}
                  </div>

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1 min-w-0">
                        <span className="text-[12.5px] font-medium text-primary truncate">
                          {chat.displayName || chat.id}
                        </span>
                        {chat.pinned && <Pin className="w-2.5 h-2.5 text-faint shrink-0" />}
                        {chat.muted && <BellOff className="w-2.5 h-2.5 text-faint shrink-0" />}
                      </div>
                      <span className="text-[10.5px] font-mono text-faint shrink-0">
                        {formatShortTime(chat.lastMessage?.createdAt)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-1.5 mt-1">
                      <p className="text-[11.5px] text-muted truncate">
                        {busy ? (
                          <span className="text-indigo-400">AI 正在思考回复...</span>
                        ) : debouncing ? (
                          <span className="text-amber-400">防抖等待合并消息...</span>
                        ) : (
                          formatLastMessagePreview(chat.lastMessage)
                        )}
                      </p>

                      <div className="flex items-center gap-1 shrink-0">
                        {chat.unreadCount > 0 && (
                          <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-indigo-500 text-white text-[10px] font-mono font-semibold flex items-center justify-center">
                            {chat.unreadCount > 99 ? "99+" : chat.unreadCount}
                          </span>
                        )}

                        {/* Quick 4-state RBAC Role Pill / Selector Trigger */}
                        <button
                          type="button"
                          onClick={(e) => openRoleMenu(chat, e)}
                          title={`${roleMeta.label} — ${roleMeta.desc}（点击切换权限）`}
                          className={`inline-flex items-center gap-1 rounded-md border text-[10px] font-mono font-medium transition-all ${
                            role !== "ignore"
                              ? `px-1.5 py-0.5 ${roleMeta.pillClass} hover:brightness-110`
                              : "w-6 h-5 justify-center border-transparent text-faint opacity-0 group-hover:opacity-100 hover:text-primary hover:bg-surface-3"
                          }`}
                        >
                          {role !== "ignore" ? (
                            <>
                              <span>{roleMeta.short}</span>
                            </>
                          ) : (
                            <Shield className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Right Main Workbench Column */}
      <div className="flex-1 flex flex-col min-w-0 h-full">
        {!selectedChat ? (
          <div className="flex-1 flex flex-col">
            <div className="h-10 titlebar-drag border-b border-hairline shrink-0" />
            <div className="flex-1 flex flex-col items-center justify-center text-center px-8 space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-surface border border-hairline flex items-center justify-center text-indigo-400">
                <MessageSquare className="w-5 h-5" />
              </div>
              <div className="space-y-1 max-w-sm">
                <h2 className="text-[15px] font-semibold text-primary">
                  选择一个微信会话开始工作
                </h2>
                <p className="text-[12.5px] text-muted leading-relaxed">
                  可随时开启单个联系人或群聊的 AI 自动回复白名单、手动代发消息，或在对话框内一键让{" "}
                  <span className="font-mono text-secondary">
                    {HARNESS_LABELS[agentConfig.activeHarness].label}
                  </span>{" "}
                  为你生成回复。
                </p>
              </div>
              {!isWeChatReady && (
                <button
                  type="button"
                  onClick={onOpenAuthModal}
                  className="studio-btn studio-btn-primary px-4 py-2 text-[12.5px]"
                >
                  <QrCode className="w-4 h-4" />
                  <span>扫码登录微信</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Thread Header (also serves as macOS top drag region) */}
            <header className="min-h-[54px] px-5 py-2 border-b border-hairline flex items-center justify-between gap-3 titlebar-drag shrink-0 bg-canvas">
              <div className="flex items-center gap-2.5 min-w-0 no-drag">
                <h2 className="text-[14px] font-semibold text-primary truncate">
                  {selectedChat.displayName || selectedChat.id}
                </h2>
                <span className="px-1.5 py-0.5 text-[10.5px] rounded bg-surface-2 border border-hairline text-muted shrink-0">
                  {selectedChat.kind === "group" ? "群聊" : "私聊"}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopyThreadId(selectedChat.id)}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-surface-2 hover:bg-surface-3 border border-hairline text-[11px] font-mono text-muted transition-colors max-w-[180px]"
                  title="点击复制 Thread ID"
                >
                  <span className="truncate">{selectedChat.id}</span>
                  {copiedId ? (
                    <Check className="w-3 h-3 text-emerald-500 shrink-0" />
                  ) : (
                    <Copy className="w-3 h-3 shrink-0 opacity-60" />
                  )}
                </button>

                {activeThreadInFlight && (
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-400 text-[11px] font-medium shrink-0">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>AI 推理中</span>
                  </span>
                )}
                {!activeThreadInFlight && activeThreadDebouncing && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 text-[11px] font-medium shrink-0">
                    防抖合并中
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0 no-drag">
                {/* 4-State RBAC Role Selector Pill */}
                {(() => {
                  const activeRole = getThreadRole(selectedChat);
                  const meta = RBAC_META[activeRole];
                  return (
                    <button
                      type="button"
                      onClick={(e) => openRoleMenu(selectedChat, e)}
                      className={`studio-btn px-2.5 py-1.5 text-[12px] border ${meta.pillClass}`}
                      title={`当前权限：${meta.label} — ${meta.desc}`}
                    >
                      {renderRoleIcon(activeRole, "w-3.5 h-3.5")}
                      <span>{meta.label}</span>
                      <ChevronDown className="w-3 h-3 opacity-70" />
                    </button>
                  );
                })()}

                <button
                  type="button"
                  onClick={handleProactiveNow}
                  disabled={proactiveLoading}
                  className="studio-btn studio-btn-secondary px-2.5 py-1.5 text-[12px]"
                  title="基于全局记忆和聊天记录主动发起一条消息"
                >
                  {proactiveLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  )}
                  <span>主动冒泡一条</span>
                </button>

                <button
                  type="button"
                  onClick={handleResetSession}
                  disabled={resettingSession}
                  className="studio-btn studio-btn-secondary px-2.5 py-1.5 text-[12px]"
                  title="清空此会话的上下文记忆（保留全局 memory.md）"
                >
                  {resettingSession ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RotateCcw className="w-3.5 h-3.5 text-muted" />
                  )}
                  <span>清空会话记忆</span>
                </button>

                <button
                  type="button"
                  onClick={() => loadMessages(selectedChat.id)}
                  disabled={loadingMessages}
                  className="studio-btn studio-btn-secondary w-8 h-8 p-0"
                  title="刷新消息"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${loadingMessages ? "animate-spin" : ""}`}
                  />
                </button>
              </div>
            </header>

            {/* Message Timeline */}
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-3.5">
              {loadingMessages && messages.length === 0 ? (
                <div className="h-full flex items-center justify-center gap-2 text-muted text-[12.5px]">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>正在加载消息记录...</span>
                </div>
              ) : messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center text-muted space-y-2">
                  <p className="text-[13px] text-secondary">暂无同步消息记录</p>
                  <p className="text-[11.5px] text-faint">
                    点击右上角刷新消息，或在下方输入框发送第一条消息。
                  </p>
                </div>
              ) : (
                messages.map((msg) => {
                  // System notice (type 10000)
                  if (msg.type === 10000) {
                    return (
                      <div key={msg.id} className="flex justify-center my-2">
                        <span className="px-3 py-1 rounded-full bg-surface-2 border border-hairline text-[11px] text-muted max-w-md text-center">
                          {msg.body || "系统消息"}
                        </span>
                      </div>
                    );
                  }

                  const outgoing = msg.direction === "outgoing";
                  const mediaNode = renderMediaBadge(msg);
                  const quoteText = msg.quote?.body || msg.quote?.text;

                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col animate-fade-up ${
                        outgoing ? "items-end" : "items-start"
                      }`}
                    >
                      {/* Sender Name & Timestamp */}
                      <div
                        className={`flex items-center gap-2 mb-1 px-1 text-[11px] text-faint ${
                          outgoing ? "flex-row-reverse" : "flex-row"
                        }`}
                      >
                        <span className="font-medium text-muted">
                          {outgoing
                            ? activeAccount?.alias || "YxY"
                            : msg.senderName ||
                              (selectedChat.kind === "group"
                                ? msg.senderId || "群成员"
                                : selectedChat.displayName)}
                        </span>
                        <span className="font-mono text-[10.5px]">
                          {formatShortTime(msg.createdAt)}
                        </span>
                      </div>

                      {/* Chat Bubble */}
                      <div
                        className={`max-w-[74%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed space-y-2 border ${
                          outgoing
                            ? "rounded-tr-sm bg-[var(--bubble-out-bg)] border-[var(--bubble-out-border)] text-primary"
                            : "rounded-tl-sm bg-[var(--bubble-in-bg)] border-[var(--bubble-in-border)] text-primary"
                        }`}
                      >
                        {/* Quote preview */}
                        {msg.quote && quoteText && (
                          <div className="pl-2.5 py-1 border-l-2 border-indigo-500/50 bg-surface-2/60 rounded-r-md text-[11.5px] text-muted">
                            {msg.quote.senderName && (
                              <span className="font-medium text-secondary mr-1">
                                {msg.quote.senderName}:
                              </span>
                            )}
                            <span className="line-clamp-2">{quoteText}</span>
                          </div>
                        )}

                        {/* Media Badges */}
                        {mediaNode}

                        {/* Link Card */}
                        {msg.link && (msg.link.title || msg.link.url) && (
                          <div className="p-2.5 rounded-lg bg-surface-2/80 border border-hairline space-y-1">
                            <div className="flex items-center gap-1.5 text-[12px] font-medium text-primary">
                              <Link2 className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                              <span className="truncate">
                                {msg.link.title || msg.link.url}
                              </span>
                            </div>
                            {msg.link.description && (
                              <p className="text-[11.5px] text-muted line-clamp-2">
                                {msg.link.description}
                              </p>
                            )}
                          </div>
                        )}

                        {/* Main Message Body */}
                        {msg.body && (
                          <div className="whitespace-pre-wrap break-words">
                            {msg.body}
                          </div>
                        )}

                        {/* Fallback if completely empty */}
                        {!msg.body && !mediaNode && !msg.link && (
                          <span className="text-[12px] text-muted font-mono">
                            [消息 type={msg.type}]
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={timelineEndRef} />
            </div>

            {/* Bottom Codex-style Command Composer */}
            <div className="px-5 pb-4 pt-2 shrink-0">
              {/* Optional AI Preview Banner */}
              {aiPreview && (
                <div className="mb-2.5 p-3 rounded-xl bg-surface border border-indigo-500/30 space-y-2 animate-fade-up">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-indigo-400">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>
                        {aiPreview.source === "proactive"
                          ? "AI 主动冒泡结果"
                          : "AI 生成回复结果"}
                      </span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setComposerText(aiPreview.text);
                          setAiPreview(null);
                          composerRef.current?.focus();
                        }}
                        className="studio-btn studio-btn-secondary px-2 py-0.5 text-[11px]"
                      >
                        填入输入框
                      </button>
                      {agentConfig.dryRun && (
                        <button
                          type="button"
                          onClick={() => handleSendText(aiPreview.text)}
                          disabled={sending}
                          className="studio-btn studio-btn-primary px-2 py-0.5 text-[11px]"
                        >
                          直接发送
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setAiPreview(null)}
                        className="text-faint hover:text-primary p-0.5"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="text-[12.5px] text-primary whitespace-pre-wrap leading-relaxed">
                    {aiPreview.text}
                  </p>
                </div>
              )}

              {/* Rounded Composer Card */}
              <div className="rounded-2xl bg-surface border border-strong focus-within:border-indigo-500/60 focus-within:ring-2 focus-within:ring-indigo-500/15 transition-all shadow-sm overflow-hidden">
                <textarea
                  ref={composerRef}
                  rows={2}
                  value={composerText}
                  onChange={(e) => setComposerText(e.target.value)}
                  onKeyDown={(e) => {
                    if (
                      e.key === "Enter" &&
                      !e.shiftKey &&
                      !e.nativeEvent.isComposing
                    ) {
                      e.preventDefault();
                      handleSendText();
                    }
                  }}
                  placeholder={`以 ${activeAccount?.alias || "YxY"} 身份发消息，或输入额外指示点击「AI 帮我生成回复」...`}
                  className="w-full resize-none bg-transparent px-4 pt-3 pb-2 text-[13px] text-primary placeholder:text-faint focus:outline-none max-h-40"
                />

                <div className="px-3 pb-2.5 pt-1 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleGenerateReply}
                      disabled={generating}
                      className="studio-btn studio-btn-secondary px-2.5 py-1.5 text-[12px]"
                      title={`使用当前 ${HARNESS_LABELS[agentConfig.activeHarness].label} 生成本轮回复`}
                    >
                      {generating ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400" />
                      ) : (
                        <Wand2 className="w-3.5 h-3.5 text-indigo-400" />
                      )}
                      <span>AI 帮我生成回复</span>
                    </button>

                    <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-mono text-faint">
                      <span>{HARNESS_LABELS[agentConfig.activeHarness].short}</span>
                      <span>·</span>
                      <span>Enter 发送 / Shift+Enter 换行</span>
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleSendText()}
                    disabled={sending || !composerText.trim()}
                    className="studio-btn studio-btn-primary px-3.5 py-1.5 text-[12px]"
                  >
                    {sending ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    <span>发送</span>
                  </button>
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Floating 4-State RBAC Role Menu Popover */}
      {roleMenu && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setRoleMenu(null)}
          />
          <div
            className="fixed z-50 w-[290px] rounded-xl bg-surface border border-strong p-1.5 space-y-0.5 animate-fade-up"
            style={{
              top: roleMenu.top,
              left: roleMenu.left,
              boxShadow: "var(--shadow-modal)",
            }}
          >
            <div className="px-2.5 py-1.5 border-b border-hairline mb-1">
              <div className="text-[11px] font-medium text-muted truncate">
                设置会话权限 · {roleMenu.chat.displayName || roleMenu.chat.id}
              </div>
            </div>
            {RBAC_OPTIONS.map((opt) => {
              const currentRole = getThreadRole(roleMenu.chat);
              const active = currentRole === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handleSetThreadRole(roleMenu.chat, opt.value)}
                  className={`w-full px-2.5 py-2 rounded-lg text-left transition-colors flex items-start justify-between gap-2 ${
                    active
                      ? "bg-surface-2 border border-strong"
                      : "border border-transparent hover:bg-[var(--bg-hover)]"
                  }`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${opt.dotClass}`}
                      />
                      <span className="text-[12.5px] font-medium text-primary">
                        {opt.label}
                      </span>
                    </div>
                    <p className="text-[11px] text-muted leading-snug pl-3.5">
                      {opt.desc}
                    </p>
                  </div>
                  {active && (
                    <Check className="w-3.5 h-3.5 text-indigo-400 shrink-0 mt-0.5" />
                  )}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};
