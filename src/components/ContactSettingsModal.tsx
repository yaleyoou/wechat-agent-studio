import React, { useEffect, useMemo, useState } from "react";
import {
  Bell,
  BookOpenText,
  Check,
  Copy,
  Cpu,
  Heart,
  Loader2,
  PauseCircle,
  Pencil,
  PlayCircle,
  Repeat,
  RotateCcw,
  Shield,
  Sparkles,
  X,
} from "lucide-react";
import type {
  AgentConfig,
  ProviderProfile,
  ScheduledTasksConfig,
  ThreadRole,
  WeChatChat,
} from "@shared/types";
import { ContactAvatar } from "./ContactAvatar";
import { HARNESS_LABELS } from "./Sidebar";
import { RBAC_META, RBAC_OPTIONS, type RbacRoleState } from "./ChatWorkbench";

interface ContactSettingsTarget {
  id: string;
  displayName: string;
  kind: "direct" | "group";
}

interface ContactSettingsModalProps {
  chat: ContactSettingsTarget | null;
  displayName: string;
  role: RbacRoleState;
  agentConfig: AgentConfig;
  chats: WeChatChat[];
  providers: ProviderProfile[];
  nowMs: number;
  onClose: () => void;
  onSetRole: (role: RbacRoleState) => Promise<void>;
  onPauseThread: (threadId: string, minutes: number | "forever") => Promise<void>;
  onResetContext: (threadId: string) => Promise<void>;
  onUpdateAgentConfig: (patch: Partial<AgentConfig>) => Promise<boolean | void>;
  onOpenPersonMemory?: (threadId: string) => void;
  onOpenRename: () => void;
  onOpenModelOverride?: () => void;
  onNotify: (level: "info" | "success" | "warn" | "error", text: string) => void;
}

const DEFAULT_SCHEDULED_CFG: ScheduledTasksConfig = {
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
};

function formatPauseBrief(pausedUntil: number | undefined, nowMs: number): string | null {
  if (!pausedUntil || pausedUntil <= nowMs) return null;
  const remainingMs = pausedUntil - nowMs;
  if (remainingMs > 365 * 24 * 60 * 60 * 1000) return "一直暂停中";
  const mins = Math.max(1, Math.ceil(remainingMs / 60_000));
  if (mins < 60) return `已暂停 · 剩 ${mins} 分钟`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `已暂停 · 剩 ${hrs} 小时 ${rem} 分` : `已暂停 · 剩 ${hrs} 小时`;
}

export const ContactSettingsModal: React.FC<ContactSettingsModalProps> = ({
  chat,
  displayName,
  role,
  agentConfig,
  chats,
  providers,
  nowMs,
  onClose,
  onSetRole,
  onPauseThread,
  onResetContext,
  onUpdateAgentConfig,
  onOpenPersonMemory,
  onOpenRename,
  onOpenModelOverride,
  onNotify,
}) => {
  const [copied, setCopied] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    setCopied(false);
    setConfirmReset(false);
    setBusyKey(null);
  }, [chat?.id]);

  useEffect(() => {
    if (!chat) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [chat, onClose]);

  useEffect(() => {
    if (!confirmReset) return;
    const t = window.setTimeout(() => setConfirmReset(false), 3500);
    return () => window.clearTimeout(t);
  }, [confirmReset]);

  const schCfg: ScheduledTasksConfig = useMemo(
    () => ({
      ...DEFAULT_SCHEDULED_CFG,
      ...(agentConfig.scheduledTasks || {}),
    }),
    [agentConfig.scheduledTasks],
  );

  // Collect all known Friend thread IDs so switching from "all_friends" -> "selected" preserves peers cleanly
  const allFriendThreadIds = useMemo(() => {
    const ids = new Set<string>();
    const roles = agentConfig.threadRoles || {};
    for (const id of agentConfig.allowDirectThreads || []) {
      const r: ThreadRole = roles[id] || "friend";
      if (r === "friend") ids.add(id);
    }
    for (const id of agentConfig.allowGroupThreads || []) {
      const r: ThreadRole = roles[id] || "guest";
      if (r === "friend") ids.add(id);
    }
    for (const [id, r] of Object.entries(roles)) {
      if (r === "friend") ids.add(id);
    }
    for (const c of chats) {
      if (c.kind === "direct" && agentConfig.allowAllDirect) {
        const r = roles[c.id];
        if (r === "friend") ids.add(c.id);
      }
    }
    return Array.from(ids);
  }, [agentConfig, chats]);

  if (!chat) return null;

  const isGroup = chat.kind === "group" || chat.id.endsWith("@chatroom");
  const isOwner = role === "owner";
  const isIgnored = role === "ignore";
  const roleMeta = RBAC_META[role];
  const pauseLabel = formatPauseBrief(agentConfig.pausedThreads?.[chat.id], nowMs);

  const reminderThreads = schCfg.reminderThreads || [];
  const recurringThreads = schCfg.recurringThreads || [];
  const reminderScope = schCfg.reminderScope || "all_friends";
  const recurringScope = schCfg.recurringScope || "all_allowed";

  const reminderAllowed = isOwner
    ? schCfg.enabled !== false
    : !isIgnored &&
      schCfg.enabled !== false &&
      schCfg.allowFriendReminders !== false &&
      (reminderScope === "selected"
        ? reminderThreads.includes(chat.id)
        : role === "friend" || reminderThreads.includes(chat.id));

  const recurringAllowed = isOwner
    ? schCfg.enabled !== false
    : reminderAllowed &&
      schCfg.allowFriendRecurring !== false &&
      (recurringScope === "selected" ? recurringThreads.includes(chat.id) : true);

  const proactiveAllowed = (agentConfig.proactive?.threads || []).includes(chat.id);
  const momentsAllowed = (agentConfig.moments?.allowAuthors || []).includes(chat.id);

  // Compute effective model summary
  const threadOv = agentConfig.threadOverrides?.[chat.id];
  const roleOv = !isIgnored ? agentConfig.threadOverrides?.[`role:${role}`] : undefined;
  const effectiveHarness = threadOv?.harness || roleOv?.harness || agentConfig.activeHarness;
  const effectiveProviderId =
    threadOv?.providerId ||
    roleOv?.providerId ||
    agentConfig.activeProviderIds?.[effectiveHarness];
  const effectiveProvider = providers.find((p) => p.id === effectiveProviderId);
  const effectiveModel = threadOv?.model || roleOv?.model || effectiveProvider?.model || "";
  const effectiveEffort =
    threadOv?.reasoningEffort || roleOv?.reasoningEffort || effectiveProvider?.reasoningEffort || "";
  const modelSourceTag = threadOv
    ? "本会话专属覆盖"
    : roleOv
      ? `继承 ${roleMeta.short} 角色分流`
      : "继承全局默认";
  const modelSummary = [
    HARNESS_LABELS[effectiveHarness]?.short || effectiveHarness,
    effectiveModel || "默认模型",
    effectiveEffort,
  ]
    .filter(Boolean)
    .join(" · ");

  const handleCopyId = async () => {
    try {
      await navigator.clipboard.writeText(chat.id);
      setCopied(true);
      onNotify("success", `已复制微信 ID：${chat.id}`);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify("error", "复制失败");
    }
  };

  const handleToggleReminder = async () => {
    if (isOwner || isIgnored || busyKey) return;
    setBusyKey("reminder");
    try {
      const nextAllow = !reminderAllowed;
      if (nextAllow) {
        const nextThreads = Array.from(new Set([...reminderThreads, chat.id]));
        const needThreadList = reminderScope === "selected" || role === "guest";
        await onUpdateAgentConfig({
          scheduledTasks: {
            ...schCfg,
            enabled: true,
            allowFriendReminders: true,
            ...(needThreadList ? { reminderThreads: nextThreads } : {}),
          },
        });
        onNotify("success", `已为「${displayName}」开启定时提醒权限`);
      } else {
        if (reminderScope === "selected" || role === "guest") {
          await onUpdateAgentConfig({
            scheduledTasks: {
              ...schCfg,
              reminderThreads: reminderThreads.filter((id) => id !== chat.id),
              recurringThreads: recurringThreads.filter((id) => id !== chat.id),
            },
          });
        } else {
          // Currently "all_friends" and disabling a Friend: switch to "selected" keeping all other Friends
          const kept = Array.from(new Set([...allFriendThreadIds, ...reminderThreads])).filter(
            (id) => id !== chat.id,
          );
          await onUpdateAgentConfig({
            scheduledTasks: {
              ...schCfg,
              reminderScope: "selected",
              reminderThreads: kept,
              recurringThreads: recurringThreads.filter((id) => id !== chat.id),
            },
          });
        }
        onNotify("info", `已关闭「${displayName}」的定时提醒权限`);
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleRecurring = async () => {
    if (isOwner || isIgnored || busyKey) return;
    setBusyKey("recurring");
    try {
      const nextAllow = !recurringAllowed;
      if (nextAllow) {
        const nextReminderThreads =
          reminderScope === "selected" || role === "guest"
            ? Array.from(new Set([...reminderThreads, chat.id]))
            : reminderThreads;
        const nextRecurringThreads =
          recurringScope === "selected"
            ? Array.from(new Set([...recurringThreads, chat.id]))
            : recurringThreads;
        await onUpdateAgentConfig({
          scheduledTasks: {
            ...schCfg,
            enabled: true,
            allowFriendReminders: true,
            reminderThreads: nextReminderThreads,
            allowFriendRecurring: true,
            recurringThreads: nextRecurringThreads,
          },
        });
        onNotify("success", `已为「${displayName}」开启周期性定时提醒`);
      } else {
        if (recurringScope === "selected") {
          await onUpdateAgentConfig({
            scheduledTasks: {
              ...schCfg,
              recurringThreads: recurringThreads.filter((id) => id !== chat.id),
            },
          });
        } else {
          // Currently "all_allowed": switch to "selected" preserving all other currently allowed peers
          const baseAllowed =
            reminderScope === "selected"
              ? reminderThreads
              : Array.from(new Set([...allFriendThreadIds, ...reminderThreads]));
          const kept = baseAllowed.filter((id) => id !== chat.id);
          await onUpdateAgentConfig({
            scheduledTasks: {
              ...schCfg,
              recurringScope: "selected",
              recurringThreads: kept,
            },
          });
        }
        onNotify("info", `已关闭「${displayName}」的周期性定时提醒`);
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleProactive = async () => {
    if (isGroup || busyKey) return;
    setBusyKey("proactive");
    try {
      const cur = agentConfig.proactive?.threads || [];
      const next = proactiveAllowed
        ? cur.filter((id) => id !== chat.id)
        : Array.from(new Set([...cur, chat.id]));
      await onUpdateAgentConfig({
        proactive: {
          ...agentConfig.proactive,
          threads: next,
        },
      });
      onNotify(
        proactiveAllowed ? "info" : "success",
        proactiveAllowed
          ? `已将「${displayName}」移出主动聊天名单`
          : `已允许 AI 主动找「${displayName}」聊天`,
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleEnableGlobalProactive = async () => {
    if (busyKey) return;
    setBusyKey("proactive-global");
    try {
      await onUpdateAgentConfig({
        proactive: {
          ...agentConfig.proactive,
          enabled: true,
        },
      });
      onNotify("success", "已开启全局主动聊天总开关");
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleMoments = async () => {
    if (isGroup || busyKey) return;
    setBusyKey("moments");
    try {
      const cur = agentConfig.moments?.allowAuthors || [];
      const next = momentsAllowed
        ? cur.filter((id) => id !== chat.id)
        : Array.from(new Set([...cur, chat.id]));
      await onUpdateAgentConfig({
        moments: {
          ...agentConfig.moments,
          allowAuthors: next,
        },
      });
      onNotify(
        momentsAllowed ? "info" : "success",
        momentsAllowed
          ? `已将「${displayName}」移出朋友圈自动互动名单`
          : `已允许自动点赞/评论「${displayName}」的朋友圈`,
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleEnableGlobalMoments = async () => {
    if (busyKey) return;
    setBusyKey("moments-global");
    try {
      await onUpdateAgentConfig({
        moments: {
          ...agentConfig.moments,
          enabled: true,
        },
      });
      onNotify("success", "已开启全局朋友圈自动互动总开关");
    } finally {
      setBusyKey(null);
    }
  };

  const handlePauseAction = async (minutes: number | "forever") => {
    if (busyKey) return;
    setBusyKey(`pause:${minutes}`);
    try {
      await onPauseThread(chat.id, minutes);
    } finally {
      setBusyKey(null);
    }
  };

  const handleResetClick = async () => {
    if (busyKey) return;
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setConfirmReset(false);
    setBusyKey("reset");
    try {
      await onResetContext(chat.id);
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[68] bg-[var(--bg-backdrop)] backdrop-blur-[3px] flex items-center justify-center p-4 animate-fade-up"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-[540px] max-h-[86vh] flex flex-col rounded-2xl bg-surface border border-strong overflow-hidden"
        style={{ boxShadow: "var(--shadow-modal)" }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Identity Header */}
        <div className="px-5 py-4 border-b border-hairline flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <ContactAvatar
              contactId={chat.id}
              name={displayName}
              kind={isGroup ? "group" : "direct"}
              sizeClass="w-10 h-10"
              roundedClass="rounded-xl"
              singleChar
              eager
              fallbackClassName="bg-surface-2 text-[14px] font-semibold text-secondary border border-hairline"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-[15px] font-semibold text-primary truncate">
                  {displayName}
                </h3>
                <span className="px-1.5 py-0.5 rounded bg-surface-2 text-[11px] text-muted shrink-0">
                  {isGroup ? "群聊" : "私聊"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyId()}
                className="mt-0.5 inline-flex items-center gap-1.5 text-[12px] font-mono text-faint hover:text-primary transition-colors max-w-full"
                title="点击复制微信 ID"
              >
                <span className="truncate">{chat.id}</span>
                {copied ? (
                  <Check className="w-3 h-3 text-emerald-500 shrink-0" />
                ) : (
                  <Copy className="w-3 h-3 shrink-0 opacity-60" />
                )}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenPersonMemory && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPersonMemory(chat.id);
                }}
                className="studio-btn studio-btn-secondary h-8 px-3 text-[12.5px]"
              >
                <BookOpenText className="w-3.5 h-3.5 text-accent" />
                <span>专属记忆</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenRename();
              }}
              className="studio-btn studio-btn-ghost w-8 h-8 p-0"
              title="重命名 / 改备注"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="studio-btn studio-btn-ghost w-8 h-8 p-0"
              aria-label="关闭"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Per-Contact Settings Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Section 1: RBAC Role */}
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-primary">
                <Shield className="w-3.5 h-3.5 text-accent" />
                <span>白名单权限角色</span>
              </span>
              <span className="text-[12px] text-muted truncate">{roleMeta.desc}</span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {RBAC_OPTIONS.map((opt) => {
                const active = role === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={busyKey === "role"}
                    onClick={async () => {
                      if (active) return;
                      setBusyKey("role");
                      try {
                        await onSetRole(opt.value);
                      } finally {
                        setBusyKey(null);
                      }
                    }}
                    className={`py-2 px-2 rounded-xl border text-[12.5px] font-medium transition-all flex items-center justify-center gap-1.5 ${
                      active
                        ? `${opt.pillClass} border-[var(--accent-border)] shadow-xs`
                        : "bg-surface-2/50 border-hairline text-muted hover:text-primary hover:border-strong"
                    }`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${opt.dotClass}`} />
                    <span>{opt.short}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Section 2: AI Auto-Reply Pause Control */}
          <section className="p-3.5 rounded-xl bg-surface-2/45 border border-hairline space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-primary">
                <PauseCircle className="w-3.5 h-3.5 text-muted" />
                <span>AI 自动回复接管</span>
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11.5px] font-medium ${
                  pauseLabel
                    ? "bg-[var(--amber-soft)] text-amber-tone"
                    : isIgnored
                      ? "bg-surface-2 text-muted"
                      : "bg-[var(--emerald-soft)] text-emerald-tone"
                }`}
              >
                {pauseLabel || (isIgnored ? "未加入白名单" : "正常接管中")}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {pauseLabel && (
                <button
                  type="button"
                  disabled={Boolean(busyKey)}
                  onClick={() => void handlePauseAction(0)}
                  className="studio-btn h-7 px-2.5 text-[12px] bg-[var(--emerald-soft)] text-emerald-tone hover:brightness-95"
                >
                  <PlayCircle className="w-3.5 h-3.5" />
                  <span>立即恢复</span>
                </button>
              )}
              {(
                [
                  { val: 15 as const, label: "暂停 15 分钟" },
                  { val: 60 as const, label: "暂停 1 小时" },
                  { val: "forever" as const, label: "一直暂停" },
                ] as const
              ).map((item) => (
                <button
                  key={String(item.val)}
                  type="button"
                  disabled={Boolean(busyKey)}
                  onClick={() => void handlePauseAction(item.val)}
                  className="studio-btn studio-btn-secondary h-7 px-2.5 text-[12px]"
                >
                  {busyKey === `pause:${item.val}` && (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  )}
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          </section>

          {/* Section 3: Per-Contact Automation Permissions */}
          <section className="rounded-xl bg-surface-2/45 border border-hairline px-4 py-1 divide-y divide-[var(--border-hairline)]">
            {/* Scheduled Reminder */}
            <div className="py-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-[13px] font-medium text-primary">
                  <Bell className="w-3.5 h-3.5 text-accent shrink-0" />
                  <span>定时提醒权限</span>
                  {isOwner && (
                    <span className="px-1.5 py-0.2 rounded bg-[var(--amber-soft)] text-amber-tone text-[11px]">
                      主人默认全开
                    </span>
                  )}
                </div>
                <div className="text-[12px] text-muted mt-0.5">
                  {isIgnored
                    ? "需先加入白名单才可为 TA 设置定时提醒"
                    : "允许 TA 让你定一次性提醒，或聊到重要日程时提前贴心提醒"}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={reminderAllowed}
                disabled={isOwner || isIgnored || Boolean(busyKey)}
                onClick={() => void handleToggleReminder()}
                className={`w-10 h-[22px] rounded-full p-[3px] transition-colors shrink-0 disabled:opacity-45 ${
                  reminderAllowed ? "bg-emerald-500" : "bg-surface-3"
                }`}
              >
                <span
                  className={`block w-4 h-4 rounded-full bg-white shadow transform transition-transform ${
                    reminderAllowed ? "translate-x-[18px]" : "translate-x-0"
                  }`}
                />
              </button>
            </div>

            {/* Recurring Scheduled Reminder */}
            <div className="py-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-[13px] font-medium text-primary">
                  <Repeat className="w-3.5 h-3.5 text-accent shrink-0" />
                  <span>周期性定时任务</span>
                </div>
                <div className="text-[12px] text-muted mt-0.5">
                  {isOwner
                    ? "主人默认支持任意一次性与周期性定时任务"
                    : isIgnored
                      ? "需先加入白名单"
                      : "允许 TA 设定每天 / 工作日 / 每周重复提醒（如每天十点喊看书）"}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={recurringAllowed}
                disabled={isOwner || isIgnored || Boolean(busyKey)}
                onClick={() => void handleToggleRecurring()}
                className={`w-10 h-[22px] rounded-full p-[3px] transition-colors shrink-0 disabled:opacity-45 ${
                  recurringAllowed ? "bg-emerald-500" : "bg-surface-3"
                }`}
              >
                <span
                  className={`block w-4 h-4 rounded-full bg-white shadow transform transition-transform ${
                    recurringAllowed ? "translate-x-[18px]" : "translate-x-0"
                  }`}
                />
              </button>
            </div>

            {/* Proactive Check-in (Direct only) */}
            {!isGroup && (
              <div className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-[13px] font-medium text-primary">
                    <Sparkles className="w-3.5 h-3.5 text-amber-tone shrink-0" />
                    <span>允许 AI 主动找 TA 聊天</span>
                  </div>
                  <div className="text-[12px] text-muted mt-0.5 flex flex-wrap items-center gap-1.5">
                    <span>长时间没联系时在活跃时段自然冒泡问候</span>
                    {proactiveAllowed && !agentConfig.proactive?.enabled && (
                      <button
                        type="button"
                        onClick={() => void handleEnableGlobalProactive()}
                        className="text-amber-tone underline underline-offset-2 hover:opacity-80"
                      >
                        全局总开关未开 · 点此开启
                      </button>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={proactiveAllowed}
                  disabled={Boolean(busyKey)}
                  onClick={() => void handleToggleProactive()}
                  className={`w-10 h-[22px] rounded-full p-[3px] transition-colors shrink-0 disabled:opacity-45 ${
                    proactiveAllowed ? "bg-emerald-500" : "bg-surface-3"
                  }`}
                >
                  <span
                    className={`block w-4 h-4 rounded-full bg-white shadow transform transition-transform ${
                      proactiveAllowed ? "translate-x-[18px]" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>
            )}

            {/* Moments Interaction (Direct only) */}
            {!isGroup && (
              <div className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-[13px] font-medium text-primary">
                    <Heart className="w-3.5 h-3.5 text-rose-tone shrink-0" />
                    <span>朋友圈自动点赞与评论</span>
                  </div>
                  <div className="text-[12px] text-muted mt-0.5 flex flex-wrap items-center gap-1.5">
                    <span>TA 发新朋友圈时自动参与点赞或拟人评论</span>
                    {momentsAllowed && !agentConfig.moments?.enabled && (
                      <button
                        type="button"
                        onClick={() => void handleEnableGlobalMoments()}
                        className="text-amber-tone underline underline-offset-2 hover:opacity-80"
                      >
                        全局总开关未开 · 点此开启
                      </button>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={momentsAllowed}
                  disabled={Boolean(busyKey)}
                  onClick={() => void handleToggleMoments()}
                  className={`w-10 h-[22px] rounded-full p-[3px] transition-colors shrink-0 disabled:opacity-45 ${
                    momentsAllowed ? "bg-emerald-500" : "bg-surface-3"
                  }`}
                >
                  <span
                    className={`block w-4 h-4 rounded-full bg-white shadow transform transition-transform ${
                      momentsAllowed ? "translate-x-[18px]" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>
            )}
          </section>

          {/* Section 4: Per-Thread Model Override */}
          <section className="p-3.5 rounded-xl bg-surface-2/45 border border-hairline flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[13px] font-medium text-primary">
                <Cpu className="w-3.5 h-3.5 text-accent shrink-0" />
                <span>当前生效模型</span>
                <span className="px-1.5 py-0.2 rounded bg-surface-2 text-[11px] text-muted">
                  {modelSourceTag}
                </span>
              </div>
              <div className="text-[12.5px] font-mono text-secondary truncate mt-1">
                {modelSummary}
              </div>
            </div>
            {onOpenModelOverride && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenModelOverride();
                }}
                className="studio-btn studio-btn-secondary h-8 px-3 text-[12px] shrink-0"
              >
                单独指定模型
              </button>
            )}
          </section>

          {/* Section 5: Rare Low-Frequency Maintenance (replaces confusing "清空 AI 短期记忆") */}
          <section className="px-3.5 py-2.5 rounded-xl border border-dashed border-hairline flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[12.5px] font-medium text-secondary">
                重置底层模型会话窗口
              </div>
              <div className="text-[11.5px] text-faint mt-0.5">
                仅在对话卡死或串题时重建 CLI 会话；不会删除微信聊天记录与人物专属记忆
              </div>
            </div>
            <button
              type="button"
              disabled={busyKey === "reset"}
              onClick={() => void handleResetClick()}
              className={`studio-btn h-7 px-2.5 text-[12px] shrink-0 ${
                confirmReset
                  ? "bg-[var(--rose-soft)] text-rose-tone font-medium"
                  : "studio-btn-ghost text-muted hover:text-primary"
              }`}
            >
              {busyKey === "reset" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RotateCcw className="w-3.5 h-3.5" />
              )}
              <span>{confirmReset ? "确认重置?" : "重置窗口"}</span>
            </button>
          </section>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-hairline flex items-center justify-between gap-3 shrink-0">
          <span className="text-[12px] text-faint">所有开关修改即时保存生效</span>
          <button
            type="button"
            onClick={onClose}
            className="studio-btn studio-btn-primary h-8 px-4 text-[12.5px]"
          >
            完成
          </button>
        </div>
      </div>
    </div>
  );
};
