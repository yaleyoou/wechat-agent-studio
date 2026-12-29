import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  Ban,
  Bell,
  BellOff,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  CornerUpLeft,
  Cpu,
  Crown,
  FileText,
  Film,
  Image as ImageIcon,
  Link2,
  Loader2,
  MessageCircle,
  MessageSquare,
  Mic,
  Paperclip,
  PauseCircle,
  Pencil,
  Pin,
  PinOff,
  PlayCircle,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Shield,
  ShieldCheck,
  Smile,
  Sparkles,
  Square,
  Trash2,
  UserPlus,
  Users,
  Wand2,
  X,
} from "lucide-react";
import type {
  AgentConfig,
  AgentRuntimeState,
  HarnessId,
  HubStatus,
  ProviderProfile,
  StickerEntry,
  ThreadModelOverride,
  ThreadRole,
  WeChatAccount,
  WeChatChat,
  WeChatContact,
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
  stickers?: StickerEntry[];
  providers?: ProviderProfile[];
  externalSelect?: { threadId: string; seq: number } | null;
  onRefreshChats: () => Promise<void>;
  onMarkChatRead: (threadId: string) => Promise<void>;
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

function getPreviewableMediaKind(msg: WeChatMessage): "image" | "sticker" | null {
  if (msg.type === 47) return "sticker";
  if (msg.media && msg.media.length > 0) {
    for (const m of msg.media) {
      const kind = (m.kind || "").toLowerCase();
      if (kind.includes("sticker") || kind.includes("emoji")) return "sticker";
    }
    for (const m of msg.media) {
      const kind = (m.kind || m.contentType || "").toLowerCase();
      if (kind.includes("image") || kind.includes("img")) return "image";
    }
  }
  if (msg.type === 3) return "image";
  return null;
}

function isVoiceMessage(msg: WeChatMessage): boolean {
  if (msg.type === 34) return true;
  if (msg.media && msg.media.length > 0) {
    return msg.media.some((m) => {
      const kind = (m.kind || m.contentType || "").toLowerCase();
      return kind.includes("voice") || kind.includes("audio");
    });
  }
  return false;
}

function formatPauseStatus(pausedUntil: number | undefined, nowMs: number): string | null {
  if (!pausedUntil || pausedUntil <= nowMs) return null;
  const remainingMs = pausedUntil - nowMs;
  if (remainingMs > 365 * 24 * 60 * 60 * 1000) {
    return "已暂停";
  }
  const mins = Math.max(1, Math.ceil(remainingMs / 60_000));
  if (mins < 60) return `已暂停 ${mins}m`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `已暂停 ${hrs}h${rem}m` : `已暂停 ${hrs}h`;
}

function renderHighlightedText(text: string, query: string): React.ReactNode {
  const q = query.trim();
  if (!q) return text;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`(${escaped})`, "gi");
  const parts = text.split(regex);
  if (parts.length <= 1) return text;
  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <mark
        key={idx}
        className="bg-amber-400/35 text-primary rounded px-0.5 font-medium"
      >
        {part}
      </mark>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    ),
  );
}

function renderMediaBadge(
  msg: WeChatMessage,
  opts?: { skipImageSticker?: boolean; skipVoice?: boolean },
): React.ReactNode {
  const badges: Array<{ icon: React.ReactNode; label: string }> = [];

  if (msg.media && msg.media.length > 0) {
    for (const m of msg.media) {
      const kind = (m.kind || m.contentType || "").toLowerCase();
      if (kind.includes("sticker") || kind.includes("emoji")) {
        if (!opts?.skipImageSticker) {
          badges.push({ icon: <Smile className="w-3.5 h-3.5" />, label: "[表情包]" });
        }
      } else if (kind.includes("image") || kind.includes("img")) {
        if (!opts?.skipImageSticker) {
          badges.push({ icon: <ImageIcon className="w-3.5 h-3.5" />, label: m.filename ? `[图片] ${m.filename}` : "[图片]" });
        }
      } else if (kind.includes("voice") || kind.includes("audio")) {
        if (!opts?.skipVoice) {
          badges.push({ icon: <Mic className="w-3.5 h-3.5" />, label: "[语音]" });
        }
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
      if (!opts?.skipImageSticker) {
        badges.push({ icon: <ImageIcon className="w-3.5 h-3.5" />, label: "[图片]" });
      }
    } else if (msg.type === 34) {
      if (!opts?.skipVoice) {
        badges.push({ icon: <Mic className="w-3.5 h-3.5" />, label: "[语音]" });
      }
    } else if (msg.type === 47) {
      if (!opts?.skipImageSticker) {
        badges.push({ icon: <Smile className="w-3.5 h-3.5" />, label: "[表情包]" });
      }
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
  stickers = [],
  providers = [],
  externalSelect = null,
  onRefreshChats,
  onMarkChatRead,
  onUpdateAgentConfig,
  onOpenAuthModal,
  onNotify,
}) => {
  const [filterTab, setFilterTab] = useState<ChatFilterTab>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [virtualChats, setVirtualChats] = useState<Record<string, WeChatChat>>({});
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<WeChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMoreMessages, setLoadingMoreMessages] = useState(false);

  // Media preview, lightbox, voice transcription
  const [mediaPreviews, setMediaPreviews] = useState<
    Record<string, { loading?: boolean; dataUrl?: string; error?: string }>
  >({});
  const [voiceTexts, setVoiceTexts] = useState<
    Record<string, { loading?: boolean; text?: string; error?: string }>
  >({});
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  // Composer & media sending
  const [composerText, setComposerText] = useState("");
  const [sending, setSending] = useState(false);
  const [sendingMedia, setSendingMedia] = useState(false);
  const [stickerPickerOpen, setStickerPickerOpen] = useState(false);
  const [stickerQuery, setStickerQuery] = useState("");
  const [pendingPasteImage, setPendingPasteImage] = useState<{
    dataUrl: string;
    filename: string;
  } | null>(null);
  const [sendingPasteImage, setSendingPasteImage] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [proactiveLoading, setProactiveLoading] = useState(false);
  const [resettingSession, setResettingSession] = useState(false);
  const [abortingTurn, setAbortingTurn] = useState(false);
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

  // Pause AI per-thread dropdown + live ticker
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [pauseMenu, setPauseMenu] = useState<{ top: number; left: number } | null>(null);
  const [pausingThread, setPausingThread] = useState(false);

  // Per-thread Harness / Model override popover
  const [overrideMenu, setOverrideMenu] = useState<{ top: number; left: number } | null>(null);
  const [overrideMode, setOverrideMode] = useState<"inherit" | "custom">("inherit");
  const [overrideHarness, setOverrideHarness] = useState<HarnessId>("codex");
  const [overrideProviderId, setOverrideProviderId] = useState<string>("");
  const [overrideModel, setOverrideModel] = useState<string>("");
  const [overrideEffort, setOverrideEffort] = useState<
    "low" | "medium" | "high" | "xhigh" | ""
  >("");
  const [savingOverride, setSavingOverride] = useState(false);

  // In-thread keyword search
  const [threadSearchOpen, setThreadSearchOpen] = useState(false);
  const [threadSearchQuery, setThreadSearchQuery] = useState("");
  const [threadSearchFilterOnly, setThreadSearchFilterOnly] = useState(false);
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);

  // Right-click chat list context menu (WeChat-style)
  const [chatContextMenu, setChatContextMenu] = useState<{
    chat: WeChatChat;
    top: number;
    left: number;
  } | null>(null);

  // Manual quote reply target in composer
  const [replyQuote, setReplyQuote] = useState<{
    messageId: string;
    serverId?: string | null;
    senderName: string;
    preview: string;
  } | null>(null);

  // Rename Chat Modal state
  const [renameTarget, setRenameTarget] = useState<{
    id: string;
    originalName: string;
    kind?: string;
  } | null>(null);
  const [renameInput, setRenameInput] = useState("");
  const [syncWeChatRemark, setSyncWeChatRemark] = useState(false);
  const [renaming, setRenaming] = useState(false);

  // Whitelist Manager & Adder Modal state
  const [whitelistOpen, setWhitelistOpen] = useState(false);
  const [whitelistTab, setWhitelistTab] = useState<"current" | "contacts" | "manual">("contacts");
  const [contacts, setContacts] = useState<WeChatContact[]>([]);
  const [loadingContacts, setLoadingContacts] = useState(false);
  const [contactQuery, setContactQuery] = useState("");
  const [manualId, setManualId] = useState("");
  const [manualName, setManualName] = useState("");
  const [manualRole, setManualRole] = useState<ThreadRole>("friend");
  const [savingWhitelist, setSavingWhitelist] = useState(false);

  const timelineContainerRef = useRef<HTMLDivElement | null>(null);
  const timelineEndRef = useRef<HTMLDivElement | null>(null);
  const lastScrolledThreadRef = useRef<string | null>(null);
  const skipAutoScrollRef = useRef(false);
  const hasLoadedOlderRef = useRef(false);
  const selectedThreadIdRef = useRef<string | null>(null);
  selectedThreadIdRef.current = selectedThreadId;
  const lastExternalSeqRef = useRef<number>(0);
  const mediaRequestedRef = useRef<Set<string>>(new Set());
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const threadSearchInputRef = useRef<HTMLInputElement | null>(null);
  const messageRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const activeAccount =
    accounts.find((a) => a.id === hubStatus.activeAccountId) ||
    accounts.find((a) => a.authenticated) ||
    null;
  const isWeChatReady = Boolean(hubStatus.healthy && activeAccount?.authenticated);

  const getDisplayName = useCallback(
    (threadId: string, fallbackName?: string | null): string => {
      const alias = agentConfig.threadAliases?.[threadId]?.trim();
      if (alias) return alias;
      if (fallbackName && fallbackName.trim()) return fallbackName.trim();
      return threadId;
    },
    [agentConfig.threadAliases],
  );

  const getThreadRoleById = useCallback(
    (threadId: string, kind?: string): RbacRoleState => {
      const isGroup = isGroupThreadId(threadId, kind);
      const inExplicitList = isGroup
        ? agentConfig.allowGroupThreads.includes(threadId)
        : agentConfig.allowDirectThreads.includes(threadId);
      if (inExplicitList) {
        return agentConfig.threadRoles?.[threadId] || (isGroup ? "guest" : "friend");
      }
      if (!isGroup && agentConfig.allowAllDirect) {
        return agentConfig.threadRoles?.[threadId] || "guest";
      }
      return "ignore";
    },
    [agentConfig],
  );

  const getThreadRole = useCallback(
    (chat: WeChatChat): RbacRoleState => getThreadRoleById(chat.id, chat.kind),
    [getThreadRoleById],
  );

  const loadContacts = useCallback(async () => {
    if (!window.studio || !isWeChatReady) return;
    setLoadingContacts(true);
    try {
      const list = await window.studio.listContacts();
      setContacts(Array.isArray(list) ? list : []);
    } catch (err) {
      onNotify("error", `拉取微信通讯录失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setLoadingContacts(false);
    }
  }, [isWeChatReady, onNotify]);

  useEffect(() => {
    if (whitelistOpen && isWeChatReady && contacts.length === 0) {
      loadContacts();
    }
  }, [whitelistOpen, isWeChatReady, contacts.length, loadContacts]);

  // Keep pause countdown fresh every 30s and on config updates
  useEffect(() => {
    setNowMs(Date.now());
  }, [agentConfig.pausedThreads]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // Reset virtual chats when switching active WeChat account
  useEffect(() => {
    setVirtualChats({});
  }, [hubStatus.activeAccountId]);

  // Unified keyboard shortcuts: Cmd/Ctrl+F for in-thread search & Escape priority closing
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "f") {
        if (!selectedThreadId) return;
        e.preventDefault();
        setThreadSearchOpen(true);
        requestAnimationFrame(() => {
          threadSearchInputRef.current?.focus();
          threadSearchInputRef.current?.select();
        });
        return;
      }
      if (e.key === "Escape") {
        if (lightboxUrl) setLightboxUrl(null);
        else if (renameTarget) setRenameTarget(null);
        else if (whitelistOpen) setWhitelistOpen(false);
        else if (roleMenu) setRoleMenu(null);
        else if (pauseMenu) setPauseMenu(null);
        else if (overrideMenu) setOverrideMenu(null);
        else if (stickerPickerOpen) setStickerPickerOpen(false);
        else if (threadSearchOpen) {
          setThreadSearchOpen(false);
          setThreadSearchQuery("");
          setThreadSearchFilterOnly(false);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    selectedThreadId,
    lightboxUrl,
    renameTarget,
    whitelistOpen,
    roleMenu,
    pauseMenu,
    overrideMenu,
    stickerPickerOpen,
    threadSearchOpen,
  ]);

  const openRenameModal = (
    target: { id: string; originalName: string; kind?: string },
    e?: React.MouseEvent,
  ) => {
    if (e) e.stopPropagation();
    const currentAlias = agentConfig.threadAliases?.[target.id] || "";
    setRenameTarget(target);
    setRenameInput(currentAlias || target.originalName || "");
    setSyncWeChatRemark(false);
  };

  const handleSaveRename = async (e?: React.FormEvent, clearAlias = false) => {
    if (e) e.preventDefault();
    if (!renameTarget || renaming) return;
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法保存会话名称");
      return;
    }
    const nextName = clearAlias ? "" : renameInput.trim();
    setRenaming(true);
    try {
      const res = await window.studio.renameChat(
        renameTarget.id,
        nextName,
        syncWeChatRemark && renameTarget.id !== "filehelper",
      );
      if (res.warning) {
        onNotify("warn", `已更新本地显示名，但同步微信备注失败：${res.warning}`);
      } else if (nextName) {
        onNotify(
          "success",
          res.syncedToWeChat
            ? `已重命名为「${nextName}」并同步微信备注`
            : `已重命名为「${nextName}」`,
        );
      } else {
        onNotify("info", "已恢复会话默认名称");
      }
      setRenameTarget(null);
      if (res.syncedToWeChat) {
        await onRefreshChats();
      }
    } catch (err) {
      onNotify("error", `重命名失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setRenaming(false);
    }
  };

  // Close floating header popovers on window resize
  useEffect(() => {
    if (!roleMenu && !pauseMenu && !overrideMenu) return;
    const onResize = () => {
      setRoleMenu(null);
      setPauseMenu(null);
      setOverrideMenu(null);
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
    };
  }, [roleMenu, pauseMenu, overrideMenu]);

  const openRoleMenu = (chat: WeChatChat, e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setPauseMenu(null);
    setOverrideMenu(null);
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

  const openPauseMenu = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setRoleMenu(null);
    setOverrideMenu(null);
    if (pauseMenu) {
      setPauseMenu(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 216;
    const left = Math.max(
      12,
      Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 12),
    );
    const top = rect.bottom + 6;
    setPauseMenu({ top, left });
  };

  const openOverrideMenu = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setRoleMenu(null);
    setPauseMenu(null);
    if (overrideMenu) {
      setOverrideMenu(null);
      return;
    }
    if (!selectedChat) return;
    const cur = agentConfig.threadOverrides?.[selectedChat.id];
    const hasCur = Boolean(
      cur && (cur.harness || cur.providerId || cur.model || cur.reasoningEffort),
    );
    const curRole = getThreadRole(selectedChat);
    const roleOv = curRole !== "ignore" ? agentConfig.threadOverrides?.[`role:${curRole}`] : undefined;
    setOverrideMode(hasCur ? "custom" : "inherit");
    setOverrideHarness(cur?.harness || roleOv?.harness || agentConfig.activeHarness);
    setOverrideProviderId(cur?.providerId || "");
    setOverrideModel(cur?.model || "");
    setOverrideEffort(cur?.reasoningEffort || "");

    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 316;
    const left = Math.max(
      12,
      Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 12),
    );
    const top = rect.bottom + 6;
    setOverrideMenu({ top, left });
  };

  // Check whether a chat box was deleted/hidden by user and has no newer message since
  const isChatHidden = useCallback(
    (chat: WeChatChat): boolean => {
      const hiddenAt = agentConfig.hiddenThreads?.[chat.id];
      if (!hiddenAt) return false;
      const lastMsgMs = parseMessageTimeMs(chat.lastMessage?.createdAt);
      if (lastMsgMs > hiddenAt) return false;
      return true;
    },
    [agentConfig.hiddenThreads],
  );

  // Merge real chats with virtual chats started from Contacts / Whitelist / externalSelect, filtering deleted chat boxes
  const mergedChats = useMemo(() => {
    const visibleReal = chats.filter((c) => !isChatHidden(c));
    const realIds = new Set(visibleReal.map((c) => c.id));
    const extras = Object.values(virtualChats).filter(
      (vc) => !realIds.has(vc.id) && !isChatHidden(vc),
    );
    return [...extras, ...visibleReal];
  }, [chats, virtualChats, isChatHidden]);

  const unhideThread = useCallback(
    async (threadId: string) => {
      if (!agentConfig.hiddenThreads?.[threadId]) return;
      const nextHidden: Record<string, number> = { ...(agentConfig.hiddenThreads || {}) };
      delete nextHidden[threadId];
      await onUpdateAgentConfig({ hiddenThreads: nextHidden });
    },
    [agentConfig.hiddenThreads, onUpdateAgentConfig],
  );

  const handleDeleteChatBox = useCallback(
    async (chat: WeChatChat) => {
      setChatContextMenu(null);
      const shownName = getDisplayName(chat.id, chat.displayName);
      const lastMsgMs = parseMessageTimeMs(chat.lastMessage?.createdAt);
      const hideTs = Math.max(Date.now(), lastMsgMs + 1000);
      const nextHidden: Record<string, number> = {
        ...(agentConfig.hiddenThreads || {}),
        [chat.id]: hideTs,
      };
      setVirtualChats((prev) => {
        if (!prev[chat.id]) return prev;
        const next = { ...prev };
        delete next[chat.id];
        return next;
      });
      if (selectedThreadId === chat.id) {
        const remaining = mergedChats.filter((c) => c.id !== chat.id);
        setSelectedThreadId(remaining[0]?.id ?? null);
      }
      if (chat.unreadCount > 0) {
        void onMarkChatRead(chat.id);
      }
      await onUpdateAgentConfig({ hiddenThreads: nextHidden });
      onNotify("info", `已删除「${shownName}」的聊天框（收到新消息时会自动恢复）`);
    },
    [
      agentConfig.hiddenThreads,
      getDisplayName,
      mergedChats,
      onMarkChatRead,
      onNotify,
      onUpdateAgentConfig,
      selectedThreadId,
    ],
  );

  const handleTogglePinChat = useCallback(
    async (chat: WeChatChat) => {
      setChatContextMenu(null);
      if (!window.studio) {
        onNotify("warn", "浏览器预览模式无法置顶会话");
        return;
      }
      const nextPinned = !chat.pinned;
      try {
        await window.studio.pinChat(chat.id, nextPinned);
        onNotify("success", nextPinned ? "已置顶聊天" : "已取消置顶");
        await onRefreshChats();
      } catch (err) {
        onNotify("error", `操作失败：${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [onNotify, onRefreshChats],
  );

  const handleToggleMuteChat = useCallback(
    async (chat: WeChatChat) => {
      setChatContextMenu(null);
      if (!window.studio) {
        onNotify("warn", "浏览器预览模式无法修改免打扰");
        return;
      }
      const nextMuted = !chat.muted;
      try {
        await window.studio.muteChat(chat.id, nextMuted);
        onNotify("success", nextMuted ? "已开启消息免打扰" : "已取消消息免打扰");
        await onRefreshChats();
      } catch (err) {
        onNotify("error", `操作失败：${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [onNotify, onRefreshChats],
  );

  const handleResetChatSessionById = useCallback(
    async (chat: WeChatChat) => {
      setChatContextMenu(null);
      if (!window.studio) return;
      try {
        await window.studio.resetSession(chat.id);
        onNotify("success", `已清空「${getDisplayName(chat.id, chat.displayName)}」的 AI 短期上下文`);
      } catch (err) {
        onNotify("error", `清空失败：${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [getDisplayName, onNotify],
  );

  const openChatContextMenu = useCallback((chat: WeChatChat, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setRoleMenu(null);
    setPauseMenu(null);
    setOverrideMenu(null);
    const menuWidth = 224;
    const menuHeight = 310;
    const left = Math.max(8, Math.min(e.clientX, window.innerWidth - menuWidth - 8));
    const top = Math.max(8, Math.min(e.clientY, window.innerHeight - menuHeight - 8));
    setChatContextMenu({ chat, top, left });
  }, []);

  const startChatWith = useCallback(
    (target: { id: string; displayName?: string | null; kind?: string }) => {
      const cleanId = target.id.trim();
      if (!cleanId) return;
      void unhideThread(cleanId);
      const existing = chats.find((c) => c.id === cleanId);
      if (!existing) {
        const kind = isGroupThreadId(cleanId, target.kind) ? "group" : "direct";
        const contact = contacts.find((c) => c.id === cleanId);
        const displayName =
          (target.displayName && target.displayName.trim()) ||
          contact?.displayName ||
          agentConfig.threadAliases?.[cleanId] ||
          cleanId;
        setVirtualChats((prev) => ({
          ...prev,
          [cleanId]: prev[cleanId] || {
            id: cleanId,
            kind,
            displayName,
            unreadCount: 0,
            muted: false,
            pinned: false,
            lastMessage: null,
          },
        }));
      }
      setFilterTab("all");
      setSearchQuery("");
      setWhitelistOpen(false);
      setSelectedThreadId(cleanId);
    },
    [chats, contacts, agentConfig.threadAliases, unhideThread],
  );

  const filteredChats = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return mergedChats.filter((chat) => {
      if (filterTab === "direct" && chat.kind === "group") return false;
      if (filterTab === "group" && chat.kind !== "group") return false;
      if (!q) return true;
      const shownName = getDisplayName(chat.id, chat.displayName).toLowerCase();
      return (
        shownName.includes(q) ||
        chat.displayName.toLowerCase().includes(q) ||
        chat.id.toLowerCase().includes(q) ||
        (chat.lastMessage?.text || "").toLowerCase().includes(q)
      );
    });
  }, [mergedChats, filterTab, searchQuery, getDisplayName]);

  const whitelistedItems = useMemo(() => {
    const chatMap = new Map(mergedChats.map((c) => [c.id, c]));
    const contactMap = new Map(contacts.map((c) => [c.id, c]));
    const idSet = new Set<string>([
      ...agentConfig.allowDirectThreads,
      ...agentConfig.allowGroupThreads,
    ]);
    return Array.from(idSet).map((id) => {
      const chat = chatMap.get(id);
      const contact = contactMap.get(id);
      const kind = isGroupThreadId(id, chat?.kind || contact?.kind) ? "group" : "direct";
      const originalName = chat?.displayName || contact?.displayName || id;
      const displayName = getDisplayName(id, originalName);
      const role = getThreadRoleById(id, kind);
      return { id, kind, originalName, displayName, role };
    });
  }, [
    agentConfig.allowDirectThreads,
    agentConfig.allowGroupThreads,
    mergedChats,
    contacts,
    getDisplayName,
    getThreadRoleById,
  ]);

  const filteredContacts = useMemo(() => {
    const q = contactQuery.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter((c) => {
      const shown = getDisplayName(c.id, c.displayName).toLowerCase();
      const hay = `${shown} ${c.displayName} ${c.nickname || ""} ${c.remark || ""} ${c.alias || ""} ${c.id}`.toLowerCase();
      return hay.includes(q);
    });
  }, [contacts, contactQuery, getDisplayName]);

  const counts = useMemo(() => {
    let direct = 0;
    let group = 0;
    for (const c of mergedChats) {
      if (c.kind === "group") group++;
      else direct++;
    }
    return { all: mergedChats.length, direct, group };
  }, [mergedChats]);

  // Select first chat automatically if none selected or active account changed
  useEffect(() => {
    if (externalSelect?.threadId && externalSelect.seq !== lastExternalSeqRef.current) {
      return;
    }
    if (mergedChats.length === 0) {
      if (selectedThreadId !== null) setSelectedThreadId(null);
      return;
    }
    if (!selectedThreadId || !mergedChats.some((c) => c.id === selectedThreadId)) {
      setSelectedThreadId(mergedChats[0].id);
    }
  }, [mergedChats, selectedThreadId, externalSelect]);

  // Honor external thread selection (e.g. desktop notification click)
  useEffect(() => {
    if (!externalSelect?.threadId) return;
    lastExternalSeqRef.current = externalSelect.seq;
    const cleanId = externalSelect.threadId.trim();
    if (!cleanId) return;
    void unhideThread(cleanId);
    const existing = chats.find((c) => c.id === cleanId);
    if (!existing) {
      const kind = isGroupThreadId(cleanId) ? "group" : "direct";
      const contact = contacts.find((c) => c.id === cleanId);
      const displayName =
        contact?.displayName ||
        agentConfig.threadAliases?.[cleanId] ||
        cleanId;
      setVirtualChats((prev) => ({
        ...prev,
        [cleanId]: prev[cleanId] || {
          id: cleanId,
          kind,
          displayName,
          unreadCount: 0,
          muted: false,
          pinned: false,
          lastMessage: null,
        },
      }));
    }
    setFilterTab("all");
    setSearchQuery("");
    setSelectedThreadId(cleanId);
  }, [externalSelect?.threadId, externalSelect?.seq]);

  const selectedChat = useMemo(
    () => mergedChats.find((c) => c.id === selectedThreadId) || null,
    [mergedChats, selectedThreadId],
  );

  const loadMessages = useCallback(
    async (threadId: string, silent = false) => {
      if (!window.studio) {
        setMessages([]);
        setNextCursor(null);
        return;
      }
      if (!silent) {
        setLoadingMessages(true);
        hasLoadedOlderRef.current = false;
      }
      try {
        const page = await window.studio.listMessagesPage(threadId, { limit: 60 });
        if (selectedThreadIdRef.current !== threadId) return;
        const freshItems = Array.isArray(page?.items) ? page.items : [];
        if (silent) {
          setMessages((prev) => {
            const map = new Map<string, WeChatMessage>();
            for (const m of prev) map.set(m.id, m);
            for (const m of freshItems) map.set(m.id, m);
            return sortMessagesChronological(Array.from(map.values()));
          });
          if (!hasLoadedOlderRef.current) {
            setNextCursor(page?.nextCursor ?? null);
          }
        } else {
          setMessages(sortMessagesChronological(freshItems));
          setNextCursor(page?.nextCursor ?? null);
        }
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

  const handleLoadOlderMessages = async () => {
    if (!selectedChat || !nextCursor || loadingMoreMessages || !window.studio) return;
    const threadId = selectedChat.id;
    const container = timelineContainerRef.current;
    const prevScrollHeight = container?.scrollHeight ?? 0;
    const prevScrollTop = container?.scrollTop ?? 0;

    setLoadingMoreMessages(true);
    try {
      const page = await window.studio.listMessagesPage(threadId, {
        limit: 60,
        cursor: nextCursor,
      });
      if (selectedThreadIdRef.current !== threadId) return;
      const olderItems = Array.isArray(page?.items) ? page.items : [];
      hasLoadedOlderRef.current = true;
      skipAutoScrollRef.current = true;
      setMessages((prev) => {
        const map = new Map<string, WeChatMessage>();
        for (const m of olderItems) map.set(m.id, m);
        for (const m of prev) map.set(m.id, m);
        return sortMessagesChronological(Array.from(map.values()));
      });
      setNextCursor(page?.nextCursor ?? null);
      requestAnimationFrame(() => {
        skipAutoScrollRef.current = false;
        const el = timelineContainerRef.current;
        if (el) {
          const delta = el.scrollHeight - prevScrollHeight;
          el.scrollTop = prevScrollTop + Math.max(0, delta);
        }
      });
    } catch (err) {
      onNotify("error", `加载更早消息失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setLoadingMoreMessages(false);
    }
  };

  const loadMediaPreview = useCallback(
    async (
      threadId: string,
      messageId: string,
      kindHint: "image" | "sticker",
      force = false,
    ) => {
      if (!window.studio) return;
      const key = `${threadId}:${messageId}`;
      if (!force && mediaRequestedRef.current.has(key)) return;
      mediaRequestedRef.current.add(key);
      setMediaPreviews((prev) => ({
        ...prev,
        [key]: { loading: true },
      }));
      try {
        const res = await window.studio.getMessageMediaPreview(threadId, messageId, kindHint);
        if (res.ok && res.dataUrl) {
          setMediaPreviews((prev) => ({
            ...prev,
            [key]: { loading: false, dataUrl: res.dataUrl },
          }));
        } else {
          setMediaPreviews((prev) => ({
            ...prev,
            [key]: { loading: false, error: res.error || "加载失败" },
          }));
        }
      } catch (err) {
        setMediaPreviews((prev) => ({
          ...prev,
          [key]: {
            loading: false,
            error: err instanceof Error ? err.message : String(err),
          },
        }));
      }
    },
    [],
  );

  // Auto-load previews for the latest 10 image/sticker messages in the active thread
  useEffect(() => {
    if (!selectedThreadId || !isWeChatReady || !window.studio || messages.length === 0) return;
    const latestTargets: Array<{ id: string; kind: "image" | "sticker" }> = [];
    for (let i = messages.length - 1; i >= 0 && latestTargets.length < 10; i--) {
      const m = messages[i];
      if (m.threadId && m.threadId !== selectedThreadId) continue;
      const kind = getPreviewableMediaKind(m);
      if (kind) latestTargets.push({ id: m.id, kind });
    }
    const pending = latestTargets.filter(
      (item) => !mediaRequestedRef.current.has(`${selectedThreadId}:${item.id}`),
    );
    if (pending.length === 0) return;

    let cancelled = false;
    (async () => {
      let idx = 0;
      const worker = async () => {
        while (!cancelled && idx < pending.length) {
          const item = pending[idx++];
          await loadMediaPreview(selectedThreadId, item.id, item.kind, false);
        }
      };
      await Promise.all(
        Array.from({ length: Math.min(3, pending.length) }, worker),
      );
    })();

    return () => {
      cancelled = true;
    };
  }, [messages, selectedThreadId, isWeChatReady, loadMediaPreview]);

  const handleTranscribeVoice = async (messageId: string) => {
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法转写语音");
      return;
    }
    setVoiceTexts((prev) => ({
      ...prev,
      [messageId]: { ...prev[messageId], loading: true, error: undefined },
    }));
    try {
      const res = await window.studio.transcribeMessageVoice(messageId);
      if (res.ok && res.text) {
        setVoiceTexts((prev) => ({
          ...prev,
          [messageId]: { loading: false, text: res.text },
        }));
      } else {
        setVoiceTexts((prev) => ({
          ...prev,
          [messageId]: { loading: false, error: res.error || "语音转文字失败" },
        }));
      }
    } catch (err) {
      setVoiceTexts((prev) => ({
        ...prev,
        [messageId]: {
          loading: false,
          error: err instanceof Error ? err.message : String(err),
        },
      }));
    }
  };

  useEffect(() => {
    setAiPreview(null);
    setNextCursor(null);
    setStickerPickerOpen(false);
    setPauseMenu(null);
    setOverrideMenu(null);
    setChatContextMenu(null);
    setPendingPasteImage(null);
    setReplyQuote(null);
    setThreadSearchOpen(false);
    setThreadSearchQuery("");
    setThreadSearchFilterOnly(false);
    setActiveMatchIdx(0);
    hasLoadedOlderRef.current = false;
    messageRefs.current = {};
    setMessages([]);
    if (selectedThreadId && isWeChatReady) {
      loadMessages(selectedThreadId);
    }
  }, [selectedThreadId, isWeChatReady, loadMessages]);

  // React to live committed messages for active thread
  useEffect(() => {
    if (lastCommitted && lastCommitted.threadId === selectedThreadId) {
      loadMessages(selectedThreadId, true);
      if (document.visibilityState === "visible" && document.hasFocus()) {
        void onMarkChatRead(selectedThreadId);
      }
    }
  }, [lastCommitted, selectedThreadId, loadMessages, onMarkChatRead]);

  // Auto-unhide a previously deleted chat box as soon as a live message arrives for it
  useEffect(() => {
    if (!lastCommitted?.threadId) return;
    if (agentConfig.hiddenThreads?.[lastCommitted.threadId]) {
      void unhideThread(lastCommitted.threadId);
    }
  }, [lastCommitted?.threadId, lastCommitted?.seq, agentConfig.hiddenThreads, unhideThread]);

  // Close context menu on Escape
  useEffect(() => {
    if (!chatContextMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setChatContextMenu(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [chatContextMenu]);

  // Automatically clear unread badge when viewing a chat with unread messages
  useEffect(() => {
    if (!isWeChatReady || !selectedChat || selectedChat.unreadCount <= 0) return;
    if (document.visibilityState !== "visible") return;
    void onMarkChatRead(selectedChat.id);
  }, [isWeChatReady, selectedChat?.id, selectedChat?.unreadCount, onMarkChatRead]);

  // Also clear unread badge for the currently open chat when window regains focus
  useEffect(() => {
    const syncReadOnFocus = () => {
      if (
        isWeChatReady &&
        selectedChat &&
        selectedChat.unreadCount > 0 &&
        document.visibilityState === "visible"
      ) {
        void onMarkChatRead(selectedChat.id);
      }
    };
    window.addEventListener("focus", syncReadOnFocus);
    document.addEventListener("visibilitychange", syncReadOnFocus);
    return () => {
      window.removeEventListener("focus", syncReadOnFocus);
      document.removeEventListener("visibilitychange", syncReadOnFocus);
    };
  }, [isWeChatReady, selectedChat, onMarkChatRead]);

  useEffect(() => {
    if (!selectedThreadId || messages.length === 0) return;
    if (skipAutoScrollRef.current) {
      skipAutoScrollRef.current = false;
      return;
    }
    const isThreadSwitch = lastScrolledThreadRef.current !== selectedThreadId;
    if (!isThreadSwitch && threadSearchOpen && threadSearchQuery.trim()) {
      return;
    }
    lastScrolledThreadRef.current = selectedThreadId;
    timelineEndRef.current?.scrollIntoView({
      behavior: isThreadSwitch ? "auto" : "smooth",
    });
  }, [messages.length, selectedThreadId, threadSearchOpen, threadSearchQuery]);

  // In-thread keyword search matches & jump
  const searchMatches = useMemo(() => {
    const q = threadSearchQuery.trim().toLowerCase();
    if (!threadSearchOpen || !q) return [] as string[];
    const matched: string[] = [];
    for (const msg of messages) {
      const transcript = voiceTexts[msg.id]?.text || "";
      const hay = [
        msg.body || "",
        msg.quote?.body || "",
        msg.quote?.text || "",
        msg.link?.title || "",
        msg.link?.description || "",
        msg.senderName || "",
        transcript,
      ]
        .join(" ")
        .toLowerCase();
      if (hay.includes(q)) matched.push(msg.id);
    }
    return matched;
  }, [messages, threadSearchOpen, threadSearchQuery, voiceTexts]);

  const searchMatchSet = useMemo(() => new Set(searchMatches), [searchMatches]);

  useEffect(() => {
    if (searchMatches.length === 0) {
      setActiveMatchIdx(0);
    } else {
      setActiveMatchIdx(searchMatches.length - 1);
    }
  }, [threadSearchQuery, searchMatches.length]);

  const activeMatchId =
    threadSearchOpen && threadSearchQuery.trim() && searchMatches.length > 0
      ? searchMatches[Math.min(activeMatchIdx, searchMatches.length - 1)] || null
      : null;

  useEffect(() => {
    if (!activeMatchId) return;
    const el = messageRefs.current[activeMatchId];
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [activeMatchId, activeMatchIdx]);

  const jumpSearchMatch = (delta: number) => {
    if (searchMatches.length === 0) return;
    setActiveMatchIdx((prev) => (prev + delta + searchMatches.length) % searchMatches.length);
  };

  const visibleMessages = useMemo(() => {
    if (threadSearchOpen && threadSearchFilterOnly && threadSearchQuery.trim()) {
      return messages.filter((m) => searchMatchSet.has(m.id));
    }
    return messages;
  }, [messages, threadSearchOpen, threadSearchFilterOnly, threadSearchQuery, searchMatchSet]);

  const filteredStickers = useMemo(() => {
    const q = stickerQuery.trim().toLowerCase();
    if (!q) return stickers;
    return stickers.filter((s) => {
      const hay = `${s.meaning || ""} ${(s.tags || []).join(" ")} ${s.id}`.toLowerCase();
      return hay.includes(q);
    });
  }, [stickers, stickerQuery]);

  const handleSetRoleById = async (
    target: { id: string; displayName?: string; kind?: string },
    nextRole: RbacRoleState,
    optionalAlias?: string,
  ) => {
    setRoleMenu(null);
    const id = target.id.trim();
    if (!id) return;
    const isGroup = isGroupThreadId(id, target.kind);
    const nextRoles: Record<string, ThreadRole> = {
      ...(agentConfig.threadRoles || {}),
    };
    const nextAliases: Record<string, string> = {
      ...(agentConfig.threadAliases || {}),
    };
    if (optionalAlias && optionalAlias.trim()) {
      nextAliases[id] = optionalAlias.trim();
    }
    const labelName = nextAliases[id] || target.displayName || id;

    if (nextRole === "ignore") {
      delete nextRoles[id];
      const nextDirect = agentConfig.allowDirectThreads.filter((x) => x !== id);
      const nextGroup = agentConfig.allowGroupThreads.filter((x) => x !== id);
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
        onNotify("info", `已将「${labelName}」移出白名单`);
      }
      return;
    }

    nextRoles[id] = nextRole;
    const nextDirect = isGroup
      ? agentConfig.allowDirectThreads.filter((x) => x !== id)
      : agentConfig.allowDirectThreads.includes(id)
        ? agentConfig.allowDirectThreads
        : [...agentConfig.allowDirectThreads, id];
    const nextGroup = isGroup
      ? agentConfig.allowGroupThreads.includes(id)
        ? agentConfig.allowGroupThreads
        : [...agentConfig.allowGroupThreads, id]
      : agentConfig.allowGroupThreads.filter((x) => x !== id);

    await onUpdateAgentConfig({
      allowDirectThreads: nextDirect,
      allowGroupThreads: nextGroup,
      threadRoles: nextRoles,
      ...(optionalAlias && optionalAlias.trim() ? { threadAliases: nextAliases } : {}),
    });
    onNotify(
      "success",
      `已将「${labelName}」加入白名单（${RBAC_META[nextRole].label}）`,
    );
  };

  const handleSetThreadRole = async (chat: WeChatChat, nextRole: RbacRoleState) => {
    await handleSetRoleById(
      { id: chat.id, displayName: getDisplayName(chat.id, chat.displayName), kind: chat.kind },
      nextRole,
    );
  };

  const handleManualAddWhitelist = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = manualId.trim();
    if (!id) {
      onNotify("warn", "请输入微信 ID（如 wxid_xxx、xxx@chatroom 或 filehelper）");
      return;
    }
    setSavingWhitelist(true);
    try {
      await handleSetRoleById({ id, displayName: manualName.trim() || id }, manualRole, manualName);
      setManualId("");
      setManualName("");
      setWhitelistTab("current");
    } finally {
      setSavingWhitelist(false);
    }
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
      const quotePayload = replyQuote
        ? {
            messageId: replyQuote.messageId,
            ...(replyQuote.serverId ? { serverId: replyQuote.serverId } : {}),
          }
        : undefined;
      const res = await window.studio.sendText(selectedChat.id, text, quotePayload);
      if (res.ok) {
        if (overrideText === undefined) setComposerText("");
        setReplyQuote(null);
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

  const handleSendImageFile = async () => {
    if (!selectedChat || sendingMedia) return;
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法发送图片");
      return;
    }
    setSendingMedia(true);
    try {
      const quotePayload = replyQuote
        ? {
            messageId: replyQuote.messageId,
            ...(replyQuote.serverId ? { serverId: replyQuote.serverId } : {}),
          }
        : undefined;
      const res = await window.studio.sendImageFile(selectedChat.id, undefined, quotePayload);
      if (res.canceled) return;
      if (res.ok) {
        setReplyQuote(null);
        onNotify("success", "图片已发送");
        await loadMessages(selectedChat.id, true);
        void onRefreshChats();
      } else {
        onNotify("error", res.error || "发送图片失败");
      }
    } catch (err) {
      onNotify("error", `发送图片失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSendingMedia(false);
    }
  };

  const handleSendAttachmentFile = async () => {
    if (!selectedChat || sendingMedia) return;
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法发送文件");
      return;
    }
    setSendingMedia(true);
    try {
      const res = await window.studio.sendAttachmentFile(selectedChat.id);
      if (res.canceled) return;
      if (res.ok) {
        onNotify("success", "文件已发送");
        await loadMessages(selectedChat.id, true);
        void onRefreshChats();
      } else {
        onNotify("error", res.error || "发送文件失败");
      }
    } catch (err) {
      onNotify("error", `发送文件失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSendingMedia(false);
    }
  };

  const handleSendSticker = async (sticker: StickerEntry) => {
    if (!selectedChat || sendingMedia) return;
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法发送表情包");
      return;
    }
    setStickerPickerOpen(false);
    setSendingMedia(true);
    try {
      const res = await window.studio.sendSticker(selectedChat.id, sticker.id);
      if (res.ok) {
        await loadMessages(selectedChat.id, true);
        void onRefreshChats();
      } else {
        onNotify("error", "发送表情包失败");
      }
    } catch (err) {
      onNotify("error", `发送表情包失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSendingMedia(false);
    }
  };

  const handleComposerPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items || items.length === 0) return;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.type && item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (!file) continue;
        e.preventDefault();
        const ext = item.type.split("/")[1]?.split(";")[0] || "png";
        const filename =
          file.name && file.name !== "image.png"
            ? file.name
            : `screenshot-${Date.now()}.${ext}`;
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === "string") {
            setPendingPasteImage({ dataUrl: reader.result, filename });
          }
        };
        reader.readAsDataURL(file);
        return;
      }
    }
  };

  const handleSendClipboardImage = async () => {
    if (!selectedChat || !pendingPasteImage || sendingPasteImage) return;
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法发送剪贴板截图");
      return;
    }
    setSendingPasteImage(true);
    try {
      const quotePayload = replyQuote
        ? {
            messageId: replyQuote.messageId,
            ...(replyQuote.serverId ? { serverId: replyQuote.serverId } : {}),
          }
        : undefined;
      const res = await window.studio.sendClipboardImage(
        selectedChat.id,
        pendingPasteImage.dataUrl,
        pendingPasteImage.filename,
        quotePayload,
      );
      if (res.ok) {
        setPendingPasteImage(null);
        setReplyQuote(null);
        onNotify("success", "截图已发送");
        await loadMessages(selectedChat.id, true);
        void onRefreshChats();
      } else {
        onNotify("error", res.error || "发送截图失败");
      }
    } catch (err) {
      onNotify("error", `发送截图失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSendingPasteImage(false);
    }
  };

  const handlePauseThreadAi = async (minutes: number | "forever") => {
    if (!selectedChat || pausingThread) return;
    setPauseMenu(null);
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法暂停后台 AI 接管");
      return;
    }
    setPausingThread(true);
    try {
      await window.studio.pauseThreadAi(selectedChat.id, minutes);
      setNowMs(Date.now());
      if (minutes === "forever") {
        onNotify("info", "已暂停本会话 AI 接管（直到手动恢复）");
      } else if (minutes > 0) {
        onNotify("info", `已暂停本会话 AI 接管 ${minutes} 分钟`);
      } else {
        onNotify("success", "已立即恢复本会话 AI 接管");
      }
    } catch (err) {
      onNotify("error", `更新暂停状态失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setPausingThread(false);
    }
  };

  const handleAbortThreadTurn = async () => {
    if (!selectedChat || abortingTurn) return;
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无运行中的 AI 任务");
      return;
    }
    setAbortingTurn(true);
    try {
      const res = await window.studio.abortThreadTurn(selectedChat.id);
      if (res.aborted) {
        onNotify("info", "已中止本会话当前 AI 任务");
      } else {
        onNotify("info", "本会话当前无正在进行的 AI 任务");
      }
    } catch (err) {
      onNotify("error", `中止任务失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setAbortingTurn(false);
    }
  };

  const handleSaveThreadOverride = async (clearToInherit = false) => {
    if (!selectedChat || savingOverride) return;
    setSavingOverride(true);
    try {
      const nextOverrides: Record<string, ThreadModelOverride> = {
        ...(agentConfig.threadOverrides || {}),
      };
      if (clearToInherit || overrideMode === "inherit") {
        delete nextOverrides[selectedChat.id];
        await onUpdateAgentConfig({ threadOverrides: nextOverrides });
        onNotify("info", "已恢复为继承全局模型配置");
      } else {
        const entry: ThreadModelOverride = {
          harness: overrideHarness,
          ...(overrideProviderId.trim() ? { providerId: overrideProviderId.trim() } : {}),
          ...(overrideModel.trim() ? { model: overrideModel.trim() } : {}),
          ...(overrideEffort ? { reasoningEffort: overrideEffort } : {}),
        };
        nextOverrides[selectedChat.id] = entry;
        await onUpdateAgentConfig({ threadOverrides: nextOverrides });
        const label = [
          HARNESS_LABELS[overrideHarness].short,
          entry.model,
          entry.reasoningEffort,
        ]
          .filter(Boolean)
          .join(" · ");
        onNotify("success", `已为本会话指定模型：${label}`);
      }
      setOverrideMenu(null);
    } finally {
      setSavingOverride(false);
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
  const activeThreadSubagents = useMemo(
    () =>
      selectedChat
        ? (agentState.activeSubagents || []).filter((s) => s.threadId === selectedChat.id)
        : [],
    [agentState.activeSubagents, selectedChat],
  );
  const activeThreadPauseLabel = selectedChat
    ? formatPauseStatus(agentConfig.pausedThreads?.[selectedChat.id], nowMs)
    : null;
  const activeThreadOverride = selectedChat
    ? agentConfig.threadOverrides?.[selectedChat.id]
    : undefined;
  const activeRoleState = selectedChat ? getThreadRole(selectedChat) : "ignore";
  const activeRoleOverride =
    activeRoleState !== "ignore"
      ? agentConfig.threadOverrides?.[`role:${activeRoleState}`]
      : undefined;
  const hasThreadOverride = Boolean(
    activeThreadOverride &&
      (activeThreadOverride.harness ||
        activeThreadOverride.providerId ||
        activeThreadOverride.model ||
        activeThreadOverride.reasoningEffort),
  );
  const effectiveOverride = hasThreadOverride ? activeThreadOverride : activeRoleOverride;
  const effectiveThreadHarness: HarnessId =
    effectiveOverride?.harness || agentConfig.activeHarness;
  const overrideButtonLabel = useMemo(() => {
    if (!effectiveOverride) return null;
    const hShort = HARNESS_LABELS[effectiveThreadHarness].short;
    const parts: string[] = [hShort];
    if (effectiveOverride.model) {
      parts.push(effectiveOverride.model);
    } else if (effectiveOverride.providerId) {
      const p = providers.find((item) => item.id === effectiveOverride.providerId);
      if (p?.model) parts.push(p.model);
    }
    if (effectiveOverride.reasoningEffort) {
      parts.push(effectiveOverride.reasoningEffort);
    }
    return parts.join(" · ");
  }, [effectiveOverride, effectiveThreadHarness, providers]);

  const overrideHarnessProviders = useMemo(
    () => providers.filter((p) => p.harness === overrideHarness),
    [providers, overrideHarness],
  );
  const overrideSelectedProvider = useMemo(() => {
    if (overrideProviderId) {
      return overrideHarnessProviders.find((p) => p.id === overrideProviderId) || null;
    }
    const activeId = agentConfig.activeProviderIds[overrideHarness];
    return (
      overrideHarnessProviders.find((p) => p.id === activeId) ||
      overrideHarnessProviders[0] ||
      null
    );
  }, [overrideHarnessProviders, overrideProviderId, agentConfig.activeProviderIds, overrideHarness]);
  const overrideAvailableModels = overrideSelectedProvider?.availableModels || [];

  return (
    <div className="flex-1 flex min-w-0 h-full bg-canvas">
      {/* Left Chats Column (280px) */}
      <div className="w-[280px] shrink-0 h-full border-r border-hairline flex flex-col bg-sidebar/40">
        {/* Top drag strip aligned with window titlebar */}
        <div className="h-10 px-3 flex items-center justify-between gap-1.5 titlebar-drag shrink-0 border-b border-hairline">
          <span className="text-[12px] font-medium text-secondary">会话列表</span>
          <div className="flex items-center gap-1 no-drag">
            <button
              type="button"
              onClick={() => {
                setWhitelistTab("contacts");
                setWhitelistOpen(true);
              }}
              className="studio-btn studio-btn-secondary h-7 px-2 text-[11px]"
              title="从微信通讯录或手动输入 ID 添加 / 管理白名单"
            >
              <UserPlus className="w-3.5 h-3.5 text-emerald-500" />
              <span>白名单</span>
              <span className="px-1 rounded bg-surface-2 text-[10px] font-mono text-muted">
                {whitelistedItems.length}
              </span>
            </button>
            <button
              type="button"
              onClick={onRefreshChats}
              disabled={loadingChats}
              className="studio-btn studio-btn-ghost w-7 h-7 p-0"
              title="刷新会话列表"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingChats ? "animate-spin" : ""}`} />
            </button>
          </div>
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
          {!isWeChatReady && mergedChats.length === 0 ? (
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
              const chatSubagentCount = (agentState.activeSubagents || []).filter(
                (s) => s.threadId === chat.id,
              ).length;
              const shownName = getDisplayName(chat.id, chat.displayName);
              const hasCustomAlias = Boolean(agentConfig.threadAliases?.[chat.id]?.trim());
              const chatPauseLabel = formatPauseStatus(agentConfig.pausedThreads?.[chat.id], nowMs);

              return (
                <div
                  key={chat.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedThreadId(chat.id)}
                  onContextMenu={(e) => openChatContextMenu(chat, e)}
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
                        getInitials(shownName)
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
                        <span
                          className="text-[12.5px] font-medium text-primary truncate"
                          title={
                            hasCustomAlias && chat.displayName && chat.displayName !== shownName
                              ? `${shownName}（原名：${chat.displayName}，双击重命名）`
                              : `${shownName}（双击重命名）`
                          }
                          onDoubleClick={(e) =>
                            openRenameModal(
                              { id: chat.id, originalName: chat.displayName, kind: chat.kind },
                              e,
                            )
                          }
                        >
                          {shownName}
                        </span>
                        <button
                          type="button"
                          onClick={(e) =>
                            openRenameModal(
                              { id: chat.id, originalName: chat.displayName, kind: chat.kind },
                              e,
                            )
                          }
                          className="opacity-0 group-hover:opacity-100 text-faint hover:text-primary p-0.5 rounded transition-opacity shrink-0"
                          title="重命名该会话"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        {chatPauseLabel && (
                          <span title={`AI ${chatPauseLabel}`} className="text-amber-400 shrink-0">
                            <PauseCircle className="w-3 h-3" />
                          </span>
                        )}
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
                        ) : chatSubagentCount > 0 ? (
                          <span className="text-cyan-500 dark:text-cyan-400">
                            后台 Subagent 处理中 ({chatSubagentCount})...
                          </span>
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
            <header className="min-h-[54px] px-4 py-2 border-b border-hairline flex flex-wrap items-center justify-between gap-2 titlebar-drag shrink-0 bg-canvas">
              <div className="flex items-center gap-1.5 min-w-0 no-drag">
                <h2
                  className="text-[14px] font-semibold text-primary truncate cursor-pointer hover:text-indigo-400 transition-colors"
                  onDoubleClick={(e) =>
                    openRenameModal(
                      {
                        id: selectedChat.id,
                        originalName: selectedChat.displayName,
                        kind: selectedChat.kind,
                      },
                      e,
                    )
                  }
                  title="双击重命名此会话"
                >
                  {getDisplayName(selectedChat.id, selectedChat.displayName)}
                </h2>
                <button
                  type="button"
                  onClick={(e) =>
                    openRenameModal(
                      {
                        id: selectedChat.id,
                        originalName: selectedChat.displayName,
                        kind: selectedChat.kind,
                      },
                      e,
                    )
                  }
                  className="studio-btn studio-btn-ghost w-6 h-6 p-0 shrink-0 text-faint hover:text-primary"
                  title="重命名该会话"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                {agentConfig.threadAliases?.[selectedChat.id] &&
                  selectedChat.displayName &&
                  agentConfig.threadAliases[selectedChat.id] !== selectedChat.displayName && (
                    <span className="text-[11px] text-faint truncate max-w-[100px] hidden 2xl:inline">
                      ({selectedChat.displayName})
                    </span>
                  )}
                <span className="px-1.5 py-0.5 text-[10.5px] rounded bg-surface-2 border border-hairline text-muted shrink-0">
                  {selectedChat.kind === "group" ? "群聊" : "私聊"}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopyThreadId(selectedChat.id)}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-surface-2 hover:bg-surface-3 border border-hairline text-[11px] font-mono text-muted transition-colors max-w-[140px]"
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
                {activeThreadSubagents.length > 0 && (
                  <span
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 text-[11px] font-medium shrink-0"
                    title={activeThreadSubagents
                      .map((s) => {
                        const tag = [s.harness, s.model].filter(Boolean).join("/");
                        return `• ${tag ? `[${tag}] ` : ""}${s.task}`;
                      })
                      .join("\n")}
                  >
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>后台任务 ({activeThreadSubagents.length})</span>
                  </span>
                )}
                {(activeThreadInFlight ||
                  activeThreadDebouncing ||
                  activeThreadSubagents.length > 0) && (
                  <button
                    type="button"
                    onClick={handleAbortThreadTurn}
                    disabled={abortingTurn}
                    className="studio-btn px-2 py-0.5 text-[11px] border bg-rose-500/12 border-rose-500/35 text-rose-500 dark:text-rose-400 hover:bg-rose-500/20 shrink-0"
                    title="立即中止本会话当前正在进行的 AI 生成、防抖排队及后台 Subagent"
                  >
                    {abortingTurn ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Square className="w-2.5 h-2.5 fill-current" />
                    )}
                    <span>中止</span>
                  </button>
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
                      className={`studio-btn px-2 py-1 text-[11.5px] border ${meta.pillClass}`}
                      title={`当前权限：${meta.label} — ${meta.desc}`}
                    >
                      {renderRoleIcon(activeRole, "w-3.5 h-3.5")}
                      <span>{meta.short}</span>
                      <ChevronDown className="w-3 h-3 opacity-70" />
                    </button>
                  );
                })()}

                {/* Per-Thread Pause AI Control */}
                <button
                  type="button"
                  onClick={openPauseMenu}
                  disabled={pausingThread}
                  className={`studio-btn px-2 py-1 text-[11.5px] border ${
                    activeThreadPauseLabel
                      ? "bg-amber-500/15 border-amber-500/35 text-amber-600 dark:text-amber-400 hover:brightness-110"
                      : "studio-btn-secondary"
                  }`}
                  title={
                    activeThreadPauseLabel
                      ? `本会话 AI 自动接管${activeThreadPauseLabel}（点击调整或恢复）`
                      : "临时暂停本会话的 AI 自动回复"
                  }
                >
                  {pausingThread ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <PauseCircle
                      className={`w-3.5 h-3.5 ${
                        activeThreadPauseLabel ? "text-amber-500" : "text-muted"
                      }`}
                    />
                  )}
                  <span>{activeThreadPauseLabel || "暂停 AI"}</span>
                  <ChevronDown className="w-3 h-3 opacity-70" />
                </button>

                {/* Per-Thread Harness / Model Override */}
                <button
                  type="button"
                  onClick={openOverrideMenu}
                  className={`studio-btn px-2 py-1 text-[11.5px] border max-w-[150px] ${
                    hasThreadOverride
                      ? "bg-indigo-500/12 border-indigo-500/35 text-indigo-500 dark:text-indigo-400 hover:brightness-110"
                      : "studio-btn-secondary"
                  }`}
                  title={
                    hasThreadOverride && overrideButtonLabel
                      ? `会话模型覆盖：${overrideButtonLabel}（点击修改）`
                      : `当前继承全局引擎（${HARNESS_LABELS[agentConfig.activeHarness].label}），点击为此会话单独指定`
                  }
                >
                  <Cpu
                    className={`w-3.5 h-3.5 shrink-0 ${
                      hasThreadOverride ? "text-indigo-400" : "text-muted"
                    }`}
                  />
                  {overrideButtonLabel && (
                    <span className="truncate font-mono text-[11px]">
                      {overrideButtonLabel}
                    </span>
                  )}
                </button>

                {/* In-Thread Keyword Search Toggle */}
                <button
                  type="button"
                  onClick={() => {
                    if (threadSearchOpen) {
                      setThreadSearchOpen(false);
                      setThreadSearchQuery("");
                      setThreadSearchFilterOnly(false);
                    } else {
                      setThreadSearchOpen(true);
                      requestAnimationFrame(() => {
                        threadSearchInputRef.current?.focus();
                      });
                    }
                  }}
                  className={`studio-btn w-7 h-7 p-0 border ${
                    threadSearchOpen
                      ? "bg-indigo-500/12 border-indigo-500/35 text-indigo-400"
                      : "studio-btn-secondary"
                  }`}
                  title="搜索当前会话消息 (⌘F)"
                >
                  <Search className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={handleProactiveNow}
                  disabled={proactiveLoading}
                  className="studio-btn studio-btn-secondary px-2 py-1 text-[11.5px]"
                  title="基于全局记忆和聊天记录主动发起一条消息"
                >
                  {proactiveLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  )}
                  <span className="hidden 2xl:inline">主动冒泡</span>
                </button>

                <button
                  type="button"
                  onClick={handleResetSession}
                  disabled={resettingSession}
                  className="studio-btn studio-btn-secondary px-2 py-1 text-[11.5px]"
                  title="清空此会话的上下文记忆（保留全局 memory.md）"
                >
                  {resettingSession ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RotateCcw className="w-3.5 h-3.5 text-muted" />
                  )}
                  <span className="hidden 2xl:inline">清空记忆</span>
                </button>

                <button
                  type="button"
                  onClick={() => loadMessages(selectedChat.id)}
                  disabled={loadingMessages}
                  className="studio-btn studio-btn-secondary w-7 h-7 p-0"
                  title="刷新消息"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${loadingMessages ? "animate-spin" : ""}`}
                  />
                </button>
              </div>
            </header>

            {/* Inline In-Thread Keyword Search Bar */}
            {threadSearchOpen && (
              <div className="px-4 py-2 border-b border-hairline bg-surface/80 flex items-center gap-2 shrink-0 animate-fade-up">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-3.5 h-3.5 text-faint absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={threadSearchInputRef}
                    type="text"
                    value={threadSearchQuery}
                    onChange={(e) => setThreadSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        jumpSearchMatch(e.shiftKey ? -1 : 1);
                      }
                    }}
                    placeholder="在当前已加载消息中搜索关键词..."
                    className="studio-input w-full pl-8 pr-7 py-1 text-[12px]"
                  />
                  {threadSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setThreadSearchQuery("")}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-faint hover:text-primary"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <span className="text-[11.5px] font-mono text-muted min-w-[66px] text-center">
                  {threadSearchQuery.trim()
                    ? searchMatches.length > 0
                      ? `${Math.min(activeMatchIdx, searchMatches.length - 1) + 1} / ${searchMatches.length}`
                      : "0 匹配"
                    : `${messages.length} 条`}
                </span>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => jumpSearchMatch(-1)}
                    disabled={searchMatches.length === 0}
                    className="studio-btn studio-btn-secondary w-7 h-7 p-0"
                    title="上一条匹配（更早）"
                  >
                    <ChevronUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => jumpSearchMatch(1)}
                    disabled={searchMatches.length === 0}
                    className="studio-btn studio-btn-secondary w-7 h-7 p-0"
                    title="下一条匹配（更新）"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setThreadSearchFilterOnly((v) => !v)}
                  className={`studio-btn px-2 py-1 text-[11px] border ${
                    threadSearchFilterOnly
                      ? "bg-indigo-500/12 border-indigo-500/35 text-indigo-400"
                      : "studio-btn-secondary"
                  }`}
                  title="仅展示包含关键词的消息"
                >
                  仅看匹配
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setThreadSearchOpen(false);
                    setThreadSearchQuery("");
                    setThreadSearchFilterOnly(false);
                  }}
                  className="studio-btn studio-btn-ghost w-7 h-7 p-0 ml-auto"
                  title="关闭搜索 (Esc)"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Message Timeline */}
            <div
              ref={timelineContainerRef}
              className="flex-1 overflow-y-auto px-6 py-5 space-y-3.5"
            >
              {nextCursor && !loadingMessages && (
                <div className="flex justify-center pb-1">
                  <button
                    type="button"
                    onClick={handleLoadOlderMessages}
                    disabled={loadingMoreMessages}
                    className="studio-btn studio-btn-secondary px-3 py-1 rounded-full text-[11.5px]"
                  >
                    {loadingMoreMessages ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ChevronUp className="w-3.5 h-3.5 text-muted" />
                    )}
                    <span>{loadingMoreMessages ? "正在加载更早消息..." : "加载更早消息"}</span>
                  </button>
                </div>
              )}

              {loadingMessages && messages.length === 0 ? (
                <div className="h-full flex items-center justify-center gap-2 text-muted text-[12.5px]">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>正在加载消息记录...</span>
                </div>
              ) : visibleMessages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center text-muted space-y-2">
                  <p className="text-[13px] text-secondary">
                    {threadSearchOpen && threadSearchFilterOnly && threadSearchQuery.trim()
                      ? "当前已加载消息中没有匹配项"
                      : "暂无同步消息记录"}
                  </p>
                  <p className="text-[11.5px] text-faint">
                    {threadSearchOpen && threadSearchFilterOnly && threadSearchQuery.trim()
                      ? nextCursor
                        ? "可尝试先点击上方「加载更早消息」，或更换搜索关键词。"
                        : "请尝试更换其他关键词。"
                      : "点击右上角刷新消息，或在下方输入框发送第一条消息。"}
                  </p>
                </div>
              ) : (
                visibleMessages.map((msg) => {
                  const highlightQuery = threadSearchOpen ? threadSearchQuery.trim() : "";
                  const isActiveSearchMatch = activeMatchId === msg.id;
                  const isSearchMatch = Boolean(highlightQuery) && searchMatchSet.has(msg.id);

                  // System notice (type 10000)
                  if (msg.type === 10000) {
                    return (
                      <div
                        key={msg.id}
                        ref={(el) => {
                          messageRefs.current[msg.id] = el;
                        }}
                        className="flex justify-center my-2"
                      >
                        <span
                          className={`px-3 py-1 rounded-full bg-surface-2 border border-hairline text-[11px] text-muted max-w-md text-center ${
                            isActiveSearchMatch
                              ? "ring-2 ring-amber-400/70"
                              : isSearchMatch
                                ? "ring-1 ring-amber-400/35"
                                : ""
                          }`}
                        >
                          {renderHighlightedText(msg.body || "系统消息", highlightQuery)}
                        </span>
                      </div>
                    );
                  }

                  const outgoing = msg.direction === "outgoing";
                  const previewKind = getPreviewableMediaKind(msg);
                  const voiceMsg = isVoiceMessage(msg);
                  const mediaKey = `${selectedChat.id}:${msg.id}`;
                  const mediaPreview = previewKind ? mediaPreviews[mediaKey] : undefined;
                  const voiceState = voiceMsg ? voiceTexts[msg.id] : undefined;
                  const mediaNode = renderMediaBadge(msg, {
                    skipImageSticker: Boolean(previewKind),
                    skipVoice: voiceMsg,
                  });
                  const quoteText = msg.quote?.body || msg.quote?.text;

                  const senderLabel = outgoing
                    ? activeAccount?.alias || "YxY"
                    : selectedChat.kind === "group"
                      ? msg.senderName || msg.senderId || "群成员"
                      : getDisplayName(selectedChat.id, msg.senderName || selectedChat.displayName);
                  const quotePreviewText =
                    msg.body?.trim() ||
                    (previewKind === "sticker"
                      ? "[表情包]"
                      : previewKind === "image"
                        ? "[图片]"
                        : voiceMsg
                          ? voiceState?.text || "[语音]"
                          : msg.link?.title || "[消息]");

                  return (
                    <div
                      key={msg.id}
                      ref={(el) => {
                        messageRefs.current[msg.id] = el;
                      }}
                      className={`group/msg flex flex-col animate-fade-up ${
                        outgoing ? "items-end" : "items-start"
                      }`}
                    >
                      {/* Sender Name, Timestamp & Hover Quote Action */}
                      <div
                        className={`flex items-center gap-2 mb-1 px-1 text-[11px] text-faint ${
                          outgoing ? "flex-row-reverse" : "flex-row"
                        }`}
                      >
                        <span className="font-medium text-muted">{senderLabel}</span>
                        <span className="font-mono text-[10.5px]">
                          {formatShortTime(msg.createdAt)}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setReplyQuote({
                              messageId: msg.id,
                              serverId: msg.serverId || null,
                              senderName: senderLabel,
                              preview: quotePreviewText.slice(0, 120),
                            });
                            composerRef.current?.focus();
                          }}
                          className="opacity-0 group-hover/msg:opacity-100 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-surface-2 hover:bg-surface-3 border border-hairline text-[10.5px] text-muted hover:text-primary transition-opacity"
                          title="引用这条消息回复"
                        >
                          <CornerUpLeft className="w-2.5 h-2.5" />
                          <span>引用</span>
                        </button>
                      </div>

                      {/* Chat Bubble */}
                      <div
                        className={`max-w-[74%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed space-y-2 border transition-shadow ${
                          outgoing
                            ? "rounded-tr-sm bg-[var(--bubble-out-bg)] border-[var(--bubble-out-border)] text-primary"
                            : "rounded-tl-sm bg-[var(--bubble-in-bg)] border-[var(--bubble-in-border)] text-primary"
                        } ${
                          isActiveSearchMatch
                            ? "ring-2 ring-amber-400/75 shadow-md"
                            : isSearchMatch
                              ? "ring-1 ring-amber-400/35"
                              : ""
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
                            <span className="line-clamp-2">
                              {renderHighlightedText(quoteText, highlightQuery)}
                            </span>
                          </div>
                        )}

                        {/* Inline Image / Sticker Preview */}
                        {previewKind && (
                          <div className="space-y-1">
                            {mediaPreview?.dataUrl ? (
                              <img
                                src={mediaPreview.dataUrl}
                                alt={previewKind === "sticker" ? "表情包" : "图片"}
                                onClick={() => setLightboxUrl(mediaPreview.dataUrl!)}
                                className={
                                  previewKind === "sticker"
                                    ? "max-w-[132px] max-h-[132px] rounded-lg object-contain sticker-stage p-1 border border-hairline/70 cursor-zoom-in hover:brightness-95 transition"
                                    : "max-w-[220px] max-h-[220px] rounded-xl object-cover border border-hairline cursor-zoom-in hover:brightness-95 transition"
                                }
                              />
                            ) : mediaPreview?.loading ? (
                              <div className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-surface-2/80 border border-hairline text-[11.5px] text-muted">
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400" />
                                <span>
                                  {previewKind === "sticker" ? "正在加载表情..." : "正在加载图片..."}
                                </span>
                              </div>
                            ) : (
                              <div className="space-y-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    loadMediaPreview(selectedChat.id, msg.id, previewKind, true)
                                  }
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-surface-2 hover:bg-surface-3 border border-hairline text-[12px] text-secondary transition-colors"
                                  title={mediaPreview?.error || undefined}
                                >
                                  {previewKind === "sticker" ? (
                                    <Smile className="w-3.5 h-3.5 text-amber-400" />
                                  ) : (
                                    <ImageIcon className="w-3.5 h-3.5 text-indigo-400" />
                                  )}
                                  <span>
                                    {mediaPreview?.error
                                      ? previewKind === "sticker"
                                        ? "重新加载表情"
                                        : "重新加载图片"
                                      : previewKind === "sticker"
                                        ? "加载表情"
                                        : "加载图片"}
                                  </span>
                                </button>
                                {mediaPreview?.error && (
                                  <div className="text-[10.5px] text-rose-400/90 max-w-[220px] truncate">
                                    {mediaPreview.error}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Inline Voice Message + Voice-to-Text */}
                        {voiceMsg && (
                          <div className="space-y-1.5">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-surface-2 border border-hairline text-[12px] text-secondary">
                                <Mic className="w-3.5 h-3.5 text-emerald-500" />
                                <span>[语音]</span>
                              </span>
                              <button
                                type="button"
                                onClick={() => handleTranscribeVoice(msg.id)}
                                disabled={Boolean(voiceState?.loading)}
                                className="studio-btn studio-btn-secondary px-2 py-1 text-[11px]"
                              >
                                {voiceState?.loading ? (
                                  <>
                                    <Loader2 className="w-3 h-3 animate-spin text-indigo-400" />
                                    <span>识别中...</span>
                                  </>
                                ) : (
                                  <span>
                                    {voiceState?.text
                                      ? "重新转文字"
                                      : voiceState?.error
                                        ? "重试转文字"
                                        : "转文字"}
                                  </span>
                                )}
                              </button>
                            </div>
                            {voiceState?.text && (
                              <div className="px-2.5 py-1.5 rounded-lg bg-surface-2/80 border border-hairline text-[12px] text-primary whitespace-pre-wrap leading-relaxed">
                                {renderHighlightedText(voiceState.text, highlightQuery)}
                              </div>
                            )}
                            {voiceState?.error && (
                              <div className="text-[11px] text-rose-400">
                                {voiceState.error}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Other Media Badges (video / files) */}
                        {mediaNode}

                        {/* Link Card */}
                        {msg.link && (msg.link.title || msg.link.url) && (
                          <div className="p-2.5 rounded-lg bg-surface-2/80 border border-hairline space-y-1">
                            <div className="flex items-center gap-1.5 text-[12px] font-medium text-primary">
                              <Link2 className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                              <span className="truncate">
                                {renderHighlightedText(
                                  msg.link.title || msg.link.url || "",
                                  highlightQuery,
                                )}
                              </span>
                            </div>
                            {msg.link.description && (
                              <p className="text-[11.5px] text-muted line-clamp-2">
                                {renderHighlightedText(msg.link.description, highlightQuery)}
                              </p>
                            )}
                          </div>
                        )}

                        {/* Main Message Body */}
                        {msg.body && (
                          <div className="whitespace-pre-wrap break-words">
                            {renderHighlightedText(msg.body, highlightQuery)}
                          </div>
                        )}

                        {/* Fallback if completely empty */}
                        {!msg.body && !mediaNode && !previewKind && !voiceMsg && !msg.link && (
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
            <div className="px-5 pb-4 pt-2 shrink-0 relative">
              {/* Sticker Picker Popover */}
              {stickerPickerOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setStickerPickerOpen(false)}
                  />
                  <div
                    className="absolute bottom-full left-5 mb-2 z-40 w-[348px] max-w-[calc(100%-40px)] rounded-2xl bg-surface border border-strong overflow-hidden animate-fade-up"
                    style={{ boxShadow: "var(--shadow-modal)" }}
                  >
                    <div className="px-3 py-2 border-b border-hairline flex items-center justify-between gap-2">
                      <span className="text-[12px] font-medium text-primary">
                        表情包 ({stickers.length})
                      </span>
                      <div className="flex items-center gap-1.5">
                        {stickers.length > 8 && (
                          <input
                            type="text"
                            value={stickerQuery}
                            onChange={(e) => setStickerQuery(e.target.value)}
                            placeholder="筛语义..."
                            className="studio-input w-28 px-2 py-0.5 text-[11px]"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => setStickerPickerOpen(false)}
                          className="text-faint hover:text-primary p-0.5"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    {filteredStickers.length === 0 ? (
                      <div className="py-8 px-4 text-center text-[12px] text-muted">
                        {stickers.length === 0
                          ? "暂无表情包，可在左侧「表情包」页同步或导入本地表情。"
                          : "没有匹配的表情包"}
                      </div>
                    ) : (
                      <div className="grid grid-cols-4 gap-1.5 p-2.5 max-h-[248px] overflow-y-auto">
                        {filteredStickers.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => handleSendSticker(s)}
                            disabled={sendingMedia}
                            title={s.meaning || s.id}
                            className="group p-1.5 rounded-xl border border-transparent hover:border-strong hover:bg-surface-2 flex flex-col items-center gap-1 transition-colors"
                          >
                            <div className="w-14 h-14 rounded-lg sticker-stage flex items-center justify-center overflow-hidden">
                              {s.previewDataUrl ? (
                                <img
                                  src={s.previewDataUrl}
                                  alt={s.meaning || s.id}
                                  className="w-full h-full object-contain group-hover:scale-105 transition-transform"
                                />
                              ) : (
                                <Smile className="w-5 h-5 text-faint" />
                              )}
                            </div>
                            <span className="text-[10px] text-muted truncate w-full text-center">
                              {s.meaning || s.id.slice(0, 6)}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}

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
                {/* Active Quote Reply Preview Bar */}
                {replyQuote && (
                  <div className="px-3.5 py-2 border-b border-hairline bg-indigo-500/[0.06] flex items-center justify-between gap-2 animate-fade-up">
                    <div className="flex items-center gap-2 min-w-0 text-[12px]">
                      <CornerUpLeft className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                      <span className="text-muted shrink-0">引用</span>
                      <span className="font-medium text-secondary shrink-0">
                        {replyQuote.senderName}:
                      </span>
                      <span className="text-primary truncate">{replyQuote.preview}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReplyQuote(null)}
                      className="text-faint hover:text-primary p-0.5 rounded shrink-0"
                      title="取消引用 (Esc)"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* Pending Clipboard Screenshot Preview Bar */}
                {pendingPasteImage && (
                  <div className="px-3.5 py-2.5 border-b border-hairline bg-surface-2/60 flex items-center justify-between gap-3 animate-fade-up">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={pendingPasteImage.dataUrl}
                        alt={pendingPasteImage.filename}
                        onClick={() => setLightboxUrl(pendingPasteImage.dataUrl)}
                        className="w-12 h-12 rounded-lg object-cover border border-hairline cursor-zoom-in shrink-0 bg-canvas"
                      />
                      <div className="min-w-0">
                        <div className="text-[12px] font-medium text-primary truncate">
                          {pendingPasteImage.filename}
                        </div>
                        <div className="text-[11px] text-muted">
                          已粘贴剪贴板截图 · 输入框为空时按 Enter 可直接发送
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setPendingPasteImage(null)}
                        disabled={sendingPasteImage}
                        className="studio-btn studio-btn-ghost px-2.5 py-1 text-[11.5px]"
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        onClick={handleSendClipboardImage}
                        disabled={sendingPasteImage}
                        className="studio-btn studio-btn-primary px-3 py-1 text-[11.5px]"
                      >
                        {sendingPasteImage ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <ImageIcon className="w-3.5 h-3.5" />
                        )}
                        <span>发送截图</span>
                      </button>
                    </div>
                  </div>
                )}

                <textarea
                  ref={composerRef}
                  rows={2}
                  value={composerText}
                  onChange={(e) => setComposerText(e.target.value)}
                  onPaste={handleComposerPaste}
                  onKeyDown={(e) => {
                    if (e.key === "Escape" && replyQuote) {
                      e.preventDefault();
                      setReplyQuote(null);
                      return;
                    }
                    if (
                      e.key === "Enter" &&
                      !e.shiftKey &&
                      !e.nativeEvent.isComposing
                    ) {
                      e.preventDefault();
                      if (pendingPasteImage && !composerText.trim()) {
                        void handleSendClipboardImage();
                      } else {
                        void handleSendText();
                      }
                    }
                  }}
                  placeholder={`以 ${activeAccount?.alias || "YxY"} 身份发消息（支持 ⌘V 粘贴截图），或输入额外指示点击「AI 帮我生成回复」...`}
                  className="w-full resize-none bg-transparent px-4 pt-3 pb-2 text-[13px] text-primary placeholder:text-faint focus:outline-none max-h-40"
                />

                <div className="px-3 pb-2.5 pt-1 flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={handleSendImageFile}
                      disabled={sendingMedia}
                      className="studio-btn studio-btn-ghost px-2 py-1 text-[11.5px] text-secondary hover:text-primary"
                      title="选择本地图片发送"
                    >
                      <ImageIcon className="w-3.5 h-3.5 text-muted" />
                      <span>图片</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSendAttachmentFile}
                      disabled={sendingMedia}
                      className="studio-btn studio-btn-ghost px-2 py-1 text-[11.5px] text-secondary hover:text-primary"
                      title="选择本地文件发送"
                    >
                      <Paperclip className="w-3.5 h-3.5 text-muted" />
                      <span>文件</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setStickerPickerOpen((v) => !v)}
                      disabled={sendingMedia}
                      className={`studio-btn px-2 py-1 text-[11.5px] ${
                        stickerPickerOpen
                          ? "bg-indigo-500/12 border border-indigo-500/35 text-indigo-400"
                          : "studio-btn-ghost text-secondary hover:text-primary"
                      }`}
                      title="从表情包库选择发送"
                    >
                      <Smile className="w-3.5 h-3.5 text-amber-400" />
                      <span>表情</span>
                    </button>

                    <span className="h-3.5 w-px bg-[var(--border-hairline)] mx-0.5" />

                    <button
                      type="button"
                      onClick={handleGenerateReply}
                      disabled={generating}
                      className="studio-btn studio-btn-secondary px-2.5 py-1.5 text-[12px]"
                      title={`使用 ${HARNESS_LABELS[effectiveThreadHarness].label}${activeThreadOverride?.model ? ` (${activeThreadOverride.model})` : ""} 生成本轮回复`}
                    >
                      {generating ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400" />
                      ) : (
                        <Wand2 className="w-3.5 h-3.5 text-indigo-400" />
                      )}
                      <span>AI 帮我生成回复</span>
                    </button>

                    <span className="hidden lg:inline-flex items-center gap-1 text-[11px] font-mono text-faint ml-1">
                      <span>{overrideButtonLabel || HARNESS_LABELS[effectiveThreadHarness].short}</span>
                      <span>·</span>
                      <span>Enter 发送 / Shift+Enter 换行</span>
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (!composerText.trim() && pendingPasteImage) {
                        void handleSendClipboardImage();
                      } else {
                        void handleSendText();
                      }
                    }}
                    disabled={
                      sending ||
                      sendingPasteImage ||
                      (!composerText.trim() && !pendingPasteImage)
                    }
                    className="studio-btn studio-btn-primary px-3.5 py-1.5 text-[12px]"
                  >
                    {sending || sendingPasteImage ? (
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

      {/* Floating Right-Click Chat Context Menu (WeChat Desktop Style) */}
      {chatContextMenu && (() => {
        const ctxChat = chatContextMenu.chat;
        const ctxRole = getThreadRole(ctxChat);
        const ctxName = getDisplayName(ctxChat.id, ctxChat.displayName);
        return (
          <>
            <div
              className="fixed inset-0 z-40"
              onClick={() => setChatContextMenu(null)}
              onContextMenu={(e) => {
                e.preventDefault();
                setChatContextMenu(null);
              }}
            />
            <div
              className="fixed z-50 w-[224px] rounded-xl bg-surface border border-strong p-1.5 space-y-0.5 animate-fade-up"
              style={{
                top: chatContextMenu.top,
                left: chatContextMenu.left,
                boxShadow: "var(--shadow-modal)",
              }}
            >
              <div className="px-2.5 py-1.5 border-b border-hairline mb-1">
                <div className="text-[11.5px] font-medium text-primary truncate">{ctxName}</div>
                <div className="text-[10px] font-mono text-faint truncate">{ctxChat.id}</div>
              </div>

              {ctxChat.unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setChatContextMenu(null);
                    void onMarkChatRead(ctxChat.id);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
                >
                  <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>标为已读</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleTogglePinChat(ctxChat)}
                className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
              >
                {ctxChat.pinned ? (
                  <>
                    <PinOff className="w-3.5 h-3.5 text-muted shrink-0" />
                    <span>取消置顶</span>
                  </>
                ) : (
                  <>
                    <Pin className="w-3.5 h-3.5 text-muted shrink-0" />
                    <span>置顶聊天</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => void handleToggleMuteChat(ctxChat)}
                className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
              >
                {ctxChat.muted ? (
                  <>
                    <Bell className="w-3.5 h-3.5 text-muted shrink-0" />
                    <span>取消免打扰</span>
                  </>
                ) : (
                  <>
                    <BellOff className="w-3.5 h-3.5 text-muted shrink-0" />
                    <span>消息免打扰</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={(e) => {
                  setChatContextMenu(null);
                  openRenameModal(
                    { id: ctxChat.id, originalName: ctxChat.displayName, kind: ctxChat.kind },
                    e,
                  );
                }}
                className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
              >
                <Pencil className="w-3.5 h-3.5 text-muted shrink-0" />
                <span>重命名 / 改备注</span>
              </button>

              {/* Inline quick RBAC switcher */}
              <div className="px-2 py-1.5 space-y-1">
                <div className="text-[10.5px] text-faint px-0.5">白名单权限角色</div>
                <div className="grid grid-cols-4 gap-1">
                  {RBAC_OPTIONS.map((opt) => {
                    const active = ctxRole === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => {
                          setChatContextMenu(null);
                          void handleSetThreadRole(ctxChat, opt.value);
                        }}
                        className={`py-1 rounded-md text-[10.5px] font-medium border transition-colors ${
                          active
                            ? opt.pillClass
                            : "bg-surface-2/70 border-transparent text-muted hover:text-primary"
                        }`}
                      >
                        {opt.short}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleResetChatSessionById(ctxChat)}
                className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
              >
                <RotateCcw className="w-3.5 h-3.5 text-muted shrink-0" />
                <span>清空 AI 短期记忆</span>
              </button>

              <div className="my-1 border-t border-hairline" />

              <button
                type="button"
                onClick={() => void handleDeleteChatBox(ctxChat)}
                className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12px] font-medium text-rose-500 hover:bg-rose-500/10 transition-colors flex items-center gap-2"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>删除聊天</span>
              </button>
            </div>
          </>
        );
      })()}

      {/* Floating Per-Thread Pause AI Menu Popover */}
      {pauseMenu && selectedChat && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setPauseMenu(null)}
          />
          <div
            className="fixed z-50 w-[216px] rounded-xl bg-surface border border-strong p-1.5 space-y-0.5 animate-fade-up"
            style={{
              top: pauseMenu.top,
              left: pauseMenu.left,
              boxShadow: "var(--shadow-modal)",
            }}
          >
            <div className="px-2.5 py-1.5 border-b border-hairline mb-1">
              <div className="text-[11px] font-medium text-muted truncate">
                AI 接管暂停 · {getDisplayName(selectedChat.id, selectedChat.displayName)}
              </div>
            </div>
            {(
              [
                { value: 15 as const, label: "暂停 15 分钟" },
                { value: 60 as const, label: "暂停 1 小时" },
                { value: "forever" as const, label: "一直暂停直到手动恢复" },
              ] as const
            ).map((opt) => (
              <button
                key={String(opt.value)}
                type="button"
                onClick={() => handlePauseThreadAi(opt.value)}
                className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
              >
                <PauseCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>{opt.label}</span>
              </button>
            ))}
            {activeThreadPauseLabel && (
              <>
                <div className="my-1 border-t border-hairline" />
                <button
                  type="button"
                  onClick={() => handlePauseThreadAi(0)}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12px] font-medium text-emerald-500 hover:bg-emerald-500/10 transition-colors flex items-center gap-2"
                >
                  <PlayCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>立即恢复 AI 接管</span>
                </button>
              </>
            )}
          </div>
        </>
      )}

      {/* Floating Per-Thread Harness / Model Override Popover */}
      {overrideMenu && selectedChat && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setOverrideMenu(null)}
          />
          <div
            className="fixed z-50 w-[316px] rounded-xl bg-surface border border-strong p-3.5 space-y-3 animate-fade-up"
            style={{
              top: overrideMenu.top,
              left: overrideMenu.left,
              boxShadow: "var(--shadow-modal)",
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[12.5px] font-semibold text-primary">
                  会话引擎 / 模型覆盖
                </div>
                <div className="text-[11px] text-muted truncate">
                  {getDisplayName(selectedChat.id, selectedChat.displayName)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOverrideMenu(null)}
                className="studio-btn studio-btn-ghost w-6 h-6 p-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-surface-2 border border-hairline">
              <button
                type="button"
                onClick={() => setOverrideMode("inherit")}
                className={`py-1 px-2 rounded-md text-[11.5px] font-medium transition-colors ${
                  overrideMode === "inherit"
                    ? "bg-surface text-primary shadow-sm"
                    : "text-muted hover:text-primary"
                }`}
              >
                继承全局 ({HARNESS_LABELS[agentConfig.activeHarness].short})
              </button>
              <button
                type="button"
                onClick={() => setOverrideMode("custom")}
                className={`py-1 px-2 rounded-md text-[11.5px] font-medium transition-colors ${
                  overrideMode === "custom"
                    ? "bg-surface text-primary shadow-sm"
                    : "text-muted hover:text-primary"
                }`}
              >
                本会话单独指定
              </button>
            </div>

            {overrideMode === "inherit" ? (
              <p className="text-[11.5px] text-muted leading-relaxed">
                将跟随全局当前激活的 Harness（
                <span className="font-mono text-secondary">
                  {HARNESS_LABELS[agentConfig.activeHarness].label}
                </span>
                ）及其 Provider/模型设置。
              </p>
            ) : (
              <div className="space-y-2.5">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-secondary">
                    Harness 引擎
                  </label>
                  <div className="grid grid-cols-3 gap-1">
                    {(["codex", "claude", "agy"] as const).map((h) => (
                      <button
                        key={h}
                        type="button"
                        onClick={() => {
                          setOverrideHarness(h);
                          setOverrideProviderId("");
                        }}
                        className={`py-1.5 px-2 rounded-lg border text-[11.5px] font-medium transition-colors ${
                          overrideHarness === h
                            ? "bg-indigo-500/12 border-indigo-500/40 text-indigo-400"
                            : "bg-surface-2 border-hairline text-muted hover:text-primary"
                        }`}
                      >
                        {HARNESS_LABELS[h].short}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-secondary">
                    Provider 配置（可选）
                  </label>
                  <select
                    value={overrideProviderId}
                    onChange={(e) => setOverrideProviderId(e.target.value)}
                    className="studio-input w-full px-2.5 py-1.5 text-[12px]"
                  >
                    <option value="">默认（该引擎当前激活 Provider）</option>
                    {overrideHarnessProviders.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                        {p.model ? ` (${p.model})` : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-secondary">
                    Model 覆盖（可选，留空用 Provider 默认）
                  </label>
                  {overrideAvailableModels.length > 0 && (
                    <select
                      value={
                        overrideAvailableModels.includes(overrideModel)
                          ? overrideModel
                          : ""
                      }
                      onChange={(e) => {
                        if (e.target.value) setOverrideModel(e.target.value);
                      }}
                      className="studio-input w-full px-2.5 py-1.5 text-[12px] font-mono"
                    >
                      <option value="">从可用模型列表快速选择...</option>
                      {overrideAvailableModels.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  )}
                  <input
                    type="text"
                    value={overrideModel}
                    onChange={(e) => setOverrideModel(e.target.value)}
                    placeholder={
                      overrideSelectedProvider?.model
                        ? `默认：${overrideSelectedProvider.model}`
                        : "输入自定义模型 ID，留空则继承"
                    }
                    className="studio-input w-full px-2.5 py-1.5 text-[12px] font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-secondary">
                    推理强度 (effort)
                  </label>
                  <select
                    value={overrideEffort}
                    onChange={(e) =>
                      setOverrideEffort(
                        e.target.value as "low" | "medium" | "high" | "xhigh" | "",
                      )
                    }
                    className="studio-input w-full px-2.5 py-1.5 text-[12px]"
                  >
                    <option value="">
                      继承 Provider
                      {overrideSelectedProvider?.reasoningEffort
                        ? ` (${overrideSelectedProvider.reasoningEffort})`
                        : ""}
                    </option>
                    <option value="low">low（快速/省额度）</option>
                    <option value="medium">medium（均衡）</option>
                    <option value="high">high（深度思考）</option>
                    <option value="xhigh">xhigh（极深推理）</option>
                  </select>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-hairline">
              {hasThreadOverride ? (
                <button
                  type="button"
                  onClick={() => handleSaveThreadOverride(true)}
                  disabled={savingOverride}
                  className="studio-btn studio-btn-ghost px-2 py-1 text-[11.5px] text-muted hover:text-primary"
                >
                  恢复继承全局
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setOverrideMenu(null)}
                  className="studio-btn studio-btn-ghost px-2.5 py-1 text-[11.5px]"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveThreadOverride(false)}
                  disabled={savingOverride}
                  className="studio-btn studio-btn-primary px-3 py-1 text-[11.5px]"
                >
                  {savingOverride && <Loader2 className="w-3 h-3 animate-spin" />}
                  <span>保存</span>
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Fullscreen Media Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[70] bg-black/85 backdrop-blur-sm flex items-center justify-center p-6 animate-fade-up cursor-zoom-out"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="fixed top-5 right-5 w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
            title="关闭预览 (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="媒体大图预览"
            className="max-w-[90vw] max-h-[88vh] object-contain rounded-xl shadow-2xl"
          />
        </div>
      )}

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
                设置会话权限 · {getDisplayName(roleMenu.chat.id, roleMenu.chat.displayName)}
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

      {/* Rename Chat Modal */}
      {renameTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4"
          onClick={() => setRenameTarget(null)}
        >
          <form
            onSubmit={(e) => handleSaveRename(e, false)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[420px] rounded-2xl bg-surface border border-strong p-5 space-y-4 animate-fade-up"
            style={{ boxShadow: "var(--shadow-modal)" }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-[14px] font-semibold text-primary">重命名会话</h3>
                <p className="text-[11.5px] text-muted truncate mt-0.5 font-mono">
                  {renameTarget.id}
                  {renameTarget.originalName && renameTarget.originalName !== renameTarget.id
                    ? ` · 微信原名：${renameTarget.originalName}`
                    : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="studio-btn studio-btn-ghost w-7 h-7 p-0 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-[12px] font-medium text-secondary">
                显示名称 / 备注名
              </label>
              <input
                type="text"
                autoFocus
                value={renameInput}
                onChange={(e) => setRenameInput(e.target.value)}
                placeholder="输入新的备注名称（留空则恢复默认名）"
                className="studio-input w-full px-3 py-2 text-[13px]"
              />
            </div>

            {renameTarget.id !== "filehelper" && (
              <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-surface-2/60 border border-hairline cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncWeChatRemark}
                  onChange={(e) => setSyncWeChatRemark(e.target.checked)}
                  className="mt-0.5 rounded accent-indigo-500"
                />
                <div className="space-y-0.5">
                  <div className="text-[12px] font-medium text-primary">
                    同步修改微信备注名
                  </div>
                  <div className="text-[11px] text-muted leading-snug">
                    不勾选则仅在 Studio 与 AI 上下文中生效；勾选后将同步写入微信联系人/群备注。
                  </div>
                </div>
              </label>
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              {agentConfig.threadAliases?.[renameTarget.id] ? (
                <button
                  type="button"
                  disabled={renaming}
                  onClick={() => handleSaveRename(undefined, true)}
                  className="studio-btn studio-btn-ghost px-2.5 py-1.5 text-[12px] text-muted hover:text-primary"
                >
                  恢复默认名
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRenameTarget(null)}
                  className="studio-btn studio-btn-ghost px-3 py-1.5 text-[12px]"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={renaming}
                  className="studio-btn studio-btn-primary px-4 py-1.5 text-[12px]"
                >
                  {renaming && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>保存</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Whitelist Manager & Adder Modal */}
      {whitelistOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4"
          onClick={() => setWhitelistOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[660px] max-h-[82vh] rounded-2xl bg-surface border border-strong flex flex-col overflow-hidden animate-fade-up"
            style={{ boxShadow: "var(--shadow-modal)" }}
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-hairline flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/12 border border-emerald-500/25 text-emerald-500 flex items-center justify-center">
                  <UserPlus className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-[14.5px] font-semibold text-primary">
                    白名单添加与分级管理
                  </h3>
                  <p className="text-[11.5px] text-muted">
                    从微信通讯录搜索添加好友/群聊，或手动输入 wxid 并分配 Owner / Friend / Guest 权限
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setWhitelistOpen(false)}
                className="studio-btn studio-btn-ghost w-8 h-8 p-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Tabs */}
            <div className="px-5 pt-3 pb-2 border-b border-hairline flex items-center justify-between gap-2 shrink-0">
              <div className="inline-flex p-0.5 rounded-lg bg-surface-2 border border-hairline gap-1">
                {(
                  [
                    { id: "contacts", label: `从通讯录添加 (${contacts.length})` },
                    { id: "current", label: `已加白名单 (${whitelistedItems.length})` },
                    { id: "manual", label: "手动输入 ID" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setWhitelistTab(t.id)}
                    className={`px-3 py-1.5 rounded-md text-[12px] font-medium transition-colors ${
                      whitelistTab === t.id
                        ? "bg-surface text-primary shadow-sm"
                        : "text-muted hover:text-primary"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {whitelistTab === "contacts" && (
                <button
                  type="button"
                  onClick={loadContacts}
                  disabled={loadingContacts || !isWeChatReady}
                  className="studio-btn studio-btn-secondary px-2.5 py-1 text-[11.5px]"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingContacts ? "animate-spin" : ""}`} />
                  <span>刷新通讯录</span>
                </button>
              )}
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
              {whitelistTab === "contacts" && (
                <>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-faint absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={contactQuery}
                      onChange={(e) => setContactQuery(e.target.value)}
                      placeholder="搜索微信昵称、备注、微信号或 wxid..."
                      className="studio-input w-full pl-9 pr-8 py-2 text-[12.5px]"
                    />
                    {contactQuery && (
                      <button
                        type="button"
                        onClick={() => setContactQuery("")}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-faint hover:text-primary"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {!isWeChatReady ? (
                    <div className="py-12 text-center text-[12.5px] text-muted">
                      请先连接并登录微信账号后，即可读取通讯录好友列表。
                    </div>
                  ) : loadingContacts && contacts.length === 0 ? (
                    <div className="py-12 flex items-center justify-center gap-2 text-[12.5px] text-muted">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>正在读取微信通讯录...</span>
                    </div>
                  ) : filteredContacts.length === 0 ? (
                    <div className="py-10 text-center text-[12.5px] text-muted">
                      没有匹配的通讯录联系人，可切换到「手动输入 ID」直接添加。
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {filteredContacts.map((c) => {
                        const role = getThreadRoleById(c.id, c.kind);
                        const shown = getDisplayName(c.id, c.displayName);
                        return (
                          <div
                            key={c.id}
                            className="p-3 rounded-xl bg-surface-2/50 border border-hairline flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0 flex items-center gap-2.5">
                              <div className="w-8 h-8 rounded-lg bg-surface border border-hairline flex items-center justify-center text-[11.5px] font-semibold text-secondary shrink-0">
                                {c.kind === "group" ? (
                                  <Users className="w-4 h-4 text-indigo-400" />
                                ) : (
                                  getInitials(shown)
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[13px] font-medium text-primary truncate">
                                    {shown}
                                  </span>
                                  {c.alias && (
                                    <span className="text-[11px] font-mono text-faint truncate">
                                      @{c.alias}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] font-mono text-muted truncate">
                                  {c.id}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  startChatWith({
                                    id: c.id,
                                    displayName: c.displayName,
                                    kind: c.kind,
                                  })
                                }
                                className="studio-btn studio-btn-secondary px-2 py-1 text-[11px] mr-1"
                                title="立即打开与该联系人的聊天窗口"
                              >
                                <ArrowUpRight className="w-3 h-3 text-indigo-400" />
                                <span>去聊天</span>
                              </button>
                              {(["guest", "friend", "owner"] as const).map((r) => {
                                const active = role === r;
                                const meta = RBAC_META[r];
                                return (
                                  <button
                                    key={r}
                                    type="button"
                                    onClick={() =>
                                      handleSetRoleById(
                                        { id: c.id, displayName: shown, kind: c.kind },
                                        active ? "ignore" : r,
                                      )
                                    }
                                    className={`px-2 py-1 rounded-md border text-[11px] font-mono transition-colors ${
                                      active
                                        ? meta.pillClass
                                        : "bg-surface border-hairline text-muted hover:text-primary"
                                    }`}
                                    title={active ? "点击移出白名单" : `加入白名单并设为 ${meta.label}`}
                                  >
                                    {meta.short}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}

              {whitelistTab === "current" && (
                <>
                  {whitelistedItems.length === 0 ? (
                    <div className="py-12 text-center space-y-2">
                      <p className="text-[13px] text-secondary">当前白名单为空</p>
                      <p className="text-[12px] text-muted">
                        可在「从通讯录添加」或「手动输入 ID」中添加允许 AI 接管的联系人或群聊。
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {whitelistedItems.map((item) => (
                        <div
                          key={item.id}
                          className="p-3 rounded-xl bg-surface-2/50 border border-hairline flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[13px] font-medium text-primary truncate">
                                {item.displayName}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  openRenameModal({
                                    id: item.id,
                                    originalName: item.originalName,
                                    kind: item.kind,
                                  })
                                }
                                className="text-faint hover:text-primary p-0.5"
                                title="重命名备注"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                              <span className="px-1.5 py-0.5 rounded text-[10px] bg-surface border border-hairline text-muted">
                                {item.kind === "group" ? "群聊" : "私聊"}
                              </span>
                            </div>
                            <div className="text-[11px] font-mono text-muted truncate">
                              {item.id}
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                startChatWith({
                                  id: item.id,
                                  displayName: item.originalName,
                                  kind: item.kind,
                                })
                              }
                              className="studio-btn studio-btn-secondary px-2 py-1 text-[11px] mr-1"
                              title="立即打开该会话"
                            >
                              <ArrowUpRight className="w-3 h-3 text-indigo-400" />
                              <span>去聊天</span>
                            </button>
                            {(["guest", "friend", "owner"] as const).map((r) => {
                              const active = item.role === r;
                              const meta = RBAC_META[r];
                              return (
                                <button
                                  key={r}
                                  type="button"
                                  onClick={() =>
                                    handleSetRoleById(
                                      { id: item.id, displayName: item.displayName, kind: item.kind },
                                      r,
                                    )
                                  }
                                  className={`px-2 py-1 rounded-md border text-[11px] font-mono transition-colors ${
                                    active
                                      ? meta.pillClass
                                      : "bg-surface border-hairline text-muted hover:text-primary"
                                  }`}
                                >
                                  {meta.short}
                                </button>
                              );
                            })}
                            <button
                              type="button"
                              onClick={() =>
                                handleSetRoleById(
                                  { id: item.id, displayName: item.displayName, kind: item.kind },
                                  "ignore",
                                )
                              }
                              className="studio-btn studio-btn-ghost px-2 py-1 text-[11px] text-rose-400 hover:bg-rose-500/10"
                              title="移出白名单"
                            >
                              移出
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}

              {whitelistTab === "manual" && (
                <form onSubmit={handleManualAddWhitelist} className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-[12px] font-medium text-secondary">
                      微信会话 ID（私聊 wxid / 群聊 @chatroom / filehelper）
                    </label>
                    <input
                      type="text"
                      required
                      value={manualId}
                      onChange={(e) => setManualId(e.target.value)}
                      placeholder="例如：wxid_5tbhezpgqwrl12 或 12345678@chatroom"
                      className="studio-input w-full px-3 py-2 text-[12.5px] font-mono"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[12px] font-medium text-secondary">
                      自定义备注名（可选，将显示在会话列表并同步给 AI）
                    </label>
                    <input
                      type="text"
                      value={manualName}
                      onChange={(e) => setManualName(e.target.value)}
                      placeholder="例如：板栗饼、课题组群"
                      className="studio-input w-full px-3 py-2 text-[12.5px]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[12px] font-medium text-secondary">
                      初始权限级别（RBAC 硬隔离）
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {(["guest", "friend", "owner"] as const).map((r) => {
                        const meta = RBAC_META[r];
                        const active = manualRole === r;
                        return (
                          <button
                            key={r}
                            type="button"
                            onClick={() => setManualRole(r)}
                            className={`p-3 rounded-xl border text-left space-y-1 transition-all ${
                              active
                                ? "bg-surface-2 border-indigo-500/50 ring-1 ring-indigo-500/20"
                                : "bg-surface-2/40 border-hairline hover:border-strong"
                            }`}
                          >
                            <div className="flex items-center gap-1.5 text-[12.5px] font-medium text-primary">
                              <span className={`w-2 h-2 rounded-full ${meta.dotClass}`} />
                              <span>{meta.label}</span>
                            </div>
                            <p className="text-[11px] text-muted leading-snug">{meta.desc}</p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      disabled={!manualId.trim()}
                      onClick={() =>
                        startChatWith({
                          id: manualId.trim(),
                          displayName: manualName.trim() || manualId.trim(),
                        })
                      }
                      className="studio-btn studio-btn-secondary px-3.5 py-2 text-[12.5px]"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5 text-indigo-400" />
                      <span>直接去聊天</span>
                    </button>
                    <button
                      type="submit"
                      disabled={savingWhitelist || !manualId.trim()}
                      className="studio-btn studio-btn-primary px-4 py-2 text-[12.5px]"
                    >
                      {savingWhitelist ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Plus className="w-3.5 h-3.5" />
                      )}
                      <span>添加到白名单</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
