import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bell,
  Cat,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  FolderLock,
  Heart,
  Image as ImageIcon,
  Loader2,
  Lock,
  MessageCircle,
  Monitor,
  Palette,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
  Terminal,
  Timer,
  Volume2,
  X,
} from "lucide-react";
import type {
  AgentConfig,
  DesktopPetCharacterId,
  DesktopPetConfig,
  DesktopPetSize,
  HumanRealismConfig,
  MacPermissionsStatus,
  ScheduledTask,
  ScheduledTasksConfig,
  SubagentLimitsConfig,
  ThreadRole,
  UiSkinId,
  WeChatChat,
  WeChatMoment,
} from "@shared/types";
import { UI_SKINS, resolveUiSkin } from "../themes";
import { RBAC_META, RBAC_OPTIONS, type RbacRoleState } from "./ChatWorkbench";
import { NumericInput } from "./NumericInput";
import { ScheduledTasksSection } from "./ScheduledTasksSection";

const DEFAULT_DESKTOP_PET: DesktopPetConfig = {
  enabled: true,
  character: "cyber-cat",
  size: "md",
  opacity: 1,
  locked: false,
  notifyIncoming: true,
  notifyReminders: true,
  showTaskStatus: true,
};

function pickAutomationFields(cfg: AgentConfig): Partial<AgentConfig> {
  return {
    autoReplyEnabled: cfg.autoReplyEnabled,
    dryRun: cfg.dryRun,
    sandboxMode: cfg.sandboxMode,
    networkAccess: cfg.networkAccess,
    allowAllDirect: cfg.allowAllDirect,
    allowDirectThreads: cfg.allowDirectThreads,
    allowGroupThreads: cfg.allowGroupThreads,
    threadRoles: cfg.threadRoles,
    manualSendPauseMinutes: cfg.manualSendPauseMinutes,
    subagentEnabled: cfg.subagentEnabled,
    subagentLimits: cfg.subagentLimits,
    slowAckDelayMs: cfg.slowAckDelayMs,
    groupRequireMention: cfg.groupRequireMention,
    directTriggerPrefix: cfg.directTriggerPrefix,
    selfTriggerThreads: cfg.selfTriggerThreads,
    selfTriggerPrefix: cfg.selfTriggerPrefix,
    resetCommand: cfg.resetCommand,
    debounceMs: cfg.debounceMs,
    maxDebounceWaitMs: cfg.maxDebounceWaitMs,
    maxBubbles: cfg.maxBubbles,
    bubbleDelayMs: cfg.bubbleDelayMs,
    replyDelayMs: cfg.replyDelayMs,
    maxMessageAgeSeconds: cfg.maxMessageAgeSeconds,
    maxRepliesPerMinute: cfg.maxRepliesPerMinute,
    maxReplyChars: cfg.maxReplyChars,
    turnTimeoutMs: cfg.turnTimeoutMs,
    keepSessionMemory: cfg.keepSessionMemory,
    markChatRead: cfg.markChatRead,
    proactive: cfg.proactive,
    moments: cfg.moments,
    stickers: cfg.stickers,
    imageGen: cfg.imageGen,
    humanRealism: cfg.humanRealism,
    scheduledTasks: cfg.scheduledTasks,
  };
}

interface AutomationPanelProps {
  agentConfig: AgentConfig;
  chats: WeChatChat[];
  scheduledTasks?: ScheduledTask[];
  onUpdateAgentConfig: (patch: Partial<AgentConfig>) => Promise<boolean | void>;
  onOpenSettings?: (section?: string) => void;
  onJumpToThread?: (threadId: string) => void;
  onOpenPersonMemory?: (threadId: string) => void;
  onNotify: (level: "info" | "success" | "warn" | "error", text: string) => void;
}

type AutoSubTab = "reply" | "schedule" | "proactive" | "moments" | "desktop";

const DEFAULT_HUMAN_REALISM: HumanRealismConfig = {
  typingDelayEnabled: true,
  charsPerSecond: 4.5,
  sleepWindowEnabled: true,
  sleepHoursBeijing: [1.5, 8.5],
  sleepMode: "groggy",
  dynamicStateEnabled: true,
  antiTuringTestGuard: true,
  humanizerZhEnabled: true,
};

const DEFAULT_SUBAGENT_LIMITS: SubagentLimitsConfig = {
  ownerMaxPerThread: 6,
  friendMaxPerThread: 2,
  friendMaxTotal: 3,
  globalMaxTotal: 12,
  friendTimeoutMinutes: 10,
  friendDailyLimit: 10,
};

const IMAGE_MODEL_PRESETS = [
  "gpt-image-2.6-sunburst",
  "gpt-image-2.6-flare",
  "gpt-image-2.5-sunburst",
  "gpt-image-2",
];

function formatHourValue(h: number): string {
  const clamped = Math.max(0, Math.min(24, Number.isFinite(h) ? h : 0));
  const whole = Math.floor(clamped);
  const mins = Math.round((clamped - whole) * 60);
  return `${String(whole).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

function formatMomentTime(ts?: number | null): string {
  if (!ts) return "";
  const ms = ts < 1e12 ? ts * 1000 : ts;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return "";
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${m}/${day} ${hh}:${mm}`;
}

interface SwitchRowProps {
  title: string;
  desc?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

const SwitchRow: React.FC<SwitchRowProps> = ({ title, desc, checked, onChange }) => (
  <div className="flex items-center justify-between gap-4 py-3">
    <div className="min-w-0">
      <div className="text-[13.5px] font-medium text-primary">{title}</div>
      {desc && <div className="text-[12.5px] text-muted mt-0.5">{desc}</div>}
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`w-10 h-[22px] rounded-full p-[3px] transition-colors shrink-0 ${
        checked ? "bg-emerald-500" : "bg-surface-3"
      }`}
    >
      <span
        className={`block w-4 h-4 rounded-full bg-white shadow transform transition-transform ${
          checked ? "translate-x-[18px]" : "translate-x-0"
        }`}
      />
    </button>
  </div>
);

interface ThreadListEditorProps {
  label: string;
  placeholder: string;
  values: string[];
  chats: WeChatChat[];
  threadAliases?: Record<string, string>;
  filterKind?: "direct" | "group" | "all";
  onChange: (next: string[]) => void;
}

const ThreadListEditor: React.FC<ThreadListEditorProps> = ({
  label,
  placeholder,
  values,
  chats,
  threadAliases,
  filterKind = "all",
  onChange,
}) => {
  const [manualInput, setManualInput] = useState("");
  const chatNameMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of chats) {
      const labelStr = threadAliases?.[c.id]?.trim() || c.displayName || c.id;
      m.set(c.id, labelStr);
    }
    return m;
  }, [chats, threadAliases]);

  const selectableChats = useMemo(
    () =>
      chats.filter((c) => {
        if (values.includes(c.id)) return false;
        if (filterKind === "direct") return c.kind !== "group";
        if (filterKind === "group") return c.kind === "group";
        return true;
      }),
    [chats, values, filterKind],
  );

  const addValue = (id: string) => {
    const clean = id.trim();
    if (!clean || values.includes(clean)) return;
    onChange([...values, clean]);
  };

  const removeValue = (id: string) => {
    onChange(values.filter((v) => v !== id));
  };

  return (
    <div className="space-y-2.5">
      <div className="text-[13px] font-medium text-secondary">{label}</div>

      <div className="flex flex-wrap gap-1.5 min-h-[28px]">
        {values.length === 0 ? (
          <span className="text-[12.5px] text-faint py-0.5">暂未添加联系人</span>
        ) : (
          values.map((id) => {
            const name = threadAliases?.[id]?.trim() || chatNameMap.get(id);
            return (
              <span
                key={id}
                title={name && name !== id ? `${name} (${id})` : id}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface-2 text-[12.5px] text-primary"
              >
                <span>{name || id}</span>
                <button
                  type="button"
                  onClick={() => removeValue(id)}
                  className="text-faint hover:text-rose-tone"
                  aria-label="移除"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            );
          })
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {selectableChats.length > 0 && (
          <select
            value=""
            onChange={(e) => {
              if (e.target.value) addValue(e.target.value);
            }}
            className="studio-input h-9 px-2.5 text-[12.5px] max-w-[220px]"
          >
            <option value="">从已有会话选择…</option>
            {selectableChats.map((c) => {
              const display =
                threadAliases?.[c.id]?.trim() || c.displayName || c.id;
              return (
                <option key={c.id} value={c.id}>
                  {display === c.id ? c.id : `${display} (${c.id})`}
                </option>
              );
            })}
          </select>
        )}

        <div className="flex items-center gap-1.5 flex-1 min-w-[200px]">
          <input
            type="text"
            value={manualInput}
            onChange={(e) => setManualInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addValue(manualInput);
                setManualInput("");
              }
            }}
            placeholder={placeholder}
            className="studio-input flex-1 h-9 px-3 text-[12.5px] font-mono"
          />
          <button
            type="button"
            onClick={() => {
              addValue(manualInput);
              setManualInput("");
            }}
            className="studio-btn studio-btn-secondary h-9 px-3 text-[12.5px]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>添加</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export const AutomationPanel: React.FC<AutomationPanelProps> = ({
  agentConfig,
  chats,
  scheduledTasks = [],
  onUpdateAgentConfig,
  onOpenSettings,
  onJumpToThread,
  onOpenPersonMemory,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<AutoSubTab>("schedule");
  const [draft, setDraft] = useState<AgentConfig>(agentConfig);
  const [saving, setSaving] = useState(false);
  const [showImgKey, setShowImgKey] = useState(false);
  const [togglingOpenAtLogin, setTogglingOpenAtLogin] = useState(false);
  const [macPerms, setMacPerms] = useState<MacPermissionsStatus | null>(null);
  const [checkingPerms, setCheckingPerms] = useState(false);

  // Progressive disclosure states
  const [advancedTimingOpen, setAdvancedTimingOpen] = useState(false);
  const [momentsRulesOpen, setMomentsRulesOpen] = useState(false);
  const [customImageApiOpen, setCustomImageApiOpen] = useState(() =>
    Boolean(agentConfig.imageGen?.baseUrl || agentConfig.imageGen?.apiKey),
  );

  // Proactive quick-trigger states
  const [proactiveTarget, setProactiveTarget] = useState("");
  const [proactiveBusy, setProactiveBusy] = useState<"dry" | "live" | null>(null);
  const [proactiveResult, setProactiveResult] = useState<string | null>(null);

  // Moments states
  const [checkingMoments, setCheckingMoments] = useState<"dry" | "live" | null>(null);
  const [momentsSummary, setMomentsSummary] = useState<string | null>(null);
  const [moments, setMoments] = useState<WeChatMoment[]>([]);
  const [loadingMoments, setLoadingMoments] = useState(false);
  const [likingPostId, setLikingPostId] = useState<string | null>(null);
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [commentReplyTargets, setCommentReplyTargets] = useState<
    Record<string, { commentId: string; authorLabel: string } | null>
  >({});
  const [commentingPostId, setCommentingPostId] = useState<string | null>(null);
  const [momentPhotos, setMomentPhotos] = useState<
    Record<string, { loading?: boolean; dataUrl?: string; error?: string }>
  >({});
  const [lightboxPhoto, setLightboxPhoto] = useState<{
    postId: string;
    index: number;
    total: number;
    authorLabel: string;
  } | null>(null);

  const momentsGenRef = useRef(0);
  const momentPhotosRef = useRef(momentPhotos);
  momentPhotosRef.current = momentPhotos;

  // RBAC Whitelist quick-add state
  const [rbacManualId, setRbacManualId] = useState("");
  const [rbacSelectedChatId, setRbacSelectedChatId] = useState("");
  const [rbacNewRole, setRbacNewRole] = useState<ThreadRole>("friend");

  const chatMap = useMemo(() => {
    const map = new Map<string, WeChatChat>();
    for (const c of chats) map.set(c.id, c);
    return map;
  }, [chats]);

  const resolveChatLabel = useCallback(
    (id: string, fallbackName?: string | null): string =>
      agentConfig.threadAliases?.[id]?.trim() ||
      fallbackName?.trim() ||
      id,
    [agentConfig.threadAliases],
  );

  const setDraftThreadRole = useCallback(
    (threadId: string, nextRole: RbacRoleState) => {
      const cleanId = threadId.trim();
      if (!cleanId) return;
      setDraft((prev) => {
        const chat = chatMap.get(cleanId);
        const isGroup = chat?.kind === "group" || cleanId.endsWith("@chatroom");
        const nextRoles: Record<string, ThreadRole> = {
          ...(prev.threadRoles || {}),
        };

        if (nextRole === "ignore") {
          delete nextRoles[cleanId];
          return {
            ...prev,
            allowDirectThreads: prev.allowDirectThreads.filter((id) => id !== cleanId),
            allowGroupThreads: prev.allowGroupThreads.filter((id) => id !== cleanId),
            threadRoles: nextRoles,
          };
        }

        nextRoles[cleanId] = nextRole;
        const nextDirect = isGroup
          ? prev.allowDirectThreads.filter((id) => id !== cleanId)
          : prev.allowDirectThreads.includes(cleanId)
            ? prev.allowDirectThreads
            : [...prev.allowDirectThreads, cleanId];
        const nextGroup = isGroup
          ? prev.allowGroupThreads.includes(cleanId)
            ? prev.allowGroupThreads
            : [...prev.allowGroupThreads, cleanId]
          : prev.allowGroupThreads.filter((id) => id !== cleanId);

        return {
          ...prev,
          allowDirectThreads: nextDirect,
          allowGroupThreads: nextGroup,
          threadRoles: nextRoles,
        };
      });
    },
    [chatMap],
  );

  const rbacEntries = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ id: string; isGroup: boolean; role: ThreadRole; name: string }> = [];
    const rolesMap = draft.threadRoles || {};

    const pushId = (id: string, defaultGroup: boolean) => {
      if (seen.has(id)) return;
      seen.add(id);
      const chat = chatMap.get(id);
      const isGroup = chat ? chat.kind === "group" : defaultGroup || id.endsWith("@chatroom");
      const role: ThreadRole = rolesMap[id] || (isGroup ? "guest" : "friend");
      list.push({
        id,
        isGroup,
        role,
        name: resolveChatLabel(id, chat?.displayName),
      });
    };

    for (const id of draft.allowDirectThreads) pushId(id, false);
    for (const id of draft.allowGroupThreads) pushId(id, true);
    for (const id of Object.keys(rolesMap)) pushId(id, id.endsWith("@chatroom"));

    const order: Record<ThreadRole, number> = { owner: 0, friend: 1, guest: 2 };
    list.sort((a, b) => order[a.role] - order[b.role]);
    return list;
  }, [draft.allowDirectThreads, draft.allowGroupThreads, draft.threadRoles, chatMap, resolveChatLabel]);

  const unconfiguredChats = useMemo(() => {
    const configured = new Set(rbacEntries.map((e) => e.id));
    return chats.filter((c) => !configured.has(c.id));
  }, [chats, rbacEntries]);

  const isDirty = useMemo(
    () =>
      JSON.stringify(pickAutomationFields(draft)) !==
      JSON.stringify(pickAutomationFields(agentConfig)),
    [draft, agentConfig],
  );

  const lastServerAutomationJsonRef = useRef<string>(
    JSON.stringify(pickAutomationFields(agentConfig)),
  );

  useEffect(() => {
    const incomingAutomationJson = JSON.stringify(pickAutomationFields(agentConfig));
    const prevServerJson = lastServerAutomationJsonRef.current;
    const automationUnchanged = incomingAutomationJson === prevServerJson;
    lastServerAutomationJsonRef.current = incomingAutomationJson;

    setDraft((cur) => {
      const wasLocallyEdited =
        JSON.stringify(pickAutomationFields(cur)) !== prevServerJson;
      if (automationUnchanged || wasLocallyEdited) {
        return {
          ...cur,
          openAtLogin: agentConfig.openAtLogin,
          desktopNotifications: agentConfig.desktopNotifications,
          notificationSound: agentConfig.notificationSound,
          ownerFullAccess: agentConfig.ownerFullAccess,
          uiSkin: agentConfig.uiSkin,
          desktopPet: agentConfig.desktopPet,
          pausedThreads: agentConfig.pausedThreads,
          hiddenThreads: agentConfig.hiddenThreads,
          threadAliases: agentConfig.threadAliases,
          accountAliases: agentConfig.accountAliases,
        };
      }
      return agentConfig;
    });
  }, [agentConfig]);

  const activePet: DesktopPetConfig = useMemo(
    () => ({ ...DEFAULT_DESKTOP_PET, ...(draft.desktopPet || agentConfig.desktopPet || {}) }),
    [draft.desktopPet, agentConfig.desktopPet],
  );

  const handleUpdateDesktopPet = async (patch: Partial<DesktopPetConfig>) => {
    const nextPet: DesktopPetConfig = {
      ...activePet,
      ...patch,
    };
    setDraft((prev) => ({ ...prev, desktopPet: nextPet }));
    await onUpdateAgentConfig({ desktopPet: nextPet });
  };

  const handleSelectSkinInPanel = async (nextSkin: UiSkinId) => {
    setDraft((prev) => ({ ...prev, uiSkin: nextSkin }));
    await onUpdateAgentConfig({ uiSkin: nextSkin });
  };

  const handlePreviewPetEffect = async (
    effect: "reminder" | "message" | "happy" | "working",
  ) => {
    if (!activePet.enabled) {
      await handleUpdateDesktopPet({ enabled: true });
    }
    if (!window.studio?.testDesktopPetEffect) {
      onNotify("info", "预览模式：桌面灵宠将触发对应动效与提醒气泡");
      return;
    }
    try {
      await window.studio.testDesktopPetEffect(effect);
      onNotify(
        "success",
        effect === "reminder"
          ? "已在桌宠触发到点提醒摇铃动效"
          : "已在桌宠触发新消息气泡动效",
      );
    } catch (err) {
      onNotify(
        "error",
        `触发桌宠动效失败：${err instanceof Error ? err.message : String(err)}`,
      );
    }
  };

  const handleResetPetPosition = async () => {
    if (!window.studio?.resetDesktopPetPosition) {
      onNotify("info", "预览模式：已将桌面灵宠重置回屏幕右下角");
      return;
    }
    try {
      await window.studio.resetDesktopPetPosition();
      onNotify("success", "已将桌面灵宠归位到当前屏幕右下角");
    } catch (err) {
      onNotify(
        "error",
        `归位失败：${err instanceof Error ? err.message : String(err)}`,
      );
    }
  };

  const handleToggleDesktopSwitch = async (
    field: "desktopNotifications" | "notificationSound" | "ownerFullAccess",
    next: boolean,
  ) => {
    setDraft((prev) => ({ ...prev, [field]: next }));
    await onUpdateAgentConfig({ [field]: next });
  };

  const refreshMacPermissions = useCallback(async () => {
    if (!window.studio?.checkMacPermissions) return;
    setCheckingPerms(true);
    try {
      const status = await window.studio.checkMacPermissions();
      setMacPerms(status);
    } catch {
      // ignore
    } finally {
      setCheckingPerms(false);
    }
  }, []);

  useEffect(() => {
    if (subTab !== "desktop") return;
    void refreshMacPermissions();
    const onFocus = () => void refreshMacPermissions();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [subTab, refreshMacPermissions]);

  const handleRequestMacPermission = async (
    kind: "screen" | "accessibility" | "fullDisk" | "automation",
  ) => {
    if (!window.studio?.requestMacPermission) {
      onNotify("info", "预览模式：将打开 macOS 系统设置对应权限页");
      return;
    }
    try {
      const next = await window.studio.requestMacPermission(kind);
      setMacPerms(next);
      const label =
        kind === "screen"
          ? "屏幕录制"
          : kind === "accessibility"
            ? "辅助功能"
            : kind === "fullDisk"
              ? "完全磁盘访问权限"
              : "自动化";
      onNotify(
        "info",
        `已打开 macOS「${label}」设置页，请在列表中勾选 WeChat Agent Studio`,
      );
    } catch (err) {
      onNotify(
        "error",
        `打开系统设置失败：${err instanceof Error ? err.message : String(err)}`,
      );
    }
  };

  const handleTestNotification = async () => {
    if (!window.studio?.testNotification) {
      onNotify("info", "预览模式：将在桌面右上角弹出提示卡片并播放提示音");
      return;
    }
    try {
      await window.studio.testNotification();
      onNotify("success", "已发送测试通知，请留意屏幕右上角弹窗与提示音");
    } catch (err) {
      onNotify(
        "error",
        `测试通知失败：${err instanceof Error ? err.message : String(err)}`,
      );
    }
  };

  const handleToggleOpenAtLogin = async (next: boolean) => {
    if (togglingOpenAtLogin) return;
    setDraft((prev) => ({ ...prev, openAtLogin: next }));
    if (!window.studio) {
      onNotify("info", `预览模式：登录自动启动已${next ? "开启" : "关闭"}`);
      return;
    }
    setTogglingOpenAtLogin(true);
    try {
      const res = await window.studio.setOpenAtLogin(next);
      if (res.ok) {
        setDraft((prev) => ({ ...prev, openAtLogin: res.openAtLogin }));
        onNotify(
          "success",
          res.openAtLogin
            ? "已开启登录 macOS 时自动启动"
            : "已关闭登录 macOS 时自动启动",
        );
      } else {
        setDraft((prev) => ({
          ...prev,
          openAtLogin: Boolean(agentConfig.openAtLogin),
        }));
        onNotify("error", "设置登录自动启动失败");
      }
    } catch (err) {
      setDraft((prev) => ({
        ...prev,
        openAtLogin: Boolean(agentConfig.openAtLogin),
      }));
      onNotify(
        "error",
        `设置登录自动启动失败：${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      setTogglingOpenAtLogin(false);
    }
  };

  useEffect(() => {
    if (!proactiveTarget) {
      const candidate =
        draft.proactive.threads[0] ||
        draft.allowDirectThreads[0] ||
        chats.find((c) => c.kind !== "group")?.id ||
        "";
      if (candidate) setProactiveTarget(candidate);
    }
  }, [proactiveTarget, draft.proactive.threads, draft.allowDirectThreads, chats]);

  const handleSave = useCallback(async () => {
    if (saving || !isDirty) return;
    setSaving(true);
    try {
      const automationPatch = pickAutomationFields(draft);
      const ok = await onUpdateAgentConfig(automationPatch);
      if (ok !== false) {
        onNotify("success", "自动化与朋友圈配置已保存");
      }
    } finally {
      setSaving(false);
    }
  }, [draft, isDirty, onNotify, onUpdateAgentConfig, saving]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void handleSave();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleSave]);

  const handleTriggerProactive = async (dryRun: boolean) => {
    const target = proactiveTarget.trim();
    if (!target) {
      onNotify("warn", "请先选择一个主动聊天目标会话");
      return;
    }
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法触发主动聊天");
      return;
    }
    setProactiveBusy(dryRun ? "dry" : "live");
    setProactiveResult(null);
    try {
      const res = await window.studio.triggerProactiveNow(target, dryRun);
      if (!res.ok) {
        onNotify("error", res.error || "主动聊天触发失败");
      } else {
        setProactiveResult(
          res.preview || (dryRun ? "演练完成（本次暂不打扰）" : "已成功发出主动消息"),
        );
        onNotify("success", dryRun ? "主动聊天演练完成" : "已立即发送主动消息");
      }
    } catch (err) {
      onNotify("error", `触发失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setProactiveBusy(null);
    }
  };

  const handleCheckMoments = async (dryRun: boolean) => {
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法巡检朋友圈");
      return;
    }
    setCheckingMoments(dryRun ? "dry" : "live");
    setMomentsSummary(null);
    try {
      const res = await window.studio.checkMomentsNow(dryRun);
      setMomentsSummary(res.summary);
      onNotify(
        res.ok ? "success" : "warn",
        dryRun ? "朋友圈巡检预览已完成" : "朋友圈自动互动已完成",
      );
    } catch (err) {
      onNotify("error", `巡检朋友圈失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setCheckingMoments(null);
    }
  };

  const loadMomentPhoto = useCallback(
    async (postId: string, idx: number, forceRetry = false) => {
      if (!window.studio) return;
      const key = `${postId}:${idx}`;
      const existing = momentPhotosRef.current[key];
      if (!forceRetry && (existing?.loading || existing?.dataUrl)) return;

      setMomentPhotos((prev) => ({
        ...prev,
        [key]: { loading: true },
      }));
      try {
        const res = await window.studio.getMomentMediaPreview(postId, idx);
        if (res.ok && res.dataUrl) {
          setMomentPhotos((prev) => ({
            ...prev,
            [key]: { dataUrl: res.dataUrl },
          }));
        } else {
          setMomentPhotos((prev) => ({
            ...prev,
            [key]: { error: res.error || "加载失败" },
          }));
        }
      } catch (err) {
        setMomentPhotos((prev) => ({
          ...prev,
          [key]: {
            error: err instanceof Error ? err.message : "加载失败",
          },
        }));
      }
    },
    [],
  );

  const loadMomentPhotosForPost = useCallback(
    async (post: WeChatMoment, limit?: number) => {
      if (!post.media || post.media.length === 0) return;
      const count = limit ? Math.min(limit, post.media.length) : post.media.length;
      const indices = Array.from({ length: count }, (_, i) => i);
      await Promise.all(indices.map((i) => loadMomentPhoto(post.id, i)));
    },
    [loadMomentPhoto],
  );

  useEffect(() => {
    if (!lightboxPhoto) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLightboxPhoto(null);
      } else if (e.key === "ArrowLeft" && lightboxPhoto.total > 1) {
        const nextIdx =
          (lightboxPhoto.index - 1 + lightboxPhoto.total) % lightboxPhoto.total;
        setLightboxPhoto((prev) => (prev ? { ...prev, index: nextIdx } : null));
        void loadMomentPhoto(lightboxPhoto.postId, nextIdx);
      } else if (e.key === "ArrowRight" && lightboxPhoto.total > 1) {
        const nextIdx = (lightboxPhoto.index + 1) % lightboxPhoto.total;
        setLightboxPhoto((prev) => (prev ? { ...prev, index: nextIdx } : null));
        void loadMomentPhoto(lightboxPhoto.postId, nextIdx);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightboxPhoto, loadMomentPhoto]);

  const handleLoadMoments = async () => {
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法拉取朋友圈动态");
      return;
    }
    setLoadingMoments(true);
    const gen = ++momentsGenRef.current;
    try {
      const list = await window.studio.listMoments(20);
      const safeList = Array.isArray(list) ? list : [];
      setMoments(safeList);

      const mediaPosts = safeList
        .filter((m) => m.media && m.media.length > 0)
        .slice(0, 5);
      void (async () => {
        for (const post of mediaPosts) {
          if (momentsGenRef.current !== gen) return;
          await loadMomentPhotosForPost(post, 3);
        }
      })();
    } catch (err) {
      onNotify("error", `加载朋友圈失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setLoadingMoments(false);
    }
  };

  const handleLikeMoment = async (postId: string) => {
    if (!window.studio) return;
    setLikingPostId(postId);
    try {
      const res = await window.studio.likeMoment(postId);
      if (res.ok) {
        setMoments((prev) =>
          prev.map((m) => (m.id === postId ? { ...m, likedByMe: true } : m)),
        );
        onNotify("success", "已点赞该条朋友圈");
      }
    } catch (err) {
      onNotify("error", `点赞失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setLikingPostId(null);
    }
  };

  const handleCommentMoment = async (postId: string) => {
    const text = (commentDrafts[postId] || "").trim();
    if (!text || !window.studio) return;
    const replyTarget = commentReplyTargets[postId] || null;
    setCommentingPostId(postId);
    try {
      const res = await window.studio.commentMoment(
        postId,
        text,
        replyTarget?.commentId,
      );
      if (res.ok) {
        setCommentDrafts((prev) => ({ ...prev, [postId]: "" }));
        setCommentReplyTargets((prev) => ({ ...prev, [postId]: null }));
        setMoments((prev) =>
          prev.map((m) =>
            m.id === postId
              ? {
                  ...m,
                  comments: [
                    ...(m.comments || []),
                    {
                      author: "me",
                      authorName: "我",
                      text,
                      ...(replyTarget
                        ? {
                            replyTo: {
                              id: replyTarget.commentId,
                              name: replyTarget.authorLabel,
                            },
                          }
                        : {}),
                    },
                  ],
                }
              : m,
          ),
        );
        onNotify("success", replyTarget ? `已回复 ${replyTarget.authorLabel}` : "评论发送成功");
      }
    } catch (err) {
      onNotify("error", `评论失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setCommentingPostId(null);
    }
  };

  const directChatOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of chats) {
      if (c.kind !== "group") map.set(c.id, resolveChatLabel(c.id, c.displayName));
    }
    for (const id of [...draft.proactive.threads, ...draft.allowDirectThreads]) {
      if (!map.has(id)) map.set(id, resolveChatLabel(id));
    }
    return Array.from(map.entries());
  }, [chats, draft.proactive.threads, draft.allowDirectThreads, resolveChatLabel]);

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full bg-canvas">
      {/* Unified 52px Header */}
      <header className="page-header px-6 border-b border-hairline flex items-center justify-between gap-4 titlebar-drag">
        <div className="no-drag flex items-center gap-2.5 min-w-0">
          <h2 className="text-[15px] font-semibold text-primary truncate">
            自动化与日程
          </h2>
          {isDirty && (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[var(--amber-soft)] text-amber-tone text-[12px] font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
              <span>未保存</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0 no-drag">
          {onOpenSettings && (
            <button
              type="button"
              onClick={() => onOpenSettings("reply")}
              className="studio-btn studio-btn-ghost h-8 px-2.5 text-[12px] text-muted hover:text-primary"
              title="回复拟人、外观壁纸、桌面灵宠、生图与通知设置已统一收归设置中心 (⌘,)"
            >
              <span>回复 / 外观 / 桌宠设置</span>
              <kbd className="ml-1 px-1 py-0.2 rounded bg-surface-2 font-mono text-[10.5px]">⌘,</kbd>
            </button>
          )}
          {isDirty && (
            <button
              type="button"
              onClick={() => setDraft(agentConfig)}
              className="studio-btn studio-btn-ghost h-8 px-2.5 text-[12.5px]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>还原</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || !isDirty}
            className="studio-btn studio-btn-primary h-8 px-3.5 text-[12.5px]"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span>{isDirty ? "保存配置" : "已保存"}</span>
          </button>
        </div>
      </header>

      {/* Focused 3-Tab Automation Strip (general preferences live in Settings ⌘,) */}
      <div className="px-6 py-3 border-b border-hairline shrink-0">
        <div className="max-w-[820px] mx-auto">
          <div className="studio-segment">
            {(
              [
                { id: "schedule", label: "定时任务" },
                { id: "proactive", label: "主动聊天" },
                { id: "moments", label: "朋友圈" },
              ] as Array<{ id: AutoSubTab; label: string }>
            ).map((t) => {
              const activeScheduledCount =
                t.id === "schedule"
                  ? scheduledTasks.filter((s) => s.enabled && s.status === "active").length
                  : 0;
              return (
                <button
                  key={t.id}
                  type="button"
                  data-active={subTab === t.id}
                  onClick={() => setSubTab(t.id)}
                  className="studio-segment-item"
                >
                  <span>{t.label}</span>
                  {activeScheduledCount > 0 && (
                    <span className="ml-1.5 px-1.5 py-0.2 rounded-full bg-emerald-500/18 text-emerald-tone text-[10.5px] font-semibold">
                      {activeScheduledCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Focused Scrollable Settings Content */}
      <div className="flex-1 overflow-y-auto px-6 py-5">
        <div className="max-w-[820px] mx-auto space-y-5 pb-10">
          {/* TAB: Scheduled Tasks & Reminders */}
          {subTab === "schedule" && (
            <ScheduledTasksSection
              tasks={scheduledTasks}
              chats={chats}
              agentConfig={draft}
              onJumpToThread={onJumpToThread}
              onOpenPersonMemory={onOpenPersonMemory}
              onPatchScheduledConfig={(patch: Partial<ScheduledTasksConfig>) =>
                setDraft({
                  ...draft,
                  scheduledTasks: {
                    enabled: true,
                    allowFriendReminders: true,
                    reminderScope: "all_friends",
                    reminderThreads: [],
                    allowFriendRecurring: true,
                    recurringScope: "all_allowed",
                    recurringThreads: [],
                    maxFriendRecurringPerThread: 2,
                    proactiveCaptureOwner: true,
                    proactiveCaptureFriend: true,
                    maxFriendRemindersPerThread: 5,
                    missedGraceMinutes: 15,
                    ...(draft.scheduledTasks || {}),
                    ...patch,
                  },
                })
              }
              onNotify={onNotify}
            />
          )}

          {/* TAB 1: Reply & RBAC Permissions */}
          {subTab === "reply" && (
            <>
              {/* Core Switches Card */}
              <section className="studio-card px-5 py-2 divide-y divide-[var(--border-hairline)]">
                <SwitchRow
                  title="启用自动回复"
                  desc="白名单会话收到新消息时自动推理并分段回复"
                  checked={draft.autoReplyEnabled}
                  onChange={(v) => setDraft({ ...draft, autoReplyEnabled: v })}
                />
                <SwitchRow
                  title="演练模式"
                  desc="只推理并记录日志，不向微信发送真实消息"
                  checked={draft.dryRun}
                  onChange={(v) => setDraft({ ...draft, dryRun: v })}
                />
                <SwitchRow
                  title="允许联网搜索"
                  desc="需要查实时新闻或资料时允许访问网络"
                  checked={draft.networkAccess}
                  onChange={(v) => setDraft({ ...draft, networkAccess: v })}
                />
                <SwitchRow
                  title="会话记忆与自动已读"
                  desc="按人保存短期上下文，回复后自动消除未读红点"
                  checked={draft.keepSessionMemory && draft.markChatRead}
                  onChange={(v) =>
                    setDraft({ ...draft, keepSessionMemory: v, markChatRead: v })
                  }
                />
                <SwitchRow
                  title="群聊仅 @ 我时回复"
                  desc="白名单群聊中仅当有人 @ 你或引用你时介入"
                  checked={draft.groupRequireMention}
                  onChange={(v) => setDraft({ ...draft, groupRequireMention: v })}
                />
                <div className="py-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-medium text-primary">
                        后台 Subagent 异步执行重任务
                      </div>
                      <div className="text-[12.5px] text-muted mt-0.5">
                        Owner 无超时且独享高并发；好友按独立配额与安全超时隔离，防止挤占或刷额度
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={draft.subagentEnabled !== false}
                      onClick={() =>
                        setDraft({ ...draft, subagentEnabled: draft.subagentEnabled === false })
                      }
                      className={`w-10 h-[22px] rounded-full p-[3px] transition-colors shrink-0 ${
                        draft.subagentEnabled !== false ? "bg-emerald-500" : "bg-surface-3"
                      }`}
                    >
                      <span
                        className={`block w-4 h-4 rounded-full bg-white shadow transform transition-transform ${
                          draft.subagentEnabled !== false ? "translate-x-[18px]" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>

                  {draft.subagentEnabled !== false &&
                    (() => {
                      const lim: SubagentLimitsConfig = {
                        ...DEFAULT_SUBAGENT_LIMITS,
                        ...(draft.subagentLimits || {}),
                      };
                      const patchLim = (patch: Partial<SubagentLimitsConfig>) => {
                        const merged = { ...lim, ...patch };
                        const globalMaxTotal = Math.max(1, Math.min(32, merged.globalMaxTotal));
                        const friendMaxTotal = Math.max(
                          0,
                          Math.min(globalMaxTotal, merged.friendMaxTotal),
                        );
                        const friendMaxPerThread = Math.max(
                          0,
                          Math.min(friendMaxTotal, merged.friendMaxPerThread),
                        );
                        const ownerMaxPerThread = Math.max(
                          1,
                          Math.min(globalMaxTotal, merged.ownerMaxPerThread),
                        );
                        setDraft({
                          ...draft,
                          subagentLimits: {
                            ...merged,
                            globalMaxTotal,
                            friendMaxTotal,
                            friendMaxPerThread,
                            ownerMaxPerThread,
                          },
                        });
                      };
                      return (
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1 text-[12px] text-muted">
                          <label className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-surface-2/60">
                            <span>好友单会话并发</span>
                            <NumericInput
                              min={0}
                              max={lim.friendMaxTotal}
                              value={lim.friendMaxPerThread}
                              onChange={(friendMaxPerThread) => patchLim({ friendMaxPerThread })}
                              className="studio-input w-14 h-7 px-2 text-right font-mono text-[12px]"
                            />
                          </label>
                          <label className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-surface-2/60">
                            <span>好友全局上限</span>
                            <NumericInput
                              min={0}
                              max={lim.globalMaxTotal}
                              value={lim.friendMaxTotal}
                              onChange={(friendMaxTotal) => patchLim({ friendMaxTotal })}
                              className="studio-input w-14 h-7 px-2 text-right font-mono text-[12px]"
                            />
                          </label>
                          <label className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-surface-2/60">
                            <span>好友超时(分)</span>
                            <NumericInput
                              min={0}
                              max={180}
                              title="0 表示不限超时"
                              value={lim.friendTimeoutMinutes}
                              onChange={(friendTimeoutMinutes) =>
                                patchLim({ friendTimeoutMinutes })
                              }
                              className="studio-input w-14 h-7 px-2 text-right font-mono text-[12px]"
                            />
                          </label>
                          <label className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-surface-2/60">
                            <span>好友日限次</span>
                            <NumericInput
                              min={0}
                              max={200}
                              title="0 表示不限次数"
                              value={lim.friendDailyLimit}
                              onChange={(friendDailyLimit) => patchLim({ friendDailyLimit })}
                              className="studio-input w-14 h-7 px-2 text-right font-mono text-[12px]"
                            />
                          </label>
                          <label className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-surface-2/60">
                            <span>Owner 单会话</span>
                            <NumericInput
                              min={1}
                              max={lim.globalMaxTotal}
                              value={lim.ownerMaxPerThread}
                              onChange={(ownerMaxPerThread) => patchLim({ ownerMaxPerThread })}
                              className="studio-input w-14 h-7 px-2 text-right font-mono text-[12px]"
                            />
                          </label>
                          <label className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-surface-2/60">
                            <span>全局总上限</span>
                            <NumericInput
                              min={1}
                              max={32}
                              value={lim.globalMaxTotal}
                              onChange={(globalMaxTotal) => patchLim({ globalMaxTotal })}
                              className="studio-input w-14 h-7 px-2 text-right font-mono text-[12px]"
                            />
                          </label>
                        </div>
                      );
                    })()}
                </div>
              </section>

              {/* Human Realism & Anti-Turing-Test Card */}
              {(() => {
                const hr: HumanRealismConfig = {
                  ...DEFAULT_HUMAN_REALISM,
                  ...(draft.humanRealism || {}),
                };
                const patchHr = (patch: Partial<HumanRealismConfig>) =>
                  setDraft({
                    ...draft,
                    humanRealism: { ...hr, ...patch },
                  });
                return (
                  <section className="studio-card overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-hairline flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-accent shrink-0" />
                        <span className="text-[13.5px] font-medium text-primary">
                          拟人节奏与防图灵测试
                        </span>
                      </div>
                      <span className="text-[12px] text-muted">
                        仅作用于 Friend / Guest，Owner 全天候极速响应
                      </span>
                    </div>

                    <div className="px-5 py-2 divide-y divide-[var(--border-hairline)]">
                      {/* Dynamic typing delay */}
                      <div className="py-3 space-y-2.5">
                        <div className="flex items-center justify-between gap-4">
                          <div className="min-w-0">
                            <div className="text-[13.5px] font-medium text-primary">
                              按字数模拟真人打字延迟
                            </div>
                            <div className="text-[12.5px] text-muted mt-0.5">
                              按回复长度与打字速度动态等待（自动扣除模型推理耗时，绝不生硬卡顿）
                            </div>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={hr.typingDelayEnabled}
                            onClick={() => patchHr({ typingDelayEnabled: !hr.typingDelayEnabled })}
                            className={`w-10 h-[22px] rounded-full p-[3px] transition-colors shrink-0 ${
                              hr.typingDelayEnabled ? "bg-emerald-500" : "bg-surface-3"
                            }`}
                          >
                            <span
                              className={`block w-4 h-4 rounded-full bg-white shadow-sm transition-transform ${
                                hr.typingDelayEnabled ? "translate-x-[18px]" : "translate-x-0"
                              }`}
                            />
                          </button>
                        </div>

                        {hr.typingDelayEnabled && (
                          <div className="flex items-center gap-2.5 text-[12.5px] text-muted">
                            <span>模拟打字速度</span>
                            <NumericInput
                              min={1.5}
                              max={15}
                              step={0.5}
                              integer={false}
                              fallback={4.5}
                              value={hr.charsPerSecond}
                              onChange={(charsPerSecond) => patchHr({ charsPerSecond })}
                              className="studio-input w-20 h-8 px-2.5 text-[12.5px] font-mono text-right"
                            />
                            <span>字/秒（真人手机约 4～6 字/秒）</span>
                          </div>
                        )}
                      </div>

                      {/* Sleep window */}
                      <div className="py-3 space-y-2.5">
                        <div className="flex items-center justify-between gap-4">
                          <div className="min-w-0">
                            <div className="text-[13.5px] font-medium text-primary">
                              夜间作息保护（避免凌晨秒回）
                            </div>
                            <div className="text-[12.5px] text-muted mt-0.5">
                              睡眠时段（北京时间 {formatHourValue(hr.sleepHoursBeijing[0])}–
                              {formatHourValue(hr.sleepHoursBeijing[1])}）不给好友/访客秒回
                            </div>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={hr.sleepWindowEnabled}
                            onClick={() => patchHr({ sleepWindowEnabled: !hr.sleepWindowEnabled })}
                            className={`w-10 h-[22px] rounded-full p-[3px] transition-colors shrink-0 ${
                              hr.sleepWindowEnabled ? "bg-emerald-500" : "bg-surface-3"
                            }`}
                          >
                            <span
                              className={`block w-4 h-4 rounded-full bg-white shadow-sm transition-transform ${
                                hr.sleepWindowEnabled ? "translate-x-[18px]" : "translate-x-0"
                              }`}
                            />
                          </button>
                        </div>

                        {hr.sleepWindowEnabled && (
                          <div className="flex flex-wrap items-center gap-3 text-[12.5px] text-muted">
                            <div className="flex items-center gap-1.5">
                              <span>入睡</span>
                              <NumericInput
                                min={0}
                                max={24}
                                step={0.5}
                                integer={false}
                                value={hr.sleepHoursBeijing[0]}
                                onChange={(v) =>
                                  patchHr({ sleepHoursBeijing: [v, hr.sleepHoursBeijing[1]] })
                                }
                                className="studio-input w-20 h-8 px-2 text-[12.5px] font-mono text-right"
                              />
                              <span>点</span>
                              <span className="mx-1">~</span>
                              <span>醒来</span>
                              <NumericInput
                                min={0}
                                max={24}
                                step={0.5}
                                integer={false}
                                value={hr.sleepHoursBeijing[1]}
                                onChange={(v) =>
                                  patchHr({ sleepHoursBeijing: [hr.sleepHoursBeijing[0], v] })
                                }
                                className="studio-input w-20 h-8 px-2 text-[12.5px] font-mono text-right"
                              />
                              <span>点</span>
                            </div>

                            <div className="studio-segment">
                              {(
                                [
                                  { id: "groggy", label: "迷糊回一句后静默" },
                                  { id: "silent", label: "完全静默" },
                                ] as const
                              ).map((m) => (
                                <button
                                  key={m.id}
                                  type="button"
                                  data-active={hr.sleepMode === m.id}
                                  onClick={() => patchHr({ sleepMode: m.id })}
                                  className="studio-segment-item !py-1 !text-[12px]"
                                >
                                  {m.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      <SwitchRow
                        title="按时段注入实时生活状态"
                        desc="根据北京时间自动模拟刚睡醒、实验室、打王者、犯困等自然背景，遇测试题顺势推脱"
                        checked={hr.dynamicStateEnabled}
                        onChange={(v) => patchHr({ dynamicStateEnabled: v })}
                      />

                      <SwitchRow
                        title="加强版防图灵测试拦截"
                        desc="自动拦截 AI 客服腔、超长圆周率、对 Guest 的算大数/外语翻译/写诗/数字母试探（不硬卡正常聊天字数）"
                        checked={hr.antiTuringTestGuard}
                        onChange={(v) => patchHr({ antiTuringTestGuard: v })}
                      />

                      <SwitchRow
                        title="中文去 AI 味增强（Humanizer-zh）"
                        desc="拦截并改写“不仅是…更是… / 值得注意的是 / 底层逻辑 / 机械三段式 / 滥用破折号 / 客服客套”等中文 AI 痕迹"
                        checked={hr.humanizerZhEnabled !== false}
                        onChange={(v) => patchHr({ humanizerZhEnabled: v })}
                      />
                    </div>
                  </section>
                );
              })()}

              {/* Progressive Disclosure: Advanced Timing & Triggers */}
              <section className="studio-card overflow-hidden">
                <button
                  type="button"
                  onClick={() => setAdvancedTimingOpen((v) => !v)}
                  className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <div className="flex items-center gap-2">
                    {advancedTimingOpen ? (
                      <ChevronDown className="w-4 h-4 text-muted" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-muted" />
                    )}
                    <span className="text-[13.5px] font-medium text-primary">
                      高级节奏与触发参数
                    </span>
                  </div>
                  <span className="text-[12px] font-mono text-muted">
                    防抖 {draft.debounceMs}ms · 最多 {draft.maxBubbles} 条气泡 · {draft.sandboxMode}
                  </span>
                </button>

                {advancedTimingOpen && (
                  <div className="px-5 pb-5 pt-3 border-t border-hairline space-y-4">
                    {/* Sandbox mode */}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-[13px] font-medium text-primary">
                          好友沙箱权限模式
                        </div>
                        <div className="text-[12px] text-muted">
                          控制信任好友 (Friend) 的工作区写入范围；主人 (Owner) 默认在「生图与桌面」开启无沙箱全权模式
                        </div>
                      </div>
                      <div className="studio-segment">
                        {(["workspace-write", "read-only"] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            data-active={draft.sandboxMode === m}
                            onClick={() => setDraft({ ...draft, sandboxMode: m })}
                            className="studio-segment-item !py-1 !text-[12px] font-mono"
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Timing & Rate Limits Grid */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="space-y-1.5">
                        <label className="text-[12px] text-muted">防抖窗口 (ms)</label>
                        <NumericInput
                          min={0}
                          max={60000}
                          step={500}
                          value={draft.debounceMs}
                          onChange={(debounceMs) => setDraft({ ...draft, debounceMs })}
                          className="studio-input w-full h-9 px-2.5 text-[13px] font-mono"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[12px] text-muted">最大等待 (ms)</label>
                        <NumericInput
                          min={0}
                          max={180000}
                          step={1000}
                          value={draft.maxDebounceWaitMs}
                          onChange={(maxDebounceWaitMs) =>
                            setDraft({ ...draft, maxDebounceWaitMs })
                          }
                          className="studio-input w-full h-9 px-2.5 text-[13px] font-mono"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[12px] text-muted">单次最大气泡</label>
                        <NumericInput
                          min={1}
                          max={10}
                          value={draft.maxBubbles}
                          onChange={(maxBubbles) => setDraft({ ...draft, maxBubbles })}
                          className="studio-input w-full h-9 px-2.5 text-[13px] font-mono"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[12px] text-muted">每分钟限流</label>
                        <NumericInput
                          min={1}
                          max={120}
                          value={draft.maxRepliesPerMinute}
                          onChange={(maxRepliesPerMinute) =>
                            setDraft({ ...draft, maxRepliesPerMinute })
                          }
                          className="studio-input w-full h-9 px-2.5 text-[13px] font-mono"
                        />
                      </div>
                      <div className="space-y-1.5 sm:col-span-2">
                        <label className="text-[12px] text-muted">
                          重任务慢响应先打招呼延迟 (ms，0 关闭，最小 5000)
                        </label>
                        <NumericInput
                          min={0}
                          max={120000}
                          step={1000}
                          value={draft.slowAckDelayMs ?? 25000}
                          onChange={(v) =>
                            setDraft({
                              ...draft,
                              slowAckDelayMs: v > 0 && v < 5000 ? 5000 : v,
                            })
                          }
                          className="studio-input w-full h-9 px-2.5 text-[13px] font-mono"
                        />
                      </div>
                    </div>

                    {/* Trigger Prefixes */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="space-y-1.5">
                        <label className="text-[12px] text-muted">自聊触发前缀</label>
                        <input
                          type="text"
                          value={draft.selfTriggerPrefix}
                          onChange={(e) =>
                            setDraft({ ...draft, selfTriggerPrefix: e.target.value })
                          }
                          placeholder="/ai"
                          className="studio-input w-full h-9 px-2.5 text-[12.5px] font-mono"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[12px] text-muted">私聊触发前缀（可留空）</label>
                        <input
                          type="text"
                          value={draft.directTriggerPrefix}
                          onChange={(e) =>
                            setDraft({ ...draft, directTriggerPrefix: e.target.value })
                          }
                          placeholder="留空则直接回复"
                          className="studio-input w-full h-9 px-2.5 text-[12.5px] font-mono"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[12px] text-muted">清空会话口令（仅主人）</label>
                        <input
                          type="text"
                          value={draft.resetCommand}
                          onChange={(e) =>
                            setDraft({ ...draft, resetCommand: e.target.value })
                          }
                          placeholder="/reset"
                          className="studio-input w-full h-9 px-2.5 text-[12.5px] font-mono"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </section>

              {/* RBAC Whitelist Card */}
              <section className="studio-card p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
                  <div className="flex items-center gap-2">
                    <h3 className="text-[14px] font-semibold text-primary">
                      白名单与分级权限
                    </h3>
                    <span className="text-[12.5px] font-mono text-muted tabular-nums">
                      {rbacEntries.length}
                    </span>
                  </div>
                  {/* Compact Inline Role Legend */}
                  <div className="flex flex-wrap items-center gap-3 text-[12px] text-muted">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-amber-500" />
                      <span>Owner 主人</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      <span>Friend 好友</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-zinc-400" />
                      <span>Guest 纯聊</span>
                    </span>
                  </div>
                </div>

                <div className="border-y border-hairline">
                  <SwitchRow
                    title="允许全部私聊自动回复"
                    desc="关闭时仅对下方白名单生效；开启后未设角色的私聊自动按纯聊天处理"
                    checked={draft.allowAllDirect}
                    onChange={(v) => setDraft({ ...draft, allowAllDirect: v })}
                  />
                </div>

                {/* Configured Threads RBAC List */}
                {rbacEntries.length === 0 ? (
                  <div className="p-5 rounded-xl border border-dashed border-hairline text-center text-[13px] text-faint">
                    暂无已授权会话，可在下方选择联系人或输入 wxid 添加
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--border-hairline)] rounded-xl border border-hairline overflow-hidden">
                    {rbacEntries.map((entry) => {
                      const roleMeta = RBAC_META[entry.role];
                      return (
                        <div
                          key={entry.id}
                          className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 bg-surface-2/25"
                        >
                          <div
                            className="min-w-0 flex items-center gap-2.5"
                            title={entry.name !== entry.id ? `${entry.name} (${entry.id})` : entry.id}
                          >
                            <span
                              className={`px-2 py-0.5 rounded-full text-[12px] font-medium shrink-0 ${roleMeta.pillClass}`}
                            >
                              {roleMeta.short}
                            </span>
                            <span className="text-[13.5px] font-medium text-primary truncate max-w-[220px]">
                              {entry.name}
                            </span>
                            <span className="text-[12px] text-faint shrink-0">
                              {entry.isGroup ? "群聊" : "私聊"}
                            </span>
                          </div>

                          {/* 4-State Inline RBAC Switcher */}
                          <div className="inline-grid grid-cols-4 gap-0.5 p-0.5 rounded-lg bg-surface-2 border border-hairline shrink-0">
                            {RBAC_OPTIONS.map((opt) => {
                              const active = entry.role === opt.value;
                              const activeTone =
                                opt.value === "owner"
                                  ? "bg-[var(--amber-soft)] text-amber-tone font-medium"
                                  : opt.value === "friend"
                                    ? "bg-[var(--emerald-soft)] text-emerald-tone font-medium"
                                    : opt.value === "guest"
                                      ? "bg-surface text-primary font-medium shadow-sm"
                                      : "bg-surface-3 text-primary";
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  onClick={() => setDraftThreadRole(entry.id, opt.value)}
                                  title={`${opt.label}：${opt.desc}`}
                                  className={`px-2.5 py-1 rounded-md text-[12px] transition-colors ${
                                    active
                                      ? activeTone
                                      : "text-muted hover:text-primary"
                                  }`}
                                >
                                  {opt.short}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Add Thread Row */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {unconfiguredChats.length > 0 && (
                    <select
                      value={rbacSelectedChatId}
                      onChange={(e) => {
                        const val = e.target.value;
                        setRbacSelectedChatId(val);
                        if (val) {
                          const c = chatMap.get(val);
                          if (c?.kind === "group" || val.endsWith("@chatroom")) {
                            setRbacNewRole("guest");
                          }
                        }
                      }}
                      className="studio-input h-9 px-2.5 text-[12.5px] max-w-[210px]"
                    >
                      <option value="">从已有会话选择…</option>
                      {unconfiguredChats.map((c) => {
                        const display = resolveChatLabel(c.id, c.displayName);
                        return (
                          <option key={c.id} value={c.id}>
                            {c.kind === "group" ? "[群] " : ""}
                            {display === c.id ? c.id : `${display} (${c.id})`}
                          </option>
                        );
                      })}
                    </select>
                  )}

                  <input
                    type="text"
                    value={rbacManualId}
                    onChange={(e) => setRbacManualId(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        const target = (rbacManualId || rbacSelectedChatId).trim();
                        if (target) {
                          setDraftThreadRole(target, rbacNewRole);
                          setRbacManualId("");
                          setRbacSelectedChatId("");
                        }
                      }
                    }}
                    placeholder="或输入 wxid / @chatroom"
                    className="studio-input flex-1 min-w-[160px] h-9 px-3 text-[12.5px] font-mono"
                  />

                  <select
                    value={rbacNewRole}
                    onChange={(e) => setRbacNewRole(e.target.value as ThreadRole)}
                    className="studio-input h-9 px-2.5 text-[12.5px]"
                  >
                    <option value="guest">纯聊天 (Guest)</option>
                    <option value="friend">信任好友 (Friend)</option>
                    <option value="owner">主人 (Owner)</option>
                  </select>

                  <button
                    type="button"
                    onClick={() => {
                      const target = (rbacManualId || rbacSelectedChatId).trim();
                      if (!target) return;
                      setDraftThreadRole(target, rbacNewRole);
                      setRbacManualId("");
                      setRbacSelectedChatId("");
                    }}
                    disabled={!(rbacManualId.trim() || rbacSelectedChatId.trim())}
                    className="studio-btn studio-btn-secondary h-9 px-3.5 text-[12.5px]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>添加</span>
                  </button>
                </div>
              </section>
            </>
          )}

          {/* TAB 2: Proactive Chat */}
          {subTab === "proactive" && (
            <section className="studio-card p-5 space-y-5">
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-hairline">
                <SwitchRow
                  title="开启主动找人聊天"
                  desc="在作息时段内，静默超过设定时长后自然找话题冒泡"
                  checked={draft.proactive.enabled}
                  onChange={(v) =>
                    setDraft({ ...draft, proactive: { ...draft.proactive, enabled: v } })
                  }
                />
              </div>

              <div
                className={`space-y-5 transition-opacity ${
                  draft.proactive.enabled ? "opacity-100" : "opacity-60"
                }`}
              >
                <div className="flex items-center justify-between text-[12.5px] text-muted">
                  <span>活跃作息与触发频率</span>
                  <span className="inline-flex items-center gap-1.5 font-mono">
                    <Clock className="w-3.5 h-3.5" />
                    <span>
                      北京时间 {formatHourValue(draft.proactive.activeHoursBeijing[0])} –{" "}
                      {formatHourValue(draft.proactive.activeHoursBeijing[1])}
                    </span>
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="text-[12.5px] text-muted">作息开始 (小时)</label>
                    <NumericInput
                      min={0}
                      max={24}
                      step={0.5}
                      integer={false}
                      value={draft.proactive.activeHoursBeijing[0]}
                      onChange={(v) =>
                        setDraft({
                          ...draft,
                          proactive: {
                            ...draft.proactive,
                            activeHoursBeijing: [v, draft.proactive.activeHoursBeijing[1]],
                          },
                        })
                      }
                      className="studio-input w-full h-9 px-3 text-[13px] font-mono"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[12.5px] text-muted">作息结束 (小时)</label>
                    <NumericInput
                      min={0}
                      max={24}
                      step={0.5}
                      integer={false}
                      value={draft.proactive.activeHoursBeijing[1]}
                      onChange={(v) =>
                        setDraft({
                          ...draft,
                          proactive: {
                            ...draft.proactive,
                            activeHoursBeijing: [draft.proactive.activeHoursBeijing[0], v],
                          },
                        })
                      }
                      className="studio-input w-full h-9 px-3 text-[13px] font-mono"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[12.5px] text-muted">静默区间 (分钟)</label>
                    <div className="flex items-center gap-1.5">
                      <NumericInput
                        min={5}
                        max={10080}
                        value={draft.proactive.minSilenceMinutes}
                        onChange={(minSilenceMinutes) =>
                          setDraft({
                            ...draft,
                            proactive: {
                              ...draft.proactive,
                              minSilenceMinutes,
                            },
                          })
                        }
                        className="studio-input w-full h-9 px-2.5 text-[13px] font-mono"
                      />
                      <span className="text-faint">–</span>
                      <NumericInput
                        min={5}
                        max={10080}
                        value={draft.proactive.maxSilenceMinutes}
                        onChange={(maxSilenceMinutes) =>
                          setDraft({
                            ...draft,
                            proactive: {
                              ...draft.proactive,
                              maxSilenceMinutes,
                            },
                          })
                        }
                        className="studio-input w-full h-9 px-2.5 text-[13px] font-mono"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[12.5px] text-muted">每日每会话上限</label>
                    <NumericInput
                      min={1}
                      max={50}
                      value={draft.proactive.maxPerThreadPerDay}
                      onChange={(maxPerThreadPerDay) =>
                        setDraft({
                          ...draft,
                          proactive: {
                            ...draft.proactive,
                            maxPerThreadPerDay,
                          },
                        })
                      }
                      className="studio-input w-full h-9 px-3 text-[13px] font-mono"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[12.5px] text-muted">未回不连发上限</label>
                    <NumericInput
                      min={1}
                      max={20}
                      value={draft.proactive.maxUnanswered}
                      onChange={(maxUnanswered) =>
                        setDraft({
                          ...draft,
                          proactive: {
                            ...draft.proactive,
                            maxUnanswered,
                          },
                        })
                      }
                      className="studio-input w-full h-9 px-3 text-[13px] font-mono"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[12.5px] text-muted">后台检查间隔 (秒)</label>
                    <NumericInput
                      min={30}
                      max={3600}
                      value={draft.proactive.checkIntervalSeconds}
                      onChange={(checkIntervalSeconds) =>
                        setDraft({
                          ...draft,
                          proactive: {
                            ...draft.proactive,
                            checkIntervalSeconds,
                          },
                        })
                      }
                      className="studio-input w-full h-9 px-3 text-[13px] font-mono"
                    />
                  </div>
                </div>

                <div className="pt-2 border-t border-hairline">
                  <ThreadListEditor
                    label="主动聊天目标白名单"
                    placeholder="输入目标联系人 wxid…"
                    values={draft.proactive.threads}
                    chats={chats}
                    threadAliases={agentConfig.threadAliases}
                    filterKind="direct"
                    onChange={(next) =>
                      setDraft({ ...draft, proactive: { ...draft.proactive, threads: next } })
                    }
                  />
                </div>
              </div>

              {/* Quick Trigger Bar */}
              <div className="p-4 rounded-xl bg-surface-2/55 border border-hairline space-y-3">
                <div className="text-[13px] font-medium text-secondary">立即测试或触发</div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={proactiveTarget}
                    onChange={(e) => setProactiveTarget(e.target.value)}
                    className="studio-input h-9 px-3 text-[12.5px] flex-1 min-w-[180px]"
                  >
                    <option value="">选择目标会话…</option>
                    {directChatOptions.map(([id, name]) => (
                      <option key={id} value={id}>
                        {name === id ? id : `${name} (${id})`}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => handleTriggerProactive(true)}
                    disabled={proactiveBusy !== null || !proactiveTarget}
                    className="studio-btn studio-btn-secondary h-9 px-3.5 text-[12.5px]"
                  >
                    {proactiveBusy === "dry" ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 text-amber-tone" />
                    )}
                    <span>演练一条</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleTriggerProactive(false)}
                    disabled={proactiveBusy !== null || !proactiveTarget}
                    className="studio-btn studio-btn-primary h-9 px-3.5 text-[12.5px]"
                  >
                    {proactiveBusy === "live" ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Play className="w-3.5 h-3.5" />
                    )}
                    <span>立刻发一条</span>
                  </button>
                </div>

                {proactiveResult && (
                  <div className="p-3 rounded-lg bg-surface border border-hairline text-[13px] text-primary whitespace-pre-wrap">
                    {proactiveResult}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* TAB 3: Moments */}
          {subTab === "moments" && (
            <>
              {/* Moments Toggles Card */}
              <section className="studio-card px-5 py-2 divide-y divide-[var(--border-hairline)]">
                <SwitchRow
                  title="开启朋友圈自动巡检"
                  desc={`每 ${draft.moments.checkIntervalMinutes} 分钟拉取白名单好友动态，看图判断互动`}
                  checked={draft.moments.enabled}
                  onChange={(v) =>
                    setDraft({ ...draft, moments: { ...draft.moments, enabled: v } })
                  }
                />
                <SwitchRow
                  title="允许自动点赞"
                  checked={draft.moments.allowLike}
                  onChange={(v) =>
                    setDraft({ ...draft, moments: { ...draft.moments, allowLike: v } })
                  }
                />
                <SwitchRow
                  title="允许自动评论"
                  desc="结合图文自然简短评论，不机械夸奖"
                  checked={draft.moments.allowComment}
                  onChange={(v) =>
                    setDraft({ ...draft, moments: { ...draft.moments, allowComment: v } })
                  }
                />
                <SwitchRow
                  title="酌情回复他人评论"
                  desc="有人回复你的评论时自然接话或回个表情，同人最多 2 轮"
                  checked={draft.moments.allowReplyComments !== false}
                  onChange={(v) =>
                    setDraft({
                      ...draft,
                      moments: { ...draft.moments, allowReplyComments: v },
                    })
                  }
                />
              </section>

              {/* Collapsible Moments Limits & Whitelist */}
              <section className="studio-card overflow-hidden">
                <button
                  type="button"
                  onClick={() => setMomentsRulesOpen((v) => !v)}
                  className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <div className="flex items-center gap-2">
                    {momentsRulesOpen ? (
                      <ChevronDown className="w-4 h-4 text-muted" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-muted" />
                    )}
                    <span className="text-[13.5px] font-medium text-primary">
                      限额、看图数与作者白名单
                    </span>
                  </div>
                  <span className="text-[12px] font-mono text-muted">
                    看图 {draft.moments.maxPhotosPerPost ?? 9} 张 · 每日 {draft.moments.maxLikesPerDay} 赞 / {draft.moments.maxCommentsPerDay} 评 · 白名单 {draft.moments.allowAuthors.length} 人
                  </span>
                </button>

                {momentsRulesOpen && (
                  <div className="px-5 pb-5 pt-3 border-t border-hairline space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                      <div className="space-y-1.5">
                        <label className="text-[12px] text-muted">时效 (小时)</label>
                        <NumericInput
                          min={1}
                          max={720}
                          value={draft.moments.maxPostAgeHours}
                          onChange={(maxPostAgeHours) =>
                            setDraft({
                              ...draft,
                              moments: { ...draft.moments, maxPostAgeHours },
                            })
                          }
                          className="studio-input w-full h-9 px-2.5 text-[13px] font-mono"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[12px] text-muted">每日点赞上限</label>
                        <NumericInput
                          min={0}
                          max={200}
                          value={draft.moments.maxLikesPerDay}
                          onChange={(maxLikesPerDay) =>
                            setDraft({
                              ...draft,
                              moments: { ...draft.moments, maxLikesPerDay },
                            })
                          }
                          className="studio-input w-full h-9 px-2.5 text-[13px] font-mono"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[12px] text-muted">每日评论上限</label>
                        <NumericInput
                          min={0}
                          max={100}
                          value={draft.moments.maxCommentsPerDay}
                          onChange={(maxCommentsPerDay) =>
                            setDraft({
                              ...draft,
                              moments: { ...draft.moments, maxCommentsPerDay },
                            })
                          }
                          className="studio-input w-full h-9 px-2.5 text-[13px] font-mono"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[12px] text-muted">最多看图 (1-9)</label>
                        <NumericInput
                          min={1}
                          max={9}
                          value={draft.moments.maxPhotosPerPost ?? 9}
                          onChange={(maxPhotosPerPost) =>
                            setDraft({
                              ...draft,
                              moments: { ...draft.moments, maxPhotosPerPost },
                            })
                          }
                          className="studio-input w-full h-9 px-2.5 text-[13px] font-mono"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[12px] text-muted">巡检间隔 (分)</label>
                        <NumericInput
                          min={5}
                          max={1440}
                          value={draft.moments.checkIntervalMinutes}
                          onChange={(checkIntervalMinutes) =>
                            setDraft({
                              ...draft,
                              moments: { ...draft.moments, checkIntervalMinutes },
                            })
                          }
                          className="studio-input w-full h-9 px-2.5 text-[13px] font-mono"
                        />
                      </div>
                    </div>

                    <div className="pt-2 border-t border-hairline">
                      <ThreadListEditor
                        label="朋友圈互动白名单（作者）"
                        placeholder="输入好友 wxid…"
                        values={draft.moments.allowAuthors}
                        chats={chats}
                        threadAliases={agentConfig.threadAliases}
                        filterKind="direct"
                        onChange={(next) =>
                          setDraft({
                            ...draft,
                            moments: { ...draft.moments, allowAuthors: next },
                          })
                        }
                      />
                    </div>
                  </div>
                )}
              </section>

              {/* Moments Action Bar & Feed */}
              <section className="studio-card p-5 space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCheckMoments(true)}
                    disabled={checkingMoments !== null}
                    className="studio-btn studio-btn-secondary h-8 px-3.5 text-[12.5px]"
                  >
                    {checkingMoments === "dry" ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 text-amber-tone" />
                    )}
                    <span>巡检预览</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleCheckMoments(false)}
                    disabled={checkingMoments !== null}
                    className="studio-btn studio-btn-primary h-8 px-3.5 text-[12.5px]"
                  >
                    {checkingMoments === "live" ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Heart className="w-3.5 h-3.5" />
                    )}
                    <span>立即自动互动</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleLoadMoments}
                    disabled={loadingMoments}
                    className="studio-btn studio-btn-ghost h-8 px-3 text-[12.5px] ml-auto"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${loadingMoments ? "animate-spin" : ""}`}
                    />
                    <span>{moments.length > 0 ? "刷新动态" : "加载最近朋友圈"}</span>
                  </button>
                </div>

                {momentsSummary && (
                  <div className="p-3.5 rounded-xl bg-surface-2/60 border border-hairline text-[13px] text-secondary whitespace-pre-wrap">
                    {momentsSummary}
                  </div>
                )}

                {moments.length > 0 && (
                  <div className="space-y-3 pt-2 border-t border-hairline">
                    <div className="text-[12.5px] font-medium text-muted">
                      最近动态（{moments.length} 条）
                    </div>
                    <div className="space-y-3">
                      {moments.map((post) => {
                        const authorDisplay = resolveChatLabel(
                          post.author,
                          post.authorName,
                        );
                        const mediaList = post.media || [];
                        const hasMedia = mediaList.length > 0;
                        const loadedCount = mediaList.filter((_, idx) =>
                          Boolean(momentPhotos[`${post.id}:${idx}`]?.dataUrl),
                        ).length;
                        const anyLoading = mediaList.some((_, idx) =>
                          Boolean(momentPhotos[`${post.id}:${idx}`]?.loading),
                        );
                        const anyTouched = mediaList.some((_, idx) =>
                          Boolean(momentPhotos[`${post.id}:${idx}`]),
                        );

                        return (
                          <div
                            key={post.id}
                            className="p-4 rounded-xl bg-surface-2/45 border border-hairline space-y-3"
                          >
                            <div className="flex items-center justify-between gap-2">
                              {onJumpToThread && post.author ? (
                                <button
                                  type="button"
                                  onClick={() => onJumpToThread(post.author)}
                                  className="text-[14px] font-semibold text-primary hover:text-accent transition-colors truncate text-left"
                                  title={`点击打开与「${authorDisplay}」的聊天 (${post.author})`}
                                >
                                  {authorDisplay}
                                </button>
                              ) : (
                                <span
                                  className="text-[14px] font-semibold text-primary truncate"
                                  title={
                                    authorDisplay !== post.author
                                      ? `${authorDisplay} (${post.author})`
                                      : post.author
                                  }
                                >
                                  {authorDisplay}
                                </span>
                              )}
                              <span className="text-[12px] font-mono tabular-nums text-faint shrink-0">
                                {formatMomentTime(post.createdAt)}
                              </span>
                            </div>

                            {post.text && (
                              <p className="text-[13.5px] text-primary whitespace-pre-wrap leading-relaxed">
                                {post.text}
                              </p>
                            )}

                            <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted">
                              {hasMedia && loadedCount < mediaList.length && (
                                <button
                                  type="button"
                                  disabled={anyLoading}
                                  onClick={() => void loadMomentPhotosForPost(post)}
                                  className="studio-btn studio-btn-secondary h-7 px-2.5 text-[12px]"
                                >
                                  {anyLoading ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <ImageIcon className="w-3.5 h-3.5 text-accent" />
                                  )}
                                  <span>
                                    {loadedCount === 0
                                      ? `查看配图 (${mediaList.length})`
                                      : `加载其余 ${mediaList.length - loadedCount} 张`}
                                  </span>
                                </button>
                              )}
                              {post.share?.title && (
                                <span className="px-2.5 py-0.5 rounded-lg bg-surface border border-hairline truncate max-w-sm">
                                  分享：{post.share.title}
                                </span>
                              )}
                              {post.likes && post.likes.length > 0 && (
                                <span className="text-faint">{post.likes.length} 赞</span>
                              )}
                            </div>

                            {/* Inline Moment Photo Grid */}
                            {hasMedia && anyTouched && (
                              <div className="flex flex-wrap items-center gap-2">
                                {mediaList.map((_, idx) => {
                                  const photo = momentPhotos[`${post.id}:${idx}`];
                                  if (!photo) return null;
                                  if (photo.loading) {
                                    return (
                                      <div
                                        key={idx}
                                        className="w-24 h-24 rounded-xl bg-surface border border-hairline flex items-center justify-center text-muted"
                                      >
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                      </div>
                                    );
                                  }
                                  if (photo.dataUrl) {
                                    return (
                                      <img
                                        key={idx}
                                        src={photo.dataUrl}
                                        alt={`${authorDisplay} 配图 ${idx + 1}`}
                                        onClick={() =>
                                          setLightboxPhoto({
                                            postId: post.id,
                                            index: idx,
                                            total: mediaList.length,
                                            authorLabel: authorDisplay,
                                          })
                                        }
                                        className="w-24 h-24 object-cover rounded-xl border border-hairline cursor-pointer hover:opacity-90 hover:scale-[1.02] transition-all bg-surface"
                                      />
                                    );
                                  }
                                  return (
                                    <button
                                      key={idx}
                                      type="button"
                                      onClick={() =>
                                        void loadMomentPhoto(post.id, idx, true)
                                      }
                                      title={photo.error || "点击重试加载配图"}
                                      className="w-24 h-24 rounded-xl bg-surface border border-hairline flex flex-col items-center justify-center gap-1 px-1 text-[12px] text-rose-tone hover:border-strong transition-colors"
                                    >
                                      <RefreshCw className="w-3.5 h-3.5" />
                                      <span>重试</span>
                                    </button>
                                  );
                                })}
                                {mediaList.some(
                                  (_, idx) => !momentPhotos[`${post.id}:${idx}`],
                                ) && (
                                  <button
                                    type="button"
                                    onClick={() => void loadMomentPhotosForPost(post)}
                                    className="w-24 h-24 rounded-xl bg-surface/60 border border-dashed border-hairline flex flex-col items-center justify-center gap-1 text-[12px] text-muted hover:text-primary hover:border-strong transition-colors"
                                    title="加载该条动态剩余配图"
                                  >
                                    <Plus className="w-4 h-4" />
                                    <span>
                                      +
                                      {
                                        mediaList.filter(
                                          (_, idx) =>
                                            !momentPhotos[`${post.id}:${idx}`],
                                        ).length
                                      }
                                    </span>
                                  </button>
                                )}
                              </div>
                            )}

                            {/* Comments */}
                            {post.comments && post.comments.length > 0 && (
                              <div className="p-3 rounded-xl bg-surface border border-hairline space-y-1.5 text-[12.5px]">
                                {post.comments.slice(-8).map((c, idx) => {
                                  const commenterLabel = c.author
                                    ? resolveChatLabel(c.author, c.authorName)
                                    : c.authorName || "好友";
                                  const replyToLabel = c.replyTo?.user
                                    ? resolveChatLabel(c.replyTo.user, c.replyTo.name)
                                    : c.replyTo?.name || null;
                                  return (
                                    <div
                                      key={c.id || idx}
                                      className="group/c flex items-start justify-between gap-2 text-secondary"
                                    >
                                      <div className="min-w-0 break-words">
                                        <span className="font-medium text-primary">
                                          {commenterLabel}
                                        </span>
                                        {replyToLabel && (
                                          <>
                                            <span className="text-faint mx-1">回复</span>
                                            <span className="font-medium text-primary">
                                              {replyToLabel}
                                            </span>
                                          </>
                                        )}
                                        <span className="mr-1">：</span>
                                        <span>{c.text}</span>
                                      </div>
                                      {c.id && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setCommentReplyTargets((prev) => ({
                                              ...prev,
                                              [post.id]: {
                                                commentId: c.id!,
                                                authorLabel: commenterLabel,
                                              },
                                            }))
                                          }
                                          className="opacity-0 group-hover/c:opacity-100 shrink-0 text-[12px] text-accent hover:underline transition-opacity"
                                        >
                                          回复
                                        </button>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {/* Active Reply Target Banner + Quick WeChat Emoji Chips */}
                            {commentReplyTargets[post.id] && (
                              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[12px] text-accent">
                                <span className="truncate">
                                  回复「{commentReplyTargets[post.id]?.authorLabel}」
                                </span>
                                <div className="flex items-center gap-1 shrink-0">
                                  {["[旺柴]", "[捂脸]", "[破涕为笑]", "[吃瓜]"].map((em) => (
                                    <button
                                      key={em}
                                      type="button"
                                      onClick={() =>
                                        setCommentDrafts((prev) => ({
                                          ...prev,
                                          [post.id]: (prev[post.id] || "") + em,
                                        }))
                                      }
                                      className="px-2 py-0.5 rounded-md bg-surface hover:bg-surface-2 border border-hairline text-[12px] text-secondary"
                                      title={`插入微信表情 ${em}`}
                                    >
                                      {em}
                                    </button>
                                  ))}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setCommentReplyTargets((prev) => ({
                                        ...prev,
                                        [post.id]: null,
                                      }))
                                    }
                                    className="p-0.5 hover:text-primary"
                                    title="取消回复"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            )}

                            {/* Manual Like & Comment Bar */}
                            <div className="flex items-center gap-2 pt-0.5">
                              <button
                                type="button"
                                onClick={() => handleLikeMoment(post.id)}
                                disabled={likingPostId === post.id || post.likedByMe}
                                className={`studio-btn h-8 px-3 text-[12.5px] border ${
                                  post.likedByMe
                                    ? "bg-[var(--rose-soft)] border-rose-500/25 text-rose-tone"
                                    : "studio-btn-secondary"
                                }`}
                              >
                                {likingPostId === post.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : post.likedByMe ? (
                                  <Check className="w-3.5 h-3.5" />
                                ) : (
                                  <Heart className="w-3.5 h-3.5" />
                                )}
                                <span>{post.likedByMe ? "已赞" : "点赞"}</span>
                              </button>

                              <div className="flex-1 flex items-center gap-2">
                                <div className="relative flex-1">
                                  <MessageCircle className="w-3.5 h-3.5 text-faint absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                  <input
                                    type="text"
                                    value={commentDrafts[post.id] || ""}
                                    onChange={(e) =>
                                      setCommentDrafts((prev) => ({
                                        ...prev,
                                        [post.id]: e.target.value,
                                      }))
                                    }
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                                        e.preventDefault();
                                        void handleCommentMoment(post.id);
                                      }
                                    }}
                                    placeholder={
                                      commentReplyTargets[post.id]
                                        ? `回复 ${commentReplyTargets[post.id]?.authorLabel}…`
                                        : "写一条评论…"
                                    }
                                    className="studio-input w-full h-8 pl-8 pr-3 text-[12.5px]"
                                  />
                                </div>
                                <button
                                  type="button"
                                  onClick={() => void handleCommentMoment(post.id)}
                                  disabled={
                                    commentingPostId === post.id ||
                                    !(commentDrafts[post.id] || "").trim()
                                  }
                                  className="studio-btn studio-btn-secondary h-8 px-3 text-[12.5px]"
                                >
                                  {commentingPostId === post.id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Send className="w-3.5 h-3.5" />
                                  )}
                                  <span>评论</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>
            </>
          )}

          {/* TAB 4: Image Generation & macOS Desktop */}
          {subTab === "desktop" && (
            <>
              {/* GPT Image Card */}
              <section className="studio-card p-5 space-y-4">
                <div className="border-b border-hairline pb-1">
                  <SwitchRow
                    title="AI 生图与改图（GPT Image）"
                    desc="聊天中请求画图、P 图或生成表情图时调用接口并回传微信"
                    checked={draft.imageGen.enabled}
                    onChange={(v) =>
                      setDraft({ ...draft, imageGen: { ...draft.imageGen, enabled: v } })
                    }
                  />
                </div>

                <div
                  className={`space-y-4 transition-opacity ${
                    draft.imageGen.enabled ? "opacity-100" : "opacity-60"
                  }`}
                >
                  {/* Model input + quick presets */}
                  <div className="space-y-2">
                    <label className="text-[12.5px] font-medium text-secondary">生图模型</label>
                    <input
                      type="text"
                      value={draft.imageGen.model}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          imageGen: { ...draft.imageGen, model: e.target.value },
                        })
                      }
                      placeholder="gpt-image-2.6-sunburst"
                      className="studio-input w-full h-9 px-3 text-[13px] font-mono"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {IMAGE_MODEL_PRESETS.map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              imageGen: { ...draft.imageGen, model: m },
                            })
                          }
                          className={`px-2.5 py-1 rounded-lg text-[12px] font-mono transition-colors ${
                            draft.imageGen.model === m
                              ? "bg-[var(--accent-soft)] text-accent font-medium"
                              : "bg-surface-2 text-muted hover:text-primary"
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Quality & Size */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-[12.5px] font-medium text-secondary">默认画质</label>
                      <div className="studio-segment w-full grid grid-cols-3">
                        {(["low", "medium", "high"] as const).map((q) => (
                          <button
                            key={q}
                            type="button"
                            data-active={draft.imageGen.defaultQuality === q}
                            onClick={() =>
                              setDraft({
                                ...draft,
                                imageGen: { ...draft.imageGen, defaultQuality: q },
                              })
                            }
                            className="studio-segment-item !py-1.5 !text-[12.5px] font-mono"
                          >
                            {q}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[12.5px] font-medium text-secondary">默认尺寸</label>
                      <div className="studio-segment w-full grid grid-cols-3">
                        {(["1024x1024", "1536x1024", "1024x1536"] as const).map((sz) => (
                          <button
                            key={sz}
                            type="button"
                            data-active={draft.imageGen.defaultSize === sz}
                            onClick={() =>
                              setDraft({
                                ...draft,
                                imageGen: { ...draft.imageGen, defaultSize: sz },
                              })
                            }
                            className="studio-segment-item !py-1.5 !px-1 !text-[12px] font-mono"
                          >
                            {sz}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Collapsible Optional Custom Base URL / API Key */}
                  <div className="rounded-xl border border-hairline bg-surface-2/35 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setCustomImageApiOpen((v) => !v)}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-[var(--bg-hover)] transition-colors"
                    >
                      <div className="flex items-center gap-2 text-[12.5px] font-medium text-secondary">
                        {customImageApiOpen ? (
                          <ChevronDown className="w-3.5 h-3.5 text-muted" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 text-muted" />
                        )}
                        <span>自定义接口覆盖（可选）</span>
                      </div>
                      <span className="text-[12px] text-faint">
                        {draft.imageGen.baseUrl || draft.imageGen.apiKey
                          ? "已自定义"
                          : "默认复用 Codex 配置"}
                      </span>
                    </button>

                    {customImageApiOpen && (
                      <div className="px-3.5 pb-3.5 pt-2.5 border-t border-hairline grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <label className="text-[12px] text-muted">Base URL</label>
                          <input
                            type="text"
                            value={draft.imageGen.baseUrl}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                imageGen: { ...draft.imageGen, baseUrl: e.target.value },
                              })
                            }
                            placeholder="留空复用当前 Codex 配置"
                            className="studio-input w-full h-9 px-3 text-[12.5px] font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-[12px] text-muted">API Key</label>
                          <div className="relative">
                            <input
                              type={showImgKey ? "text" : "password"}
                              value={draft.imageGen.apiKey}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  imageGen: { ...draft.imageGen, apiKey: e.target.value },
                                })
                              }
                              placeholder="留空复用当前 Codex 密钥"
                              className="studio-input w-full h-9 pl-3 pr-9 text-[12.5px] font-mono"
                            />
                            <button
                              type="button"
                              onClick={() => setShowImgKey((v) => !v)}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-primary"
                            >
                              {showImgKey ? (
                                <EyeOff className="w-3.5 h-3.5" />
                              ) : (
                                <Eye className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </section>

              {/* UI Skin Switcher & Interactive Desktop Pet Card */}
              <section className="studio-card overflow-hidden">
                <div className="px-5 py-3.5 border-b border-hairline flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <Palette className="w-4 h-4 text-accent shrink-0" />
                    <span className="text-[13.5px] font-medium text-primary truncate">
                      界面主题皮肤（即时生效）
                    </span>
                  </div>
                  <span className="text-[12px] text-faint">也可在左下角快捷切换</span>
                </div>

                <div className="p-5 grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {UI_SKINS.map((item) => {
                    const currentSkin = resolveUiSkin(draft.uiSkin || agentConfig.uiSkin);
                    const selected = item.id === currentSkin;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => void handleSelectSkinInPanel(item.id)}
                        className={`text-left p-3 rounded-xl border transition-all ${
                          selected
                            ? "border-accent bg-[var(--accent-soft)]"
                            : "border-hairline bg-surface-2/45 hover:bg-[var(--bg-hover)] hover:border-strong"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <div className="flex items-center -space-x-1">
                            {item.swatches.map((hex, i) => (
                              <span
                                key={i}
                                className="w-4 h-4 rounded-full ring-1 ring-black/15"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                          {selected && <Check className="w-4 h-4 text-accent shrink-0" />}
                        </div>
                        <div className="text-[13px] font-semibold text-primary">{item.name}</div>
                        <div className="text-[11.5px] text-muted mt-0.5 truncate">
                          {item.subtitle}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="studio-card overflow-hidden">
                <div className="px-5 py-3.5 border-b border-hairline flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <Cat className="w-4 h-4 text-accent shrink-0" />
                    <span className="text-[13.5px] font-medium text-primary truncate">
                      桌面灵宠与提醒动效（可拖拽置顶桌宠）
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={activePet.enabled}
                    onClick={() => void handleUpdateDesktopPet({ enabled: !activePet.enabled })}
                    className={`w-9 h-5 rounded-full p-[2.5px] transition-colors shrink-0 ${
                      activePet.enabled ? "bg-emerald-500" : "bg-surface-3"
                    }`}
                  >
                    <span
                      className={`block w-[15px] h-[15px] rounded-full bg-white shadow transform transition-transform ${
                        activePet.enabled ? "translate-x-[16px]" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>

                <div className="p-5 space-y-4">
                  <p className="text-[12.5px] text-muted leading-relaxed">
                    常驻在 macOS 桌面的灵动伙伴：平时呼吸眨眼、夜间打盹；AI 推理或跑后台任务时浮现工作光环；收到微信新消息或定时提醒到点时会有跃起摇铃特效，点击气泡直达对应聊天，空白区域完全鼠标穿透不挡操作。
                  </p>

                  {/* Character Selector */}
                  <div className="space-y-1.5">
                    <label className="text-[12.5px] font-medium text-secondary">灵宠形象</label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {(
                        [
                          {
                            id: "cyber-cat" as DesktopPetCharacterId,
                            name: "赛博黑猫",
                            desc: "霓虹折耳 · 灵动眨眼摇尾",
                          },
                          {
                            id: "mochi-spirit" as DesktopPetCharacterId,
                            name: "糯米团子",
                            desc: "Q 弹软萌 · 腮红跳跃冒泡",
                          },
                          {
                            id: "aurora-fox" as DesktopPetCharacterId,
                            name: "极光小狐",
                            desc: "星云蓬尾 · 警觉竖耳提醒",
                          },
                        ] as const
                      ).map((c) => {
                        const selected = activePet.character === c.id;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => void handleUpdateDesktopPet({ character: c.id })}
                            className={`p-3 rounded-xl border text-left transition-all ${
                              selected
                                ? "border-accent bg-[var(--accent-soft)]"
                                : "border-hairline bg-surface-2/45 hover:bg-[var(--bg-hover)]"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[13px] font-semibold text-primary">
                                {c.name}
                              </span>
                              {selected && <Check className="w-3.5 h-3.5 text-accent" />}
                            </div>
                            <div className="text-[11.5px] text-muted mt-0.5">{c.desc}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Size & Position Controls */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-[12.5px] font-medium text-secondary">体型尺寸</label>
                      <div className="studio-segment w-full grid grid-cols-3">
                        {(
                          [
                            { id: "sm" as DesktopPetSize, label: "小巧" },
                            { id: "md" as DesktopPetSize, label: "标准" },
                            { id: "lg" as DesktopPetSize, label: "醒目" },
                          ] as const
                        ).map((sz) => (
                          <button
                            key={sz.id}
                            type="button"
                            data-active={activePet.size === sz.id}
                            onClick={() => void handleUpdateDesktopPet({ size: sz.id })}
                            className="studio-segment-item !py-1.5 !text-[12.5px]"
                          >
                            {sz.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[12.5px] font-medium text-secondary">
                        不透明度 ({Math.round((activePet.opacity ?? 1) * 100)}%)
                      </label>
                      <div className="h-9 px-3 rounded-xl bg-surface-2/60 border border-hairline flex items-center gap-3">
                        <input
                          type="range"
                          min={50}
                          max={100}
                          step={5}
                          value={Math.round((activePet.opacity ?? 1) * 100)}
                          onChange={(e) =>
                            void handleUpdateDesktopPet({
                              opacity: Math.max(0.5, Math.min(1, Number(e.target.value) / 100)),
                            })
                          }
                          className="w-full accent-[var(--accent)] cursor-pointer"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="divide-y divide-[var(--border-hairline)] border-t border-b border-hairline">
                    <SwitchRow
                      title="定时与贴心提醒摇铃动效"
                      desc="当定时任务或主动捕捉的日程到点触发时，灵宠跃起摇响金铃并悬停提醒卡片"
                      checked={activePet.notifyReminders !== false}
                      onChange={(v) => void handleUpdateDesktopPet({ notifyReminders: v })}
                    />
                    <SwitchRow
                      title="微信新消息气泡动效"
                      desc="收到微信新消息时灵宠开心弹跳并冒出对话预览气泡，点击气泡直接打开该聊天"
                      checked={activePet.notifyIncoming !== false}
                      onChange={(v) => void handleUpdateDesktopPet({ notifyIncoming: v })}
                    />
                    <SwitchRow
                      title="后台任务与思考状态光环"
                      desc="AI 正在回复或运行后台 Subagent 时，灵宠实时显示运转光环与任务计数"
                      checked={activePet.showTaskStatus !== false}
                      onChange={(v) => void handleUpdateDesktopPet({ showTaskStatus: v })}
                    />
                    <SwitchRow
                      title="锁定桌面位置"
                      desc="开启后防止误拖拽移动灵宠位置（仍可点击抚摸、右键呼出菜单与点开提醒气泡）"
                      checked={Boolean(activePet.locked)}
                      onChange={(v) => void handleUpdateDesktopPet({ locked: v })}
                    />
                  </div>

                  {/* Quick Effect Preview Buttons */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handlePreviewPetEffect("reminder")}
                        className="studio-btn studio-btn-secondary h-8 px-3 text-[12px]"
                      >
                        <Bell className="w-3.5 h-3.5 text-amber-tone" />
                        <span>预览到点提醒动效</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handlePreviewPetEffect("message")}
                        className="studio-btn studio-btn-secondary h-8 px-3 text-[12px]"
                      >
                        <MessageCircle className="w-3.5 h-3.5 text-emerald-tone" />
                        <span>预览新消息冒泡</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!window.studio?.startDesktopPetTimer) {
                            onNotify("info", "预览模式：将在桌宠开启 25 分钟番茄专注");
                            return;
                          }
                          const res = await window.studio.startDesktopPetTimer(
                            25,
                            "25 分钟番茄专注",
                          );
                          if (res.ok && res.active) {
                            onNotify("success", "已在桌面灵宠开启 25 分钟番茄专注（右键灵宠可管理）");
                          }
                        }}
                        className="studio-btn studio-btn-secondary h-8 px-3 text-[12px]"
                      >
                        <Timer className="w-3.5 h-3.5 text-accent" />
                        <span>开启 25 分番茄钟</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleResetPetPosition()}
                      className="studio-btn studio-btn-ghost h-8 px-2.5 text-[12px]"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>归位到右下角</span>
                    </button>
                  </div>
                </div>
              </section>

              {/* macOS Desktop Integration Card */}
              <section className="studio-card px-5 py-2 divide-y divide-[var(--border-hairline)]">
                <div className="flex flex-wrap items-center justify-between gap-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] font-medium text-primary">
                      人工回复后防抢话暂停
                    </div>
                    <div className="text-[12.5px] text-muted mt-0.5">
                      手动发消息后该会话自动暂停 AI 接管的分钟数（0 为不暂停）
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <NumericInput
                      min={0}
                      max={1440}
                      value={draft.manualSendPauseMinutes ?? 10}
                      onChange={(manualSendPauseMinutes) =>
                        setDraft({ ...draft, manualSendPauseMinutes })
                      }
                      className="studio-input w-24 h-9 px-3 text-[13px] font-mono text-right"
                    />
                    <span className="text-[12.5px] text-muted">分钟</span>
                  </div>
                </div>

                <SwitchRow
                  title="新消息桌面弹窗"
                  desc="收到微信新消息时，后台弹出右上角悬浮提醒并跳动 Dock 图标，点击直达会话（即时生效）"
                  checked={draft.desktopNotifications ?? true}
                  onChange={(v) =>
                    void handleToggleDesktopSwitch("desktopNotifications", v)
                  }
                />

                <SwitchRow
                  title="新消息提示音"
                  desc="收到新消息时播放 macOS 提示音，当前正在查看该会话时自动静音（即时生效）"
                  checked={draft.notificationSound ?? true}
                  onChange={(v) =>
                    void handleToggleDesktopSwitch("notificationSound", v)
                  }
                />

                <div className="flex flex-wrap items-center justify-between gap-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] font-medium text-primary flex items-center gap-1.5">
                      <Bell className="w-3.5 h-3.5 text-accent" />
                      <span>立即试听与预览弹窗</span>
                    </div>
                    <div className="text-[12.5px] text-muted mt-0.5">
                      触发一次真实提示音与右上角悬浮通知卡片，确认音量与弹出效果
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleTestNotification()}
                    className="studio-btn studio-btn-secondary h-9 px-3.5 text-[12.5px] shrink-0"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>测试提示音与弹窗</span>
                  </button>
                </div>

                <SwitchRow
                  title="登录 macOS 时自动启动"
                  desc="开机登录系统后自动启动应用（切换后即时生效）"
                  checked={Boolean(draft.openAtLogin)}
                  onChange={(next) => void handleToggleOpenAtLogin(next)}
                />
              </section>

              {/* Owner Full Access & macOS System Permissions Card */}
              <section className="studio-card overflow-hidden">
                <div className="px-5 py-3.5 border-b border-hairline flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <ShieldCheck className="w-4 h-4 text-amber-tone shrink-0" />
                    <span className="text-[13.5px] font-medium text-primary truncate">
                      主人 (Owner) 操控本机与 macOS 系统授权
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void refreshMacPermissions()}
                    disabled={checkingPerms}
                    className="studio-btn studio-btn-ghost h-7 px-2.5 text-[12px] shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${checkingPerms ? "animate-spin" : ""}`} />
                    <span>重新检测</span>
                  </button>
                </div>

                <div className="px-5 py-2 divide-y divide-[var(--border-hairline)]">
                  <SwitchRow
                    title="主人 (Owner) 全权控制本机（Full Access）"
                    desc="开启后，Owner 会话与后台 Subagent 免确认、无沙箱运行（Codex --dangerously-bypass-approvals-and-sandbox / Claude & AGY 跳过权限弹窗），且允许回传本机任意截图与文件；Friend / Guest 仍保持严格沙箱隔离（即时生效）"
                    checked={draft.ownerFullAccess !== false}
                    onChange={(v) => void handleToggleDesktopSwitch("ownerFullAccess", v)}
                  />

                  {(!macPerms || macPerms.platform === "darwin") && (
                    <div className="py-3.5 space-y-2.5">
                      <div className="text-[12.5px] text-muted leading-relaxed">
                        macOS 权限按实际截图链路区分。主应用自有窗口使用 Electron capturePage，外部窗口（微信、cmux 等）由 /usr/sbin/screencapture 读取，需要在「屏幕录制」中勾选当前安装的 WeChat Agent Studio，并在授权后重启应用：
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {/* Screen Recording */}
                        <div className="p-3 rounded-xl bg-surface-2/50 border border-hairline flex items-center justify-between gap-3">
                          <div className="min-w-0 flex items-center gap-2.5">
                            <Monitor className="w-4 h-4 text-accent shrink-0" />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[13px] font-medium text-primary">
                                  屏幕录制
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[11px] font-medium ${
                                    macPerms?.screenRecording === "granted"
                                      ? "bg-[var(--emerald-soft)] text-emerald-tone"
                                      : "bg-[var(--amber-soft)] text-amber-tone"
                                  }`}
                                >
                                  {macPerms?.screenRecording === "granted" ? "已授权" : "未授权"}
                                </span>
                              </div>
                              <div className="text-[12px] text-muted truncate mt-0.5">
                                截屏、查看当前电脑画面
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleRequestMacPermission("screen")}
                            className="studio-btn studio-btn-secondary h-8 px-2.5 text-[12px] shrink-0"
                          >
                            <span>{macPerms?.screenRecording === "granted" ? "设置" : "去授权"}</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        </div>

                        {/* Accessibility */}
                        <div className="p-3 rounded-xl bg-surface-2/50 border border-hairline flex items-center justify-between gap-3">
                          <div className="min-w-0 flex items-center gap-2.5">
                            <Terminal className="w-4 h-4 text-accent shrink-0" />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[13px] font-medium text-primary">
                                  辅助功能
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[11px] font-medium ${
                                    macPerms?.accessibility
                                      ? "bg-[var(--emerald-soft)] text-emerald-tone"
                                      : "bg-[var(--amber-soft)] text-amber-tone"
                                  }`}
                                >
                                  {macPerms?.accessibility ? "已授权" : "未授权"}
                                </span>
                              </div>
                              <div className="text-[12px] text-muted truncate mt-0.5">
                                控制窗口、键盘快捷键与鼠标
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleRequestMacPermission("accessibility")}
                            className="studio-btn studio-btn-secondary h-8 px-2.5 text-[12px] shrink-0"
                          >
                            <span>{macPerms?.accessibility ? "设置" : "去授权"}</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        </div>

                        {/* Full Disk Access */}
                        <div className="p-3 rounded-xl bg-surface-2/50 border border-hairline flex items-center justify-between gap-3">
                          <div className="min-w-0 flex items-center gap-2.5">
                            <FolderLock className="w-4 h-4 text-accent shrink-0" />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[13px] font-medium text-primary">
                                  完全磁盘访问
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[11px] font-medium ${
                                    macPerms?.fullDiskAccess
                                      ? "bg-[var(--emerald-soft)] text-emerald-tone"
                                      : "bg-[var(--amber-soft)] text-amber-tone"
                                  }`}
                                >
                                  {macPerms?.fullDiskAccess ? "已授权" : "未授权"}
                                </span>
                              </div>
                              <div className="text-[12px] text-muted truncate mt-0.5">
                                免弹窗读写桌面、文稿与下载
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleRequestMacPermission("fullDisk")}
                            className="studio-btn studio-btn-secondary h-8 px-2.5 text-[12px] shrink-0"
                          >
                            <span>{macPerms?.fullDiskAccess ? "设置" : "去授权"}</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        </div>

                        {/* Automation */}
                        <div className="p-3 rounded-xl bg-surface-2/50 border border-hairline flex items-center justify-between gap-3">
                          <div className="min-w-0 flex items-center gap-2.5">
                            <Sparkles className="w-4 h-4 text-accent shrink-0" />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[13px] font-medium text-primary">
                                  自动化控制
                                </span>
                                <span className="px-1.5 py-0.5 rounded text-[11px] font-medium bg-surface-3 text-secondary">
                                  按应用授权
                                </span>
                              </div>
                              <div className="text-[12px] text-muted truncate mt-0.5">
                                AppleScript 控制应用与系统设置
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleRequestMacPermission("automation")}
                            className="studio-btn studio-btn-secondary h-8 px-2.5 text-[12px] shrink-0"
                          >
                            <span>去设置</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      <p className="text-[12px] text-faint">
                        提示：在系统设置中勾选「屏幕录制」或「完全磁盘访问」后，macOS 可能会提示重启一次 WeChat Agent Studio 才能生效。
                      </p>
                    </div>
                  )}
                </div>
              </section>
            </>
          )}
        </div>
      </div>

      {/* Fullscreen Moment Photo Lightbox */}
      {lightboxPhoto && (() => {
        const currentPhoto =
          momentPhotos[`${lightboxPhoto.postId}:${lightboxPhoto.index}`];
        return (
          <div
            className="fixed inset-0 z-[70] flex flex-col items-center justify-center bg-black/80 backdrop-blur-sm p-6 animate-fade-up"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setLightboxPhoto(null);
            }}
          >
            <div
              className="w-full max-w-4xl flex items-center justify-between gap-4 pb-3 text-white/90"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-[14px] font-medium truncate">
                  {lightboxPhoto.authorLabel}
                </span>
                <span className="px-2 py-0.5 rounded bg-white/10 text-[12px] font-mono text-white/80 shrink-0">
                  {lightboxPhoto.index + 1} / {lightboxPhoto.total}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
                aria-label="关闭大图预览"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div
              className="relative flex-1 w-full flex items-center justify-center min-h-0"
              onClick={(e) => e.stopPropagation()}
            >
              {lightboxPhoto.total > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    const nextIdx =
                      (lightboxPhoto.index - 1 + lightboxPhoto.total) %
                      lightboxPhoto.total;
                    setLightboxPhoto((prev) =>
                      prev ? { ...prev, index: nextIdx } : null,
                    );
                    void loadMomentPhoto(lightboxPhoto.postId, nextIdx);
                  }}
                  className="absolute left-2 sm:left-4 z-10 p-2.5 rounded-full bg-black/50 hover:bg-black/75 border border-white/15 text-white transition-colors"
                  aria-label="上一张"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}

              {currentPhoto?.dataUrl ? (
                <img
                  src={currentPhoto.dataUrl}
                  alt={`${lightboxPhoto.authorLabel} 配图 ${lightboxPhoto.index + 1}`}
                  className="max-w-[88vw] max-h-[80vh] object-contain rounded-xl shadow-2xl border border-white/10"
                />
              ) : currentPhoto?.loading ? (
                <div className="flex flex-col items-center gap-2 text-white/80">
                  <Loader2 className="w-6 h-6 animate-spin" />
                  <span className="text-[13px]">正在加载原图…</span>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-3 text-white/80">
                  <span className="text-[13px]">
                    {currentPhoto?.error || "图片尚未加载"}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void loadMomentPhoto(
                        lightboxPhoto.postId,
                        lightboxPhoto.index,
                        true,
                      )
                    }
                    className="studio-btn studio-btn-secondary h-8 px-3 text-[12.5px]"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>重新加载</span>
                  </button>
                </div>
              )}

              {lightboxPhoto.total > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    const nextIdx =
                      (lightboxPhoto.index + 1) % lightboxPhoto.total;
                    setLightboxPhoto((prev) =>
                      prev ? { ...prev, index: nextIdx } : null,
                    );
                    void loadMomentPhoto(lightboxPhoto.postId, nextIdx);
                  }}
                  className="absolute right-2 sm:right-4 z-10 p-2.5 rounded-full bg-black/50 hover:bg-black/75 border border-white/15 text-white transition-colors"
                  aria-label="下一张"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}
            </div>
          </div>
        );
      })()}
    </div>
  );
};
