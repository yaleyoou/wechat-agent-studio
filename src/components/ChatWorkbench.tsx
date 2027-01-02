import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUpRight,
  Ban,
  Bell,
  BellOff,
  BookOpenText,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  CornerUpLeft,
  Cpu,
  Crown,
  Download,
  ExternalLink,
  FileText,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Link2,
  Loader2,
  MessageCircle,
  MessageSquare,
  Mic,
  MoreHorizontal,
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
  SlidersHorizontal,
  Smile,
  Sparkles,
  Square,
  Trash2,
  Upload,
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
  WeChatChatHistory,
  WeChatChatHistoryItem,
  WeChatContact,
  WeChatMessage,
} from "@shared/types";
import { HARNESS_LABELS } from "./Sidebar";
import { ModelCombobox } from "./ModelCombobox";
import { ContactAvatar, isAvatarEligible, refreshContactAvatar } from "./ContactAvatar";
import { MediaLightbox, type LightboxMedia } from "./MediaLightbox";
import { ContactSettingsModal } from "./ContactSettingsModal";
import { formatLastMessagePreview } from "../utils/message-preview";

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
    pillClass: "bg-surface-2 text-muted hover:text-primary",
    dotClass: "bg-zinc-400",
  },
  {
    value: "guest",
    short: "Guest",
    label: "纯聊天 (Guest)",
    desc: "只读无网纯聊天，不读写文件与外部工具",
    pillClass: "bg-slate-500/12 text-secondary",
    dotClass: "bg-slate-400",
  },
  {
    value: "friend",
    short: "Friend",
    label: "信任好友 (Friend)",
    desc: "独立目录可 P 图/查资料，禁查他人聊天",
    pillClass: "bg-[var(--emerald-soft)] text-emerald-tone",
    dotClass: "bg-emerald-500",
  },
  {
    value: "owner",
    short: "Owner",
    label: "主人 (Owner)",
    desc: "全工作区 + 可指挥 wx 查他人聊天、改记忆、跨会话代发",
    pillClass: "bg-[var(--amber-soft)] text-amber-tone",
    dotClass: "bg-amber-500",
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
  isVisible?: boolean;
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
  onActiveThreadChange?: (threadId: string | null) => void;
  onOpenPersonMemory?: (threadId: string) => void;
  onOpenSubagentDrawer?: (threadId?: string) => void;
  onRefreshChats: () => Promise<void>;
  onMarkChatRead: (threadId: string) => Promise<void>;
  onUpdateAgentConfig: (patch: Partial<AgentConfig>) => Promise<boolean | void>;
  onOpenAuthModal: () => void;
  onNotify: (level: "info" | "success" | "warn" | "error", text: string) => void;
  wallpaperDataUrl?: string | null;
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

function getQuoteDisplayText(quote: WeChatMessage["quote"]): string | null {
  if (!quote) return null;
  const raw = (quote.body || quote.text || quote.embeddedText || "").trim();
  if (raw) return raw;
  if (quote.embeddedImage || quote.type === 3) return "[图片]";
  if (quote.type === 47) return "[表情包]";
  if (quote.type === 34) return "[语音]";
  if (quote.type === 43 || quote.type === 62) return "[视频]";
  if (quote.type === 49 && quote.appMessageType === 6) return "[文件]";
  if (quote.type === 49 && quote.appMessageType === 19) return "[聊天记录]";
  if (quote.type === 49 && quote.appMessageType === 5) return "[链接]";
  if (quote.senderName || quote.serverId || quote.messageId) return "[引用消息]";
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

function isFileMessage(msg: WeChatMessage): boolean {
  if (getPreviewableMediaKind(msg) || isVoiceMessage(msg)) return false;
  if (msg.type === 43 || msg.type === 62) return true;
  if (msg.type === 49 && msg.appMessageType === 6) return true;
  if (msg.media && msg.media.length > 0) return true;
  if (msg.type === 49 && !msg.link && !msg.body && !msg.appMessageType) return true;
  return false;
}

function formatByteSize(bytes?: number | null): string | null {
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes <= 0) return null;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function getFileBadgeMeta(
  filename?: string | null,
  isVideo = false,
): { ext: string; cls: string } {
  const clean = (filename || "").trim();
  const dotIdx = clean.lastIndexOf(".");
  const rawExt =
    dotIdx > 0 && dotIdx < clean.length - 1
      ? clean.slice(dotIdx + 1).toUpperCase().slice(0, 5)
      : "";
  if (rawExt === "PDF") {
    return { ext: "PDF", cls: "bg-rose-500/15 text-rose-tone border-rose-500/25" };
  }
  if (["DOC", "DOCX", "PAGES", "RTF", "TXT", "MD"].includes(rawExt)) {
    return { ext: rawExt, cls: "bg-sky-500/15 text-cyan-tone border-sky-500/25" };
  }
  if (["XLS", "XLSX", "CSV", "NUMB"].includes(rawExt)) {
    return { ext: rawExt, cls: "bg-emerald-500/15 text-emerald-tone border-emerald-500/25" };
  }
  if (["PPT", "PPTX", "KEY"].includes(rawExt)) {
    return { ext: rawExt, cls: "bg-amber-500/15 text-amber-tone border-amber-500/25" };
  }
  if (["ZIP", "RAR", "7Z", "TAR", "GZ", "DMG"].includes(rawExt)) {
    return { ext: rawExt, cls: "bg-violet-500/15 text-accent border-violet-500/25" };
  }
  if (isVideo || ["MP4", "MOV", "MKV", "AVI", "WEBM"].includes(rawExt)) {
    return { ext: rawExt || "MP4", cls: "bg-indigo-500/15 text-accent border-indigo-500/25" };
  }
  return { ext: rawExt || "FILE", cls: "bg-surface-2 text-secondary border-hairline" };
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
  opts?: { skipImageSticker?: boolean; skipVoice?: boolean; skipFile?: boolean },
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
        if (!opts?.skipFile) {
          badges.push({ icon: <Film className="w-3.5 h-3.5" />, label: "[视频]" });
        }
      } else {
        if (!opts?.skipFile) {
          badges.push({
            icon: <FileText className="w-3.5 h-3.5" />,
            label: m.filename ? `[文件] ${m.filename}` : "[文件]",
          });
        }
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
      if (!opts?.skipFile) {
        badges.push({ icon: <Film className="w-3.5 h-3.5" />, label: "[视频]" });
      }
    } else if (msg.type === 49 && !msg.link && !msg.body) {
      if (!opts?.skipFile) {
        badges.push({ icon: <FileText className="w-3.5 h-3.5" />, label: "[文件 / 卡片]" });
      }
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
  isVisible = true,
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
  onActiveThreadChange,
  onOpenPersonMemory,
  onOpenSubagentDrawer,
  onRefreshChats,
  onMarkChatRead,
  onUpdateAgentConfig,
  onOpenAuthModal,
  onNotify,
  wallpaperDataUrl = null,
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
    Record<string, { loading?: boolean; dataUrl?: string; filePath?: string; error?: string }>
  >({});
  const [voiceTexts, setVoiceTexts] = useState<
    Record<string, { loading?: boolean; text?: string; error?: string }>
  >({});
  const [fileInfos, setFileInfos] = useState<
    Record<
      string,
      {
        loading?: boolean;
        busyAction?: "open" | "reveal" | "saveAs" | "copyFile" | "copyImage" | null;
        filename?: string | null;
        byteLength?: number | null;
        kind?: string | null;
        cachedPath?: string | null;
        error?: string;
      }
    >
  >({});
  const [lightboxMedia, setLightboxMedia] = useState<LightboxMedia | null>(null);
  const [chatHistoryModal, setChatHistoryModal] = useState<{
    threadId: string;
    messageId: string;
    history: WeChatChatHistory;
    loadingFull?: boolean;
  } | null>(null);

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

  // Header overflow (···) actions menu
  const [moreMenu, setMoreMenu] = useState<{ top: number; left: number } | null>(null);

  // Per-thread Harness / Model override popover (anchored by bottom so expanding never clips off-screen)
  const [overrideMenu, setOverrideMenu] = useState<{ bottom: number; left: number } | null>(null);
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

  // Right-click chat list / header context menu (WeChat-style)
  const [chatContextMenu, setChatContextMenu] = useState<{
    chat: WeChatChat;
    top: number;
    left: number;
  } | null>(null);

  // Right-click message bubble context menu
  const [msgContextMenu, setMsgContextMenu] = useState<{
    threadId: string;
    msg: WeChatMessage;
    senderLabel: string;
    quotePreview: string;
    copyText: string;
    mediaDataUrl?: string | null;
    mediaFilePath?: string | null;
    isMedia?: boolean;
    isFile: boolean;
    top: number;
    left: number;
  } | null>(null);

  // Unified per-contact permissions & automation settings modal
  const [contactSettingsTarget, setContactSettingsTarget] = useState<{
    id: string;
    displayName: string;
    kind: "direct" | "group";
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
  const prevVisibleRef = useRef<boolean>(isVisible);
  const skipAutoScrollRef = useRef(false);
  const isNearBottomRef = useRef(true);
  const hasLoadedOlderRef = useRef(false);
  const loadReqIdRef = useRef(0);
  const prevSelectedThreadRef = useRef<string | null>(null);
  const threadDraftsRef = useRef<
    Map<
      string,
      {
        text: string;
        quote: {
          messageId: string;
          serverId?: string | null;
          senderName: string;
          preview: string;
        } | null;
      }
    >
  >(new Map());
  const composerTextRef = useRef(composerText);
  composerTextRef.current = composerText;
  const replyQuoteRef = useRef(replyQuote);
  replyQuoteRef.current = replyQuote;
  const selectedThreadIdRef = useRef<string | null>(null);
  selectedThreadIdRef.current = selectedThreadId;

  useEffect(() => {
    onActiveThreadChange?.(selectedThreadId);
  }, [selectedThreadId, onActiveThreadChange]);

  useEffect(() => {
    return () => {
      onActiveThreadChange?.(null);
    };
  }, [onActiveThreadChange]);
  const lastExternalSeqRef = useRef<number>(0);
  const mediaRequestedRef = useRef<Set<string>>(new Set());
  const fileInfoRequestedRef = useRef<Set<string>>(new Set());
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const threadSearchInputRef = useRef<HTMLInputElement | null>(null);
  const messageRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const dragDepthRef = useRef<number>(0);
  const lastSeenCommittedSeqRef = useRef<number>(lastCommitted?.seq ?? 0);
  const knownMessageIdsRef = useRef<Set<string>>(new Set());
  const hasMessageBaselineRef = useRef<boolean>(false);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [unreadBelowCount, setUnreadBelowCount] = useState(0);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [quotedJumpTargetId, setQuotedJumpTargetId] = useState<string | null>(null);
  const quotedJumpTimerRef = useRef<number | null>(null);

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

  const memberNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of contacts) {
      if (c.id && c.displayName) map.set(c.id, c.displayName);
    }
    for (const c of chats) {
      if (c.id && c.displayName && c.kind !== "group") {
        map.set(c.id, c.displayName);
      }
    }
    for (const [id, alias] of Object.entries(agentConfig.threadAliases || {})) {
      if (alias?.trim()) map.set(id, alias.trim());
    }
    return map;
  }, [contacts, chats, agentConfig.threadAliases]);

  const resolveMemberDisplayName = useCallback(
    (senderId?: string | null, senderName?: string | null): string | null => {
      if (senderId) {
        const alias = agentConfig.threadAliases?.[senderId]?.trim();
        if (alias) return alias;
      }
      if (senderName && senderName.trim()) return senderName.trim();
      if (senderId) {
        const known = memberNameMap.get(senderId);
        if (known) return known;
      }
      return null;
    },
    [agentConfig.threadAliases, memberNameMap],
  );

  const jumpToQuotedMessage = useCallback((targetId: string) => {
    const el = messageRefs.current[targetId];
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setQuotedJumpTargetId(targetId);
    if (quotedJumpTimerRef.current !== null) {
      window.clearTimeout(quotedJumpTimerRef.current);
    }
    quotedJumpTimerRef.current = window.setTimeout(() => {
      setQuotedJumpTargetId(null);
      quotedJumpTimerRef.current = null;
    }, 1800);
  }, []);

  useEffect(() => {
    return () => {
      if (quotedJumpTimerRef.current !== null) {
        window.clearTimeout(quotedJumpTimerRef.current);
      }
    };
  }, []);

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
    if (!isVisible) return;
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
        if (lightboxMedia) setLightboxMedia(null);
        else if (chatHistoryModal) setChatHistoryModal(null);
        else if (contactSettingsTarget) setContactSettingsTarget(null);
        else if (renameTarget) setRenameTarget(null);
        else if (whitelistOpen) setWhitelistOpen(false);
        else if (chatContextMenu) setChatContextMenu(null);
        else if (msgContextMenu) setMsgContextMenu(null);
        else if (roleMenu) setRoleMenu(null);
        else if (pauseMenu) setPauseMenu(null);
        else if (moreMenu) setMoreMenu(null);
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
    isVisible,
    selectedThreadId,
    lightboxMedia,
    chatHistoryModal,
    contactSettingsTarget,
    renameTarget,
    whitelistOpen,
    chatContextMenu,
    msgContextMenu,
    roleMenu,
    pauseMenu,
    moreMenu,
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

  // Close floating header & context popovers on window resize
  useEffect(() => {
    if (!roleMenu && !pauseMenu && !moreMenu && !overrideMenu && !chatContextMenu && !msgContextMenu) {
      return;
    }
    const onResize = () => {
      setRoleMenu(null);
      setPauseMenu(null);
      setMoreMenu(null);
      setOverrideMenu(null);
      setChatContextMenu(null);
      setMsgContextMenu(null);
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
    };
  }, [roleMenu, pauseMenu, moreMenu, overrideMenu, chatContextMenu, msgContextMenu]);

  const openRoleMenu = (chat: WeChatChat, e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setPauseMenu(null);
    setMoreMenu(null);
    setOverrideMenu(null);
    if (roleMenu && roleMenu.chat.id === chat.id) {
      setRoleMenu(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 296;
    const menuHeight = 350;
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
    setMoreMenu(null);
    setOverrideMenu(null);
    if (pauseMenu) {
      setPauseMenu(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 224;
    const left = Math.max(
      12,
      Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 12),
    );
    const top = rect.bottom + 6;
    setPauseMenu({ top, left });
  };

  const openMoreMenu = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setRoleMenu(null);
    setPauseMenu(null);
    setOverrideMenu(null);
    if (moreMenu) {
      setMoreMenu(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 236;
    const left = Math.max(
      12,
      Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 12),
    );
    const top = rect.bottom + 6;
    setMoreMenu({ top, left });
  };

  const openOverrideMenu = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setRoleMenu(null);
    setPauseMenu(null);
    setMoreMenu(null);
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
    const menuWidth = 324;
    const left = Math.max(
      12,
      Math.min(rect.left, window.innerWidth - menuWidth - 12),
    );
    const bottom = Math.max(
      16,
      Math.min(window.innerHeight - rect.top + 8, window.innerHeight - 120),
    );
    setOverrideMenu({ bottom, left });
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

  const handleResetChatContextById = useCallback(
    async (threadId: string, label?: string) => {
      if (!window.studio) {
        onNotify("warn", "浏览器预览模式无本地模型会话");
        return;
      }
      try {
        await window.studio.resetSession(threadId);
        onNotify(
          "success",
          `已重置「${label || getDisplayName(threadId, threadId)}」的底层对话窗口（专属记忆完整保留）`,
        );
      } catch (err) {
        onNotify("error", `重置失败：${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [getDisplayName, onNotify],
  );

  const handlePauseThreadAiById = useCallback(
    async (threadId: string, minutes: number | "forever", label?: string) => {
      if (!window.studio) {
        onNotify("warn", "浏览器预览模式无法暂停后台 AI 接管");
        return;
      }
      const peer = label || getDisplayName(threadId, threadId);
      setPausingThread(true);
      try {
        await window.studio.pauseThreadAi(threadId, minutes);
        setNowMs(Date.now());
        if (minutes === "forever") {
          onNotify("info", `已暂停「${peer}」AI 接管（直到手动恢复）`);
        } else if (minutes > 0) {
          onNotify("info", `已暂停「${peer}」AI 接管 ${minutes} 分钟`);
        } else {
          onNotify("success", `已立即恢复「${peer}」AI 接管`);
        }
      } catch (err) {
        onNotify("error", `更新暂停状态失败：${err instanceof Error ? err.message : String(err)}`);
      } finally {
        setPausingThread(false);
      }
    },
    [getDisplayName, onNotify],
  );

  const handleProactiveNowById = useCallback(
    async (threadId: string, label?: string) => {
      if (proactiveLoading) return;
      if (!window.studio) {
        onNotify("warn", "浏览器预览模式无法触发主动聊天");
        return;
      }
      setProactiveLoading(true);
      try {
        const res = await window.studio.triggerProactiveNow(threadId, agentConfig.dryRun);
        if (!res.ok) {
          onNotify("error", res.error || "主动冒泡失败");
        } else {
          if (res.preview && selectedThreadIdRef.current === threadId) {
            setAiPreview({ source: "proactive", text: res.preview });
          }
          const peer = label || getDisplayName(threadId, threadId);
          onNotify(
            "success",
            agentConfig.dryRun
              ? `已演练生成一条发给「${peer}」的主动消息`
              : `已向「${peer}」触发主动冒泡`,
          );
          if (selectedThreadIdRef.current === threadId) {
            void window.studio.listMessagesPage(threadId, { limit: 60 }).then((page) => {
              if (selectedThreadIdRef.current !== threadId) return;
              const freshItems = Array.isArray(page?.items) ? page.items : [];
              setMessages((prev) => {
                const map = new Map<string, WeChatMessage>();
                for (const m of prev) map.set(m.id, m);
                for (const m of freshItems) map.set(m.id, m);
                return sortMessagesChronological(Array.from(map.values()));
              });
            }).catch(() => {});
          }
        }
      } catch (err) {
        onNotify("error", `主动冒泡异常：${err instanceof Error ? err.message : String(err)}`);
      } finally {
        setProactiveLoading(false);
      }
    },
    [agentConfig.dryRun, getDisplayName, onNotify, proactiveLoading],
  );

  const openChatContextMenu = useCallback((chat: WeChatChat, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setRoleMenu(null);
    setPauseMenu(null);
    setMoreMenu(null);
    setOverrideMenu(null);
    setMsgContextMenu(null);
    const menuWidth = 244;
    const menuHeight = 450;
    const left = Math.max(8, Math.min(e.clientX, window.innerWidth - menuWidth - 8));
    const top = Math.max(8, Math.min(e.clientY, window.innerHeight - menuHeight - 8));
    setChatContextMenu({ chat, top, left });
  }, []);

  const openMessageContextMenu = useCallback(
    (
      e: React.MouseEvent,
      payload: {
        threadId: string;
        msg: WeChatMessage;
        senderLabel: string;
        quotePreview: string;
        copyText: string;
        mediaDataUrl?: string | null;
        mediaFilePath?: string | null;
        isMedia?: boolean;
        isFile: boolean;
      },
    ) => {
      e.preventDefault();
      e.stopPropagation();
      setChatContextMenu(null);
      setRoleMenu(null);
      setPauseMenu(null);
      setMoreMenu(null);
      setOverrideMenu(null);
      const menuWidth = 192;
      const menuHeight = payload.isMedia ? 300 : payload.isFile ? 240 : 160;
      const left = Math.max(8, Math.min(e.clientX, window.innerWidth - menuWidth - 8));
      const top = Math.max(8, Math.min(e.clientY, window.innerHeight - menuHeight - 8));
      setMsgContextMenu({ ...payload, top, left });
    },
    [],
  );

  const openContactSettingsFor = useCallback(
    (target: { id: string; displayName: string; kind?: string }) => {
      setChatContextMenu(null);
      setRoleMenu(null);
      setMoreMenu(null);
      setPauseMenu(null);
      setWhitelistOpen(false);
      setContactSettingsTarget({
        id: target.id,
        displayName: target.displayName,
        kind: isGroupThreadId(target.id, target.kind) ? "group" : "direct",
      });
    },
    [],
  );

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
      const reqId = !silent ? ++loadReqIdRef.current : loadReqIdRef.current;
      if (!silent) {
        setLoadingMessages(true);
        hasLoadedOlderRef.current = false;
      }
      try {
        const page = await window.studio.listMessagesPage(threadId, { limit: 60 });
        if (selectedThreadIdRef.current !== threadId) return;
        if (loadReqIdRef.current !== reqId) return;
        const freshItems = Array.isArray(page?.items) ? page.items : [];
        if (silent) {
          let addedIncoming = 0;
          const known = knownMessageIdsRef.current;
          const hadBaseline = hasMessageBaselineRef.current;
          for (const m of freshItems) {
            if (!known.has(m.id)) {
              known.add(m.id);
              if (hadBaseline && m.direction === "incoming") {
                addedIncoming += 1;
              }
            }
          }
          hasMessageBaselineRef.current = true;
          if (addedIncoming > 0 && !isNearBottomRef.current) {
            setUnreadBelowCount((c) => c + addedIncoming);
          }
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
          const known = new Set<string>();
          for (const m of freshItems) known.add(m.id);
          knownMessageIdsRef.current = known;
          hasMessageBaselineRef.current = true;
          setMessages(sortMessagesChronological(freshItems));
          setNextCursor(page?.nextCursor ?? null);
        }
      } catch (err) {
        if (!silent && selectedThreadIdRef.current === threadId) {
          onNotify("error", `拉取消息失败：${err instanceof Error ? err.message : String(err)}`);
        }
      } finally {
        if (!silent && loadReqIdRef.current === reqId && selectedThreadIdRef.current === threadId) {
          setLoadingMessages(false);
        }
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
      for (const m of olderItems) {
        knownMessageIdsRef.current.add(m.id);
      }
      hasLoadedOlderRef.current = true;
      isNearBottomRef.current = false;
      skipAutoScrollRef.current = true;
      setMessages((prev) => {
        const map = new Map<string, WeChatMessage>();
        for (const m of olderItems) map.set(m.id, m);
        for (const m of prev) map.set(m.id, m);
        return sortMessagesChronological(Array.from(map.values()));
      });
      setNextCursor(page?.nextCursor ?? null);
      requestAnimationFrame(() => {
        if (selectedThreadIdRef.current !== threadId) {
          skipAutoScrollRef.current = false;
          return;
        }
        const el = timelineContainerRef.current;
        if (el) {
          const delta = el.scrollHeight - prevScrollHeight;
          el.scrollTop = prevScrollTop + Math.max(0, delta);
          const near = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
          isNearBottomRef.current = near;
          setShowScrollBottom(!near);
          if (near) setUnreadBelowCount(0);
        }
        requestAnimationFrame(() => {
          skipAutoScrollRef.current = false;
        });
      });
    } catch (err) {
      if (selectedThreadIdRef.current === threadId) {
        onNotify("error", `加载更早消息失败：${err instanceof Error ? err.message : String(err)}`);
      }
    } finally {
      if (selectedThreadIdRef.current === threadId) {
        setLoadingMoreMessages(false);
      }
    }
  };

  const loadMediaPreview = useCallback(
    async (
      threadId: string,
      messageId: string,
      kindHint: "image" | "sticker",
      force = false,
      itemId?: string,
    ) => {
      if (!window.studio) return;
      const cleanItem = itemId?.trim() || "";
      const key = cleanItem ? `${threadId}:${messageId}:item:${cleanItem}` : `${threadId}:${messageId}`;
      if (!force && mediaRequestedRef.current.has(key)) return;
      mediaRequestedRef.current.add(key);
      setMediaPreviews((prev) => ({
        ...prev,
        [key]: { loading: true },
      }));
      try {
        const res = await window.studio.getMessageMediaPreview(
          threadId,
          messageId,
          kindHint,
          cleanItem || undefined,
        );
        if (res.ok && res.dataUrl) {
          setMediaPreviews((prev) => ({
            ...prev,
            [key]: { loading: false, dataUrl: res.dataUrl, filePath: res.filePath },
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

  const openChatHistoryModal = useCallback(
    (threadId: string, msg: WeChatMessage) => {
      const initialHistory: WeChatChatHistory =
        msg.chatHistory && msg.chatHistory.items.length > 0
          ? msg.chatHistory
          : {
              title:
                (msg.body || "")
                  .split(/\r?\n/)[0]
                  ?.replace(/^\[Chat History\]\s*/i, "")
                  .trim() || "聊天记录",
              truncated: true,
              items: (msg.body || "")
                .split(/\r?\n/)
                .slice(1)
                .filter(Boolean)
                .map((line, i) => {
                  const sep = line.indexOf(": ");
                  return {
                    id: String(i),
                    kind: line.endsWith("[Image]") ? "image" : "text",
                    senderName: sep > 0 ? line.slice(0, sep) : null,
                    text: sep > 0 ? line.slice(sep + 2) : line,
                  };
                }),
            };

      const collectImageIds = (items: WeChatChatHistoryItem[]): string[] => {
        const ids: string[] = [];
        const walk = (list: WeChatChatHistoryItem[]) => {
          for (const it of list) {
            if ((it.kind === "image" || it.dataType === 2) && it.id) {
              ids.push(it.id);
            }
            if (it.items?.length) walk(it.items);
          }
        };
        walk(items);
        return ids;
      };

      const preloadImages = (history: WeChatChatHistory) => {
        const ids = collectImageIds(history.items);
        if (ids.length === 0) return;
        void (async () => {
          let i = 0;
          const worker = async () => {
            while (i < ids.length) {
              const itemId = ids[i++];
              await loadMediaPreview(threadId, msg.id, "image", false, itemId);
            }
          };
          await Promise.all(Array.from({ length: Math.min(3, ids.length) }, worker));
        })();
      };

      const canFetchFull = typeof window.studio?.getMessage === "function";
      const needFullFetch = Boolean(
        canFetchFull && (initialHistory.truncated || initialHistory.items.length === 0),
      );
      setChatHistoryModal({
        threadId,
        messageId: msg.id,
        history: initialHistory,
        loadingFull: needFullFetch,
      });
      preloadImages(initialHistory);

      if (needFullFetch && canFetchFull) {
        void window.studio
          .getMessage(msg.id)
          .then((fullMsg) => {
            const fullHistory =
              fullMsg?.chatHistory && fullMsg.chatHistory.items.length > 0
                ? fullMsg.chatHistory
                : initialHistory;
            setChatHistoryModal((prev) =>
              prev && prev.messageId === msg.id
                ? { ...prev, history: fullHistory, loadingFull: false }
                : prev,
            );
            preloadImages(fullHistory);
          })
          .catch(() => {
            setChatHistoryModal((prev) =>
              prev && prev.messageId === msg.id ? { ...prev, loadingFull: false } : prev,
            );
          });
      }
    },
    [loadMediaPreview],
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

  // Auto-load file metadata (real filename & byte size) for downloadable attachments in active thread
  const loadFileInfo = useCallback(
    async (threadId: string, messageId: string, force = false) => {
      if (!window.studio?.getMessageFileInfo) return;
      const key = `${threadId}:${messageId}`;
      if (!force && fileInfoRequestedRef.current.has(key)) return;
      fileInfoRequestedRef.current.add(key);
      setFileInfos((prev) => ({
        ...prev,
        [key]: { ...prev[key], loading: true, error: undefined },
      }));
      try {
        const res = await window.studio.getMessageFileInfo(threadId, messageId);
        if (res.ok) {
          setFileInfos((prev) => ({
            ...prev,
            [key]: {
              ...prev[key],
              loading: false,
              filename: res.filename ?? prev[key]?.filename ?? null,
              byteLength: res.byteLength ?? prev[key]?.byteLength ?? null,
              kind: res.kind ?? prev[key]?.kind ?? null,
              cachedPath: res.cachedPath ?? prev[key]?.cachedPath ?? null,
              error: undefined,
            },
          }));
        } else {
          setFileInfos((prev) => ({
            ...prev,
            [key]: {
              ...prev[key],
              loading: false,
            },
          }));
        }
      } catch {
        setFileInfos((prev) => ({
          ...prev,
          [key]: { ...prev[key], loading: false },
        }));
      }
    },
    [],
  );

  useEffect(() => {
    if (!selectedThreadId || !isWeChatReady || !window.studio || messages.length === 0) return;
    const targets: string[] = [];
    for (let i = messages.length - 1; i >= 0 && targets.length < 15; i--) {
      const m = messages[i];
      if (m.threadId && m.threadId !== selectedThreadId) continue;
      if (isFileMessage(m)) targets.push(m.id);
    }
    const pending = targets.filter(
      (id) => !fileInfoRequestedRef.current.has(`${selectedThreadId}:${id}`),
    );
    if (pending.length === 0) return;

    let cancelled = false;
    (async () => {
      let idx = 0;
      const worker = async () => {
        while (!cancelled && idx < pending.length) {
          const msgId = pending[idx++];
          await loadFileInfo(selectedThreadId, msgId, false);
        }
      };
      await Promise.all(
        Array.from({ length: Math.min(3, pending.length) }, worker),
      );
    })();

    return () => {
      cancelled = true;
    };
  }, [messages, selectedThreadId, isWeChatReady, loadFileInfo]);

  const handleFileAction = async (
    threadId: string,
    messageId: string,
    mode: "open" | "reveal" | "saveAs" | "copyFile" | "copyImage",
  ) => {
    if (!window.studio?.openMessageFile) {
      onNotify("warn", "浏览器预览模式无法操作本地文件");
      return;
    }
    const key = `${threadId}:${messageId}`;
    setFileInfos((prev) => ({
      ...prev,
      [key]: { ...prev[key], busyAction: mode, error: undefined },
    }));
    try {
      const res = await window.studio.openMessageFile(threadId, messageId, mode);
      if (res.canceled) {
        setFileInfos((prev) => ({
          ...prev,
          [key]: { ...prev[key], busyAction: null },
        }));
        return;
      }
      if (res.ok) {
        setFileInfos((prev) => ({
          ...prev,
          [key]: {
            ...prev[key],
            busyAction: null,
            filename: res.filename || prev[key]?.filename || null,
            byteLength: res.byteLength ?? prev[key]?.byteLength ?? null,
            cachedPath: mode === "saveAs" ? prev[key]?.cachedPath : (res.filePath || prev[key]?.cachedPath || null),
            error: undefined,
          },
        }));
        if (mode === "saveAs" && res.filePath) {
          onNotify("success", `已保存文件到 ${res.filePath}`);
        } else if (mode === "copyFile") {
          onNotify("success", "已复制文件，可直接 ⌘V 粘贴到访达或微信");
        } else if (mode === "copyImage") {
          onNotify("success", "已复制图片到剪贴板");
        }
      } else {
        const errMsg = res.error || "文件操作失败";
        setFileInfos((prev) => ({
          ...prev,
          [key]: { ...prev[key], busyAction: null, error: errMsg },
        }));
        onNotify("error", errMsg);
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      setFileInfos((prev) => ({
        ...prev,
        [key]: { ...prev[key], busyAction: null, error: errMsg },
      }));
      onNotify("error", `操作文件失败：${errMsg}`);
    }
  };

  const handleMediaQuickAction = async (
    target: {
      threadId: string;
      messageId: string;
      filePath?: string | null;
      dataUrl?: string | null;
      name?: string | null;
    },
    action: "copyImage" | "copyFile" | "reveal" | "open" | "saveAs",
  ) => {
    try {
      if (action === "copyImage") {
        if (window.studio?.copyImage && (target.filePath || target.dataUrl)) {
          const res = await window.studio.copyImage({
            filePath: target.filePath || undefined,
            dataUrl: target.dataUrl || undefined,
          });
          if (res.ok) {
            onNotify("success", "已复制图片到剪贴板");
            return;
          }
        }
        await handleFileAction(target.threadId, target.messageId, "copyImage");
        return;
      }
      if (action === "copyFile") {
        if (target.filePath && window.studio?.copyLocalFile) {
          const res = await window.studio.copyLocalFile(target.filePath);
          if (res.ok) {
            onNotify("success", "已复制文件，可直接 ⌘V 粘贴到访达或微信");
            return;
          }
        }
        await handleFileAction(target.threadId, target.messageId, "copyFile");
        return;
      }
      if (action === "reveal" || action === "open") {
        if (target.filePath && window.studio?.openLocalFile) {
          const res = await window.studio.openLocalFile(target.filePath, action === "reveal");
          if (res.ok) return;
        }
        await handleFileAction(target.threadId, target.messageId, action);
        return;
      }
      if (action === "saveAs") {
        if (window.studio?.saveLocalFileAs && (target.filePath || target.dataUrl)) {
          const res = await window.studio.saveLocalFileAs({
            filePath: target.filePath || undefined,
            dataUrl: target.dataUrl || undefined,
            defaultName: target.name || undefined,
          });
          if (res.ok && res.filePath) {
            onNotify("success", `已保存到 ${res.filePath}`);
            return;
          }
          if (res.canceled) return;
        }
        await handleFileAction(target.threadId, target.messageId, "saveAs");
      }
    } catch (err) {
      onNotify("error", `操作失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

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
    const prevId = prevSelectedThreadRef.current;
    if (prevId && prevId !== selectedThreadId) {
      const prevText = composerTextRef.current;
      const prevQuote = replyQuoteRef.current;
      if (prevText.trim() || prevQuote) {
        threadDraftsRef.current.set(prevId, { text: prevText, quote: prevQuote });
      } else {
        threadDraftsRef.current.delete(prevId);
      }
    }
    if (prevId !== selectedThreadId) {
      const savedDraft = selectedThreadId ? threadDraftsRef.current.get(selectedThreadId) : undefined;
      setComposerText(savedDraft?.text || "");
      setReplyQuote(savedDraft?.quote || null);
      prevSelectedThreadRef.current = selectedThreadId;
    }

    setAiPreview(null);
    setNextCursor(null);
    setStickerPickerOpen(false);
    setPauseMenu(null);
    setMoreMenu(null);
    setOverrideMenu(null);
    setChatContextMenu(null);
    setPendingPasteImage(null);
    setThreadSearchOpen(false);
    setThreadSearchQuery("");
    setThreadSearchFilterOnly(false);
    setActiveMatchIdx(0);
    setLoadingMoreMessages(false);
    hasLoadedOlderRef.current = false;
    skipAutoScrollRef.current = false;
    isNearBottomRef.current = true;
    knownMessageIdsRef.current = new Set();
    hasMessageBaselineRef.current = false;
    setShowScrollBottom(false);
    setUnreadBelowCount(0);
    dragDepthRef.current = 0;
    setIsDraggingFiles(false);
    messageRefs.current = {};
    setMessages([]);
    if (selectedThreadId && isWeChatReady) {
      loadMessages(selectedThreadId);
    }
  }, [selectedThreadId, isWeChatReady, loadMessages]);

  // React to live committed messages for active thread
  useEffect(() => {
    if (!lastCommitted) return;
    const isNewSeq = lastCommitted.seq !== lastSeenCommittedSeqRef.current;
    lastSeenCommittedSeqRef.current = lastCommitted.seq;
    if (!isNewSeq) return;
    if (lastCommitted.threadId === selectedThreadId) {
      loadMessages(selectedThreadId, true);
      if (isVisible && document.visibilityState === "visible" && document.hasFocus()) {
        void onMarkChatRead(selectedThreadId);
      }
    }
  }, [lastCommitted, selectedThreadId, isVisible, loadMessages, onMarkChatRead]);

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
    if (!isVisible || !isWeChatReady || !selectedChat || selectedChat.unreadCount <= 0) return;
    if (document.visibilityState !== "visible") return;
    void onMarkChatRead(selectedChat.id);
  }, [isVisible, isWeChatReady, selectedChat?.id, selectedChat?.unreadCount, onMarkChatRead]);

  // Also clear unread badge for the currently open chat when window regains focus
  useEffect(() => {
    const syncReadOnFocus = () => {
      if (
        isVisible &&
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
  }, [isVisible, isWeChatReady, selectedChat, onMarkChatRead]);

  const scrollTimelineToBottom = useCallback((smooth = false) => {
    const snap = () => {
      const el = timelineContainerRef.current;
      if (!el || el.clientHeight === 0) return;
      if (smooth) {
        el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
      } else {
        el.scrollTop = el.scrollHeight;
      }
    };
    requestAnimationFrame(() => {
      snap();
      if (!smooth) {
        requestAnimationFrame(snap);
      }
    });
  }, []);

  useEffect(() => {
    const becameVisible = isVisible && !prevVisibleRef.current;
    prevVisibleRef.current = isVisible;

    if (!isVisible || !selectedThreadId || messages.length === 0) return;
    if (skipAutoScrollRef.current) {
      return;
    }
    const isThreadSwitch = lastScrolledThreadRef.current !== selectedThreadId;
    if (!isThreadSwitch && !becameVisible && threadSearchOpen && threadSearchQuery.trim()) {
      return;
    }
    if (!isThreadSwitch && !becameVisible && !isNearBottomRef.current) {
      return;
    }
    lastScrolledThreadRef.current = selectedThreadId;
    isNearBottomRef.current = true;
    setShowScrollBottom(false);
    setUnreadBelowCount(0);
    scrollTimelineToBottom(!isThreadSwitch && !becameVisible);
  }, [
    isVisible,
    messages.length,
    selectedThreadId,
    threadSearchOpen,
    threadSearchQuery,
    scrollTimelineToBottom,
  ]);

  // Keep pinned to bottom when async image previews / file cards expand while viewing latest messages
  useEffect(() => {
    if (!isVisible || !selectedThreadId || messages.length === 0 || chatHistoryModal) return;
    if (skipAutoScrollRef.current || !isNearBottomRef.current) return;
    if (threadSearchOpen && threadSearchQuery.trim()) return;
    scrollTimelineToBottom(false);
  }, [
    isVisible,
    selectedThreadId,
    messages.length,
    mediaPreviews,
    fileInfos,
    chatHistoryModal,
    threadSearchOpen,
    threadSearchQuery,
    scrollTimelineToBottom,
  ]);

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
        msg.quote?.embeddedText || "",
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
    const targetThreadId = selectedChat.id;
    setSending(true);
    try {
      const quotePayload = replyQuote
        ? {
            messageId: replyQuote.messageId,
            ...(replyQuote.serverId ? { serverId: replyQuote.serverId } : {}),
          }
        : undefined;
      const res = await window.studio.sendText(targetThreadId, text, quotePayload);
      if (res.ok) {
        threadDraftsRef.current.delete(targetThreadId);
        if (selectedThreadIdRef.current === targetThreadId) {
          if (overrideText === undefined) setComposerText("");
          setReplyQuote(null);
          setAiPreview(null);
          isNearBottomRef.current = true;
          setShowScrollBottom(false);
          setUnreadBelowCount(0);
          await loadMessages(targetThreadId, true);
          scrollTimelineToBottom(true);
        }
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
        isNearBottomRef.current = true;
        setShowScrollBottom(false);
        setUnreadBelowCount(0);
        onNotify("success", "图片已发送");
        await loadMessages(selectedChat.id, true);
        scrollTimelineToBottom(true);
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
        isNearBottomRef.current = true;
        setShowScrollBottom(false);
        setUnreadBelowCount(0);
        onNotify("success", "文件已发送");
        await loadMessages(selectedChat.id, true);
        scrollTimelineToBottom(true);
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
        isNearBottomRef.current = true;
        setShowScrollBottom(false);
        setUnreadBelowCount(0);
        await loadMessages(selectedChat.id, true);
        scrollTimelineToBottom(true);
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

  // Auto-grow composer height smoothly between 2 lines (54px) and ~7 lines (168px)
  useEffect(() => {
    const el = composerRef.current;
    if (!el || !isVisible) return;
    el.style.height = "auto";
    const nextH = Math.max(54, Math.min(el.scrollHeight, 168));
    el.style.height = `${nextH}px`;
  }, [composerText, selectedThreadId, isVisible]);

  // Safety cleanup for drag-and-drop overlay if user presses Esc or switches apps mid-drag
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

  const hasDraggedFiles = (dt: React.DragEvent["dataTransfer"] | null | undefined): boolean => {
    if (!dt?.types) return false;
    return Array.from(dt.types).includes("Files");
  };

  const handlePaneDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    if (!selectedChat || !hasDraggedFiles(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current += 1;
    if (!isDraggingFiles) setIsDraggingFiles(true);
  };

  const handlePaneDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!selectedChat || !hasDraggedFiles(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "copy";
  };

  const handlePaneDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!selectedChat) return;
    e.preventDefault();
    e.stopPropagation();
    const nextTarget = e.relatedTarget as Node | null;
    if (!nextTarget || !e.currentTarget.contains(nextTarget)) {
      dragDepthRef.current = 0;
      setIsDraggingFiles(false);
      return;
    }
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDraggingFiles(false);
    }
  };

  const handlePaneDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    if (!selectedChat || !hasDraggedFiles(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDraggingFiles(false);

    if (sendingMedia) {
      onNotify("info", "当前正在发送媒体文件，请稍候再试");
      return;
    }
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法发送拖拽文件");
      return;
    }

    const droppedFiles = Array.from(e.dataTransfer.files || []);
    if (droppedFiles.length === 0) return;

    const maxBatch = 6;
    const filesToSend = droppedFiles.slice(0, maxBatch);
    if (droppedFiles.length > maxBatch) {
      onNotify("info", `单次最多连续发送 ${maxBatch} 个文件，已截取前 ${maxBatch} 个`);
    }

    const targetThreadId = selectedChat.id;
    const quotePayload = replyQuote
      ? {
          messageId: replyQuote.messageId,
          ...(replyQuote.serverId ? { serverId: replyQuote.serverId } : {}),
        }
      : undefined;

    setSendingMedia(true);
    let sentCount = 0;
    let usedQuote = false;
    try {
      for (const file of filesToSend) {
        const localPath =
          window.studio.getPathForFile?.(file) ||
          (file as File & { path?: string }).path ||
          "";
        const isImg =
          /\.(png|jpe?g|gif|webp|bmp)$/i.test(file.name || "") ||
          /^image\/(png|jpe?g|gif|webp|bmp)$/i.test(file.type || "");

        if (!localPath) {
          if (isImg) {
            const reader = new FileReader();
            reader.onload = () => {
              if (
                typeof reader.result === "string" &&
                selectedThreadIdRef.current === targetThreadId
              ) {
                setPendingPasteImage({
                  dataUrl: reader.result,
                  filename: file.name || `drop-${Date.now()}.png`,
                });
              }
            };
            reader.readAsDataURL(file);
            onNotify("info", "已载入拖入图片，按 Enter 即可发送");
          } else {
            onNotify("warn", `无法读取「${file.name || "文件"}」的本地路径`);
          }
          continue;
        }

        if (isImg) {
          const res = await window.studio.sendImageFile(
            targetThreadId,
            localPath,
            !usedQuote ? quotePayload : undefined,
          );
          if (res.ok) {
            sentCount += 1;
            usedQuote = true;
          } else if (!res.canceled) {
            onNotify("error", res.error || `发送图片「${file.name}」失败`);
          }
        } else {
          const res = await window.studio.sendAttachmentFile(targetThreadId, localPath);
          if (res.ok) {
            sentCount += 1;
          } else if (!res.canceled) {
            onNotify("error", res.error || `发送文件「${file.name}」失败`);
          }
        }
      }

      if (sentCount > 0) {
        if (selectedThreadIdRef.current === targetThreadId) {
          if (usedQuote) setReplyQuote(null);
          isNearBottomRef.current = true;
          setShowScrollBottom(false);
          setUnreadBelowCount(0);
          await loadMessages(targetThreadId, true);
          scrollTimelineToBottom(true);
        }
        onNotify(
          "success",
          sentCount === 1 ? "已发送拖入的文件" : `已连续发送 ${sentCount} 个文件`,
        );
        void onRefreshChats();
      }
    } catch (err) {
      onNotify("error", `拖拽发送失败：${err instanceof Error ? err.message : String(err)}`);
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
        isNearBottomRef.current = true;
        setShowScrollBottom(false);
        setUnreadBelowCount(0);
        onNotify("success", "截图已发送");
        await loadMessages(selectedChat.id, true);
        scrollTimelineToBottom(true);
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
    const targetThreadId = selectedChat.id;
    setGenerating(true);
    try {
      const promptHint = composerText.trim() || undefined;
      const res = await window.studio.generateReplyOnce(targetThreadId, promptHint);
      if (!res.ok) {
        onNotify("error", res.error || "AI 回复生成失败");
      } else {
        if (res.reply && res.reply.trim()) {
          if (selectedThreadIdRef.current === targetThreadId) {
            setAiPreview({ source: "reply", text: res.reply.trim() });
          }
          onNotify("success", agentConfig.dryRun ? "已生成演练回复（未真实发送）" : "AI 已完成回复生成");
        } else {
          onNotify("info", "AI 判断本轮无需回复（NO_REPLY）");
        }
        if (selectedThreadIdRef.current === targetThreadId) {
          await loadMessages(targetThreadId, true);
        }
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
    const targetThreadId = selectedChat.id;
    setProactiveLoading(true);
    try {
      const res = await window.studio.triggerProactiveNow(targetThreadId, agentConfig.dryRun);
      if (!res.ok) {
        onNotify("error", res.error || "主动冒泡失败");
      } else {
        if (res.preview && selectedThreadIdRef.current === targetThreadId) {
          setAiPreview({ source: "proactive", text: res.preview });
        }
        onNotify(
          "success",
          agentConfig.dryRun ? "已演练生成一条主动消息" : "已触发主动冒泡",
        );
        if (selectedThreadIdRef.current === targetThreadId) {
          await loadMessages(targetThreadId, true);
        }
      }
    } catch (err) {
      onNotify("error", `主动冒泡异常：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setProactiveLoading(false);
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
  const overrideAvailableModels = useMemo(
    () =>
      Array.from(
        new Set(
          [
            ...(overrideSelectedProvider?.availableModels || []),
            overrideSelectedProvider?.model || "",
            overrideSelectedProvider?.extraModels?.opus || "",
            overrideSelectedProvider?.extraModels?.sonnet || "",
            overrideSelectedProvider?.extraModels?.haiku || "",
          ]
            .map((m) => m.trim())
            .filter(Boolean),
        ),
      ),
    [overrideSelectedProvider],
  );

  return (
    <div className="flex-1 flex min-w-0 h-full bg-canvas">
      {/* Left Chats Column (272px) */}
      <div className="w-[272px] shrink-0 h-full border-r border-hairline flex flex-col bg-sidebar/35">
        {/* Unified 52px header aligned with Sidebar & Thread Header */}
        <div className="page-header px-3.5 flex items-center justify-between gap-2 titlebar-drag border-b border-hairline">
          <span className="text-[14px] font-semibold tracking-[-0.01em] text-primary">
            会话
          </span>
          <div className="flex items-center gap-1 no-drag">
            <button
              type="button"
              onClick={() => {
                setWhitelistTab("contacts");
                setWhitelistOpen(true);
              }}
              className="studio-btn studio-btn-secondary h-8 px-2.5 text-[12.5px]"
              title="从微信通讯录或手动输入 ID 添加 / 管理白名单"
            >
              <UserPlus className="w-3.5 h-3.5 text-emerald-tone" />
              <span>白名单</span>
              <span className="text-[12px] font-mono tabular-nums text-muted">
                {whitelistedItems.length}
              </span>
            </button>
            <button
              type="button"
              onClick={onRefreshChats}
              disabled={loadingChats}
              className="studio-btn studio-btn-ghost w-8 h-8 p-0"
              title="刷新会话列表"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingChats ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        {/* Search & Filter Tabs */}
        <div className="px-3 py-2.5 space-y-2 border-b border-hairline shrink-0">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-faint absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索联系人或群聊…"
              className="studio-input w-full pl-8 pr-7 py-1.5 text-[13px]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-faint hover:text-primary"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 gap-1 p-0.5 rounded-[10px] bg-surface-2">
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
                  title={`${t.label} (${t.count})`}
                  className={`py-1.5 px-2 rounded-[8px] text-[12.5px] font-medium transition-all flex items-center justify-center gap-1 ${
                    active
                      ? "bg-surface text-primary shadow-sm"
                      : "text-muted hover:text-primary"
                  }`}
                >
                  <span>{t.label}</span>
                  {active && t.count > 0 && (
                    <span className="text-[12px] font-normal tabular-nums text-muted">
                      {t.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Chat List */}
        <div className="flex-1 overflow-y-auto px-2 py-2 space-y-1">
          {!isWeChatReady && mergedChats.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-5 py-10 space-y-3.5">
              <div
                className="w-11 h-11 rounded-2xl bg-surface flex items-center justify-center text-muted"
                style={{ boxShadow: "var(--shadow-card)" }}
              >
                <QrCode className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <p className="text-[14px] font-medium text-primary">微信尚未连接</p>
                <p className="text-[12.5px] text-muted leading-relaxed">
                  扫码登录微信账号后即可查看并接管会话。
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenAuthModal}
                className="studio-btn studio-btn-primary px-3.5 py-2 text-[13px]"
              >
                <QrCode className="w-4 h-4" />
                <span>扫码登录</span>
              </button>
            </div>
          ) : filteredChats.length === 0 ? (
            <div className="py-12 px-4 text-center text-[13px] text-muted">
              {loadingChats ? "正在同步会话…" : "没有匹配的会话"}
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
                  className={`group w-full px-3 py-2.5 rounded-xl cursor-pointer transition-colors flex items-center gap-3 ${
                    selected
                      ? "bg-[var(--bg-active)]"
                      : "hover:bg-[var(--bg-hover)]"
                  }`}
                >
                  {/* Clean Avatar (real WeChat avatar with smooth fallback to initials) */}
                  <ContactAvatar
                    contactId={chat.id}
                    name={shownName}
                    kind={chat.kind}
                    sizeClass="w-10 h-10"
                    roundedClass="rounded-xl"
                    fallbackClassName={`text-[13px] font-semibold ${
                      chat.kind === "group"
                        ? "bg-[var(--accent-soft)] text-accent"
                        : selected
                          ? "bg-surface text-primary"
                          : "bg-surface-2 text-secondary"
                    }`}
                  />

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="text-[13.5px] font-medium text-primary truncate"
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
                        {chatPauseLabel && (
                          <span title={`AI ${chatPauseLabel}`} className="text-amber-tone shrink-0">
                            <PauseCircle className="w-3.5 h-3.5" />
                          </span>
                        )}
                        {chat.pinned && <Pin className="w-3 h-3 text-faint shrink-0" />}
                        {chat.muted && <BellOff className="w-3 h-3 text-faint shrink-0" />}
                      </div>
                      <span className="text-[12px] tabular-nums text-faint shrink-0">
                        {formatShortTime(chat.lastMessage?.createdAt)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 mt-1">
                      <p className="text-[12.5px] text-muted truncate leading-snug">
                        {busy ? (
                          <span className="text-accent">AI 正在思考…</span>
                        ) : debouncing ? (
                          <span className="text-amber-tone">合并消息中…</span>
                        ) : chatSubagentCount > 0 ? (
                          <span className="text-cyan-tone">
                            后台处理中 ({chatSubagentCount})
                          </span>
                        ) : (
                          formatLastMessagePreview(chat.lastMessage)
                        )}
                      </p>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {chat.unreadCount > 0 && (
                          <span className="min-w-[19px] h-[19px] px-1.5 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] text-[11px] font-semibold tabular-nums flex items-center justify-center">
                            {chat.unreadCount > 99 ? "99+" : chat.unreadCount}
                          </span>
                        )}

                        {/* Single soft borderless RBAC pill */}
                        <button
                          type="button"
                          onClick={(e) => openRoleMenu(chat, e)}
                          title={`${roleMeta.label} — ${roleMeta.desc}（点击切换权限）`}
                          className={`inline-flex items-center justify-center rounded-md text-[12px] font-medium transition-all ${
                            role !== "ignore"
                              ? `px-1.5 py-0.5 leading-none ${roleMeta.pillClass} hover:brightness-95 dark:hover:brightness-110`
                              : "w-6 h-6 text-faint opacity-0 group-hover:opacity-100 hover:text-primary hover:bg-surface-3"
                          }`}
                        >
                          {role !== "ignore" ? (
                            <span>{roleMeta.short}</span>
                          ) : (
                            <Shield className="w-3.5 h-3.5" />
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
      <div
        className="flex-1 flex flex-col min-w-0 h-full relative"
        onDragEnter={handlePaneDragEnter}
        onDragOver={handlePaneDragOver}
        onDragLeave={handlePaneDragLeave}
        onDrop={(e) => void handlePaneDrop(e)}
      >
        {isDraggingFiles && selectedChat && (
          <div className="absolute inset-3 z-50 rounded-2xl border-2 border-dashed border-[var(--accent)] bg-canvas/90 backdrop-blur-sm flex flex-col items-center justify-center gap-3 pointer-events-none animate-fade-up">
            <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center text-accent">
              <Upload className="w-6 h-6" />
            </div>
            <div className="text-center space-y-1 px-6">
              <p className="text-[15px] font-semibold text-primary">
                松开鼠标发送给「{getDisplayName(selectedChat.id, selectedChat.displayName)}」
              </p>
              <p className="text-[12.5px] text-muted">
                自动识别图片（直发预览）与任意文档附件（单次最多 6 个）
              </p>
            </div>
          </div>
        )}
        {!selectedChat ? (
          <div className="flex-1 flex flex-col">
            <div className="page-header titlebar-drag border-b border-hairline" />
            <div className="flex-1 flex flex-col items-center justify-center text-center px-8 space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-surface-2 flex items-center justify-center text-accent">
                <MessageSquare className="w-5 h-5" />
              </div>
              <div className="space-y-1.5 max-w-sm">
                <h2 className="text-[16px] font-semibold text-primary">
                  选择一个会话开始聊天
                </h2>
                <p className="text-[13px] text-muted leading-relaxed">
                  可随时设置联系人权限、手动发消息，或让{" "}
                  <span className="font-medium text-secondary">
                    {HARNESS_LABELS[agentConfig.activeHarness].label}
                  </span>{" "}
                  为你生成回复。
                </p>
              </div>
              {!isWeChatReady && (
                <button
                  type="button"
                  onClick={onOpenAuthModal}
                  className="studio-btn studio-btn-primary px-4 py-2 text-[13px]"
                >
                  <QrCode className="w-4 h-4" />
                  <span>扫码登录微信</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Single-Row 52px Thread Header (4 crisp right controls, never wraps) */}
            <header className="page-header px-5 border-b border-hairline flex items-center justify-between gap-3 titlebar-drag bg-canvas">
              <div
                className="flex items-center gap-2.5 min-w-0 no-drag"
                onContextMenu={(e) => openChatContextMenu(selectedChat, e)}
              >
                <ContactAvatar
                  contactId={selectedChat.id}
                  name={getDisplayName(selectedChat.id, selectedChat.displayName)}
                  kind={selectedChat.kind}
                  sizeClass="w-7 h-7"
                  roundedClass="rounded-lg"
                  iconClassName="w-3.5 h-3.5"
                  eager
                  fallbackClassName={`text-[11.5px] font-semibold ${
                    selectedChat.kind === "group"
                      ? "bg-[var(--accent-soft)] text-accent"
                      : "bg-surface-2 text-secondary"
                  }`}
                />
                <h2
                  className="min-w-[72px] text-[15.5px] font-semibold tracking-[-0.015em] text-primary truncate cursor-pointer hover:text-accent transition-colors"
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
                  title={`${getDisplayName(selectedChat.id, selectedChat.displayName)} (${selectedChat.id}) · 双击改备注 · 右键打开快捷菜单`}
                >
                  {getDisplayName(selectedChat.id, selectedChat.displayName)}
                </h2>


                {activeThreadInFlight && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--accent-soft)] text-accent text-[12px] font-medium shrink-0">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>推理中</span>
                  </span>
                )}
                {!activeThreadInFlight && activeThreadDebouncing && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--amber-soft)] text-amber-tone text-[12px] font-medium shrink-0">
                    合并中
                  </span>
                )}
                {activeThreadSubagents.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onOpenSubagentDrawer?.(selectedChat.id)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--cyan-soft)] hover:brightness-95 dark:hover:brightness-110 text-cyan-tone text-[12px] font-medium shrink-0 cursor-pointer transition"
                    title={
                      activeThreadSubagents
                        .map((s) => {
                          const tag = s.displayTarget || [s.harness, s.model].filter(Boolean).join("/");
                          const step = s.latestStep ? ` · ${s.latestStep}` : "";
                          return `• ${tag ? `[${tag}] ` : ""}${s.task}${step}`;
                        })
                        .join("\n") + "\n\n点击打开后台任务实时监视器"
                    }
                  >
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>后台任务 {activeThreadSubagents.length}</span>
                  </button>
                )}
                {(activeThreadInFlight ||
                  activeThreadDebouncing ||
                  activeThreadSubagents.length > 0) && (
                  <button
                    type="button"
                    onClick={handleAbortThreadTurn}
                    disabled={abortingTurn}
                    className="studio-btn h-7 px-2.5 text-[12px] bg-[var(--rose-soft)] text-rose-tone hover:brightness-95 dark:hover:brightness-110 shrink-0"
                    title="中止当前会话的 AI 生成与后台任务"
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
                {/* 1. RBAC Role Selector */}
                {(() => {
                  const activeRole = getThreadRole(selectedChat);
                  const meta = RBAC_META[activeRole];
                  return (
                    <button
                      type="button"
                      onClick={(e) => openRoleMenu(selectedChat, e)}
                      className={`studio-btn h-8 px-2.5 text-[12.5px] ${meta.pillClass} hover:brightness-95 dark:hover:brightness-110`}
                      title={`当前权限：${meta.label} — ${meta.desc}`}
                    >
                      {renderRoleIcon(activeRole, "w-3.5 h-3.5")}
                      <span>{meta.short}</span>
                      <ChevronDown className="w-3.5 h-3.5 opacity-60" />
                    </button>
                  );
                })()}

                {/* 2. Per-Thread Pause AI */}
                <button
                  type="button"
                  onClick={openPauseMenu}
                  disabled={pausingThread}
                  className={`studio-btn h-8 text-[12.5px] ${
                    activeThreadPauseLabel
                      ? "px-2.5 bg-[var(--amber-soft)] text-amber-tone hover:brightness-95 dark:hover:brightness-110"
                      : "studio-btn-ghost px-2.5 text-secondary"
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
                    <PauseCircle className="w-4 h-4" />
                  )}
                  <span>{activeThreadPauseLabel || "暂停"}</span>
                </button>

                {/* 3. In-Thread Search Toggle */}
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
                  className={`studio-btn w-8 h-8 p-0 ${
                    threadSearchOpen
                      ? "bg-[var(--accent-soft)] text-accent"
                      : "studio-btn-ghost"
                  }`}
                  title="搜索当前会话消息 (⌘F)"
                >
                  <Search className="w-4 h-4" />
                </button>

                {/* 4. Overflow More Actions Menu */}
                <button
                  type="button"
                  onClick={openMoreMenu}
                  className={`studio-btn w-8 h-8 p-0 ${
                    moreMenu
                      ? "bg-[var(--bg-active)] text-primary"
                      : "studio-btn-ghost"
                  }`}
                  title="更多操作（专属记忆、权限与自动化设置、主动冒泡等）"
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>
              </div>
            </header>

            {/* Inline In-Thread Keyword Search Bar */}
            {threadSearchOpen && (
              <div className="px-5 py-2.5 border-b border-hairline bg-surface/80 flex items-center gap-2.5 shrink-0 animate-fade-up">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-3.5 h-3.5 text-faint absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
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
                    placeholder="在当前会话中搜索…"
                    className="studio-input w-full pl-8 pr-7 py-1.5 text-[13px]"
                  />
                  {threadSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setThreadSearchQuery("")}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-faint hover:text-primary"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <span className="text-[12px] font-mono tabular-nums text-muted min-w-[68px] text-center">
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
                    className="studio-btn studio-btn-secondary w-8 h-8 p-0"
                    title="上一条匹配（更早）"
                  >
                    <ChevronUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => jumpSearchMatch(1)}
                    disabled={searchMatches.length === 0}
                    className="studio-btn studio-btn-secondary w-8 h-8 p-0"
                    title="下一条匹配（更新）"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setThreadSearchFilterOnly((v) => !v)}
                  className={`studio-btn h-8 px-2.5 text-[12px] ${
                    threadSearchFilterOnly
                      ? "bg-[var(--accent-soft)] text-accent"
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
                  className="studio-btn studio-btn-ghost w-8 h-8 p-0 ml-auto"
                  title="关闭搜索 (Esc)"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Message Timeline (with optional Telegram/WeChat-style custom chat wallpaper layer) */}
            <div className="flex-1 min-h-0 relative flex flex-col overflow-hidden">
              {wallpaperDataUrl && (agentConfig.customAppearance?.wallpaperScope ?? "chat") === "chat" && (
                <>
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-cover bg-center bg-no-repeat scale-105"
                    style={{
                      backgroundImage: `url(${wallpaperDataUrl})`,
                      filter: `blur(${agentConfig.customAppearance?.wallpaperBlur ?? 4}px)`,
                    }}
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      opacity: agentConfig.customAppearance?.wallpaperOverlayOpacity ?? 0.62,
                    }}
                  />
                </>
              )}
              <div
                ref={timelineContainerRef}
                onScroll={(e) => {
                  const el = e.currentTarget;
                  if (el.clientHeight === 0) return;
                  const near = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
                  isNearBottomRef.current = near;
                  setShowScrollBottom((prev) => (prev === !near ? prev : !near));
                  if (near) {
                    setUnreadBelowCount((prev) => (prev === 0 ? 0 : 0));
                  }
                }}
                className="relative z-10 flex-1 overflow-y-auto overflow-x-hidden px-6 py-5"
              >
              {nextCursor && !loadingMessages && (
                <div className="flex justify-center pb-4">
                  <button
                    type="button"
                    onClick={handleLoadOlderMessages}
                    disabled={loadingMoreMessages}
                    className="studio-btn studio-btn-secondary px-3.5 py-1.5 rounded-full text-[12.5px]"
                  >
                    {loadingMoreMessages ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ChevronUp className="w-3.5 h-3.5 text-muted" />
                    )}
                    <span>{loadingMoreMessages ? "加载中…" : "加载更早消息"}</span>
                  </button>
                </div>
              )}

              {loadingMessages && messages.length === 0 ? (
                <div className="h-full flex items-center justify-center gap-2 text-muted text-[13px]">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>正在加载消息记录…</span>
                </div>
              ) : visibleMessages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center text-muted space-y-2">
                  <p className="text-[14px] text-secondary">
                    {threadSearchOpen && threadSearchFilterOnly && threadSearchQuery.trim()
                      ? "当前消息中没有匹配项"
                      : "暂无同步消息记录"}
                  </p>
                  <p className="text-[12.5px] text-faint">
                    {threadSearchOpen && threadSearchFilterOnly && threadSearchQuery.trim()
                      ? nextCursor
                        ? "可尝试先加载更早消息，或更换关键词。"
                        : "请尝试更换其他关键词。"
                      : "可在下方输入框直接发送第一条消息。"}
                  </p>
                </div>
              ) : (
                <div className="space-y-1 min-w-0">
                  {visibleMessages.map((msg, idx) => {
                    const highlightQuery = threadSearchOpen ? threadSearchQuery.trim() : "";
                    const isActiveSearchMatch = activeMatchId === msg.id;
                    const isSearchMatch = Boolean(highlightQuery) && searchMatchSet.has(msg.id);
                    const prevMsg = idx > 0 ? visibleMessages[idx - 1] : null;
                    const curMs = parseMessageTimeMs(msg.createdAt);
                    const prevMs = prevMsg ? parseMessageTimeMs(prevMsg.createdAt) : 0;
                    const showTimeDivider =
                      curMs > 0 && (idx === 0 || (prevMs > 0 && curMs - prevMs >= 5 * 60 * 1000));

                    // System notice (type 10000)
                    if (msg.type === 10000) {
                      return (
                        <div
                          key={msg.id}
                          ref={(el) => {
                            messageRefs.current[msg.id] = el;
                          }}
                          className="flex justify-center py-2.5"
                        >
                          <span
                            className={`px-3 py-1 rounded-full bg-surface-2 text-[12px] text-muted max-w-md text-center ${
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
                    const sameSenderAsPrev =
                      Boolean(prevMsg) &&
                      prevMsg!.type !== 10000 &&
                      prevMsg!.direction === msg.direction &&
                      (selectedChat.kind !== "group" ||
                        (prevMsg!.senderId || prevMsg!.senderName) ===
                          (msg.senderId || msg.senderName)) &&
                      !showTimeDivider &&
                      curMs > 0 &&
                      prevMs > 0 &&
                      curMs - prevMs < 5 * 60 * 1000;

                    const previewKind = getPreviewableMediaKind(msg);
                    const voiceMsg = isVoiceMessage(msg);
                    const fileMsg = isFileMessage(msg);
                    const mediaKey = `${selectedChat.id}:${msg.id}`;
                    const mediaPreview = previewKind ? mediaPreviews[mediaKey] : undefined;
                    const voiceState = voiceMsg ? voiceTexts[msg.id] : undefined;
                    const fileState = fileMsg ? fileInfos[mediaKey] : undefined;
                    const isVideoMsg =
                      msg.type === 43 ||
                      msg.type === 62 ||
                      (fileState?.kind || "").toLowerCase().includes("video") ||
                      Boolean(
                        msg.media?.some((m) =>
                          (m.kind || m.contentType || "").toLowerCase().includes("video"),
                        ),
                      );
                    const inlineFileName =
                      fileState?.filename ||
                      msg.media?.find((m) => m.filename)?.filename ||
                      null;
                    const mediaNode = renderMediaBadge(msg, {
                      skipImageSticker: Boolean(previewKind),
                      skipVoice: voiceMsg,
                      skipFile: fileMsg,
                    });
                    const quoteText = getQuoteDisplayText(msg.quote);
                    const quoteIsSelf = Boolean(
                      msg.quote &&
                        (msg.quote.direction === "outgoing" ||
                          (activeAccount?.ownUsername &&
                            msg.quote.senderId === activeAccount.ownUsername)),
                    );
                    const quoteSenderLabel = msg.quote
                      ? quoteIsSelf
                        ? activeAccount?.alias || msg.quote.senderName || "我"
                        : resolveMemberDisplayName(msg.quote.senderId, msg.quote.senderName) ||
                          msg.quote.senderName ||
                          null
                      : null;
                    const quoteTargetMsg = msg.quote
                      ? visibleMessages.find(
                          (m) =>
                            (msg.quote?.messageId && m.id === msg.quote.messageId) ||
                            (msg.quote?.serverId && m.serverId === msg.quote.serverId),
                        ) || null
                      : null;
                    const isQuotedJumpTarget = quotedJumpTargetId === msg.id;

                    const senderLabel = outgoing
                      ? activeAccount?.alias || activeAccount?.ownUsername || "我"
                      : selectedChat.kind === "group"
                        ? resolveMemberDisplayName(msg.senderId, msg.senderName) ||
                          msg.senderId ||
                          "群成员"
                        : getDisplayName(selectedChat.id, msg.senderName || selectedChat.displayName);
                    const quotePreviewText =
                      msg.body?.trim() ||
                      (previewKind === "sticker"
                        ? "[表情包]"
                        : previewKind === "image"
                          ? "[图片]"
                          : voiceMsg
                            ? voiceState?.text || "[语音]"
                            : fileMsg
                              ? inlineFileName
                                ? `[文件] ${inlineFileName}`
                                : isVideoMsg
                                  ? "[视频]"
                                  : "[文件]"
                              : msg.link?.title || "[消息]");

                    return (
                      <React.Fragment key={msg.id}>
                        {showTimeDivider && (
                          <div className="flex justify-center py-3">
                            <span className="text-[12px] tabular-nums text-faint">
                              {formatShortTime(msg.createdAt)}
                            </span>
                          </div>
                        )}

                        <div
                          ref={(el) => {
                            messageRefs.current[msg.id] = el;
                          }}
                          className={`group/msg flex flex-col min-w-0 w-full animate-fade-up ${
                            outgoing ? "items-end" : "items-start"
                          } ${sameSenderAsPrev ? "mt-1" : idx > 0 && !showTimeDivider ? "mt-4" : ""}`}
                        >
                          {!sameSenderAsPrev && (
                            <div
                              className={`flex items-center gap-2 mb-1.5 px-1 text-[12px] text-muted ${
                                outgoing ? "flex-row-reverse" : "flex-row"
                              }`}
                            >
                              <span className="font-medium">{senderLabel}</span>
                              {!showTimeDivider && msg.createdAt && (
                                <span className="tabular-nums text-faint">
                                  {formatShortTime(msg.createdAt)}
                                </span>
                              )}
                            </div>
                          )}

                          <div
                            className={`flex items-end gap-2 max-w-[78%] min-w-0 ${
                              outgoing ? "flex-row-reverse" : "flex-row"
                            }`}
                          >
                            <div
                              onContextMenu={(e) =>
                                openMessageContextMenu(e, {
                                  threadId: selectedChat.id,
                                  msg,
                                  senderLabel,
                                  quotePreview: quotePreviewText.slice(0, 120),
                                  copyText: (msg.body || voiceState?.text || "").trim(),
                                  mediaDataUrl: mediaPreview?.dataUrl || null,
                                  mediaFilePath: mediaPreview?.filePath || null,
                                  isMedia: Boolean(previewKind),
                                  isFile: fileMsg,
                                })
                              }
                              className={`min-w-0 max-w-full overflow-hidden rounded-2xl px-4 py-2.5 text-[14px] leading-[1.6] space-y-2 border transition-shadow ${
                                outgoing
                                  ? "rounded-tr-[6px] bg-[var(--bubble-out-bg)] border-[var(--bubble-out-border)] text-primary"
                                  : "rounded-tl-[6px] bg-[var(--bubble-in-bg)] border-[var(--bubble-in-border)] text-primary"
                              } ${
                                isActiveSearchMatch
                                  ? "ring-2 ring-amber-400/75 shadow-md"
                                  : isQuotedJumpTarget
                                    ? "ring-2 ring-accent/80 shadow-md"
                                    : isSearchMatch
                                      ? "ring-1 ring-amber-400/35"
                                      : ""
                              }`}
                            >
                              {msg.quote && quoteText && (
                                <div
                                  onClick={
                                    quoteTargetMsg
                                      ? () => jumpToQuotedMessage(quoteTargetMsg.id)
                                      : undefined
                                  }
                                  title={quoteTargetMsg ? "点击定位到被引用的原消息" : undefined}
                                  className={`pl-3 pr-2 py-1.5 border-l-2 border-accent/50 bubble-inset rounded-r-lg text-[12.5px] text-muted leading-snug min-w-0 ${
                                    quoteTargetMsg
                                      ? "cursor-pointer hover:bg-surface-2/80 transition-colors"
                                      : ""
                                  }`}
                                >
                                  {quoteSenderLabel && (
                                    <span className="font-medium text-secondary mr-1.5">
                                      {quoteSenderLabel}
                                    </span>
                                  )}
                                  <span className="line-clamp-2 break-words [overflow-wrap:anywhere]">
                                    {renderHighlightedText(quoteText, highlightQuery)}
                                  </span>
                                </div>
                              )}

                              {previewKind && (
                                <div className="space-y-1.5">
                                  {mediaPreview?.dataUrl ? (
                                    <div className="relative inline-block group/media">
                                      <img
                                        src={mediaPreview.dataUrl}
                                        alt={previewKind === "sticker" ? "表情包" : "图片"}
                                        onLoad={() => {
                                          if (isNearBottomRef.current && !skipAutoScrollRef.current) {
                                            scrollTimelineToBottom(false);
                                          }
                                        }}
                                        onClick={() =>
                                          setLightboxMedia({
                                            url: mediaPreview.dataUrl!,
                                            filePath: mediaPreview.filePath || null,
                                            threadId: selectedChat.id,
                                            messageId: msg.id,
                                            name: inlineFileName || (previewKind === "sticker" ? "sticker.png" : "wechat-image.png"),
                                          })
                                        }
                                        className={
                                          previewKind === "sticker"
                                            ? "max-w-[136px] max-h-[136px] rounded-xl object-contain sticker-stage p-1 cursor-zoom-in hover:brightness-95 transition"
                                            : "max-w-[240px] max-h-[240px] rounded-xl object-cover cursor-zoom-in hover:brightness-95 transition"
                                        }
                                      />
                                      <div className="absolute top-1.5 right-1.5 flex items-center gap-0.5 p-0.5 rounded-lg bg-black/65 backdrop-blur-md border border-white/15 text-white opacity-0 group-hover/media:opacity-100 transition-opacity">
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            void handleMediaQuickAction(
                                              {
                                                threadId: selectedChat.id,
                                                messageId: msg.id,
                                                filePath: mediaPreview.filePath,
                                                dataUrl: mediaPreview.dataUrl,
                                                name: inlineFileName,
                                              },
                                              "copyImage",
                                            );
                                          }}
                                          className="w-6 h-6 rounded-md hover:bg-white/20 flex items-center justify-center transition-colors"
                                          title="复制图片"
                                          aria-label="复制图片"
                                        >
                                          <Copy className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            void handleMediaQuickAction(
                                              {
                                                threadId: selectedChat.id,
                                                messageId: msg.id,
                                                filePath: mediaPreview.filePath,
                                                dataUrl: mediaPreview.dataUrl,
                                                name: inlineFileName,
                                              },
                                              "reveal",
                                            );
                                          }}
                                          className="w-6 h-6 rounded-md hover:bg-white/20 flex items-center justify-center transition-colors"
                                          title="在访达中显示"
                                          aria-label="在访达中显示"
                                        >
                                          <FolderOpen className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            void handleMediaQuickAction(
                                              {
                                                threadId: selectedChat.id,
                                                messageId: msg.id,
                                                filePath: mediaPreview.filePath,
                                                dataUrl: mediaPreview.dataUrl,
                                                name: inlineFileName,
                                              },
                                              "saveAs",
                                            );
                                          }}
                                          className="w-6 h-6 rounded-md hover:bg-white/20 flex items-center justify-center transition-colors"
                                          title="另存为"
                                          aria-label="另存为"
                                        >
                                          <Download className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    </div>
                                  ) : mediaPreview?.loading ? (
                                    <div className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-surface-2 text-[12.5px] text-muted">
                                      <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
                                      <span>
                                        {previewKind === "sticker" ? "加载表情中…" : "加载图片中…"}
                                      </span>
                                    </div>
                                  ) : (
                                    <div className="space-y-1 min-w-0">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          loadMediaPreview(selectedChat.id, msg.id, previewKind, true)
                                        }
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-2 hover:bg-surface-3 text-[12.5px] text-secondary transition-colors"
                                        title={mediaPreview?.error || undefined}
                                      >
                                        {previewKind === "sticker" ? (
                                          <Smile className="w-4 h-4 text-amber-tone" />
                                        ) : (
                                          <ImageIcon className="w-4 h-4 text-accent" />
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
                                        mediaPreview.error.includes("sticker_source_dns_not_public") ? (
                                          <div className="space-y-1 max-w-[260px]">
                                            <div className="text-[11.5px] text-rose-tone leading-snug">
                                              代理 Fake-IP 拦截了表情 CDN（需放行 qpic.cn / qq.com）
                                            </div>
                                            <button
                                              type="button"
                                              onClick={async () => {
                                                const snippet = [
                                                  "fake-ip-filter:",
                                                  "  - '+.qpic.cn'",
                                                  "  - '+.qq.com'",
                                                  "  - '+.qlogo.cn'",
                                                  "  - '+.gtimg.cn'",
                                                  "  - '+.wechat.com'",
                                                  "  - '+.weixincdn.com'",
                                                ].join("\n");
                                                try {
                                                  await navigator.clipboard.writeText(snippet);
                                                  onNotify(
                                                    "success",
                                                    "已复制 Clash fake-ip-filter 规则，添加到全局 DNS / 扩展脚本并重载后点击「重新加载表情」即可",
                                                  );
                                                } catch {
                                                  onNotify("error", "复制规则失败");
                                                }
                                              }}
                                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-surface-2 hover:bg-[var(--accent-soft)] text-[11px] text-accent border border-hairline transition-colors"
                                            >
                                              <span>复制 Clash 分流放行规则</span>
                                            </button>
                                          </div>
                                        ) : (
                                          <div className="text-[12px] text-rose-tone max-w-[220px] truncate">
                                            {mediaPreview.error}
                                          </div>
                                        )
                                      )}
                                    </div>
                                  )}
                                </div>
                              )}

                              {voiceMsg && (
                                <div className="space-y-2">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="inline-flex items-center gap-1.5 text-[13px] text-secondary">
                                      <Mic className="w-4 h-4 text-emerald-tone" />
                                      <span>语音消息</span>
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => handleTranscribeVoice(msg.id)}
                                      disabled={Boolean(voiceState?.loading)}
                                      className="studio-btn studio-btn-secondary h-7 px-2.5 text-[12px]"
                                    >
                                      {voiceState?.loading ? (
                                        <>
                                          <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
                                          <span>识别中…</span>
                                        </>
                                      ) : (
                                        <span>
                                          {voiceState?.text
                                            ? "重新转文字"
                                            : voiceState?.error
                                              ? "重试"
                                              : "转文字"}
                                        </span>
                                      )}
                                    </button>
                                  </div>
                                  {voiceState?.text && (
                                    <div className="px-3 py-2 rounded-xl bubble-inset text-[13px] text-primary whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed">
                                      {renderHighlightedText(voiceState.text, highlightQuery)}
                                    </div>
                                  )}
                                  {voiceState?.error && (
                                    <div className="text-[12px] text-rose-tone">
                                      {voiceState.error}
                                    </div>
                                  )}
                                </div>
                              )}

                              {fileMsg && (() => {
                                const badge = getFileBadgeMeta(inlineFileName, isVideoMsg);
                                const sizeText = formatByteSize(fileState?.byteLength);
                                const busy = fileState?.busyAction;
                                const displayName =
                                  inlineFileName ||
                                  (fileState?.loading
                                    ? "正在读取文件信息…"
                                    : isVideoMsg
                                      ? "微信视频文件"
                                      : "微信文件附件");
                                const statusText =
                                  busy === "open"
                                    ? "正在下载并打开…"
                                    : busy === "reveal"
                                      ? "正在定位文件…"
                                      : busy === "copyFile"
                                        ? "正在复制文件…"
                                        : busy === "saveAs"
                                          ? "正在准备另存…"
                                          : fileState?.cachedPath
                                            ? "已缓存 · 点击打开"
                                            : "点击下载并打开";
                                return (
                                  <div className="min-w-[236px] max-w-[304px] rounded-xl bubble-inset border border-hairline overflow-hidden">
                                    <button
                                      type="button"
                                      disabled={Boolean(busy)}
                                      onClick={() =>
                                        void handleFileAction(selectedChat.id, msg.id, "open")
                                      }
                                      className="w-full p-3 flex items-center gap-3 text-left bubble-inset-hover transition-colors disabled:opacity-70"
                                      title={`点击打开 ${displayName}`}
                                    >
                                      <div
                                        className={`w-10 h-10 rounded-xl border flex flex-col items-center justify-center shrink-0 ${badge.cls}`}
                                      >
                                        {busy ? (
                                          <Loader2 className="w-4 h-4 animate-spin" />
                                        ) : isVideoMsg ? (
                                          <Film className="w-4 h-4" />
                                        ) : (
                                          <span className="text-[11px] font-mono font-bold tracking-tight leading-none">
                                            {badge.ext}
                                          </span>
                                        )}
                                      </div>
                                      <div className="flex-1 min-w-0">
                                        <div className="text-[13.5px] font-medium text-primary leading-snug line-clamp-2 break-all">
                                          {renderHighlightedText(displayName, highlightQuery)}
                                        </div>
                                        <div className="mt-0.5 text-[12px] text-muted flex items-center gap-1.5">
                                          {sizeText && (
                                            <>
                                              <span className="font-mono tabular-nums">
                                                {sizeText}
                                              </span>
                                              <span>·</span>
                                            </>
                                          )}
                                          <span className="truncate">{statusText}</span>
                                        </div>
                                      </div>
                                    </button>

                                    <div className="grid grid-cols-4 divide-x divide-[var(--border-hairline)] border-t border-hairline text-[12px]">
                                      <button
                                        type="button"
                                        disabled={Boolean(busy)}
                                        onClick={() =>
                                          void handleFileAction(selectedChat.id, msg.id, "open")
                                        }
                                        className="py-1.5 px-1.5 flex items-center justify-center gap-1 text-secondary hover:text-primary bubble-inset-hover transition-colors disabled:opacity-50"
                                      >
                                        <ExternalLink className="w-3.5 h-3.5" />
                                        <span>打开</span>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={Boolean(busy)}
                                        onClick={() =>
                                          void handleFileAction(selectedChat.id, msg.id, "copyFile")
                                        }
                                        className="py-1.5 px-1.5 flex items-center justify-center gap-1 text-secondary hover:text-primary bubble-inset-hover transition-colors disabled:opacity-50"
                                        title="复制文件到剪贴板（可直接 ⌘V 粘贴）"
                                      >
                                        <Copy className="w-3.5 h-3.5" />
                                        <span>复制</span>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={Boolean(busy)}
                                        onClick={() =>
                                          void handleFileAction(selectedChat.id, msg.id, "reveal")
                                        }
                                        className="py-1.5 px-1.5 flex items-center justify-center gap-1 text-secondary hover:text-primary bubble-inset-hover transition-colors disabled:opacity-50"
                                        title="在访达中显示文件"
                                      >
                                        <FolderOpen className="w-3.5 h-3.5" />
                                        <span>访达</span>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={Boolean(busy)}
                                        onClick={() =>
                                          void handleFileAction(selectedChat.id, msg.id, "saveAs")
                                        }
                                        className="py-1.5 px-1.5 flex items-center justify-center gap-1 text-secondary hover:text-primary bubble-inset-hover transition-colors disabled:opacity-50"
                                        title="另存为到指定位置"
                                      >
                                        <Download className="w-3.5 h-3.5" />
                                        <span>另存</span>
                                      </button>
                                    </div>

                                    {fileState?.error && (
                                      <div className="px-3 py-1.5 border-t border-hairline text-[12px] text-rose-tone bg-rose-500/5 break-words">
                                        {fileState.error}
                                      </div>
                                    )}
                                  </div>
                                );
                              })()}

                              {mediaNode}

                              {msg.link && (msg.link.title || msg.link.url) && (
                                <div
                                  role={msg.link.url ? "button" : undefined}
                                  tabIndex={msg.link.url ? 0 : undefined}
                                  onClick={() => {
                                    if (msg.link?.url) {
                                      void window.studio?.openExternalUrl?.(msg.link.url);
                                    }
                                  }}
                                  onKeyDown={(e) => {
                                    if (msg.link?.url && (e.key === "Enter" || e.key === " ")) {
                                      e.preventDefault();
                                      void window.studio?.openExternalUrl?.(msg.link.url);
                                    }
                                  }}
                                  className={`p-3 rounded-xl bubble-inset space-y-1 ${
                                    msg.link.url
                                      ? "cursor-pointer bubble-inset-hover transition-colors"
                                      : ""
                                  }`}
                                >
                                  <div className="flex items-center gap-1.5 text-[13px] font-medium text-primary">
                                    <Link2 className="w-4 h-4 text-accent shrink-0" />
                                    <span className="truncate">
                                      {renderHighlightedText(
                                        msg.link.title || msg.link.url || "",
                                        highlightQuery,
                                      )}
                                    </span>
                                  </div>
                                  {msg.link.description && (
                                    <p className="text-[12.5px] text-muted line-clamp-2">
                                      {renderHighlightedText(msg.link.description, highlightQuery)}
                                    </p>
                                  )}
                                </div>
                              )}

                              {(msg.chatHistory?.items?.length || msg.appMessageType === 19) ? (() => {
                                const hist = msg.chatHistory;
                                const items = hist?.items || [];
                                const title =
                                  hist?.title ||
                                  (msg.body || "")
                                    .split(/\r?\n/)[0]
                                    ?.replace(/^\[Chat History\]\s*/i, "")
                                    .trim() ||
                                  "合并转发的聊天记录";
                                const imgCount = items.filter(
                                  (it) => it.kind === "image" || it.dataType === 2,
                                ).length;
                                const previewItems = items.slice(0, 5);
                                return (
                                  <button
                                    type="button"
                                    onClick={() => openChatHistoryModal(selectedChat.id, msg)}
                                    className="w-full min-w-[260px] max-w-[420px] text-left rounded-xl bubble-inset bubble-inset-hover border border-hairline overflow-hidden transition-colors"
                                  >
                                    <div className="px-3.5 py-2.5 border-b border-hairline flex items-center justify-between gap-2">
                                      <div className="flex items-center gap-2 min-w-0">
                                        <MessageSquare className="w-3.5 h-3.5 text-accent shrink-0" />
                                        <span className="text-[13.5px] font-medium text-primary truncate">
                                          {renderHighlightedText(title, highlightQuery)}
                                        </span>
                                      </div>
                                      <span className="text-[11.5px] text-faint shrink-0 tabular-nums">
                                        {items.length > 0 ? `${items.length} 条` : "聊天记录"}
                                        {imgCount > 0 ? ` · ${imgCount} 图` : ""}
                                      </span>
                                    </div>

                                    <div className="px-3.5 py-2.5 space-y-1.5 text-[12.5px] text-secondary">
                                      {previewItems.length > 0 ? (
                                        previewItems.map((it) => {
                                          const isImg = it.kind === "image" || it.dataType === 2;
                                          const sizeStr = formatByteSize(it.advertisedByteLength);
                                          return (
                                            <div
                                              key={it.id}
                                              className="leading-snug line-clamp-2 break-words [overflow-wrap:anywhere]"
                                            >
                                              {it.senderName && (
                                                <span className="text-muted font-medium mr-1">
                                                  {it.senderName}:
                                                </span>
                                              )}
                                              {isImg ? (
                                                <span className="text-accent">
                                                  [图片{sizeStr ? ` · ${sizeStr}` : ""}]
                                                </span>
                                              ) : (
                                                <span>
                                                  {renderHighlightedText(
                                                    it.text || it.title || it.filename || `[${it.kind}]`,
                                                    highlightQuery,
                                                  )}
                                                </span>
                                              )}
                                            </div>
                                          );
                                        })
                                      ) : (
                                        <div className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] line-clamp-4">
                                          {renderHighlightedText(msg.body || "点击查看完整转发内容", highlightQuery)}
                                        </div>
                                      )}
                                      {items.length > previewItems.length && (
                                        <div className="text-[12px] text-faint pt-0.5">
                                          还有 {items.length - previewItems.length} 条消息…
                                        </div>
                                      )}
                                    </div>

                                    <div className="px-3.5 py-2 border-t border-hairline flex items-center justify-between text-[12px] text-accent font-medium">
                                      <span>
                                        {imgCount > 0 ? "查看完整聊天记录与图片" : "查看完整聊天记录"}
                                      </span>
                                      <ArrowUpRight className="w-3.5 h-3.5" />
                                    </div>
                                  </button>
                                );
                              })() : (
                                msg.body && (
                                  <div className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                                    {renderHighlightedText(msg.body, highlightQuery)}
                                  </div>
                                )
                              )}

                              {!msg.body &&
                                !msg.chatHistory?.items?.length &&
                                msg.appMessageType !== 19 &&
                                !mediaNode &&
                                !previewKind &&
                                !voiceMsg &&
                                !fileMsg &&
                                !msg.link && (
                                  <span className="text-[12.5px] text-muted font-mono">
                                    [消息 type={msg.type}]
                                  </span>
                                )}
                            </div>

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
                              className="opacity-0 group-hover/msg:opacity-100 studio-btn studio-btn-ghost w-7 h-7 p-0 shrink-0 mb-0.5 transition-opacity"
                              title="引用这条消息回复"
                            >
                              <CornerUpLeft className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </React.Fragment>
                    );
                  })}
                </div>
              )}
              <div ref={timelineEndRef} />
              </div>
            </div>

            {/* Modern Minimal Composer */}
            <div className="px-5 pb-4 pt-2 shrink-0 relative">
              {showScrollBottom && visibleMessages.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    isNearBottomRef.current = true;
                    setShowScrollBottom(false);
                    setUnreadBelowCount(0);
                    scrollTimelineToBottom(true);
                  }}
                  className={`absolute bottom-full right-6 mb-3 z-20 inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full text-[12.5px] font-medium transition-all animate-fade-up ${
                    unreadBelowCount > 0
                      ? "bg-[var(--accent)] text-[var(--accent-fg)] border border-[var(--accent-border)] hover:brightness-110"
                      : "bg-surface text-secondary hover:text-primary border border-strong hover:bg-surface-2"
                  }`}
                  style={{ boxShadow: "var(--shadow-modal)" }}
                  title="滚动到最新消息底部"
                >
                  <ArrowDown className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {unreadBelowCount > 0 ? `${unreadBelowCount} 条新消息` : "回到底部"}
                  </span>
                </button>
              )}
              {stickerPickerOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setStickerPickerOpen(false)}
                  />
                  <div
                    className="absolute bottom-full left-5 mb-2 z-40 w-[360px] max-w-[calc(100%-40px)] rounded-2xl bg-surface border border-strong overflow-hidden animate-fade-up"
                    style={{ boxShadow: "var(--shadow-modal)" }}
                  >
                    <div className="px-3.5 py-2.5 border-b border-hairline flex items-center justify-between gap-2">
                      <span className="text-[13px] font-medium text-primary">
                        表情包 ({stickers.length})
                      </span>
                      <div className="flex items-center gap-1.5">
                        {stickers.length > 8 && (
                          <input
                            type="text"
                            value={stickerQuery}
                            onChange={(e) => setStickerQuery(e.target.value)}
                            placeholder="筛选表情…"
                            className="studio-input w-32 px-2.5 py-1 text-[12px]"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => setStickerPickerOpen(false)}
                          className="studio-btn studio-btn-ghost w-7 h-7 p-0"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    {filteredStickers.length === 0 ? (
                      <div className="py-8 px-4 text-center text-[13px] text-muted">
                        {stickers.length === 0
                          ? "暂无表情包，可在「表情包图库」同步或导入。"
                          : "没有匹配的表情包"}
                      </div>
                    ) : (
                      <div className="grid grid-cols-4 gap-2 p-3 max-h-[264px] overflow-y-auto">
                        {filteredStickers.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => handleSendSticker(s)}
                            disabled={sendingMedia}
                            title={s.meaning || s.id}
                            className="group p-1.5 rounded-xl hover:bg-surface-2 flex flex-col items-center gap-1.5 transition-colors"
                          >
                            <div className="w-14 h-14 rounded-xl bg-surface-2/60 flex items-center justify-center overflow-hidden p-1">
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
                            <span className="text-[12px] text-muted truncate w-full text-center">
                              {s.meaning || s.id.slice(0, 6)}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}

              {aiPreview && (
                <div
                  className="mb-3 p-3.5 rounded-2xl bg-surface border border-[var(--accent-border)] space-y-2 animate-fade-up"
                  style={{ boxShadow: "var(--shadow-card)" }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-accent">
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
                        className="studio-btn studio-btn-secondary h-7 px-2.5 text-[12px]"
                      >
                        填入输入框
                      </button>
                      {agentConfig.dryRun && (
                        <button
                          type="button"
                          onClick={() => handleSendText(aiPreview.text)}
                          disabled={sending}
                          className="studio-btn studio-btn-primary h-7 px-2.5 text-[12px]"
                        >
                          直接发送
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setAiPreview(null)}
                        className="studio-btn studio-btn-ghost w-7 h-7 p-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="text-[13.5px] text-primary whitespace-pre-wrap leading-relaxed">
                    {aiPreview.text}
                  </p>
                </div>
              )}

              <div
                className="rounded-2xl bg-surface border border-strong focus-within:border-[var(--accent)] focus-within:ring-2 focus-within:ring-[var(--accent-soft)] transition-all overflow-hidden"
                style={{ boxShadow: "var(--shadow-card)" }}
              >
                {replyQuote && (
                  <div className="px-4 py-2 border-b border-hairline bg-[var(--accent-soft)] flex items-center justify-between gap-2 animate-fade-up">
                    <div className="flex items-center gap-2 min-w-0 text-[12.5px]">
                      <CornerUpLeft className="w-3.5 h-3.5 text-accent shrink-0" />
                      <span className="font-medium text-secondary shrink-0">
                        {replyQuote.senderName}:
                      </span>
                      <span className="text-primary truncate">{replyQuote.preview}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReplyQuote(null)}
                      className="text-muted hover:text-primary p-1 rounded shrink-0"
                      title="取消引用 (Esc)"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {pendingPasteImage && (
                  <div className="px-4 py-2.5 border-b border-hairline bg-surface-2/60 flex items-center justify-between gap-3 animate-fade-up">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={pendingPasteImage.dataUrl}
                        alt={pendingPasteImage.filename}
                        onClick={() =>
                          setLightboxMedia({
                            url: pendingPasteImage.dataUrl,
                            name: pendingPasteImage.filename,
                          })
                        }
                        className="w-12 h-12 rounded-xl object-cover border border-hairline cursor-zoom-in shrink-0 bg-canvas"
                      />
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium text-primary truncate">
                          {pendingPasteImage.filename}
                        </div>
                        <div className="text-[12px] text-muted">
                          已粘贴截图，按 Enter 直接发送
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setPendingPasteImage(null)}
                        disabled={sendingPasteImage}
                        className="studio-btn studio-btn-ghost px-3 py-1.5 text-[12.5px]"
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        onClick={handleSendClipboardImage}
                        disabled={sendingPasteImage}
                        className="studio-btn studio-btn-primary px-3.5 py-1.5 text-[12.5px]"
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
                  placeholder={`发消息给 ${getDisplayName(selectedChat.id, selectedChat.displayName)}…（支持拖拽或 ⌘V 发送图片与文件）`}
                  className="w-full resize-none bg-transparent px-4 pt-3.5 pb-2 text-[14px] leading-relaxed text-primary placeholder:text-faint focus:outline-none max-h-[168px] overflow-y-auto"
                />

                <div className="px-3 pb-2.5 pt-1 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 min-w-0">
                    <button
                      type="button"
                      onClick={handleSendImageFile}
                      disabled={sendingMedia}
                      className="studio-btn studio-btn-ghost w-8 h-8 p-0"
                      title="发送图片（支持 ⌘V 粘贴截图）"
                    >
                      <ImageIcon className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={handleSendAttachmentFile}
                      disabled={sendingMedia}
                      className="studio-btn studio-btn-ghost w-8 h-8 p-0"
                      title="发送文件"
                    >
                      <Paperclip className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setStickerPickerOpen((v) => !v)}
                      disabled={sendingMedia}
                      className={`studio-btn w-8 h-8 p-0 ${
                        stickerPickerOpen
                          ? "bg-[var(--accent-soft)] text-accent"
                          : "studio-btn-ghost"
                      }`}
                      title="发送表情包"
                    >
                      <Smile className="w-4 h-4" />
                    </button>

                    <span className="h-4 w-px bg-[var(--border-hairline)] mx-1 shrink-0" />

                    <button
                      type="button"
                      onClick={openOverrideMenu}
                      className={`studio-btn h-8 px-2.5 text-[12px] max-w-[240px] ${
                        hasThreadOverride
                          ? "bg-[var(--accent-soft)] text-accent"
                          : "studio-btn-ghost text-muted hover:text-primary"
                      }`}
                      title={
                        hasThreadOverride && overrideButtonLabel
                          ? `会话模型覆盖：${overrideButtonLabel}（点击修改）`
                          : `当前引擎：${overrideButtonLabel || HARNESS_LABELS[effectiveThreadHarness].label}（点击为此会话单独指定）`
                      }
                    >
                      <Cpu className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate font-mono">
                        {overrideButtonLabel || HARNESS_LABELS[effectiveThreadHarness].short}
                      </span>
                      <ChevronDown className="w-3 h-3 opacity-60 shrink-0" />
                    </button>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleGenerateReply}
                      disabled={generating}
                      className="studio-btn studio-btn-secondary h-8 px-3 text-[12.5px]"
                      title={`使用 ${HARNESS_LABELS[effectiveThreadHarness].label}${activeThreadOverride?.model ? ` (${activeThreadOverride.model})` : ""} 生成本轮回复`}
                    >
                      {generating ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
                      ) : (
                        <Wand2 className="w-3.5 h-3.5 text-accent" />
                      )}
                      <span>AI 生成</span>
                    </button>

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
                      className="studio-btn studio-btn-primary h-8 px-4 text-[12.5px]"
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
            </div>
          </>
        )}
      </div>

      {/* Floating Header Overflow More Menu (···) */}
      {moreMenu && selectedChat && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setMoreMenu(null)}
          />
          <div
            className="fixed z-50 w-[236px] rounded-2xl bg-surface border border-strong p-1.5 space-y-0.5 animate-fade-up"
            style={{
              top: moreMenu.top,
              left: moreMenu.left,
              boxShadow: "var(--shadow-modal)",
            }}
          >
            <div className="px-2.5 py-2 border-b border-hairline mb-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12.5px] font-medium text-primary truncate">
                  {getDisplayName(selectedChat.id, selectedChat.displayName)}
                </span>
                <span className="text-[12px] text-muted shrink-0">
                  {selectedChat.kind === "group" ? "群聊" : "私聊"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  void handleCopyThreadId(selectedChat.id);
                }}
                className="mt-1 w-full flex items-center justify-between gap-1.5 text-[12px] font-mono text-muted hover:text-primary transition-colors text-left"
                title="点击复制 Thread ID"
              >
                <span className="truncate">{selectedChat.id}</span>
                {copiedId ? (
                  <Check className="w-3.5 h-3.5 text-emerald-tone shrink-0" />
                ) : (
                  <Copy className="w-3.5 h-3.5 shrink-0 opacity-60" />
                )}
              </button>
            </div>

            {onOpenPersonMemory && (
              <button
                type="button"
                onClick={() => {
                  setMoreMenu(null);
                  onOpenPersonMemory(selectedChat.id);
                }}
                className="w-full px-2.5 py-2 rounded-xl text-left text-[13px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2.5"
              >
                <BookOpenText className="w-4 h-4 text-accent shrink-0" />
                <span>人物专属记忆</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => openContactSettingsFor(selectedChat)}
              className="w-full px-2.5 py-2 rounded-xl text-left text-[13px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2.5"
            >
              <SlidersHorizontal className="w-4 h-4 text-accent shrink-0" />
              <span>权限与自动化设置…</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMoreMenu(null);
                void handleProactiveNow();
              }}
              disabled={proactiveLoading}
              className="w-full px-2.5 py-2 rounded-xl text-left text-[13px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2.5 disabled:opacity-50"
            >
              {proactiveLoading ? (
                <Loader2 className="w-4 h-4 animate-spin text-amber-tone shrink-0" />
              ) : (
                <Sparkles className="w-4 h-4 text-amber-tone shrink-0" />
              )}
              <span>主动冒泡聊一句</span>
            </button>

            <div className="my-1 border-t border-hairline" />

            <button
              type="button"
              onClick={() => {
                setMoreMenu(null);
                void loadMessages(selectedChat.id);
              }}
              disabled={loadingMessages}
              className="w-full px-2.5 py-2 rounded-xl text-left text-[13px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2.5 disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 text-muted shrink-0 ${loadingMessages ? "animate-spin" : ""}`} />
              <span>刷新当前消息</span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                setMoreMenu(null);
                openRenameModal(
                  {
                    id: selectedChat.id,
                    originalName: selectedChat.displayName,
                    kind: selectedChat.kind,
                  },
                  e,
                );
              }}
              className="w-full px-2.5 py-2 rounded-xl text-left text-[13px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2.5"
            >
              <Pencil className="w-4 h-4 text-muted shrink-0" />
              <span>重命名 / 改备注</span>
            </button>
          </div>
        </>
      )}

      {/* Floating Right-Click Chat Context Menu (WeChat Desktop Style) */}
      {chatContextMenu && (() => {
        const ctxChat = chatContextMenu.chat;
        const ctxRole = getThreadRole(ctxChat);
        const ctxName = getDisplayName(ctxChat.id, ctxChat.displayName);
        const ctxPaused = Boolean(formatPauseStatus(agentConfig.pausedThreads?.[ctxChat.id], nowMs));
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
              className="fixed z-50 w-[244px] max-h-[calc(100vh-16px)] overflow-y-auto rounded-xl bg-surface border border-strong p-1.5 space-y-0.5 animate-fade-up"
              style={{
                top: chatContextMenu.top,
                left: chatContextMenu.left,
                boxShadow: "var(--shadow-modal)",
              }}
            >
              <div className="px-2.5 py-2 border-b border-hairline mb-1">
                <div className="text-[13px] font-medium text-primary truncate">{ctxName}</div>
                <button
                  type="button"
                  onClick={() => {
                    void handleCopyThreadId(ctxChat.id);
                    onNotify("success", `已复制微信 ID：${ctxChat.id}`);
                    setChatContextMenu(null);
                  }}
                  className="mt-0.5 w-full flex items-center justify-between gap-1.5 text-[11.5px] font-mono text-faint hover:text-primary transition-colors text-left"
                  title="点击复制微信 ID"
                >
                  <span className="truncate">{ctxChat.id}</span>
                  <Copy className="w-3 h-3 shrink-0 opacity-60" />
                </button>
              </div>

              {/* Group 1: Memory & Per-Contact Permissions */}
              {onOpenPersonMemory && (
                <button
                  type="button"
                  onClick={() => {
                    setChatContextMenu(null);
                    onOpenPersonMemory(ctxChat.id);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12.5px] font-medium text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
                >
                  <BookOpenText className="w-3.5 h-3.5 text-accent shrink-0" />
                  <span>人物专属记忆</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => openContactSettingsFor(ctxChat)}
                className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12.5px] font-medium text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-accent shrink-0" />
                <span>权限与自动化设置…</span>
              </button>

              {/* Inline quick RBAC switcher */}
              <div className="px-2 py-1.5 space-y-1.5">
                <div className="text-[11.5px] text-faint px-0.5">白名单权限角色</div>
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
                        className={`py-1 rounded-lg text-[12px] font-medium transition-colors ${
                          active
                            ? opt.pillClass
                            : "bg-surface-2/70 text-muted hover:text-primary"
                        }`}
                      >
                        {opt.short}
                      </button>
                    );
                  })}
                </div>
              </div>

              {ctxRole !== "ignore" && (
                <button
                  type="button"
                  onClick={() => {
                    setChatContextMenu(null);
                    void handlePauseThreadAiById(ctxChat.id, ctxPaused ? 0 : 60, ctxName);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
                >
                  {ctxPaused ? (
                    <>
                      <PlayCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      <span>恢复 AI 接管</span>
                    </>
                  ) : (
                    <>
                      <PauseCircle className="w-3.5 h-3.5 text-amber-tone shrink-0" />
                      <span>暂停 AI 接管（1 小时）</span>
                    </>
                  )}
                </button>
              )}

              <div className="my-1 border-t border-hairline" />

              {/* Group 2: Native Chat Actions */}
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

              {ctxRole !== "ignore" && (
                <button
                  type="button"
                  disabled={proactiveLoading}
                  onClick={() => {
                    setChatContextMenu(null);
                    void handleProactiveNowById(ctxChat.id, ctxName);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2 disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-tone shrink-0" />
                  <span>主动冒泡聊一句</span>
                </button>
              )}

              {isAvatarEligible(ctxChat.id, ctxChat.kind) && (
                <button
                  type="button"
                  onClick={() => {
                    setChatContextMenu(null);
                    void refreshContactAvatar(ctxChat.id).then((ok) => {
                      if (ok) {
                        onNotify("success", `已刷新「${ctxName}」的微信头像`);
                      } else {
                        onNotify("warn", `暂未获取到「${ctxName}」的头像`);
                      }
                    });
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-muted shrink-0" />
                  <span>刷新微信头像</span>
                </button>
              )}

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

      {/* Floating Right-Click Message Bubble Context Menu */}
      {msgContextMenu && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setMsgContextMenu(null)}
            onContextMenu={(e) => {
              e.preventDefault();
              setMsgContextMenu(null);
            }}
          />
          <div
            className="fixed z-50 w-[186px] rounded-xl bg-surface border border-strong p-1.5 space-y-0.5 animate-fade-up"
            style={{
              top: msgContextMenu.top,
              left: msgContextMenu.left,
              boxShadow: "var(--shadow-modal)",
            }}
          >
            {msgContextMenu.copyText && (
              <button
                type="button"
                onClick={async () => {
                  const text = msgContextMenu.copyText;
                  setMsgContextMenu(null);
                  try {
                    await navigator.clipboard.writeText(text);
                    onNotify("success", "已复制消息文字");
                  } catch {
                    onNotify("error", "复制失败");
                  }
                }}
                className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12.5px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
              >
                <Copy className="w-3.5 h-3.5 text-muted shrink-0" />
                <span>复制文字</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                const target = msgContextMenu;
                setMsgContextMenu(null);
                setReplyQuote({
                  messageId: target.msg.id,
                  serverId: target.msg.serverId || null,
                  senderName: target.senderLabel,
                  preview: target.quotePreview,
                });
                composerRef.current?.focus();
              }}
              className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12.5px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
            >
              <CornerUpLeft className="w-3.5 h-3.5 text-muted shrink-0" />
              <span>引用回复</span>
            </button>

            {(msgContextMenu.isMedia || msgContextMenu.mediaDataUrl) && (
              <>
                {msgContextMenu.mediaDataUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = msgContextMenu;
                      setMsgContextMenu(null);
                      setLightboxMedia({
                        url: target.mediaDataUrl!,
                        filePath: target.mediaFilePath || null,
                        threadId: target.threadId,
                        messageId: target.msg.id,
                      });
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12.5px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-accent shrink-0" />
                    <span>查看大图</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const target = msgContextMenu;
                    setMsgContextMenu(null);
                    void handleMediaQuickAction(
                      {
                        threadId: target.threadId,
                        messageId: target.msg.id,
                        filePath: target.mediaFilePath,
                        dataUrl: target.mediaDataUrl,
                      },
                      "copyImage",
                    );
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12.5px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
                >
                  <Copy className="w-3.5 h-3.5 text-muted shrink-0" />
                  <span>复制图片</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = msgContextMenu;
                    setMsgContextMenu(null);
                    void handleMediaQuickAction(
                      {
                        threadId: target.threadId,
                        messageId: target.msg.id,
                        filePath: target.mediaFilePath,
                        dataUrl: target.mediaDataUrl,
                      },
                      "copyFile",
                    );
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12.5px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
                >
                  <FileText className="w-3.5 h-3.5 text-muted shrink-0" />
                  <span>复制文件</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = msgContextMenu;
                    setMsgContextMenu(null);
                    void handleMediaQuickAction(
                      {
                        threadId: target.threadId,
                        messageId: target.msg.id,
                        filePath: target.mediaFilePath,
                        dataUrl: target.mediaDataUrl,
                      },
                      "reveal",
                    );
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12.5px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-muted shrink-0" />
                  <span>在访达中显示</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = msgContextMenu;
                    setMsgContextMenu(null);
                    void handleMediaQuickAction(
                      {
                        threadId: target.threadId,
                        messageId: target.msg.id,
                        filePath: target.mediaFilePath,
                        dataUrl: target.mediaDataUrl,
                      },
                      "open",
                    );
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12.5px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-muted shrink-0" />
                  <span>用系统打开</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = msgContextMenu;
                    setMsgContextMenu(null);
                    void handleMediaQuickAction(
                      {
                        threadId: target.threadId,
                        messageId: target.msg.id,
                        filePath: target.mediaFilePath,
                        dataUrl: target.mediaDataUrl,
                      },
                      "saveAs",
                    );
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12.5px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
                >
                  <Download className="w-3.5 h-3.5 text-muted shrink-0" />
                  <span>另存为…</span>
                </button>
              </>
            )}

            {msgContextMenu.isFile && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const { threadId, msg } = msgContextMenu;
                    setMsgContextMenu(null);
                    void handleFileAction(threadId, msg.id, "open");
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12.5px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-muted shrink-0" />
                  <span>用系统打开</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const { threadId, msg } = msgContextMenu;
                    setMsgContextMenu(null);
                    void handleFileAction(threadId, msg.id, "copyFile");
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12.5px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
                >
                  <Copy className="w-3.5 h-3.5 text-muted shrink-0" />
                  <span>复制文件</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const { threadId, msg } = msgContextMenu;
                    setMsgContextMenu(null);
                    void handleFileAction(threadId, msg.id, "reveal");
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12.5px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-muted shrink-0" />
                  <span>在访达中显示</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const { threadId, msg } = msgContextMenu;
                    setMsgContextMenu(null);
                    void handleFileAction(threadId, msg.id, "saveAs");
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12.5px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
                >
                  <Download className="w-3.5 h-3.5 text-muted shrink-0" />
                  <span>另存为…</span>
                </button>
              </>
            )}
          </div>
        </>
      )}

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
            <div className="px-2.5 py-2 border-b border-hairline mb-1">
              <div className="text-[12px] font-medium text-muted truncate">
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
                className="w-full px-2.5 py-2 rounded-lg text-left text-[12.5px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
              >
                <PauseCircle className="w-3.5 h-3.5 text-amber-tone shrink-0" />
                <span>{opt.label}</span>
              </button>
            ))}
            {activeThreadPauseLabel && (
              <>
                <div className="my-1 border-t border-hairline" />
                <button
                  type="button"
                  onClick={() => handlePauseThreadAi(0)}
                  className="w-full px-2.5 py-2 rounded-lg text-left text-[12.5px] font-medium text-emerald-tone hover:bg-[var(--emerald-soft)] transition-colors flex items-center gap-2"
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
            className="fixed z-50 w-[324px] max-h-[calc(100vh-84px)] overflow-y-auto rounded-xl bg-surface border border-strong p-3.5 space-y-3 animate-fade-up"
            style={{
              bottom: overrideMenu.bottom,
              left: overrideMenu.left,
              boxShadow: "var(--shadow-modal)",
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[13.5px] font-semibold text-primary">
                  会话引擎 / 模型覆盖
                </div>
                <div className="text-[12px] text-muted truncate">
                  {getDisplayName(selectedChat.id, selectedChat.displayName)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOverrideMenu(null)}
                className="studio-btn studio-btn-ghost w-7 h-7 p-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="studio-segment w-full grid grid-cols-2">
              <button
                type="button"
                data-active={overrideMode === "inherit"}
                onClick={() => setOverrideMode("inherit")}
                className="studio-segment-item !py-1 !px-2 !text-[12px]"
              >
                继承全局 ({HARNESS_LABELS[agentConfig.activeHarness].short})
              </button>
              <button
                type="button"
                data-active={overrideMode === "custom"}
                onClick={() => setOverrideMode("custom")}
                className="studio-segment-item !py-1 !px-2 !text-[12px]"
              >
                单独指定
              </button>
            </div>

            {overrideMode === "inherit" ? (
              <p className="text-[12.5px] text-muted leading-relaxed">
                将跟随全局当前激活的引擎（
                <span className="font-mono text-secondary">
                  {HARNESS_LABELS[agentConfig.activeHarness].label}
                </span>
                ）及其 Provider 与模型设置。
              </p>
            ) : (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label className="text-[12px] font-medium text-secondary">
                    Harness 引擎
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(["codex", "claude", "agy"] as const).map((h) => (
                      <button
                        key={h}
                        type="button"
                        onClick={() => {
                          if (h !== overrideHarness) {
                            setOverrideHarness(h);
                            setOverrideProviderId("");
                            setOverrideModel("");
                            setOverrideEffort("");
                          }
                        }}
                        className={`py-1.5 px-2 rounded-lg border text-[12px] font-medium transition-colors ${
                          overrideHarness === h
                            ? "bg-[var(--accent-soft)] border-[var(--accent-border)] text-accent"
                            : "bg-surface-2 border-hairline text-muted hover:text-primary"
                        }`}
                      >
                        {HARNESS_LABELS[h].short}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[12px] font-medium text-secondary">
                    Provider 配置（可选）
                  </label>
                  <select
                    value={overrideProviderId}
                    onChange={(e) => setOverrideProviderId(e.target.value)}
                    className="studio-input w-full h-9 px-2.5 text-[12.5px]"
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

                <div className="space-y-1.5">
                  <label className="text-[12px] font-medium text-secondary">
                    模型覆盖（留空用 Provider 默认）
                  </label>
                  <ModelCombobox
                    value={overrideModel}
                    onChange={setOverrideModel}
                    options={overrideAvailableModels}
                    placeholder={
                      overrideSelectedProvider?.model
                        ? `默认：${overrideSelectedProvider.model}`
                        : "选择或输入自定义模型 ID"
                    }
                    inheritLabel={
                      overrideSelectedProvider?.model
                        ? `继承 Provider 默认 (${overrideSelectedProvider.model})`
                        : "留空（继承 Provider 默认模型）"
                    }
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[12px] font-medium text-secondary">
                    推理强度
                  </label>
                  <select
                    value={overrideEffort}
                    onChange={(e) =>
                      setOverrideEffort(
                        e.target.value as "low" | "medium" | "high" | "xhigh" | "",
                      )
                    }
                    className="studio-input w-full h-9 px-2.5 text-[12.5px]"
                  >
                    <option value="">
                      继承 Provider
                      {overrideSelectedProvider?.reasoningEffort
                        ? ` (${overrideSelectedProvider.reasoningEffort})`
                        : ""}
                    </option>
                    <option value="low">low（快速）</option>
                    <option value="medium">medium（均衡）</option>
                    <option value="high">high（深度）</option>
                    <option value="xhigh">xhigh（极深）</option>
                  </select>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-hairline">
              {hasThreadOverride ? (
                <button
                  type="button"
                  onClick={() => handleSaveThreadOverride(true)}
                  disabled={savingOverride}
                  className="studio-btn studio-btn-ghost h-8 px-2 text-[12px] text-muted hover:text-primary"
                >
                  恢复继承
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setOverrideMenu(null)}
                  className="studio-btn studio-btn-ghost h-8 px-2.5 text-[12px]"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveThreadOverride(false)}
                  disabled={savingOverride}
                  className="studio-btn studio-btn-primary h-8 px-3.5 text-[12px]"
                >
                  {savingOverride && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>保存</span>
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Forwarded Chat History Full Viewer Modal */}
      {chatHistoryModal && (() => {
        const renderHistoryItems = (items: WeChatChatHistoryItem[], depth = 0): React.ReactNode =>
          items.map((it) => {
            const isImg = it.kind === "image" || it.dataType === 2;
            const imgKey = `${chatHistoryModal.threadId}:${chatHistoryModal.messageId}:item:${it.id}`;
            const imgPreview = isImg ? mediaPreviews[imgKey] : undefined;
            const sizeStr = formatByteSize(it.advertisedByteLength);
            return (
              <div
                key={`${depth}-${it.id}`}
                className={`p-3.5 rounded-xl bg-surface-2/55 border border-hairline space-y-2 ${
                  depth > 0 ? "ml-4 border-l-2 border-l-accent/40" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="font-medium text-primary truncate">
                    {it.senderName || "群成员"}
                  </span>
                  {it.sentAtText && (
                    <span className="text-faint tabular-nums shrink-0">{it.sentAtText}</span>
                  )}
                </div>

                {isImg ? (
                  <div className="space-y-1.5">
                    {imgPreview?.dataUrl ? (
                      <img
                        src={imgPreview.dataUrl}
                        alt={`转发图片 #${it.id}`}
                        onClick={() =>
                          setLightboxMedia({
                            url: imgPreview.dataUrl!,
                            filePath: imgPreview.filePath || null,
                            name: `forwarded-${it.id}.png`,
                          })
                        }
                        className="max-w-full max-h-[320px] rounded-xl object-contain bg-black/5 dark:bg-white/5 cursor-zoom-in hover:brightness-95 transition"
                      />
                    ) : imgPreview?.loading ? (
                      <div className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-surface text-[12.5px] text-muted">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
                        <span>正在加载转发图片{sizeStr ? ` (${sizeStr})` : ""}…</span>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <button
                          type="button"
                          onClick={() =>
                            void loadMediaPreview(
                              chatHistoryModal.threadId,
                              chatHistoryModal.messageId,
                              "image",
                              true,
                              it.id,
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface hover:bg-surface-3 text-[12.5px] text-secondary transition-colors border border-hairline"
                        >
                          <ImageIcon className="w-4 h-4 text-accent" />
                          <span>
                            {imgPreview?.error ? "重新加载图片" : "加载图片"}
                            {sizeStr ? ` (${sizeStr})` : ""}
                          </span>
                        </button>
                        {imgPreview?.error && (
                          <div className="text-[12px] text-rose-tone break-words">
                            {imgPreview.error}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-[13.5px] text-primary leading-[1.65] whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                    {it.text || it.title || it.filename || `[${it.kind || "消息"}]`}
                  </div>
                )}

                {it.items && it.items.length > 0 && (
                  <div className="pt-1 space-y-2">{renderHistoryItems(it.items, depth + 1)}</div>
                )}
              </div>
            );
          });

        return (
          <div
            className="fixed inset-0 z-[65] bg-black/60 backdrop-blur-sm flex items-center justify-center p-5 animate-fade-up"
            onClick={() => setChatHistoryModal(null)}
          >
            <div
              className="w-full max-w-[660px] max-h-[82vh] flex flex-col rounded-2xl bg-surface border border-strong overflow-hidden"
              style={{ boxShadow: "var(--shadow-modal)" }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-3.5 border-b border-hairline flex items-center justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-accent shrink-0" />
                    <h3 className="text-[14.5px] font-semibold text-primary truncate">
                      {chatHistoryModal.history.title || "合并转发的聊天记录"}
                    </h3>
                    <span className="text-[12px] text-faint shrink-0 tabular-nums">
                      共 {chatHistoryModal.history.items.length} 条
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setChatHistoryModal(null)}
                  className="studio-btn studio-btn-ghost w-8 h-8 p-0 shrink-0"
                  aria-label="关闭聊天记录"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-5 py-4 space-y-2.5">
                {chatHistoryModal.loadingFull && (
                  <div className="flex items-center gap-2 text-[12.5px] text-muted pb-1">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
                    <span>正在获取完整转发记录…</span>
                  </div>
                )}
                {renderHistoryItems(chatHistoryModal.history.items)}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Fullscreen Media Lightbox */}
      <MediaLightbox
        media={lightboxMedia}
        onClose={() => setLightboxMedia(null)}
        onNotify={onNotify}
      />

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
            <div className="px-2.5 py-2 border-b border-hairline mb-1">
              <div className="text-[12px] font-medium text-muted truncate">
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
                  className={`w-full px-2.5 py-2 rounded-xl text-left transition-colors flex items-start justify-between gap-2 ${
                    active
                      ? "bg-surface-2"
                      : "hover:bg-[var(--bg-hover)]"
                  }`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${opt.dotClass}`}
                      />
                      <span className="text-[13px] font-medium text-primary">
                        {opt.label}
                      </span>
                    </div>
                    <p className="text-[12px] text-muted leading-snug pl-4">
                      {opt.desc}
                    </p>
                  </div>
                  {active && (
                    <Check className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                  )}
                </button>
              );
            })}
            <div className="my-1 border-t border-hairline" />
            <button
              type="button"
              onClick={() => openContactSettingsFor(roleMenu.chat)}
              className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12.5px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-accent shrink-0" />
              <span>更多权限（提醒 / 主动聊 / 朋友圈）…</span>
            </button>
            {onOpenPersonMemory && (
              <button
                type="button"
                onClick={() => {
                  const tid = roleMenu.chat.id;
                  setRoleMenu(null);
                  onOpenPersonMemory(tid);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12.5px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
              >
                <BookOpenText className="w-3.5 h-3.5 text-accent shrink-0" />
                <span>打开 TA 的专属记忆</span>
              </button>
            )}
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
                <h3 className="text-[14.5px] font-semibold text-primary">重命名会话</h3>
                <p className="text-[12px] text-muted truncate mt-0.5 font-mono">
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
                  <div className="text-[13px] font-medium text-primary">
                    同步修改微信备注名
                  </div>
                  <div className="text-[12px] text-muted leading-snug">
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
                  <h3 className="text-[15px] font-semibold text-primary">
                    白名单添加与分级管理
                  </h3>
                  <p className="text-[12.5px] text-muted">
                    从微信通讯录搜索添加好友/群聊，或手动输入 wxid 并分配权限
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
                  className="studio-btn studio-btn-secondary h-8 px-2.5 text-[12px]"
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
                              <ContactAvatar
                                contactId={c.id}
                                name={shown}
                                kind={c.kind}
                                sizeClass="w-8 h-8"
                                roundedClass="rounded-lg"
                                fallbackClassName={`border border-hairline text-[12px] font-semibold ${
                                  c.kind === "group"
                                    ? "bg-surface text-accent"
                                    : "bg-surface text-secondary"
                                }`}
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[13.5px] font-medium text-primary truncate">
                                    {shown}
                                  </span>
                                  {c.alias && (
                                    <span className="text-[12px] font-mono text-faint truncate">
                                      @{c.alias}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[12px] font-mono text-muted truncate">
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
                                className="studio-btn studio-btn-secondary h-7 px-2.5 text-[12px]"
                                title="立即打开与该联系人的聊天窗口"
                              >
                                <ArrowUpRight className="w-3.5 h-3.5 text-accent" />
                                <span>去聊天</span>
                              </button>
                              {onOpenPersonMemory && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setWhitelistOpen(false);
                                    onOpenPersonMemory(c.id);
                                  }}
                                  className="studio-btn studio-btn-ghost w-7 h-7 p-0 text-muted hover:text-accent"
                                  title="打开 TA 的人物专属记忆"
                                >
                                  <BookOpenText className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  openContactSettingsFor({
                                    id: c.id,
                                    displayName: c.displayName,
                                    kind: c.kind,
                                  })
                                }
                                className="studio-btn studio-btn-ghost w-7 h-7 p-0 text-muted hover:text-accent mr-0.5"
                                title="配置 TA 的提醒、主动聊天、朋友圈与模型权限"
                              >
                                <SlidersHorizontal className="w-3.5 h-3.5" />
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
                                    className={`px-2 py-1 rounded-md border text-[12px] font-mono transition-colors ${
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
                          <div className="min-w-0 flex items-center gap-2.5">
                            <ContactAvatar
                              contactId={item.id}
                              name={item.displayName}
                              kind={item.kind}
                              sizeClass="w-8 h-8"
                              roundedClass="rounded-lg"
                              fallbackClassName={`border border-hairline text-[12px] font-semibold ${
                                item.kind === "group"
                                  ? "bg-surface text-accent"
                                  : "bg-surface text-secondary"
                              }`}
                            />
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
                              <span className="text-[12px] text-faint">
                                {item.kind === "group" ? "群聊" : "私聊"}
                              </span>
                            </div>
                              <div className="text-[12px] font-mono text-muted truncate">
                                {item.id}
                              </div>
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
                              className="studio-btn studio-btn-secondary h-7 px-2.5 text-[12px]"
                              title="立即打开该会话"
                            >
                              <ArrowUpRight className="w-3.5 h-3.5 text-accent" />
                              <span>去聊天</span>
                            </button>
                            {onOpenPersonMemory && (
                              <button
                                type="button"
                                onClick={() => {
                                  setWhitelistOpen(false);
                                  onOpenPersonMemory(item.id);
                                }}
                                className="studio-btn studio-btn-ghost w-7 h-7 p-0 text-muted hover:text-accent"
                                title="打开 TA 的人物专属记忆"
                              >
                                <BookOpenText className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                openContactSettingsFor({
                                  id: item.id,
                                  displayName: item.originalName,
                                  kind: item.kind,
                                })
                              }
                              className="studio-btn studio-btn-ghost w-7 h-7 p-0 text-muted hover:text-accent mr-0.5"
                              title="配置 TA 的提醒、主动聊天、朋友圈与模型权限"
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5" />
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
                                  className={`px-2 py-1 rounded-md border text-[12px] font-mono transition-colors ${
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
                              className="studio-btn studio-btn-ghost h-7 px-2 text-[12px] text-rose-tone hover:bg-[var(--rose-soft)]"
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
                            <p className="text-[12px] text-muted leading-snug">{meta.desc}</p>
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
                      className="studio-btn studio-btn-secondary h-9 px-3.5 text-[12.5px]"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5 text-accent" />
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

      {/* Unified Per-Contact Permissions & Automation Settings Modal */}
      {contactSettingsTarget && (
        <ContactSettingsModal
          chat={contactSettingsTarget}
          displayName={getDisplayName(
            contactSettingsTarget.id,
            contactSettingsTarget.displayName,
          )}
          role={getThreadRoleById(contactSettingsTarget.id, contactSettingsTarget.kind)}
          agentConfig={agentConfig}
          chats={mergedChats}
          providers={providers}
          nowMs={nowMs}
          onClose={() => setContactSettingsTarget(null)}
          onSetRole={(nextRole) =>
            handleSetRoleById(
              {
                id: contactSettingsTarget.id,
                displayName: getDisplayName(
                  contactSettingsTarget.id,
                  contactSettingsTarget.displayName,
                ),
                kind: contactSettingsTarget.kind,
              },
              nextRole,
            )
          }
          onPauseThread={(tid, mins) =>
            handlePauseThreadAiById(
              tid,
              mins,
              getDisplayName(tid, contactSettingsTarget.displayName),
            )
          }
          onResetContext={(tid) =>
            handleResetChatContextById(
              tid,
              getDisplayName(tid, contactSettingsTarget.displayName),
            )
          }
          onUpdateAgentConfig={onUpdateAgentConfig}
          onOpenPersonMemory={onOpenPersonMemory}
          onOpenRename={() =>
            openRenameModal({
              id: contactSettingsTarget.id,
              originalName: contactSettingsTarget.displayName,
              kind: contactSettingsTarget.kind,
            })
          }
          onOpenModelOverride={() => {
            const target = contactSettingsTarget;
            startChatWith({
              id: target.id,
              displayName: target.displayName,
              kind: target.kind,
            });
            const cur = agentConfig.threadOverrides?.[target.id];
            const hasCur = Boolean(
              cur && (cur.harness || cur.providerId || cur.model || cur.reasoningEffort),
            );
            const curRole = getThreadRoleById(target.id, target.kind);
            const roleOv =
              curRole !== "ignore"
                ? agentConfig.threadOverrides?.[`role:${curRole}`]
                : undefined;
            setOverrideMode(hasCur ? "custom" : "inherit");
            setOverrideHarness(cur?.harness || roleOv?.harness || agentConfig.activeHarness);
            setOverrideProviderId(cur?.providerId || "");
            setOverrideModel(cur?.model || "");
            setOverrideEffort(cur?.reasoningEffort || "");
            const left = Math.max(12, Math.min(window.innerWidth / 2 - 162, window.innerWidth - 336));
            setOverrideMenu({ bottom: 78, left });
          }}
          onNotify={onNotify}
        />
      )}
    </div>
  );
};
