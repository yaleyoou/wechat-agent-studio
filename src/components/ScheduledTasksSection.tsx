import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  Bell,
  BookOpenText,
  CalendarClock,
  CheckCircle2,
  Clock,
  Cpu,
  Edit3,
  Loader2,
  Play,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import {
  ASSISTANT_THREAD_ID,
  type AgentConfig,
  type HarnessId,
  type ScheduledTask,
  type ScheduledTaskMode,
  type ScheduledTaskScheduleKind,
  type ScheduledTasksConfig,
  type UpsertScheduledTaskInput,
  type WeChatChat,
} from "@shared/types";
import { NumericInput } from "./NumericInput";

interface ScheduledTasksSectionProps {
  tasks: ScheduledTask[];
  chats: WeChatChat[];
  agentConfig: AgentConfig;
  onJumpToThread?: (threadId: string) => void;
  onOpenPersonMemory?: (threadId: string) => void;
  onPatchScheduledConfig: (patch: Partial<ScheduledTasksConfig>) => void;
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

const WEEKDAY_ITEMS: Array<{ day: number; label: string }> = [
  { day: 1, label: "一" },
  { day: 2, label: "二" },
  { day: 3, label: "三" },
  { day: 4, label: "四" },
  { day: 5, label: "五" },
  { day: 6, label: "六" },
  { day: 0, label: "日" },
];

const WEEKDAY_CN = ["日", "一", "二", "三", "四", "五", "六"];

function formatDateTimeLocalInput(ms: number): string {
  const d = new Date(ms);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}T${hh}:${mi}`;
}

function formatShortTime(ms?: number | null): string {
  if (!ms) return "—";
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return "—";
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `${mm}/${dd} ${hh}:${mi}`;
}

function formatCountdown(targetMs?: number | null, nowMs = Date.now()): string {
  if (!targetMs) return "";
  const diffSec = Math.round((targetMs - nowMs) / 1000);
  if (diffSec <= 0) return "即将触发";
  if (diffSec < 60) return `${diffSec} 秒后`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin} 分钟后`;
  const diffHours = Math.floor(diffMin / 60);
  const remMin = diffMin % 60;
  if (diffHours < 24) return remMin > 0 ? `${diffHours} 小时 ${remMin} 分后` : `${diffHours} 小时后`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays} 天后`;
}

function describeSchedule(task: ScheduledTask): string {
  const s = task.schedule;
  if (s.kind === "once") return `一次性 · ${formatShortTime(s.runAt)}`;
  if (s.kind === "daily") return `每天 ${s.timeOfDay || "09:00"}`;
  if (s.kind === "weekdays") return `工作日 ${s.timeOfDay || "09:00"}`;
  if (s.kind === "weekly") {
    const days = (s.daysOfWeek || []).map((d) => WEEKDAY_CN[d] ?? "").filter(Boolean);
    return `每周${days.join("、") || "一"} ${s.timeOfDay || "09:00"}`;
  }
  const mins = Math.max(1, Number(s.intervalMinutes) || 60);
  if (mins % 60 === 0 && mins >= 60) return `每隔 ${mins / 60} 小时`;
  return `每隔 ${mins} 分钟`;
}

interface EditorDraft {
  id?: string;
  mode: ScheduledTaskMode;
  title: string;
  content: string;
  polishWithAi: boolean;
  targetThreadId: string;
  customTarget: boolean;
  scheduleKind: ScheduledTaskScheduleKind;
  runAtLocal: string;
  timeOfDay: string;
  daysOfWeek: number[];
  intervalMinutes: number;
  harness: HarnessId | "";
  model: string;
}

export const ScheduledTasksSection: React.FC<ScheduledTasksSectionProps> = ({
  tasks,
  chats,
  agentConfig,
  onJumpToThread,
  onOpenPersonMemory,
  onPatchScheduledConfig,
  onNotify,
}) => {
  const schCfg: ScheduledTasksConfig = {
    ...DEFAULT_SCHEDULED_CFG,
    ...(agentConfig.scheduledTasks || {}),
  };

  const [filter, setFilter] = useState<"all" | "active" | "inactive">("all");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [runningId, setRunningId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [savingTask, setSavingTask] = useState(false);
  const [editor, setEditor] = useState<EditorDraft | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!confirmDeleteId) return;
    const t = window.setTimeout(() => setConfirmDeleteId(null), 3500);
    return () => window.clearTimeout(t);
  }, [confirmDeleteId]);

  useEffect(() => {
    if (!editorOpen && !confirmDeleteId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (confirmDeleteId) {
          setConfirmDeleteId(null);
          return;
        }
        if (editorOpen && !savingTask) {
          setEditorOpen(false);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editorOpen, savingTask, confirmDeleteId]);

  const chatOptions = useMemo(() => {
    const map = new Map<string, string>();
    map.set(ASSISTANT_THREAD_ID, "个人助手（本机桌面 · 无需微信）");
    const aliases = agentConfig.threadAliases || {};
    for (const c of chats) {
      map.set(c.id, aliases[c.id]?.trim() || c.displayName || c.id);
    }
    for (const [tid, role] of Object.entries(agentConfig.threadRoles || {})) {
      if (!map.has(tid)) map.set(tid, aliases[tid]?.trim() || `${tid} (${role})`);
    }
    for (const tid of [...agentConfig.allowDirectThreads, ...agentConfig.allowGroupThreads]) {
      if (!map.has(tid)) map.set(tid, aliases[tid]?.trim() || tid);
    }
    return Array.from(map.entries()).map(([id, label]) => {
      if (id === ASSISTANT_THREAD_ID) {
        return {
          id,
          label,
          role: "owner" as const,
          isOwner: true,
          isFriend: false,
        };
      }
      const role = agentConfig.threadRoles?.[id];
      return {
        id,
        label,
        role: role || (id.endsWith("@chatroom") ? "guest" : "guest"),
        isOwner: role === "owner",
        isFriend: role === "friend",
      };
    });
  }, [
    chats,
    agentConfig.threadAliases,
    agentConfig.threadRoles,
    agentConfig.allowDirectThreads,
    agentConfig.allowGroupThreads,
  ]);

  const nonOwnerContacts = useMemo(
    () =>
      chatOptions
        .filter((c) => !c.isOwner && c.id !== "filehelper")
        .sort((a, b) => Number(b.isFriend) - Number(a.isFriend) || a.label.localeCompare(b.label, "zh")),
    [chatOptions],
  );

  const reminderScope: "all_friends" | "selected" =
    schCfg.reminderScope === "selected" ? "selected" : "all_friends";
  const reminderThreads = schCfg.reminderThreads || [];
  const allowFriendRecurring = schCfg.allowFriendRecurring !== false;
  const recurringScope: "all_allowed" | "selected" =
    schCfg.recurringScope === "selected" ? "selected" : "all_allowed";
  const recurringThreads = schCfg.recurringThreads || [];

  const isContactReminderAllowed = (c: { id: string; isFriend: boolean }): boolean => {
    if (!schCfg.allowFriendReminders) return false;
    if (reminderScope === "selected") return reminderThreads.includes(c.id);
    return c.isFriend || reminderThreads.includes(c.id);
  };

  const toggleReminderThread = (threadId: string) => {
    const exists = reminderThreads.includes(threadId);
    const next = exists
      ? reminderThreads.filter((id) => id !== threadId)
      : [...reminderThreads, threadId];
    onPatchScheduledConfig({ reminderThreads: next });
  };

  const toggleRecurringThread = (threadId: string) => {
    const exists = recurringThreads.includes(threadId);
    const next = exists
      ? recurringThreads.filter((id) => id !== threadId)
      : [...recurringThreads, threadId];
    onPatchScheduledConfig({ recurringThreads: next });
  };

  const allowedReminderContacts = useMemo(
    () => nonOwnerContacts.filter((c) => isContactReminderAllowed(c)),
    [nonOwnerContacts, schCfg.allowFriendReminders, reminderScope, reminderThreads],
  );

  const defaultOwnerThreadId = useMemo(() => {
    const owner = chatOptions.find((c) => c.isOwner);
    return owner?.id || chatOptions[0]?.id || "";
  }, [chatOptions]);

  const activeCount = useMemo(
    () => tasks.filter((t) => t.enabled && t.status === "active").length,
    [tasks],
  );

  const visibleTasks = useMemo(() => {
    if (filter === "active") return tasks.filter((t) => t.enabled && t.status === "active");
    if (filter === "inactive") return tasks.filter((t) => !t.enabled || t.status !== "active");
    return tasks;
  }, [tasks, filter]);

  const openCreateModal = () => {
    setEditor({
      mode: "remind",
      title: "",
      content: "",
      polishWithAi: true,
      targetThreadId: defaultOwnerThreadId,
      customTarget: !defaultOwnerThreadId,
      scheduleKind: "once",
      runAtLocal: formatDateTimeLocalInput(Date.now() + 30 * 60_000),
      timeOfDay: "09:00",
      daysOfWeek: [1, 3, 5],
      intervalMinutes: 60,
      harness: "",
      model: "",
    });
    setEditorOpen(true);
  };

  const openEditModal = (task: ScheduledTask) => {
    const known = chatOptions.some((c) => c.id === task.targetThreadId);
    setEditor({
      id: task.id,
      mode: task.mode,
      title: task.title,
      content: task.content,
      polishWithAi: task.polishWithAi !== false,
      targetThreadId: task.targetThreadId,
      customTarget: !known,
      scheduleKind: task.schedule.kind,
      runAtLocal: formatDateTimeLocalInput(
        task.schedule.runAt && task.schedule.runAt > Date.now()
          ? task.schedule.runAt
          : Date.now() + 30 * 60_000,
      ),
      timeOfDay: task.schedule.timeOfDay || "09:00",
      daysOfWeek: task.schedule.daysOfWeek?.length ? [...task.schedule.daysOfWeek] : [1, 3, 5],
      intervalMinutes: task.schedule.intervalMinutes || 60,
      harness: task.harness || "",
      model: task.model || "",
    });
    setEditorOpen(true);
  };

  const handleSaveTask = async () => {
    if (!editor || savingTask) return;
    const cleanTarget = editor.targetThreadId.trim();
    const cleanContent = editor.content.trim();
    if (!cleanTarget) {
      onNotify("warn", "请选择或填写目标微信会话");
      return;
    }
    if (!cleanContent) {
      onNotify("warn", editor.mode === "subagent" ? "请填写任务描述" : "请填写提醒内容");
      return;
    }
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法保存定时任务");
      return;
    }

    let schedule: UpsertScheduledTaskInput["schedule"];
    if (editor.scheduleKind === "once") {
      const parsedMs = Date.parse(editor.runAtLocal);
      if (!Number.isFinite(parsedMs) || parsedMs <= Date.now() + 5_000) {
        onNotify("warn", "一次性任务的触发时间必须在当前时间之后");
        return;
      }
      schedule = { kind: "once", runAt: parsedMs };
    } else if (editor.scheduleKind === "interval") {
      const mins = Math.max(1, Math.min(10_080, Math.round(Number(editor.intervalMinutes) || 60)));
      schedule = { kind: "interval", intervalMinutes: mins };
    } else if (editor.scheduleKind === "weekly") {
      if (editor.daysOfWeek.length === 0) {
        onNotify("warn", "请至少选择一周中的一天");
        return;
      }
      schedule = {
        kind: "weekly",
        daysOfWeek: [...editor.daysOfWeek],
        timeOfDay: editor.timeOfDay || "09:00",
      };
    } else {
      schedule = {
        kind: editor.scheduleKind,
        timeOfDay: editor.timeOfDay || "09:00",
      };
    }

    const matchedChat = chatOptions.find((c) => c.id === cleanTarget);
    const payload: UpsertScheduledTaskInput = {
      ...(editor.id ? { id: editor.id } : {}),
      title: editor.title.trim() || undefined,
      content: cleanContent,
      mode: editor.mode,
      polishWithAi: editor.mode === "remind" ? editor.polishWithAi : false,
      targetThreadId: cleanTarget,
      targetLabel: matchedChat?.label,
      createdByRole: "owner",
      schedule,
      ...(editor.mode === "subagent" && editor.harness ? { harness: editor.harness } : {}),
      ...(editor.mode === "subagent" && editor.model.trim()
        ? { model: editor.model.trim() }
        : {}),
      enabled: true,
    };

    setSavingTask(true);
    try {
      await window.studio.upsertScheduledTask(payload);
      setEditorOpen(false);
      setEditor(null);
      onNotify("success", editor.id ? "定时任务已更新" : "定时任务已创建");
    } catch (err) {
      onNotify("error", `保存定时任务失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSavingTask(false);
    }
  };

  const handleToggle = async (task: ScheduledTask) => {
    if (!window.studio || busyId) return;
    setBusyId(task.id);
    try {
      await window.studio.toggleScheduledTask(task.id, !task.enabled);
      onNotify("info", !task.enabled ? `已启用「${task.title}」` : `已暂停「${task.title}」`);
    } catch (err) {
      onNotify("warn", err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (task: ScheduledTask) => {
    if (!window.studio || busyId) return;
    setConfirmDeleteId(null);
    setBusyId(task.id);
    try {
      await window.studio.deleteScheduledTask(task.id);
      onNotify("info", `已删除「${task.title}」`);
    } catch (err) {
      onNotify("error", `删除失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleRunNow = async (task: ScheduledTask) => {
    if (!window.studio || runningId) return;
    setRunningId(task.id);
    try {
      const res = await window.studio.runScheduledTaskNow(task.id);
      if (res.ok) {
        onNotify("success", res.summary || `已触发「${task.title}」`);
      } else {
        onNotify("error", res.error || "执行失败");
      }
    } catch (err) {
      onNotify("error", `执行失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setRunningId(null);
    }
  };

  const applyQuickOnceOffset = (offsetMs: number) => {
    setEditor((prev) =>
      prev ? { ...prev, runAtLocal: formatDateTimeLocalInput(Date.now() + offsetMs) } : prev,
    );
  };

  const applyQuickOnceClock = (dayOffset: number, hour: number, minute: number) => {
    const d = new Date();
    d.setDate(d.getDate() + dayOffset);
    d.setHours(hour, minute, 0, 0);
    if (d.getTime() <= Date.now() + 60_000 && dayOffset === 0) {
      d.setDate(d.getDate() + 1);
    }
    setEditor((prev) =>
      prev ? { ...prev, runAtLocal: formatDateTimeLocalInput(d.getTime()) } : prev,
    );
  };

  return (
    <div className="space-y-5">
      {/* Compact Global Scheduled Tasks Settings */}
      <section className="studio-card px-5 py-2 divide-y divide-[var(--border-hairline)]">
        <div className="flex items-center justify-between gap-4 py-3">
          <div className="min-w-0">
            <div className="text-[13.5px] font-medium text-primary">启用定时任务与提醒</div>
            <div className="text-[12.5px] text-muted mt-0.5">
              支持微信直接说“20 分钟后提醒我拿外卖”“每天 8:30 搜 AI 新闻发我”，重启与休眠唤醒后自动持久化
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={schCfg.enabled}
            onClick={() => onPatchScheduledConfig({ enabled: !schCfg.enabled })}
            className={`w-10 h-[22px] rounded-full p-[3px] transition-colors shrink-0 ${
              schCfg.enabled ? "bg-emerald-500" : "bg-surface-3"
            }`}
          >
            <span
              className={`block w-4 h-4 rounded-full bg-white shadow transform transition-transform ${
                schCfg.enabled ? "translate-x-[18px]" : "translate-x-0"
              }`}
            />
          </button>
        </div>

        <div className="flex items-center justify-between gap-4 py-3">
          <div className="min-w-0">
            <div className="text-[13.5px] font-medium text-primary">
              聊天自动捕捉日程并提前贴心提醒（Owner）
            </div>
            <div className="text-[12.5px] text-muted mt-0.5">
              随口提到“明早 8 点赶高铁”“下午 3 点开组会”时自动按路程/场景提前喊你，改期或取消自动同步
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={schCfg.proactiveCaptureOwner !== false}
            onClick={() =>
              onPatchScheduledConfig({
                proactiveCaptureOwner: schCfg.proactiveCaptureOwner === false,
              })
            }
            className={`w-10 h-[22px] rounded-full p-[3px] transition-colors shrink-0 ${
              schCfg.proactiveCaptureOwner !== false ? "bg-emerald-500" : "bg-surface-3"
            }`}
          >
            <span
              className={`block w-4 h-4 rounded-full bg-white shadow transform transition-transform ${
                schCfg.proactiveCaptureOwner !== false ? "translate-x-[18px]" : "translate-x-0"
              }`}
            />
          </button>
        </div>

        <div className="flex items-center justify-between gap-4 py-3">
          <div className="min-w-0">
            <div className="text-[13.5px] font-medium text-primary">
              开放好友定时提醒权限
            </div>
            <div className="text-[12.5px] text-muted mt-0.5">
              可按联系人精细授权；非 Owner 仅限给自己设提醒（绝不代发他人或触发 Subagent）
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={schCfg.allowFriendReminders}
            onClick={() =>
              onPatchScheduledConfig({ allowFriendReminders: !schCfg.allowFriendReminders })
            }
            className={`w-10 h-[22px] rounded-full p-[3px] transition-colors shrink-0 ${
              schCfg.allowFriendReminders ? "bg-emerald-500" : "bg-surface-3"
            }`}
          >
            <span
              className={`block w-4 h-4 rounded-full bg-white shadow transform transition-transform ${
                schCfg.allowFriendReminders ? "translate-x-[18px]" : "translate-x-0"
              }`}
            />
          </button>
        </div>

        {schCfg.allowFriendReminders && (
          <>
            {/* Per-Contact Reminder Scope & Picker */}
            <div className="py-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-primary">提醒权限名单</div>
                  <div className="text-[12px] text-muted mt-0.5">
                    {reminderScope === "selected"
                      ? `当前仅对勾选的 ${reminderThreads.length} 位联系人开放（可自由勾选 Friend 或 Guest）`
                      : `全部信任好友自动拥有权限，下方也可额外勾选个别 Guest 单独开放`}
                  </div>
                </div>
                <div className="studio-segment shrink-0">
                  {(
                    [
                      { id: "all_friends", label: "全部信任好友" },
                      { id: "selected", label: "仅指定联系人" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      data-active={reminderScope === opt.id}
                      onClick={() => {
                        if (opt.id === "selected" && reminderThreads.length === 0) {
                          const defaultIds = nonOwnerContacts
                            .filter((c) => c.isFriend)
                            .map((c) => c.id);
                          onPatchScheduledConfig({
                            reminderScope: "selected",
                            reminderThreads: defaultIds,
                          });
                        } else {
                          onPatchScheduledConfig({ reminderScope: opt.id });
                        }
                      }}
                      className="studio-segment-item !py-1 !px-2.5 text-[12px]"
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {nonOwnerContacts.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {nonOwnerContacts.map((c) => {
                    const isExplicit = reminderThreads.includes(c.id);
                    const isAutoFriend = reminderScope === "all_friends" && c.isFriend;
                    const active = isAutoFriend || isExplicit;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        disabled={isAutoFriend}
                        onClick={() => toggleReminderThread(c.id)}
                        title={
                          isAutoFriend
                            ? "当前为「全部信任好友」模式，信任好友自动包含；切换为「仅指定联系人」可单独勾选"
                            : active
                              ? "点击取消提醒权限"
                              : "点击授予提醒权限"
                        }
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12px] border transition-colors ${
                          active
                            ? "bg-[var(--emerald-soft)] border-emerald-500/40 text-emerald-tone font-medium"
                            : "bg-surface-2/60 border-hairline text-muted hover:text-primary hover:border-strong"
                        } ${isAutoFriend ? "opacity-85 cursor-default" : "cursor-pointer"}`}
                      >
                        <span className="truncate max-w-[130px]">{c.label}</span>
                        <span className="text-[10.5px] opacity-75">
                          {c.isFriend ? "Friend" : "Guest"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Recurring Reminders Permission */}
            <div className="py-3 space-y-3">
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-[13.5px] font-medium text-primary">
                    允许已授权好友设周期性提醒（每天 / 工作日 / 每周）
                  </div>
                  <div className="text-[12.5px] text-muted mt-0.5">
                    开启后可自然答应“每天十点喊我看书”等固定提醒（间隔型最短 1 小时，防刷屏）
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={allowFriendRecurring}
                  onClick={() =>
                    onPatchScheduledConfig({ allowFriendRecurring: !allowFriendRecurring })
                  }
                  className={`w-10 h-[22px] rounded-full p-[3px] transition-colors shrink-0 ${
                    allowFriendRecurring ? "bg-emerald-500" : "bg-surface-3"
                  }`}
                >
                  <span
                    className={`block w-4 h-4 rounded-full bg-white shadow transform transition-transform ${
                      allowFriendRecurring ? "translate-x-[18px]" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              {allowFriendRecurring && (
                <div className="space-y-2.5 pl-0.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[12px] text-muted">
                      {recurringScope === "selected"
                        ? `仅选中的 ${recurringThreads.length} 位可设周期提醒，其余授权好友仅限一次性`
                        : "所有拥有提醒权限的好友均可设周期提醒"}
                    </span>
                    <div className="studio-segment shrink-0">
                      {(
                        [
                          { id: "all_allowed", label: "全部授权好友" },
                          { id: "selected", label: "仅指定好友" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          data-active={recurringScope === opt.id}
                          onClick={() => {
                            if (opt.id === "selected" && recurringThreads.length === 0) {
                              onPatchScheduledConfig({
                                recurringScope: "selected",
                                recurringThreads: allowedReminderContacts
                                  .filter((c) => c.isFriend)
                                  .map((c) => c.id),
                              });
                            } else {
                              onPatchScheduledConfig({ recurringScope: opt.id });
                            }
                          }}
                          className="studio-segment-item !py-0.5 !px-2 text-[11.5px]"
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {recurringScope === "selected" && (
                    <div className="flex flex-wrap gap-1.5">
                      {allowedReminderContacts.length === 0 ? (
                        <span className="text-[12px] text-faint">
                          请先在上方「提醒权限名单」勾选至少一位联系人
                        </span>
                      ) : (
                        allowedReminderContacts.map((c) => {
                          const active = recurringThreads.includes(c.id);
                          return (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => toggleRecurringThread(c.id)}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12px] border transition-colors ${
                                active
                                  ? "bg-[var(--accent-soft)] border-[var(--accent-border)] text-accent font-medium"
                                  : "bg-surface-2/60 border-hairline text-muted hover:text-primary hover:border-strong"
                              }`}
                            >
                              <span className="truncate max-w-[130px]">{c.label}</span>
                              <span className="text-[10.5px] opacity-75">
                                {active ? "含周期" : "仅单次"}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-4 py-3">
              <div className="min-w-0">
                <div className="text-[13.5px] font-medium text-primary">
                  对已授权好友启用大事贴心关心提醒
                </div>
                <div className="text-[12.5px] text-muted mt-0.5">
                  聊到考试、面试、赶车等明确时间大事时，到点前顺口关心一句（仅一次性，每人最多 2 条）
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={schCfg.proactiveCaptureFriend !== false}
                onClick={() =>
                  onPatchScheduledConfig({
                    proactiveCaptureFriend: schCfg.proactiveCaptureFriend === false,
                  })
                }
                className={`w-10 h-[22px] rounded-full p-[3px] transition-colors shrink-0 ${
                  schCfg.proactiveCaptureFriend !== false ? "bg-emerald-500" : "bg-surface-3"
                }`}
              >
                <span
                  className={`block w-4 h-4 rounded-full bg-white shadow transform transition-transform ${
                    schCfg.proactiveCaptureFriend !== false ? "translate-x-[18px]" : "translate-x-0"
                  }`}
                />
              </button>
            </div>
          </>
        )}

        {schCfg.enabled && (
          <div className="py-3 flex flex-wrap items-center gap-x-6 gap-y-2.5 text-[12.5px] text-muted">
            <label className="flex items-center gap-2">
              <span>休眠错过补发宽限</span>
              <NumericInput
                min={1}
                max={180}
                fallback={15}
                value={schCfg.missedGraceMinutes}
                onChange={(val) => onPatchScheduledConfig({ missedGraceMinutes: val })}
                className="studio-input w-16 h-8 px-2 text-right font-mono text-[12.5px]"
              />
              <span>分钟</span>
            </label>

            {schCfg.allowFriendReminders && (
              <label className="flex items-center gap-2">
                <span>单好友有效提醒上限</span>
                <NumericInput
                  min={1}
                  max={20}
                  fallback={5}
                  value={schCfg.maxFriendRemindersPerThread}
                  onChange={(val) =>
                    onPatchScheduledConfig({ maxFriendRemindersPerThread: val })
                  }
                  className="studio-input w-16 h-8 px-2 text-right font-mono text-[12.5px]"
                />
                <span>条</span>
              </label>
            )}

            {schCfg.allowFriendReminders && allowFriendRecurring && (
              <label className="flex items-center gap-2">
                <span>单好友周期上限</span>
                <NumericInput
                  min={1}
                  max={10}
                  fallback={2}
                  value={schCfg.maxFriendRecurringPerThread ?? 2}
                  onChange={(val) =>
                    onPatchScheduledConfig({ maxFriendRecurringPerThread: val })
                  }
                  className="studio-input w-16 h-8 px-2 text-right font-mono text-[12.5px]"
                />
                <span>条</span>
              </label>
            )}
          </div>
        )}
      </section>

      {/* Scheduled Task List */}
      <section className="studio-card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-hairline flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <CalendarClock className="w-4 h-4 text-accent shrink-0" />
            <span className="text-[13.5px] font-medium text-primary">定时任务清单</span>
            <span className="px-2 py-0.5 rounded-full text-[11.5px] font-medium bg-surface-2 text-muted">
              启用 {activeCount} / 共 {tasks.length}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg bg-surface-2 p-0.5 text-[12px]">
              {(
                [
                  { id: "all", label: "全部" },
                  { id: "active", label: "启用中" },
                  { id: "inactive", label: "已结束" },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setFilter(item.id)}
                  className={`px-2.5 py-1 rounded-md transition-colors ${
                    filter === item.id
                      ? "bg-surface text-primary font-medium shadow-xs"
                      : "text-muted hover:text-primary"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={openCreateModal}
              className="studio-btn studio-btn-primary h-8 px-3 text-[12.5px]"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>新建任务</span>
            </button>
          </div>
        </div>

        {visibleTasks.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-2">
            <Clock className="w-7 h-7 text-faint mx-auto opacity-70" />
            <div className="text-[13.5px] font-medium text-secondary">
              {tasks.length === 0 ? "还没有定时任务" : "当前筛选下暂无任务"}
            </div>
            <div className="text-[12.5px] text-muted max-w-[420px] mx-auto">
              可以直接在微信跟它说“明早 9 点提醒我开会”或“每天 8:30 帮我总结 AI 热点”，也可以点右上角手动添加。
            </div>
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-hairline)]">
            {visibleTasks.map((task) => {
              const isSubagent = task.mode === "subagent";
              const isActive = task.enabled && task.status === "active";
              const statusBadge =
                task.status === "active" && task.enabled
                  ? { label: "启用中", cls: "bg-[var(--emerald-soft)] text-emerald-tone" }
                  : task.status === "completed"
                    ? { label: "已完成", cls: "bg-surface-2 text-muted" }
                    : task.status === "missed"
                      ? { label: "已错过", cls: "bg-[var(--amber-soft)] text-amber-tone" }
                      : { label: "已暂停", cls: "bg-surface-2 text-muted" };

              return (
                <div
                  key={task.id}
                  className="px-5 py-3.5 flex items-start justify-between gap-4 hover:bg-surface-2/40 transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                        isSubagent
                          ? "bg-[var(--accent-soft)] text-accent"
                          : "bg-[var(--emerald-soft)] text-emerald-tone"
                      }`}
                    >
                      {isSubagent ? (
                        <Cpu className="w-4 h-4" />
                      ) : (
                        <Bell className="w-4 h-4" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[13.5px] font-medium text-primary truncate max-w-[300px]">
                          {task.title}
                        </span>
                        <span className={`px-1.5 py-0.5 rounded text-[11px] font-medium ${statusBadge.cls}`}>
                          {statusBadge.label}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-surface-2 text-[11px] text-muted">
                          {isSubagent
                            ? `Subagent${task.model ? ` · ${task.model}` : task.harness ? ` · ${task.harness}` : ""}`
                            : task.polishWithAi === false
                              ? "原文直发"
                              : "AI 润色提醒"}
                        </span>
                        {task.origin === "proactive" && (
                          <span className="px-1.5 py-0.5 rounded bg-[var(--amber-soft)] text-amber-tone text-[11px] font-medium">
                            贴心捕捉
                          </span>
                        )}
                        {(task.createdByRole === "friend" || task.createdByRole === "guest") && (
                          <span className="px-1.5 py-0.5 rounded bg-[var(--cyan-soft)] text-cyan-tone text-[11px]">
                            {task.origin === "proactive"
                              ? "好友大事"
                              : task.createdByRole === "guest"
                                ? "指定联系人自设"
                                : "好友自设"}
                          </span>
                        )}
                      </div>

                      <div
                        className="text-[12.5px] text-secondary truncate"
                        title={task.content}
                      >
                        {task.content}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-muted">
                        {onJumpToThread && task.targetThreadId ? (
                          <span className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onJumpToThread(task.targetThreadId)}
                              className="inline-flex items-center gap-0.5 text-secondary hover:text-accent transition-colors"
                              title={`点击直达「${task.targetLabel || task.targetThreadId}」的聊天会话`}
                            >
                              <span>发给：{task.targetLabel || task.targetThreadId}</span>
                              <ArrowUpRight className="w-3 h-3 opacity-70" />
                            </button>
                            {onOpenPersonMemory && task.targetThreadId !== ASSISTANT_THREAD_ID && (
                              <button
                                type="button"
                                onClick={() => onOpenPersonMemory(task.targetThreadId)}
                                className="p-0.5 rounded text-faint hover:text-accent transition-colors"
                                title={`打开「${task.targetLabel || task.targetThreadId}」的专属记忆`}
                              >
                                <BookOpenText className="w-3 h-3" />
                              </button>
                            )}
                          </span>
                        ) : (
                          <span>发给：{task.targetLabel || task.targetThreadId}</span>
                        )}
                        <span>·</span>
                        <span>{describeSchedule(task)}</span>
                        {isActive && task.nextRunAt && (
                          <>
                            <span>·</span>
                            <span className="text-primary font-medium">
                              下次 {formatShortTime(task.nextRunAt)}（
                              {formatCountdown(task.nextRunAt, nowMs)}）
                            </span>
                          </>
                        )}
                        {task.runCount > 0 && (
                          <>
                            <span>·</span>
                            <span>已执行 {task.runCount} 次</span>
                          </>
                        )}
                      </div>

                      {task.lastRunSummary && (
                        <div
                          className={`text-[12px] truncate flex items-center gap-1.5 ${
                            task.lastRunStatus === "error"
                              ? "text-rose-tone"
                              : task.lastRunStatus === "missed"
                                ? "text-amber-tone"
                                : "text-faint"
                          }`}
                          title={task.lastRunSummary}
                        >
                          {task.lastRunStatus === "ok" && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          )}
                          <span className="truncate">
                            上次{task.lastRunAt ? ` (${formatShortTime(task.lastRunAt)})` : ""}：
                            {task.lastRunSummary}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Row Actions */}
                  <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                    <button
                      type="button"
                      title="立即执行一次"
                      disabled={runningId !== null}
                      onClick={() => void handleRunNow(task)}
                      className="studio-btn studio-btn-ghost h-7 w-7 p-0 justify-center text-muted hover:text-emerald-tone"
                    >
                      {runningId === task.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Play className="w-3.5 h-3.5" />
                      )}
                    </button>

                    <button
                      type="button"
                      title="编辑"
                      onClick={() => openEditModal(task)}
                      className="studio-btn studio-btn-ghost h-7 w-7 p-0 justify-center text-muted hover:text-primary"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      title={confirmDeleteId === task.id ? "再次点击确认删除" : "删除"}
                      disabled={busyId === task.id}
                      onClick={() => {
                        if (confirmDeleteId === task.id) {
                          void handleDelete(task);
                        } else {
                          setConfirmDeleteId(task.id);
                        }
                      }}
                      className={`studio-btn h-7 justify-center text-[11.5px] ${
                        confirmDeleteId === task.id
                          ? "px-2 bg-[var(--rose-soft)] text-rose-tone font-medium"
                          : "studio-btn-ghost w-7 p-0 text-muted hover:text-rose-tone"
                      }`}
                    >
                      {confirmDeleteId === task.id ? (
                        <span>确认?</span>
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                    </button>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={task.enabled}
                      disabled={busyId === task.id}
                      onClick={() => void handleToggle(task)}
                      title={task.enabled ? "暂停此任务" : "启用此任务"}
                      className={`ml-1 w-9 h-5 rounded-full p-[2.5px] transition-colors shrink-0 ${
                        task.enabled ? "bg-emerald-500" : "bg-surface-3"
                      }`}
                    >
                      <span
                        className={`block w-[15px] h-[15px] rounded-full bg-white shadow transform transition-transform ${
                          task.enabled ? "translate-x-[16px]" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Create / Edit Modal */}
      {editorOpen && editor && (
        <div
          className="fixed inset-0 z-50 bg-[var(--bg-backdrop)] backdrop-blur-[2px] flex items-center justify-center p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setEditorOpen(false);
          }}
        >
          <div
            className="studio-card w-full max-w-[540px] max-h-[88vh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-3.5 border-b border-hairline flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-accent" />
                <span className="text-[14px] font-semibold text-primary">
                  {editor.id ? "编辑定时任务" : "新建定时任务"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="text-muted hover:text-primary p-1 rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              {/* Execution Mode */}
              <div className="space-y-1.5">
                <div className="text-[12.5px] font-medium text-secondary">执行模式</div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setEditor({ ...editor, mode: "remind" })}
                    className={`p-3 rounded-xl border text-left transition-colors ${
                      editor.mode === "remind"
                        ? "border-emerald-500/60 bg-[var(--emerald-soft)]"
                        : "border-hairline bg-surface-2/40 hover:bg-surface-2"
                    }`}
                  >
                    <div className="flex items-center gap-2 text-[13px] font-medium text-primary">
                      <Bell className="w-3.5 h-3.5 text-emerald-tone" />
                      <span>定时提醒发消息</span>
                    </div>
                    <div className="text-[11.5px] text-muted mt-1">
                      到点自动发提醒（可选 AI 润色或原样直发）
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setEditor({ ...editor, mode: "subagent" })}
                    className={`p-3 rounded-xl border text-left transition-colors ${
                      editor.mode === "subagent"
                        ? "border-[var(--accent-border)] bg-[var(--accent-soft)]"
                        : "border-hairline bg-surface-2/40 hover:bg-surface-2"
                    }`}
                  >
                    <div className="flex items-center gap-2 text-[13px] font-medium text-primary">
                      <Cpu className="w-3.5 h-3.5 text-accent" />
                      <span>定时后台 Subagent</span>
                    </div>
                    <div className="text-[11.5px] text-muted mt-1">
                      到点联网/操控电脑/跑脚本并把结果发回微信
                    </div>
                  </button>
                </div>
              </div>

              {/* Target Thread */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[12.5px] font-medium text-secondary">发送到微信会话</label>
                  <button
                    type="button"
                    onClick={() =>
                      setEditor({ ...editor, customTarget: !editor.customTarget })
                    }
                    className="text-[11.5px] text-accent hover:underline"
                  >
                    {editor.customTarget ? "从会话列表选" : "手动填 wxid"}
                  </button>
                </div>
                {editor.customTarget ? (
                  <input
                    type="text"
                    value={editor.targetThreadId}
                    onChange={(e) => setEditor({ ...editor, targetThreadId: e.target.value })}
                    placeholder="例如 wxid_xxx 或 xxx@chatroom"
                    className="studio-input w-full h-9 px-3 text-[13px] font-mono"
                  />
                ) : (
                  <select
                    value={editor.targetThreadId}
                    onChange={(e) => setEditor({ ...editor, targetThreadId: e.target.value })}
                    className="studio-input w-full h-9 px-2.5 text-[13px]"
                  >
                    <option value="">请选择联系人或群聊…</option>
                    {chatOptions.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                        {c.isOwner ? " [Owner]" : ""}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Schedule Kind */}
              <div className="space-y-2">
                <div className="text-[12.5px] font-medium text-secondary">触发周期（北京时间）</div>
                <div className="grid grid-cols-5 gap-1.5">
                  {(
                    [
                      { id: "once", label: "一次性" },
                      { id: "daily", label: "每天" },
                      { id: "weekdays", label: "工作日" },
                      { id: "weekly", label: "每周" },
                      { id: "interval", label: "间隔" },
                    ] as Array<{ id: ScheduledTaskScheduleKind; label: string }>
                  ).map((k) => (
                    <button
                      key={k.id}
                      type="button"
                      onClick={() => setEditor({ ...editor, scheduleKind: k.id })}
                      className={`h-8 rounded-lg text-[12.5px] font-medium border transition-colors ${
                        editor.scheduleKind === k.id
                          ? "border-accent bg-accent/15 text-primary"
                          : "border-hairline bg-surface-2/50 text-muted hover:text-primary"
                      }`}
                    >
                      {k.label}
                    </button>
                  ))}
                </div>

                {editor.scheduleKind === "once" && (
                  <div className="space-y-2 pt-1">
                    <input
                      type="datetime-local"
                      value={editor.runAtLocal}
                      onChange={(e) => setEditor({ ...editor, runAtLocal: e.target.value })}
                      className="studio-input w-full h-9 px-3 text-[13px] font-mono"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { label: "+10 分钟", fn: () => applyQuickOnceOffset(10 * 60_000) },
                        { label: "+30 分钟", fn: () => applyQuickOnceOffset(30 * 60_000) },
                        { label: "+1 小时", fn: () => applyQuickOnceOffset(60 * 60_000) },
                        { label: "今晚 20:00", fn: () => applyQuickOnceClock(0, 20, 0) },
                        { label: "明早 09:00", fn: () => applyQuickOnceClock(1, 9, 0) },
                      ].map((q) => (
                        <button
                          key={q.label}
                          type="button"
                          onClick={q.fn}
                          className="px-2.5 py-1 rounded-md bg-surface-2 hover:bg-surface-3 text-[11.5px] text-secondary"
                        >
                          {q.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {(editor.scheduleKind === "daily" ||
                  editor.scheduleKind === "weekdays" ||
                  editor.scheduleKind === "weekly") && (
                  <div className="space-y-2 pt-1">
                    {editor.scheduleKind === "weekly" && (
                      <div className="flex items-center gap-1.5">
                        {WEEKDAY_ITEMS.map((item) => {
                          const selected = editor.daysOfWeek.includes(item.day);
                          return (
                            <button
                              key={item.day}
                              type="button"
                              onClick={() => {
                                const next = selected
                                  ? editor.daysOfWeek.filter((d) => d !== item.day)
                                  : [...editor.daysOfWeek, item.day].sort((a, b) => a - b);
                                setEditor({ ...editor, daysOfWeek: next });
                              }}
                              className={`w-8 h-8 rounded-lg text-[12.5px] font-medium border transition-colors ${
                                selected
                                  ? "border-accent bg-accent/15 text-primary"
                                  : "border-hairline bg-surface-2/40 text-muted hover:text-primary"
                              }`}
                            >
                              {item.label}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <div className="flex items-center gap-2">
                      <span className="text-[12.5px] text-muted">触发时刻</span>
                      <input
                        type="time"
                        value={editor.timeOfDay}
                        onChange={(e) => setEditor({ ...editor, timeOfDay: e.target.value })}
                        className="studio-input h-9 px-3 text-[13px] font-mono"
                      />
                    </div>
                  </div>
                )}

                {editor.scheduleKind === "interval" && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="text-[12.5px] text-muted">每隔</span>
                    <NumericInput
                      min={1}
                      max={10080}
                      fallback={30}
                      value={editor.intervalMinutes}
                      onChange={(intervalMinutes) =>
                        setEditor({
                          ...editor,
                          intervalMinutes,
                        })
                      }
                      className="studio-input w-24 h-9 px-3 text-right font-mono text-[13px]"
                    />
                    <span className="text-[12.5px] text-muted">分钟</span>
                    <div className="flex items-center gap-1.5 ml-1">
                      {[15, 30, 60, 360].map((m) => (
                        <button
                          key={m}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => setEditor({ ...editor, intervalMinutes: m })}
                          className="px-2 py-1 rounded-md bg-surface-2 hover:bg-surface-3 text-[11.5px] text-secondary"
                        >
                          {m >= 60 ? `${m / 60}小时` : `${m}分`}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Title */}
              <div className="space-y-1.5">
                <label className="text-[12.5px] font-medium text-secondary">标题（可选）</label>
                <input
                  type="text"
                  value={editor.title}
                  onChange={(e) => setEditor({ ...editor, title: e.target.value })}
                  placeholder={editor.mode === "subagent" ? "例如：每日 AI 早报" : "例如：下午开组会"}
                  className="studio-input w-full h-9 px-3 text-[13px]"
                />
              </div>

              {/* Content */}
              <div className="space-y-1.5">
                <label className="text-[12.5px] font-medium text-secondary">
                  {editor.mode === "subagent" ? "Subagent 任务目标" : "提醒内容"}
                </label>
                <textarea
                  rows={3}
                  value={editor.content}
                  onChange={(e) => setEditor({ ...editor, content: e.target.value })}
                  placeholder={
                    editor.mode === "subagent"
                      ? "例如：联网搜索昨晚到今早 AI 圈最重要的 3 条新闻，用简短口语总结发给我"
                      : "例如：提醒我 3 点开组会，顺便带一下电脑充电器"
                  }
                  className="studio-input w-full px-3 py-2 text-[13px] resize-none leading-relaxed"
                />
              </div>

              {/* Mode-specific options */}
              {editor.mode === "remind" ? (
                <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
                  <div>
                    <div className="text-[13px] font-medium text-primary">
                      由 AI 按人设自然润色发送
                    </div>
                    <div className="text-[12px] text-muted">
                      关闭则到点原样逐字发送上面的文本，不调用模型
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={editor.polishWithAi}
                    onChange={(e) => setEditor({ ...editor, polishWithAi: e.target.checked })}
                    className="w-4 h-4 accent-emerald-500"
                  />
                </label>
              ) : (
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="space-y-1">
                    <label className="text-[12px] font-medium text-secondary">
                      引擎覆盖（可选）
                    </label>
                    <select
                      value={editor.harness}
                      onChange={(e) =>
                        setEditor({ ...editor, harness: e.target.value as HarnessId | "" })
                      }
                      className="studio-input w-full h-9 px-2.5 text-[12.5px]"
                    >
                      <option value="">继承 Subagent 默认</option>
                      <option value="codex">Codex</option>
                      <option value="claude">Claude Code</option>
                      <option value="agy">Antigravity (AGY)</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[12px] font-medium text-secondary">
                      模型覆盖（可选）
                    </label>
                    <input
                      type="text"
                      value={editor.model}
                      onChange={(e) => setEditor({ ...editor, model: e.target.value })}
                      placeholder="留空用默认模型"
                      className="studio-input w-full h-9 px-3 text-[12.5px] font-mono"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-hairline flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="studio-btn studio-btn-ghost h-8 px-3 text-[12.5px]"
              >
                取消
              </button>
              <button
                type="button"
                disabled={savingTask}
                onClick={() => void handleSaveTask()}
                className="studio-btn studio-btn-primary h-8 px-4 text-[12.5px]"
              >
                {savingTask && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{editor.id ? "保存修改" : "创建任务"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
