import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Info, Loader2, MessageSquare, X } from "lucide-react";
import type {
  ActivityEvent,
  AgentConfig,
  AppSnapshot,
  IncomingNotificationPayload,
  WeChatChat,
} from "@shared/types";
import { Sidebar, type NavTab } from "./components/Sidebar";
import { ChatWorkbench } from "./components/ChatWorkbench";
import { WeChatAuthModal } from "./components/WeChatAuthModal";
import { HarnessPanel } from "./components/HarnessPanel";
import { MemoryPersonaPanel } from "./components/MemoryPersonaPanel";
import { AutomationPanel } from "./components/AutomationPanel";
import { StickerGallery } from "./components/StickerGallery";
import { ActivityConsole } from "./components/ActivityConsole";
import { ContactAvatar } from "./components/ContactAvatar";
import { SubagentDrawer } from "./components/SubagentDrawer";

type ToastLevel = "info" | "success" | "warn" | "error";

interface ToastItem {
  id: string;
  level: ToastLevel;
  text: string;
}

interface IncomingBannerItem extends IncomingNotificationPayload {
  id: string;
}

const DEFAULT_SNAPSHOT: AppSnapshot = {
  hubConfig: {
    mode: "embedded",
    embeddedPort: 16174,
    externalUrl: "http://127.0.0.1:6174",
    externalTokenFile: "~/.config/agent-wechat/desktop.token",
  },
  hubStatus: {
    mode: "embedded",
    running: false,
    healthy: false,
    url: "http://127.0.0.1:16174",
    pid: null,
    version: null,
    error: null,
    activeAccountId: null,
  },
  accounts: [],
  agentConfig: {
    autoReplyEnabled: true,
    dryRun: false,
    activeHarness: "codex",
    activeProviderIds: {
      codex: "",
      claude: "",
      agy: "",
    },
    sandboxMode: "workspace-write",
    ownerFullAccess: true,
    networkAccess: true,
    allowAllDirect: false,
    allowDirectThreads: [],
    allowGroupThreads: [],
    threadRoles: {},
    threadAliases: {},
    pausedThreads: {},
    hiddenThreads: {},
    manualSendPauseMinutes: 10,
    threadOverrides: {},
    desktopNotifications: true,
    notificationSound: true,
    openAtLogin: false,
    subagentEnabled: true,
    subagentDefaults: {},
    subagentLimits: {
      ownerMaxPerThread: 6,
      friendMaxPerThread: 2,
      friendMaxTotal: 3,
      globalMaxTotal: 12,
      friendTimeoutMinutes: 10,
      friendDailyLimit: 10,
    },
    slowAckDelayMs: 18000,
    groupRequireMention: true,
    directTriggerPrefix: "",
    selfTriggerThreads: ["filehelper"],
    selfTriggerPrefix: "/ai",
    resetCommand: "/reset",
    debounceMs: 6500,
    maxDebounceWaitMs: 22000,
    maxBubbles: 4,
    bubbleDelayMs: [900, 2200],
    replyDelayMs: [1200, 3200],
    maxMessageAgeSeconds: 180,
    maxRepliesPerMinute: 12,
    maxReplyChars: 600,
    turnTimeoutMs: 120000,
    keepSessionMemory: true,
    markChatRead: true,
    systemPrompt: "",
    proactive: {
      enabled: false,
      threads: [],
      activeHoursBeijing: [10, 23.5],
      minSilenceMinutes: 90,
      maxSilenceMinutes: 240,
      maxPerThreadPerDay: 2,
      maxUnanswered: 1,
      checkIntervalSeconds: 300,
    },
    moments: {
      enabled: false,
      allowAuthors: [],
      allowLike: true,
      allowComment: true,
      allowReplyComments: true,
      maxRepliesPerPost: 2,
      maxPhotosPerPost: 9,
      activeHoursBeijing: [9, 23.5],
      maxPostAgeHours: 12,
      maxLikesPerDay: 15,
      maxCommentsPerDay: 6,
      delaySeconds: [30, 120],
      checkIntervalMinutes: 25,
    },
    stickers: {
      enabled: true,
      autoSteal: true,
      maxCatalogInPrompt: 40,
    },
    imageGen: {
      enabled: true,
      model: "gpt-image-2.6-sunburst",
      baseUrl: "",
      apiKey: "",
      defaultSize: "1024x1024",
      defaultQuality: "high",
    },
    memoryAutomation: {
      enabled: true,
      autoExtract: true,
      contextTokenBudget: 160000,
      maxSessionTurns: 500,
      rotateIdleHours: 336,
      maxEpisodes: 5,
      maxFacts: 25,
    },
    humanRealism: {
      typingDelayEnabled: true,
      charsPerSecond: 4.5,
      sleepWindowEnabled: true,
      sleepHoursBeijing: [1.5, 8.5],
      sleepMode: "groggy",
      dynamicStateEnabled: true,
      antiTuringTestGuard: true,
      humanizerZhEnabled: true,
    },
    scheduledTasks: {
      enabled: true,
      allowFriendReminders: true,
      proactiveCaptureOwner: true,
      proactiveCaptureFriend: true,
      maxFriendRemindersPerThread: 5,
      missedGraceMinutes: 15,
    },
  },
  agentState: {
    running: false,
    activeHarness: "codex",
    activeProviderName: "",
    inFlightThreads: [],
    debouncingThreads: [],
    activeSubagents: [],
    sessionCount: 0,
    stickerCount: 0,
    startedAt: null,
  },
  providers: [],
  harnesses: [
    {
      harness: "codex",
      installed: false,
      binaryPath: null,
      version: null,
      authNote: "使用 ~/.codex/config.toml 或隔离 API Key",
    },
    {
      harness: "claude",
      installed: false,
      binaryPath: null,
      version: null,
      authNote: "使用 ~/.claude 或隔离 Anthropic API Key",
    },
    {
      harness: "agy",
      installed: false,
      binaryPath: null,
      version: null,
      authNote: "通过本机 agy login Google OAuth 鉴权",
    },
  ],
  memoryText: "",
  stickers: [],
  recentLogs: [],
};

const MAX_LOGS = 500;
const ERROR_SEEN_KEY = "was-error-logs-seen-at";
const LOGS_CLEARED_KEY = "was-logs-cleared-at";

function readStoredTs(key: string): number {
  try {
    const n = Number(localStorage.getItem(key) || "0");
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

function writeStoredTs(key: string, ts: number): void {
  try {
    localStorage.setItem(key, String(ts));
  } catch {
    // ignore storage errors
  }
}

function parseEventTs(ts?: string): number {
  if (!ts) return 0;
  const n = Date.parse(ts);
  return Number.isFinite(n) ? n : 0;
}

export default function App() {
  const hasStudioApi = typeof window !== "undefined" && Boolean(window.studio);

  const [theme, setTheme] = useState<"dark" | "light">(() => {
    try {
      return localStorage.getItem("was-theme") === "light" ? "light" : "dark";
    } catch {
      return "dark";
    }
  });

  const [activeTab, setActiveTab] = useState<NavTab>("chat");
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [pendingMemoryThreadId, setPendingMemoryThreadId] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [subagentDrawer, setSubagentDrawer] = useState<{
    open: boolean;
    threadId?: string | null;
  }>({ open: false, threadId: null });
  const [snapshot, setSnapshot] = useState<AppSnapshot>(DEFAULT_SNAPSHOT);
  const [booting, setBooting] = useState(hasStudioApi);

  const [chats, setChats] = useState<WeChatChat[]>([]);
  const [loadingChats, setLoadingChats] = useState(false);
  const [lastCommitted, setLastCommitted] = useState<{
    threadId: string;
    messageId: string;
    seq: number;
  } | null>(null);
  const [externalSelect, setExternalSelect] = useState<{
    threadId: string;
    seq: number;
  } | null>(null);

  const [memoryDirty, setMemoryDirty] = useState(false);
  const [togglingAgent, setTogglingAgent] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [incomingPopups, setIncomingPopups] = useState<IncomingBannerItem[]>([]);
  const [errorLogsSeenAt, setErrorLogsSeenAt] = useState<number>(() =>
    readStoredTs(ERROR_SEEN_KEY),
  );
  const [logsClearedAt, setLogsClearedAt] = useState<number>(() =>
    readStoredTs(LOGS_CLEARED_KEY),
  );
  const logsClearedAtRef = useRef(logsClearedAt);
  logsClearedAtRef.current = logsClearedAt;

  const committedSeqRef = useRef(0);
  const navigateSeqRef = useRef(0);

  const notify = useCallback((level: ToastLevel, text: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, level, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  // Apply theme to <html>
  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    try {
      localStorage.setItem("was-theme", theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const refreshSnapshot = useCallback(async () => {
    if (!window.studio) return;
    try {
      const next = await window.studio.getSnapshot();
      const clearedAt = logsClearedAtRef.current;
      setSnapshot(
        clearedAt > 0
          ? {
              ...next,
              recentLogs: next.recentLogs.filter((l) => parseEventTs(l.ts) > clearedAt),
            }
          : next,
      );
    } catch (err) {
      notify(
        "error",
        `读取状态失败：${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }, [notify]);

  const refreshChats = useCallback(async () => {
    if (!window.studio) return;
    setLoadingChats(true);
    try {
      const list = await window.studio.listChats(80);
      setChats(Array.isArray(list) ? list : []);
    } catch (err) {
      // Hub may be offline; don't spam error toasts during startup
      if (snapshot.hubStatus.healthy) {
        notify(
          "error",
          `拉取会话列表失败：${err instanceof Error ? err.message : String(err)}`,
        );
      }
    } finally {
      setLoadingChats(false);
    }
  }, [notify, snapshot.hubStatus.healthy]);

  // Initial bootstrap + IPC push subscriptions
  useEffect(() => {
    if (!window.studio) {
      setBooting(false);
      return;
    }

    let alive = true;
    (async () => {
      try {
        const snap = await window.studio.getSnapshot();
        if (!alive) return;
        const clearedAt = logsClearedAtRef.current;
        setSnapshot(
          clearedAt > 0
            ? {
                ...snap,
                recentLogs: snap.recentLogs.filter((l) => parseEventTs(l.ts) > clearedAt),
              }
            : snap,
        );
        const authed = snap.accounts.some((a) => a.authenticated);
        if (snap.hubStatus.healthy && authed) {
          const list = await window.studio.listChats(80).catch(() => []);
          if (alive && Array.isArray(list)) setChats(list);
        }
      } catch (err) {
        if (alive) {
          notify(
            "error",
            `初始化失败：${err instanceof Error ? err.message : String(err)}`,
          );
        }
      } finally {
        if (alive) setBooting(false);
      }
    })();

    const offActivity = window.studio.onActivity((event: ActivityEvent) => {
      setSnapshot((prev) => {
        if (prev.recentLogs.some((e) => e.id === event.id)) return prev;
        const merged = [...prev.recentLogs, event];
        return {
          ...prev,
          recentLogs:
            merged.length > MAX_LOGS
              ? merged.slice(merged.length - MAX_LOGS)
              : merged,
        };
      });
    });

    const offState = window.studio.onStateChanged((patch: Partial<AppSnapshot>) => {
      const clearedAt = logsClearedAtRef.current;
      const sanitizedPatch =
        patch.recentLogs && clearedAt > 0
          ? {
              ...patch,
              recentLogs: patch.recentLogs.filter((l) => parseEventTs(l.ts) > clearedAt),
            }
          : patch;
      setSnapshot((prev) => ({
        ...prev,
        ...sanitizedPatch,
      }));
    });

    const offMsg = window.studio.onMessageCommitted((payload) => {
      committedSeqRef.current += 1;
      setLastCommitted({
        threadId: payload.threadId,
        messageId: payload.messageId,
        seq: committedSeqRef.current,
      });
      // Refresh chat preview order silently
      window.studio
        ?.listChats(80)
        .then((list) => {
          if (alive && Array.isArray(list)) setChats(list);
        })
        .catch(() => {});
    });

    const offNavigate = window.studio.onNavigateToThread
      ? window.studio.onNavigateToThread((threadId: string) => {
          const clean = (threadId || "").trim();
          if (!clean) return;
          navigateSeqRef.current += 1;
          setActiveTab("chat");
          setExternalSelect({
            threadId: clean,
            seq: navigateSeqRef.current,
          });
        })
      : () => {};

    const offIncomingNotice = window.studio.onIncomingNotification
      ? window.studio.onIncomingNotification((payload: IncomingNotificationPayload) => {
          const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
          setIncomingPopups((prev) => [
            ...prev.filter((p) => p.threadId !== payload.threadId).slice(-1),
            { ...payload, id },
          ]);
          window.setTimeout(() => {
            setIncomingPopups((prev) => prev.filter((p) => p.id !== id));
          }, 5500);
        })
      : () => {};

    return () => {
      alive = false;
      offActivity();
      offState();
      offMsg();
      offNavigate();
      offIncomingNotice();
    };
  }, [notify]);

  // Reload chats when WeChat becomes healthy & authenticated
  const isWeChatAuthenticated = useMemo(
    () =>
      Boolean(
        snapshot.hubStatus.healthy &&
          snapshot.accounts.some((a) => a.authenticated),
      ),
    [snapshot.hubStatus.healthy, snapshot.accounts],
  );

  useEffect(() => {
    if (!window.studio) return;
    if (isWeChatAuthenticated) {
      refreshChats();
    } else {
      setChats([]);
    }
  }, [isWeChatAuthenticated, snapshot.hubStatus.activeAccountId]);

  // Auto-sync account auth state while Hub is up and reconnecting on launch
  useEffect(() => {
    if (!window.studio || !snapshot.hubStatus.running || isWeChatAuthenticated) return;
    let alive = true;
    const poll = async () => {
      try {
        const list = await window.studio.refreshAccounts();
        if (alive && Array.isArray(list)) {
          setSnapshot((prev) => ({
            ...prev,
            accounts: list,
            hubStatus: {
              ...prev.hubStatus,
              healthy: prev.hubStatus.healthy || list.some((a) => a.authenticated),
            },
          }));
        }
      } catch {
        // Ignore transient startup polling errors
      }
    };
    const timer = window.setInterval(poll, 3000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [snapshot.hubStatus.running, isWeChatAuthenticated]);

  const handleToggleAgentRunning = async (next: boolean) => {
    if (!window.studio) {
      setSnapshot((prev) => ({
        ...prev,
        agentState: { ...prev.agentState, running: next },
      }));
      notify("info", `预览模式：自动回复已${next ? "开启" : "暂停"}`);
      return;
    }
    setTogglingAgent(true);
    try {
      const nextState = await window.studio.toggleAgentRunning(next);
      setSnapshot((prev) => ({ ...prev, agentState: nextState }));
      notify("success", next ? "后台自动回复引擎已启动" : "后台自动回复引擎已暂停");
    } catch (err) {
      notify(
        "error",
        `切换引擎状态失败：${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      setTogglingAgent(false);
    }
  };

  const handleUpdateAgentConfig = useCallback(
    async (patch: Partial<AgentConfig>) => {
      if (!window.studio) {
        setSnapshot((prev) => ({
          ...prev,
          agentConfig: { ...prev.agentConfig, ...patch },
        }));
        return;
      }
      try {
        const updated = await window.studio.updateAgentConfig(patch);
        setSnapshot((prev) => ({ ...prev, agentConfig: updated }));
      } catch (err) {
        notify(
          "error",
          `更新配置失败：${err instanceof Error ? err.message : String(err)}`,
        );
      }
    },
    [notify],
  );

  const handleSaveMemory = useCallback(
    async (content: string) => {
      if (!window.studio) {
        setSnapshot((prev) => ({ ...prev, memoryText: content }));
        notify("info", "预览模式：已在内存中暂存 memory.md");
        return;
      }
      try {
        const res = await window.studio.saveMemory(content);
        if (res.ok) {
          setSnapshot((prev) => ({ ...prev, memoryText: content }));
          notify("success", "memory.md 已保存");
        } else {
          notify("error", "保存 memory.md 失败");
        }
      } catch (err) {
        notify(
          "error",
          `保存失败：${err instanceof Error ? err.message : String(err)}`,
        );
      }
    },
    [notify],
  );

  const handleSyncStickers = useCallback(async () => {
    if (!window.studio) {
      notify("warn", "浏览器预览模式无法同步微信收藏表情");
      return;
    }
    try {
      const list = await window.studio.syncStickers();
      setSnapshot((prev) => ({ ...prev, stickers: list }));
      notify("success", `同步完成，当前共 ${list.length} 个表情包`);
    } catch (err) {
      notify(
        "error",
        `同步表情包失败：${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }, [notify]);

  const handleAfterAuthChange = useCallback(async () => {
    await refreshSnapshot();
    await refreshChats();
  }, [refreshSnapshot, refreshChats]);

  const markingReadRef = useRef<Set<string>>(new Set());

  const handleMarkChatRead = useCallback(async (threadId: string) => {
    const cleanId = threadId.trim();
    if (!cleanId) return;
    // Optimistically clear unread badge in both chat list and sidebar immediately
    setChats((prev) =>
      prev.map((c) => (c.id === cleanId && c.unreadCount > 0 ? { ...c, unreadCount: 0 } : c)),
    );
    if (!window.studio || markingReadRef.current.has(cleanId)) return;
    markingReadRef.current.add(cleanId);
    try {
      await window.studio.markChatRead(cleanId);
    } catch {
      // Best-effort sync; next refresh will reconcile if needed
    } finally {
      markingReadRef.current.delete(cleanId);
    }
  }, []);

  const handleRenameAccount = useCallback(
    async (accountId: string, alias: string) => {
      if (!window.studio) {
        notify("warn", "浏览器预览模式无法重命名账号");
        return;
      }
      try {
        const accounts = await window.studio.renameAccount(accountId, alias);
        setSnapshot((prev) => ({ ...prev, accounts }));
        notify("success", alias.trim() ? `已将账号改名为「${alias.trim()}」` : "已恢复默认账号名");
      } catch (err) {
        notify("error", `账号改名失败：${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [notify],
  );

  const unreadTotal = useMemo(() => {
    const hiddenMap = snapshot.agentConfig.hiddenThreads || {};
    return chats.reduce((sum, c) => {
      const hiddenAt = hiddenMap[c.id];
      if (hiddenAt) {
        const ts = c.lastMessage?.createdAt ? Date.parse(c.lastMessage.createdAt) : 0;
        if (!Number.isFinite(ts) || ts <= hiddenAt) return sum;
      }
      return sum + (c.unreadCount || 0);
    }, 0);
  }, [chats, snapshot.agentConfig.hiddenThreads]);

  // Keep macOS Dock unread badge synced
  useEffect(() => {
    window.studio?.setDockBadge?.(unreadTotal);
  }, [unreadTotal]);

  // Report active tab & thread so main process avoids redundant alerts for the chat already in view
  useEffect(() => {
    window.studio?.reportActiveView?.({
      tab: activeTab,
      threadId: activeTab === "chat" ? activeThreadId : null,
    });
    if (activeTab === "chat" && activeThreadId) {
      setIncomingPopups((prev) => prev.filter((p) => p.threadId !== activeThreadId));
    }
  }, [activeTab, activeThreadId]);

  const handleOpenIncomingPopup = useCallback((item: IncomingBannerItem) => {
    setIncomingPopups((prev) => prev.filter((p) => p.id !== item.id));
    if (item.threadId) {
      navigateSeqRef.current += 1;
      setActiveTab("chat");
      setExternalSelect({
        threadId: item.threadId,
        seq: navigateSeqRef.current,
      });
    }
  }, []);

  const errorLogsSeenAtRef = useRef(errorLogsSeenAt);
  errorLogsSeenAtRef.current = errorLogsSeenAt;

  // Mark error logs as read automatically when viewing the 运行日志 tab
  useEffect(() => {
    if (activeTab !== "logs") return;
    let latestErrTs = 0;
    for (const l of snapshot.recentLogs) {
      if (l.level === "error") {
        const ts = parseEventTs(l.ts);
        if (ts > latestErrTs) latestErrTs = ts;
      }
    }
    if (latestErrTs > errorLogsSeenAtRef.current || errorLogsSeenAtRef.current === 0) {
      const nextSeen = Math.max(Date.now(), latestErrTs);
      errorLogsSeenAtRef.current = nextSeen;
      setErrorLogsSeenAt(nextSeen);
      writeStoredTs(ERROR_SEEN_KEY, nextSeen);
    }
  }, [activeTab, snapshot.recentLogs]);

  const errorLogCount = useMemo(() => {
    if (activeTab === "logs") return 0;
    return snapshot.recentLogs.filter(
      (l) => l.level === "error" && parseEventTs(l.ts) > errorLogsSeenAt,
    ).length;
  }, [activeTab, snapshot.recentLogs, errorLogsSeenAt]);

  const handleOpenPersonMemory = useCallback((threadId: string) => {
    const clean = (threadId || "").trim();
    if (!clean) return;
    setPendingMemoryThreadId(clean);
    setActiveTab("memory");
  }, []);

  const handleOpenSubagentDrawer = useCallback((threadId?: string) => {
    setSubagentDrawer({ open: true, threadId: threadId || null });
  }, []);

  const handleAbortSubagent = useCallback(
    async (subagentId: string) => {
      if (!window.studio?.abortSubagent) return;
      try {
        const res = await window.studio.abortSubagent(subagentId);
        if (res.aborted) {
          notify("info", "已中止该后台任务");
        }
      } catch (err) {
        notify("error", `中止任务失败：${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [notify],
  );

  const handleClearLogView = useCallback(() => {
    let maxTs = Date.now();
    for (const l of snapshot.recentLogs) {
      const ts = parseEventTs(l.ts);
      if (ts > maxTs) maxTs = ts;
    }
    setLogsClearedAt(maxTs);
    logsClearedAtRef.current = maxTs;
    writeStoredTs(LOGS_CLEARED_KEY, maxTs);
    setErrorLogsSeenAt(maxTs);
    writeStoredTs(ERROR_SEEN_KEY, maxTs);
    setSnapshot((prev) => ({ ...prev, recentLogs: [] }));
    void window.studio?.clearRecentLogs?.().catch(() => {});
  }, [snapshot.recentLogs]);

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-canvas text-primary">
      {/* Browser Preview Banner when running outside Electron */}
      {!hasStudioApi && (
        <div className="h-8 px-4 bg-[var(--amber-soft)] border-b border-hairline flex items-center justify-center gap-2 text-[12px] text-amber-tone shrink-0">
          <Info className="w-3.5 h-3.5 shrink-0" />
          <span>
            Browser Preview 模式 — 未检测到 Electron IPC（window.studio），当前仅展示界面与静态交互
          </span>
        </div>
      )}

      {/* Main Split Frame */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <Sidebar
          activeTab={activeTab}
          onSelectTab={(tab) => {
            setActiveTab(tab);
            setExternalSelect(null);
          }}
          hubConfig={snapshot.hubConfig}
          hubStatus={snapshot.hubStatus}
          accounts={snapshot.accounts}
          agentConfig={snapshot.agentConfig}
          agentState={snapshot.agentState}
          providers={snapshot.providers}
          unreadTotal={unreadTotal}
          stickerCount={snapshot.stickers.length}
          errorLogCount={errorLogCount}
          memoryDirty={memoryDirty}
          togglingAgent={togglingAgent}
          theme={theme}
          onToggleTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
          onToggleAgentRunning={handleToggleAgentRunning}
          onOpenAuthModal={() => setAuthModalOpen(true)}
          onOpenSubagentDrawer={() => handleOpenSubagentDrawer()}
          onRenameAccount={handleRenameAccount}
        />

        <main className="flex-1 flex flex-col min-w-0 h-full overflow-hidden relative">
          {booting ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-2.5 text-muted">
              <Loader2 className="w-5 h-5 animate-spin text-accent" />
              <span className="text-[13px]">正在初始化 WeChat Agent Studio…</span>
            </div>
          ) : (
            <>
              <div
                className={
                  activeTab === "chat"
                    ? "flex-1 flex min-w-0 h-full overflow-hidden"
                    : "hidden"
                }
              >
                <ChatWorkbench
                  isVisible={activeTab === "chat"}
                  hubStatus={snapshot.hubStatus}
                  accounts={snapshot.accounts}
                  agentConfig={snapshot.agentConfig}
                  agentState={snapshot.agentState}
                  chats={chats}
                  loadingChats={loadingChats}
                  lastCommitted={lastCommitted}
                  stickers={snapshot.stickers}
                  providers={snapshot.providers}
                  externalSelect={externalSelect}
                  onActiveThreadChange={setActiveThreadId}
                  onOpenPersonMemory={handleOpenPersonMemory}
                  onOpenSubagentDrawer={handleOpenSubagentDrawer}
                  onRefreshChats={refreshChats}
                  onMarkChatRead={handleMarkChatRead}
                  onUpdateAgentConfig={handleUpdateAgentConfig}
                  onOpenAuthModal={() => setAuthModalOpen(true)}
                  onNotify={notify}
                />
              </div>

              {activeTab === "harness" && (
                <HarnessPanel
                  agentConfig={snapshot.agentConfig}
                  providers={snapshot.providers}
                  harnesses={snapshot.harnesses}
                  onAfterChange={refreshSnapshot}
                  onUpdateAgentConfig={handleUpdateAgentConfig}
                  onNotify={notify}
                />
              )}

              {activeTab === "memory" && (
                <MemoryPersonaPanel
                  memoryText={snapshot.memoryText}
                  agentConfig={snapshot.agentConfig}
                  chats={chats}
                  initialPersonThreadId={pendingMemoryThreadId}
                  onClearInitialPersonThread={() => setPendingMemoryThreadId(null)}
                  onDirtyChange={setMemoryDirty}
                  onSaveMemory={handleSaveMemory}
                  onUpdateAgentConfig={handleUpdateAgentConfig}
                  onNotify={notify}
                />
              )}

              {activeTab === "automation" && (
                <AutomationPanel
                  agentConfig={snapshot.agentConfig}
                  chats={chats}
                  scheduledTasks={snapshot.scheduledTasks || []}
                  onUpdateAgentConfig={handleUpdateAgentConfig}
                  onNotify={notify}
                />
              )}

              {activeTab === "stickers" && (
                <StickerGallery
                  stickers={snapshot.stickers}
                  chats={chats}
                  agentConfig={snapshot.agentConfig}
                  onSyncStickers={handleSyncStickers}
                  onUpdateAgentConfig={handleUpdateAgentConfig}
                  onNotify={notify}
                />
              )}

              {activeTab === "logs" && (
                <ActivityConsole
                  logs={snapshot.recentLogs}
                  agentConfig={snapshot.agentConfig}
                  onNotify={notify}
                  onClearView={handleClearLogView}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* WeChat QR Login & Hub Switcher Modal */}
      <WeChatAuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        hubConfig={snapshot.hubConfig}
        hubStatus={snapshot.hubStatus}
        accounts={snapshot.accounts}
        onAfterChange={handleAfterAuthChange}
        onNotify={notify}
      />

      {/* Codex-style Clickable Background Tasks Monitor Drawer */}
      <SubagentDrawer
        open={subagentDrawer.open}
        initialThreadId={subagentDrawer.threadId}
        activeSubagents={snapshot.agentState.activeSubagents || []}
        recentSubagents={snapshot.agentState.recentSubagents || []}
        onClose={() => setSubagentDrawer({ open: false, threadId: null })}
        onJumpToThread={(tid) => {
          setActiveTab("chat");
          setExternalSelect({ threadId: tid, seq: Date.now() });
        }}
        onAbortSubagent={handleAbortSubagent}
      />

      {/* In-App Clickable Incoming Message Banner (when viewing another tab/chat) */}
      {incomingPopups.length > 0 && (
        <div className="fixed top-3.5 right-4 z-[65] flex flex-col gap-2 w-[340px] max-w-[calc(100vw-2rem)] pointer-events-none">
          {incomingPopups.map((item) => {
            return (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                onClick={() => handleOpenIncomingPopup(item)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleOpenIncomingPopup(item);
                  }
                }}
                className="pointer-events-auto group flex items-center gap-3 px-3.5 py-3 rounded-2xl bg-surface/95 backdrop-blur-xl border border-strong hover:border-emerald-500/50 shadow-xl cursor-pointer transition-all animate-fade-up"
              >
                <ContactAvatar
                  contactId={item.threadId}
                  name={item.peerLabel || "微"}
                  kind={item.isGroup ? "group" : "direct"}
                  sizeClass="w-9 h-9"
                  roundedClass="rounded-xl"
                  singleChar
                  eager
                  overrideDataUrl={item.avatarDataUrl}
                  fallbackClassName="bg-gradient-to-br from-emerald-500 to-emerald-600 text-white text-[14px] font-semibold shadow-sm"
                  badge={
                    <span className="absolute -right-0.5 -bottom-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[var(--bg-surface)]" />
                  }
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-[13px] font-semibold text-primary truncate">
                        {item.peerLabel}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-[var(--emerald-soft)] text-emerald-tone text-[11px] font-medium shrink-0">
                        {item.isGroup ? "群聊" : "新消息"}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setIncomingPopups((prev) => prev.filter((p) => p.id !== item.id));
                      }}
                      className="text-faint hover:text-primary p-0.5 rounded shrink-0"
                      aria-label="关闭消息提醒"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="mt-0.5 text-[12.5px] text-secondary line-clamp-2 leading-snug break-words">
                    {item.preview}
                  </div>
                </div>
                <MessageSquare className="w-3.5 h-3.5 text-emerald-tone opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
              </div>
            );
          })}
        </div>
      )}

      {/* Crisp macOS Toast Stack */}
      {toasts.length > 0 && (
        <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-sm pointer-events-none">
          {toasts.map((t) => (
            <div
              key={t.id}
              className="pointer-events-auto px-3.5 py-2.5 rounded-xl bg-surface border border-strong shadow-lg flex items-start gap-2.5 text-[12.5px] animate-fade-up"
            >
              {t.level === "success" && (
                <CheckCircle2 className="w-4 h-4 text-emerald-tone shrink-0 mt-0.5" />
              )}
              {t.level === "error" && (
                <AlertCircle className="w-4 h-4 text-rose-tone shrink-0 mt-0.5" />
              )}
              {t.level === "warn" && (
                <AlertCircle className="w-4 h-4 text-amber-tone shrink-0 mt-0.5" />
              )}
              {t.level === "info" && (
                <Info className="w-4 h-4 text-accent shrink-0 mt-0.5" />
              )}
              <span className="text-primary leading-snug flex-1">{t.text}</span>
              <button
                type="button"
                onClick={() =>
                  setToasts((prev) => prev.filter((item) => item.id !== t.id))
                }
                className="text-faint hover:text-primary shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
