import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Info, Loader2, MessageSquare, X } from "lucide-react";
import {
  ASSISTANT_THREAD_ID,
  type ActivityEvent,
  type AgentConfig,
  type AppSnapshot,
  type IncomingNotificationPayload,
  type PetBoardTab,
  type UiSkinId,
  type WeChatChat,
} from "@shared/types";
import { UI_SKIN_MAP, applyCustomAccentCssVars, resolveUiSkin } from "./themes";
import { Sidebar, type NavTab } from "./components/Sidebar";
import { ChatWorkbench } from "./components/ChatWorkbench";
import { ContactAvatar } from "./components/ContactAvatar";
import { CommandPalette } from "./components/CommandPalette";
import type { SettingsSectionId } from "./components/SettingsCenter";

const SettingsCenter = lazy(() =>
  import("./components/SettingsCenter").then((m) => ({ default: m.SettingsCenter })),
);

const WeChatAuthModal = lazy(() =>
  import("./components/WeChatAuthModal").then((m) => ({ default: m.WeChatAuthModal })),
);
const AssistantPanel = lazy(() =>
  import("./components/AssistantPanel").then((m) => ({ default: m.AssistantPanel })),
);
const HarnessPanel = lazy(() =>
  import("./components/HarnessPanel").then((m) => ({ default: m.HarnessPanel })),
);
const MemoryPersonaPanel = lazy(() =>
  import("./components/MemoryPersonaPanel").then((m) => ({ default: m.MemoryPersonaPanel })),
);
const AutomationPanel = lazy(() =>
  import("./components/AutomationPanel").then((m) => ({ default: m.AutomationPanel })),
);
const StickerGallery = lazy(() =>
  import("./components/StickerGallery").then((m) => ({ default: m.StickerGallery })),
);
const ActivityConsole = lazy(() =>
  import("./components/ActivityConsole").then((m) => ({ default: m.ActivityConsole })),
);
const SubagentDrawer = lazy(() =>
  import("./components/SubagentDrawer").then((m) => ({ default: m.SubagentDrawer })),
);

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
      maxEpisodes: 6,
      maxFacts: 40,
    },
    humanRealism: {
      typingDelayEnabled: true,
      typingIndicatorEnabled: true,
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
    desktopPet: {
      enabled: true,
      character: "cyber-cat",
      size: "md",
      opacity: 1,
      locked: false,
      notifyIncoming: true,
      notifyReminders: true,
      showTaskStatus: true,
      monitorCliAgents: true,
      cliMonitorSound: true,
      cliMonitorSoundPreset: "hero",
      cliMonitorHooksDisabled: false,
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

  const [skin, setSkin] = useState<UiSkinId>(() => {
    try {
      return resolveUiSkin(
        localStorage.getItem("was-skin") || localStorage.getItem("was-theme"),
      );
    } catch {
      return "obsidian";
    }
  });

  const [activeTab, setActiveTab] = useState<NavTab>("chat");
  const [harnessTarget, setHarnessTarget] = useState<{
    subTab: "providers" | "routing" | "imagegen";
    seq: number;
  }>({ subTab: "providers", seq: 0 });
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [pendingMemoryThreadId, setPendingMemoryThreadId] = useState<string | null>(null);
  const [pendingMemoryDoc, setPendingMemoryDoc] = useState<"pet" | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [settingsState, setSettingsState] = useState<{
    open: boolean;
    section: SettingsSectionId;
    seq: number;
  }>({ open: false, section: "general", seq: 0 });
  const [wallpaperDataUrl, setWallpaperDataUrl] = useState<string | null>(null);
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

  // Apply skin, dark/light class & optional custom accent color to <html>
  const customAccent = snapshot.agentConfig.customAppearance?.accentColor || null;
  useEffect(() => {
    const meta = UI_SKIN_MAP[skin] || UI_SKIN_MAP.obsidian;
    document.documentElement.setAttribute("data-skin", meta.id);
    document.documentElement.classList.toggle("dark", meta.isDark);
    applyCustomAccentCssVars(customAccent, meta.isDark);
    try {
      localStorage.setItem("was-skin", meta.id);
      localStorage.setItem("was-theme", meta.isDark ? "dark" : "light");
    } catch {
      // ignore storage errors
    }
  }, [skin, customAccent]);

  // Load persisted custom wallpaper data URL when wallpaperFile changes
  const wallpaperFile = snapshot.agentConfig.customAppearance?.wallpaperFile || null;
  const loadWallpaperUrl = useCallback(async (file: string | null) => {
    if (!file || !window.studio?.getCustomAssetDataUrl) {
      setWallpaperDataUrl(null);
      return;
    }
    const res = await window.studio.getCustomAssetDataUrl(file).catch(() => null);
    setWallpaperDataUrl(res?.ok && res.dataUrl ? res.dataUrl : null);
  }, []);

  useEffect(() => {
    void loadWallpaperUrl(wallpaperFile);
  }, [wallpaperFile, loadWallpaperUrl]);

  const openSettingsSection = useCallback((section?: string) => {
    const validSections: SettingsSectionId[] = [
      "general",
      "appearance",
      "pet",
      "notifications",
      "shortcuts",
      "reply",
      "memory",
      "image",
      "system",
    ];
    const resolved: SettingsSectionId =
      section && validSections.includes(section as SettingsSectionId)
        ? (section as SettingsSectionId)
        : "general";
    setCommandPaletteOpen(false);
    setAuthModalOpen(false);
    setSubagentDrawer({ open: false, threadId: null });
    setSettingsState((prev) => ({ open: true, section: resolved, seq: prev.seq + 1 }));
  }, []);

  // Sync skin from persisted AgentConfig once initial snapshot has loaded (prevents default-snapshot flash)
  useEffect(() => {
    if (!booting && snapshot.agentConfig.uiSkin) {
      const next = resolveUiSkin(snapshot.agentConfig.uiSkin);
      setSkin((cur) => (cur === next ? cur : next));
    }
  }, [booting, snapshot.agentConfig.uiSkin]);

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
          setSettingsState((prev) => (prev.open ? { ...prev, open: false } : prev));
          if (clean === ASSISTANT_THREAD_ID) {
            setActiveTab("assistant");
            setExternalSelect(null);
            return;
          }
          navigateSeqRef.current += 1;
          setActiveTab("chat");
          setExternalSelect({
            threadId: clean,
            seq: navigateSeqRef.current,
          });
        })
      : () => {};

    const offNavigateAssistant = window.studio.onNavigateToAssistant
      ? window.studio.onNavigateToAssistant(() => {
          setSettingsState((prev) => (prev.open ? { ...prev, open: false } : prev));
          setActiveTab("assistant");
          setExternalSelect(null);
        })
      : () => {};

    const offOpenSubagents = window.studio.onOpenSubagentDrawer
      ? window.studio.onOpenSubagentDrawer(() => {
          setSubagentDrawer({ open: true, threadId: null });
        })
      : () => {};

    const offOpenSettings = window.studio.onOpenSettings
      ? window.studio.onOpenSettings((section: string) => {
          openSettingsSection(section);
        })
      : () => {};

    const offOpenPetPersona = window.studio.onOpenPetPersona
      ? window.studio.onOpenPetPersona(() => {
          setPendingMemoryThreadId(null);
          setPendingMemoryDoc("pet");
          setActiveTab("memory");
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
      offNavigateAssistant();
      offOpenSubagents();
      offOpenSettings();
      offOpenPetPersona();
      offIncomingNotice();
    };
  }, [notify, openSettingsSection]);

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

  const handleRefreshUsage = useCallback(async (force = false) => {
    if (!window.studio?.getHarnessUsage) return;
    try {
      const list = await window.studio.getHarnessUsage(force);
      setSnapshot((prev) => ({ ...prev, harnessUsage: list }));
    } catch {
      // non-fatal usage poll failure
    }
  }, []);

  const activeProvidersKey = useMemo(
    () =>
      JSON.stringify({
        h: snapshot.agentConfig.activeHarness,
        ids: snapshot.agentConfig.activeProviderIds,
      }),
    [snapshot.agentConfig.activeHarness, snapshot.agentConfig.activeProviderIds]
  );

  useEffect(() => {
    if (!hasStudioApi) return;
    const t = window.setTimeout(() => {
      void handleRefreshUsage(true);
    }, 800);
    return () => window.clearTimeout(t);
  }, [hasStudioApi, handleRefreshUsage, activeProvidersKey]);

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
    async (patch: Partial<AgentConfig>): Promise<boolean> => {
      if (!window.studio) {
        setSnapshot((prev) => ({
          ...prev,
          agentConfig: { ...prev.agentConfig, ...patch },
        }));
        return true;
      }
      try {
        const updated = await window.studio.updateAgentConfig(patch);
        setSnapshot((prev) => ({ ...prev, agentConfig: updated }));
        return true;
      } catch (err) {
        notify(
          "error",
          `更新配置失败：${err instanceof Error ? err.message : String(err)}`,
        );
        return false;
      }
    },
    [notify],
  );

  const handleSelectSkin = useCallback(
    (nextSkin: UiSkinId) => {
      setSkin(nextSkin);
      void handleUpdateAgentConfig({ uiSkin: nextSkin });
    },
    [handleUpdateAgentConfig],
  );

  const handleToggleDesktopPet = useCallback(() => {
    const curPet = snapshot.agentConfig.desktopPet || {
      enabled: true,
      character: "cyber-cat" as const,
      size: "md" as const,
      opacity: 1,
      locked: false,
      notifyIncoming: true,
      notifyReminders: true,
      showTaskStatus: true,
    };
    const nextEnabled = !curPet.enabled;
    void handleUpdateAgentConfig({
      desktopPet: {
        ...curPet,
        enabled: nextEnabled,
      },
    }).then((ok) => {
      if (ok !== false) {
        notify("info", nextEnabled ? "已召唤桌面灵宠" : "已隐藏桌面灵宠");
      }
    });
  }, [handleUpdateAgentConfig, notify, snapshot.agentConfig.desktopPet]);

  const handleSaveMemory = useCallback(
    async (content: string): Promise<boolean> => {
      if (!window.studio) {
        setSnapshot((prev) => ({ ...prev, memoryText: content }));
        notify("info", "预览模式：已在内存中暂存 memory.md");
        return true;
      }
      try {
        const res = await window.studio.saveMemory(content);
        if (res.ok) {
          setSnapshot((prev) => ({ ...prev, memoryText: content }));
          notify("success", "memory.md 已保存");
          return true;
        }
        notify("error", "保存 memory.md 失败");
        return false;
      } catch (err) {
        notify(
          "error",
          `保存失败：${err instanceof Error ? err.message : String(err)}`,
        );
        return false;
      }
    },
    [notify],
  );

  const handleSavePetMemory = useCallback(
    async (content: string): Promise<boolean> => {
      if (!window.studio?.savePetMemory) {
        setSnapshot((prev) => ({ ...prev, petMemoryText: content }));
        notify("info", "预览模式：已在内存中暂存灵宠记忆");
        return true;
      }
      try {
        const res = await window.studio.savePetMemory(content);
        if (res.ok) {
          setSnapshot((prev) => ({ ...prev, petMemoryText: content }));
          notify("success", "灵宠专属记忆已保存");
          return true;
        }
        notify("error", "保存灵宠专属记忆失败");
        return false;
      } catch (err) {
        notify(
          "error",
          `保存灵宠记忆失败：${err instanceof Error ? err.message : String(err)}`,
        );
        return false;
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

  // Report active tab & thread once initial boot completes so main process flushes queued nav pushes cleanly
  useEffect(() => {
    if (booting) return;
    window.studio?.reportActiveView?.({
      tab: settingsState.open ? "settings" : activeTab,
      threadId: activeTab === "chat" && !settingsState.open ? activeThreadId : null,
    });
    if (activeTab === "chat" && !settingsState.open && activeThreadId) {
      setIncomingPopups((prev) => prev.filter((p) => p.threadId !== activeThreadId));
    }
  }, [booting, activeTab, activeThreadId, settingsState.open]);

  const handleOpenIncomingPopup = useCallback((item: IncomingBannerItem) => {
    setIncomingPopups((prev) => prev.filter((p) => p.id !== item.id));
    if (item.threadId) {
      navigateSeqRef.current += 1;
      setSettingsState((prev) => (prev.open ? { ...prev, open: false } : prev));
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
    setPendingMemoryDoc(null);
    setPendingMemoryThreadId(clean);
    setActiveTab("memory");
  }, []);

  const handleOpenPetPersona = useCallback(() => {
    setPendingMemoryThreadId(null);
    setPendingMemoryDoc("pet");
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

  const authModalOpenRef = useRef(authModalOpen);
  authModalOpenRef.current = authModalOpen;

  // Global keyboard shortcuts: ⌘K Command Palette, ⌘, Settings Center & ⌘1..⌘7 Tab Navigation
  useEffect(() => {
    const TAB_ORDER: NavTab[] = [
      "chat",
      "assistant",
      "harness",
      "memory",
      "automation",
      "stickers",
      "logs",
    ];
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
      const key = e.key.toLowerCase();
      if (key === "k") {
        e.preventDefault();
        if (authModalOpenRef.current) return;
        setCommandPaletteOpen((v) => !v);
        return;
      }
      if (key === ",") {
        e.preventDefault();
        if (authModalOpenRef.current) return;
        setCommandPaletteOpen(false);
        setSubagentDrawer({ open: false, threadId: null });
        setSettingsState((prev) =>
          prev.open
            ? { ...prev, open: false }
            : { open: true, section: prev.section || "general", seq: prev.seq + 1 },
        );
        return;
      }
      if (key >= "1" && key <= "7") {
        const idx = Number(key) - 1;
        const target = TAB_ORDER[idx];
        if (target) {
          e.preventDefault();
          if (authModalOpenRef.current) return;
          setCommandPaletteOpen(false);
          setSubagentDrawer({ open: false, threadId: null });
          setSettingsState((prev) => (prev.open ? { ...prev, open: false } : prev));
          setActiveTab(target);
          setExternalSelect(null);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handlePreviewPetReminder = useCallback(async () => {
    if (!window.studio?.testDesktopPetEffect) {
      notify("info", "预览模式：将在桌宠触发到点提醒摇铃动效");
      return;
    }
    try {
      await window.studio.testDesktopPetEffect("reminder");
      notify("success", "已在桌面灵宠触发到点提醒摇铃动效");
    } catch (err) {
      notify("error", `触发桌宠动效失败：${err instanceof Error ? err.message : String(err)}`);
    }
  }, [notify]);

  const handleStartPetFocusTimer = useCallback(
    async (minutes: number, label?: string) => {
      if (!window.studio?.startDesktopPetTimer) {
        notify("info", `预览模式：桌宠将开启 ${label || `${minutes} 分钟倒计时`}`);
        return;
      }
      try {
        const res = await window.studio.startDesktopPetTimer(minutes, label);
        if (res.ok) {
          notify(
            "success",
            res.active
              ? `桌面灵宠已开启「${res.label || `${minutes} 分钟专注`}」，到点自动摇铃提醒`
              : "已取消桌面灵宠倒计时",
          );
        }
      } catch (err) {
        notify("error", `桌宠倒计时失败：${err instanceof Error ? err.message : String(err)}`);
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

  const windowWallpaperActive = Boolean(
    wallpaperDataUrl && snapshot.agentConfig.customAppearance?.wallpaperScope === "window",
  );

  useEffect(() => {
    if (windowWallpaperActive) {
      document.documentElement.setAttribute("data-wallpaper", "window");
    } else {
      document.documentElement.removeAttribute("data-wallpaper");
    }
    return () => {
      document.documentElement.removeAttribute("data-wallpaper");
    };
  }, [windowWallpaperActive]);

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-canvas text-primary relative">
      {/* Optional Full-Window Custom Wallpaper Backdrop */}
      {windowWallpaperActive && wallpaperDataUrl && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 z-0 bg-cover bg-center bg-no-repeat scale-105"
            style={{
              backgroundImage: `url(${wallpaperDataUrl})`,
              filter: `blur(${snapshot.agentConfig.customAppearance?.wallpaperBlur ?? 4}px)`,
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 z-0"
            style={{
              backgroundColor: "var(--bg-canvas)",
              opacity: snapshot.agentConfig.customAppearance?.wallpaperOverlayOpacity ?? 0.62,
            }}
          />
        </>
      )}

      {/* Browser Preview Banner when running outside Electron */}
      {!hasStudioApi && (
        <div className="relative z-10 h-8 px-4 bg-[var(--amber-soft)] border-b border-hairline flex items-center justify-center gap-2 text-[12px] text-amber-tone shrink-0">
          <Info className="w-3.5 h-3.5 shrink-0" />
          <span>
            Browser Preview 模式 — 未检测到 Electron IPC（window.studio），当前仅展示界面与静态交互
          </span>
        </div>
      )}

      {/* Codex-Style Full-Screen Settings Center (kept separate while preserving ChatWorkbench state underneath) */}
      {settingsState.open && (
        <div className="relative flex-1 flex min-h-0 overflow-hidden">
          <Suspense
            fallback={
              <div className="flex-1 flex items-center justify-center text-muted gap-2 text-[13px] bg-canvas">
                <Loader2 className="w-4 h-4 animate-spin text-accent" />
                <span>加载设置中心…</span>
              </div>
            }
          >
            <SettingsCenter
              initialSection={settingsState.section}
              sectionSeq={settingsState.seq}
              isModalOpenOnTop={commandPaletteOpen || authModalOpen || subagentDrawer.open}
              agentConfig={snapshot.agentConfig}
              hubConfig={snapshot.hubConfig}
              hubStatus={snapshot.hubStatus}
              skin={skin}
              wallpaperDataUrl={wallpaperDataUrl}
              onBack={() => setSettingsState((prev) => ({ ...prev, open: false }))}
              onSelectSkin={handleSelectSkin}
              onUpdateAgentConfig={handleUpdateAgentConfig}
              onOpenAuthModal={() => setAuthModalOpen(true)}
              onJumpToHarness={(subTab) => {
                setSettingsState((prev) => ({ ...prev, open: false }));
                if (subTab) {
                  setHarnessTarget((prev) => ({ subTab, seq: prev.seq + 1 }));
                }
                setActiveTab("harness");
              }}
              onRefreshWallpaper={(file) => void loadWallpaperUrl(file)}
              onNotify={notify}
            />
          </Suspense>
        </div>
      )}

      {/* Main Split Frame */}
      <div
        className={`relative z-10 flex-1 flex min-h-0 overflow-hidden ${
          settingsState.open ? "hidden" : ""
        }`}
      >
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
          harnessUsage={snapshot.harnessUsage}
          onRefreshUsage={handleRefreshUsage}
          unreadTotal={unreadTotal}
          pendingMemoCount={(snapshot.memos || []).filter((m) => !m.done).length}
          stickerCount={snapshot.stickers.length}
          errorLogCount={errorLogCount}
          memoryDirty={memoryDirty}
          togglingAgent={togglingAgent}
          skin={skin}
          onSelectSkin={handleSelectSkin}
          onToggleDesktopPet={handleToggleDesktopPet}
          onToggleAgentRunning={handleToggleAgentRunning}
          onOpenAuthModal={() => setAuthModalOpen(true)}
          onOpenSubagentDrawer={() => handleOpenSubagentDrawer()}
          onOpenCommandPalette={() => setCommandPaletteOpen(true)}
          onOpenSettings={openSettingsSection}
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
                  isVisible={activeTab === "chat" && !settingsState.open}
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
                  wallpaperDataUrl={wallpaperDataUrl}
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

              <Suspense
                fallback={
                  <div className="flex-1 flex items-center justify-center text-muted gap-2 text-[13px]">
                    <Loader2 className="w-4 h-4 animate-spin text-accent" />
                    <span>加载面板…</span>
                  </div>
                }
              >
                {activeTab === "assistant" && (
                  <AssistantPanel
                    agentConfig={snapshot.agentConfig}
                    agentState={snapshot.agentState}
                    providers={snapshot.providers}
                    messages={snapshot.assistantMessages || []}
                    sessions={snapshot.assistantSessions || []}
                    lookAroundSuggestions={snapshot.lookAroundSuggestions || []}
                    memos={snapshot.memos || []}
                    scheduledTasks={snapshot.scheduledTasks || []}
                    petFocusTimer={snapshot.petFocusTimer}
                    petBoardState={snapshot.petBoardState}
                    onUpdateAgentConfig={handleUpdateAgentConfig}
                    onOpenSubagentDrawer={handleOpenSubagentDrawer}
                    onOpenPetPersona={handleOpenPetPersona}
                    onOpenPetBoard={async (opts?: {
                      tab?: PetBoardTab;
                      pinned?: boolean;
                      toggle?: boolean;
                    }) => {
                      await window.studio?.openPetBoard?.(opts);
                    }}
                    onStartPetTimer={async (mins, lbl) => {
                      await handleStartPetFocusTimer(mins, lbl);
                    }}
                    onNotify={notify}
                  />
                )}

                {activeTab === "harness" && (
                  <HarnessPanel
                    initialSubTab={harnessTarget.subTab}
                    subTabSeq={harnessTarget.seq}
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
                    petMemoryText={snapshot.petMemoryText || ""}
                    agentConfig={snapshot.agentConfig}
                    chats={chats}
                    initialPersonThreadId={pendingMemoryThreadId}
                    onClearInitialPersonThread={() => setPendingMemoryThreadId(null)}
                    initialDocTab={pendingMemoryDoc}
                    onClearInitialDocTab={() => setPendingMemoryDoc(null)}
                    onOpenPetSettings={() => openSettingsSection("pet")}
                    onJumpToThread={(tid) => {
                      if (tid === ASSISTANT_THREAD_ID) {
                        setActiveTab("assistant");
                        setExternalSelect(null);
                        return;
                      }
                      navigateSeqRef.current += 1;
                      setActiveTab("chat");
                      setExternalSelect({ threadId: tid, seq: navigateSeqRef.current });
                    }}
                    onDirtyChange={setMemoryDirty}
                    onSaveMemory={handleSaveMemory}
                    onSavePetMemory={handleSavePetMemory}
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
                    onOpenSettings={openSettingsSection}
                    onJumpToThread={(tid) => {
                      if (tid === ASSISTANT_THREAD_ID) {
                        setActiveTab("assistant");
                        setExternalSelect(null);
                        return;
                      }
                      navigateSeqRef.current += 1;
                      setActiveTab("chat");
                      setExternalSelect({ threadId: tid, seq: navigateSeqRef.current });
                    }}
                    onOpenPersonMemory={handleOpenPersonMemory}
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
                    onJumpToThread={(tid) => {
                      if (tid === ASSISTANT_THREAD_ID) {
                        setActiveTab("assistant");
                        setExternalSelect(null);
                        return;
                      }
                      navigateSeqRef.current += 1;
                      setActiveTab("chat");
                      setExternalSelect({ threadId: tid, seq: navigateSeqRef.current });
                    }}
                    onOpenPersonMemory={handleOpenPersonMemory}
                  />
                )}
              </Suspense>
            </>
          )}
        </main>
      </div>

      {/* Global ⌘K Quick Switcher & Command Palette */}
      <CommandPalette
        open={commandPaletteOpen}
        chats={chats}
        agentConfig={snapshot.agentConfig}
        agentRunning={snapshot.agentState.running}
        skin={skin}
        onClose={() => setCommandPaletteOpen(false)}
        onSelectTab={(tab) => {
          setAuthModalOpen(false);
          setSubagentDrawer({ open: false, threadId: null });
          setSettingsState((prev) => (prev.open ? { ...prev, open: false } : prev));
          setActiveTab(tab);
          setExternalSelect(null);
        }}
        onJumpToThread={(tid) => {
          setAuthModalOpen(false);
          setSubagentDrawer({ open: false, threadId: null });
          setSettingsState((prev) => (prev.open ? { ...prev, open: false } : prev));
          navigateSeqRef.current += 1;
          setActiveTab("chat");
          setExternalSelect({ threadId: tid, seq: navigateSeqRef.current });
        }}
        onOpenPersonMemory={(tid) => {
          setAuthModalOpen(false);
          setSubagentDrawer({ open: false, threadId: null });
          setSettingsState((prev) => (prev.open ? { ...prev, open: false } : prev));
          handleOpenPersonMemory(tid);
        }}
        onOpenAuthModal={() => {
          setSubagentDrawer({ open: false, threadId: null });
          setAuthModalOpen(true);
        }}
        onOpenSubagentDrawer={() => {
          setAuthModalOpen(false);
          handleOpenSubagentDrawer();
        }}
        onOpenSettings={openSettingsSection}
        onToggleAgentRunning={handleToggleAgentRunning}
        onToggleDesktopPet={handleToggleDesktopPet}
        onPreviewPetReminder={() => void handlePreviewPetReminder()}
        onStartPetFocusTimer={(mins, lbl) => void handleStartPetFocusTimer(mins, lbl)}
        onOpenPetBoard={(opts) => void window.studio?.openPetBoard?.(opts)}
        onSelectSkin={handleSelectSkin}
      />

      {/* WeChat QR Login & Hub Switcher Modal */}
      {authModalOpen && (
        <Suspense fallback={null}>
          <WeChatAuthModal
            open={authModalOpen}
            onClose={() => setAuthModalOpen(false)}
            hubConfig={snapshot.hubConfig}
            hubStatus={snapshot.hubStatus}
            accounts={snapshot.accounts}
            onAfterChange={handleAfterAuthChange}
            onNotify={notify}
          />
        </Suspense>
      )}

      {/* Codex-style Clickable Background Tasks Monitor Drawer */}
      {subagentDrawer.open && (
        <Suspense fallback={null}>
          <SubagentDrawer
            open={subagentDrawer.open}
            initialThreadId={subagentDrawer.threadId}
            activeSubagents={snapshot.agentState.activeSubagents || []}
            recentSubagents={snapshot.agentState.recentSubagents || []}
            onClose={() => setSubagentDrawer({ open: false, threadId: null })}
            onJumpToThread={(tid) => {
              navigateSeqRef.current += 1;
              setSettingsState((prev) => (prev.open ? { ...prev, open: false } : prev));
              setActiveTab("chat");
              setExternalSelect({ threadId: tid, seq: navigateSeqRef.current });
            }}
            onAbortSubagent={handleAbortSubagent}
          />
        </Suspense>
      )}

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
