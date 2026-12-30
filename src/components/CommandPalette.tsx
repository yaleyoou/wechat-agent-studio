import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Bell,
  BookOpenText,
  Bot,
  Cat,
  CornerDownLeft,
  Cpu,
  MessageSquare,
  Palette,
  Pin,
  Power,
  QrCode,
  Search,
  Settings,
  Smile,
  Sparkles,
  StickyNote,
  Terminal,
  Timer,
  X,
} from "lucide-react";
import type { AgentConfig, PetBoardTab, UiSkinId, WeChatChat } from "@shared/types";
import { UI_SKINS } from "../themes";
import { ContactAvatar } from "./ContactAvatar";
import { formatLastMessagePreview } from "../utils/message-preview";
import type { NavTab } from "./Sidebar";

interface CommandPaletteProps {
  open: boolean;
  chats: WeChatChat[];
  agentConfig: AgentConfig;
  agentRunning: boolean;
  skin: UiSkinId;
  onClose: () => void;
  onSelectTab: (tab: NavTab) => void;
  onJumpToThread: (threadId: string) => void;
  onOpenPersonMemory?: (threadId: string) => void;
  onOpenAuthModal: () => void;
  onOpenSubagentDrawer: () => void;
  onOpenSettings: (section?: string) => void;
  onToggleAgentRunning: (next: boolean) => void;
  onToggleDesktopPet: () => void;
  onPreviewPetReminder: () => void;
  onStartPetFocusTimer?: (minutes: number, label?: string) => void;
  onOpenPetBoard?: (opts?: { tab?: PetBoardTab; pinned?: boolean; toggle?: boolean }) => void;
  onSelectSkin: (skin: UiSkinId) => void;
}

interface CommandItem {
  id: string;
  group: "chats" | "nav" | "actions" | "skins";
  title: string;
  subtitle?: string;
  shortcut?: string;
  keywords: string;
  icon: React.ReactNode;
  badge?: React.ReactNode;
  hiddenByDefault?: boolean;
  onSelect: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  chats,
  agentConfig,
  agentRunning,
  skin,
  onClose,
  onSelectTab,
  onJumpToThread,
  onOpenPersonMemory,
  onOpenAuthModal,
  onOpenSubagentDrawer,
  onOpenSettings,
  onToggleAgentRunning,
  onToggleDesktopPet,
  onPreviewPetReminder,
  onStartPetFocusTimer,
  onOpenPetBoard,
  onSelectSkin,
}) => {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<Record<number, HTMLButtonElement | null>>({});

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  }, [open]);

  // Capture-phase Escape handler so Esc always closes CommandPalette even if focus left the input
  useEffect(() => {
    if (!open) return;
    const onWinKeyDown = (ev: KeyboardEvent) => {
      if (ev.isComposing || ev.keyCode === 229) return;
      if (ev.key === "Escape") {
        ev.preventDefault();
        ev.stopPropagation();
        ev.stopImmediatePropagation?.();
        onClose();
      }
    };
    window.addEventListener("keydown", onWinKeyDown, true);
    return () => window.removeEventListener("keydown", onWinKeyDown, true);
  }, [open, onClose]);

  const items = useMemo<CommandItem[]>(() => {
    const list: CommandItem[] = [];
    const aliases = agentConfig.threadAliases || {};
    const roles = agentConfig.threadRoles || {};
    const hiddenMap = agentConfig.hiddenThreads || {};
    const directSet = new Set(agentConfig.allowDirectThreads || []);
    const groupSet = new Set(agentConfig.allowGroupThreads || []);

    for (const chat of chats) {
      const displayName = aliases[chat.id]?.trim() || chat.displayName || chat.id;
      const isGroup = chat.kind === "group" || chat.id.endsWith("@chatroom");
      const inExplicit = isGroup ? groupSet.has(chat.id) : directSet.has(chat.id);
      const role = inExplicit
        ? roles[chat.id] || (isGroup ? "guest" : "friend")
        : !isGroup && agentConfig.allowAllDirect
          ? roles[chat.id] || "guest"
          : null;
      const roleTag =
        role === "owner" ? "Owner" : role === "friend" ? "Friend" : role === "guest" ? "Guest" : "";
      const lastMsgRaw = chat.lastMessage?.createdAt;
      const lastMsgMs = lastMsgRaw ? Date.parse(lastMsgRaw) || Number(lastMsgRaw) || 0 : 0;
      const hideTs = hiddenMap[chat.id] || 0;
      const isHidden = hideTs > 0 && lastMsgMs <= hideTs;

      list.push({
        id: `chat:${chat.id}`,
        group: "chats",
        title: displayName,
        subtitle: formatLastMessagePreview(chat.lastMessage).slice(0, 46) || chat.id,
        keywords: `${displayName} ${chat.displayName} ${chat.id} ${roleTag}`.toLowerCase(),
        hiddenByDefault: isHidden,
        icon: (
          <ContactAvatar
            contactId={chat.id}
            name={displayName}
            kind={chat.kind}
            sizeClass="w-6 h-6"
            roundedClass="rounded-md"
            singleChar
            fallbackClassName="bg-surface-3 text-secondary text-[11px] font-semibold"
          />
        ),
        badge: (
          <div className="flex items-center gap-1.5">
            {onOpenPersonMemory && (
              <span
                role="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenPersonMemory(chat.id);
                  onClose();
                }}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-surface-2 hover:bg-[var(--accent-soft)] text-muted hover:text-accent text-[10.5px] transition-colors"
                title={`直接打开「${displayName}」的人物专属记忆`}
              >
                <BookOpenText className="w-3 h-3" />
                <span>记忆</span>
              </span>
            )}
            {roleTag && (
              <span className="px-1.5 py-0.5 rounded bg-surface-2 text-muted text-[10.5px] font-mono">
                {roleTag}
              </span>
            )}
          </div>
        ),
        onSelect: () => {
          onJumpToThread(chat.id);
          onClose();
        },
      });
    }

    const navEntries: Array<{
      tab: NavTab;
      title: string;
      sub: string;
      shortcut: string;
      icon: React.ReactNode;
    }> = [
      {
        tab: "chat",
        title: "对话工作台",
        sub: "收发微信消息、白名单权限、会话模型覆盖",
        shortcut: "⌘1",
        icon: <MessageSquare className="w-4 h-4 text-accent" />,
      },
      {
        tab: "assistant",
        title: "个人助手与便签",
        sub: "无需微信的全权个人助手、CLI 调用、macOS 便签提醒与任意倒计时",
        shortcut: "⌘2",
        icon: <Bot className="w-4 h-4 text-accent" />,
      },
      {
        tab: "harness",
        title: "模型与 Harness",
        sub: "Codex / Claude Code / Antigravity 路由与测速",
        shortcut: "⌘3",
        icon: <Cpu className="w-4 h-4 text-accent" />,
      },
      {
        tab: "memory",
        title: "全局记忆与人设",
        sub: "编辑 memory.md、蒸馏聊天风格、人物专属记忆",
        shortcut: "⌘4",
        icon: <BookOpenText className="w-4 h-4 text-accent" />,
      },
      {
        tab: "automation",
        title: "自动化与日程",
        sub: "定时提醒、主动聊天、朋友圈互动",
        shortcut: "⌘5",
        icon: <Sparkles className="w-4 h-4 text-accent" />,
      },
      {
        tab: "stickers",
        title: "表情包图库",
        sub: "管理与标注微信收藏表情包",
        shortcut: "⌘6",
        icon: <Smile className="w-4 h-4 text-accent" />,
      },
      {
        tab: "logs",
        title: "运行日志",
        sub: "查看实时推理、网关事件与导出脱敏诊断",
        shortcut: "⌘7",
        icon: <Terminal className="w-4 h-4 text-accent" />,
      },
    ];

    for (const n of navEntries) {
      list.push({
        id: `nav:${n.tab}`,
        group: "nav",
        title: n.title,
        subtitle: n.sub,
        shortcut: n.shortcut,
        keywords: `${n.title} ${n.sub} ${n.tab}`.toLowerCase(),
        icon: n.icon,
        onSelect: () => {
          onSelectTab(n.tab);
          onClose();
        },
      });
    }

    const petEnabled = agentConfig.desktopPet?.enabled !== false;
    list.push(
      {
        id: "act:pet-board-pin",
        group: "actions",
        title: "钉出独立桌面便签框",
        subtitle: "在桌面常驻固定便签、提醒与专注计时小组件（对话请用个人助手 ⌘2）",
        keywords: "memo note sticky timer 便签 提醒 计时 固定 钉出 浮窗 桌宠",
        icon: <Pin className="w-4 h-4 text-amber-tone" />,
        onSelect: () => {
          onOpenPetBoard?.({ tab: "memos", pinned: true });
          onClose();
        },
      },
      {
        id: "act:pet-board-timer",
        group: "actions",
        title: "打开灵宠自定义倒计时面板",
        subtitle: "设置 1～240 分钟任意时长与自定义标题的桌宠倒计时",
        keywords: "timer focus pomodoro 番茄钟 倒计时 计时 任意时长",
        icon: <Timer className="w-4 h-4 text-accent" />,
        onSelect: () => {
          onOpenPetBoard?.({ tab: "timer" });
          onClose();
        },
      },
      {
        id: "act:pet-board-memos",
        group: "actions",
        title: "展开桌面便签与提醒面板",
        subtitle: "在桌面快速管理便签、设置提醒与开启专注倒计时（对话请用个人助手 ⌘2）",
        keywords: "memo reminders timer 便签 提醒 计时 随身板 桌宠",
        icon: <StickyNote className="w-4 h-4 text-emerald-tone" />,
        onSelect: () => {
          onOpenPetBoard?.({ tab: "memos" });
          onClose();
        },
      },
      {
        id: "act:settings",
        group: "actions",
        title: "打开设置中心",
        subtitle: "常规、外观壁纸、自定义桌宠、通知、回复拟人与诊断",
        shortcut: "⌘,",
        keywords: "settings 设置 偏好 配置 选项",
        icon: <Settings className="w-4 h-4 text-accent" />,
        onSelect: () => {
          onOpenSettings("general");
          onClose();
        },
      },
      {
        id: "act:settings-appearance",
        group: "actions",
        title: "外观与自定义壁纸皮肤",
        subtitle: "上传自定义壁纸、调节模糊遮罩、强调色与导入导出主题",
        keywords: "appearance skin wallpaper 壁纸 皮肤 外观 强调色 主题",
        icon: <Palette className="w-4 h-4 text-accent" />,
        onSelect: () => {
          onOpenSettings("appearance");
          onClose();
        },
      },
      {
        id: "act:settings-pet",
        group: "actions",
        title: "桌面灵宠与自定义形象",
        subtitle: "大舞台预览、上传 PNG/GIF 灵宠或 AI 一键生成新形象",
        keywords: "pet 桌宠 灵宠 宠物 自定义 上传 ai生成",
        icon: <Cat className="w-4 h-4 text-accent" />,
        onSelect: () => {
          onOpenSettings("pet");
          onClose();
        },
      },
      {
        id: "act:subagents",
        group: "actions",
        title: "打开后台任务监视器",
        subtitle: "查看正在运行或最近完成的 Subagent 实时轨迹",
        keywords: "subagent 后台任务 监视器 进度",
        icon: <Cpu className="w-4 h-4 text-cyan-tone" />,
        onSelect: () => {
          onOpenSubagentDrawer();
          onClose();
        },
      },
      {
        id: "act:toggle-agent",
        group: "actions",
        title: agentRunning ? "暂停 AI 自动回复" : "开启 AI 自动回复",
        subtitle: agentRunning ? "暂停自动接管（实时消息与定时提醒保持运行）" : "恢复后台微信自动回复守护",
        keywords: "自动回复 开关 暂停 开启 toggle",
        icon: <Power className="w-4 h-4 text-emerald-tone" />,
        onSelect: () => {
          onToggleAgentRunning(!agentRunning);
          onClose();
        },
      },
      {
        id: "act:toggle-pet",
        group: "actions",
        title: petEnabled ? "隐藏桌面灵宠" : "召唤桌面灵宠",
        subtitle: "切换 macOS 桌面置顶灵宠伙伴显示状态",
        keywords: "桌宠 桌面灵宠 pet 猫 团子 狐狸",
        icon: <Cat className="w-4 h-4 text-accent" />,
        onSelect: () => {
          onToggleDesktopPet();
          onClose();
        },
      },
      {
        id: "act:pet-bell",
        group: "actions",
        title: "预览桌宠到点提醒摇铃动效",
        subtitle: "立即在桌面灵宠上触发一次摇铃与提醒气泡特效",
        keywords: "桌宠 提醒 摇铃 动效 测试 bell",
        icon: <Bell className="w-4 h-4 text-amber-tone" />,
        onSelect: () => {
          onPreviewPetReminder();
          onClose();
        },
      },
      ...(onStartPetFocusTimer
        ? [
            {
              id: "act:pet-pomo-25",
              group: "actions" as const,
              title: "开启 25 分钟桌宠番茄专注",
              subtitle: "桌面灵宠头顶实时显示倒计时，到点自动摇金铃提醒休息",
              keywords: "番茄钟 倒计时 专注 25 pomodoro timer 桌宠",
              icon: <Timer className="w-4 h-4 text-accent" />,
              onSelect: () => {
                onStartPetFocusTimer(25, "25 分钟番茄专注");
                onClose();
              },
            },
            {
              id: "act:pet-pomo-15",
              group: "actions" as const,
              title: "开启 15 分钟桌宠小憩提醒",
              subtitle: "15 分钟后由桌面灵宠摇铃提醒喝水或休息",
              keywords: "倒计时 休息 15 喝水 timer 桌宠",
              icon: <Timer className="w-4 h-4 text-emerald-tone" />,
              onSelect: () => {
                onStartPetFocusTimer(15, "15 分钟小憩提醒");
                onClose();
              },
            },
            {
              id: "act:pet-pomo-cancel",
              group: "actions" as const,
              title: "取消桌面灵宠当前倒计时",
              subtitle: "停止正在进行的桌宠番茄钟或休息倒计时",
              keywords: "取消 停止 番茄钟 倒计时 cancel timer 桌宠",
              icon: <X className="w-4 h-4 text-muted" />,
              onSelect: () => {
                onStartPetFocusTimer(0);
                onClose();
              },
            },
          ]
        : []),
      {
        id: "act:auth",
        group: "actions",
        title: "管理微信账号与扫码登录",
        subtitle: "切换微信账号槽位、重命名或扫码连接",
        keywords: "微信 扫码 登录 账号 hub qr",
        icon: <QrCode className="w-4 h-4 text-muted" />,
        onSelect: () => {
          onOpenAuthModal();
          onClose();
        },
      },
    );

    for (const s of UI_SKINS) {
      list.push({
        id: `skin:${s.id}`,
        group: "skins",
        title: `切换皮肤：${s.name}`,
        subtitle: s.subtitle,
        keywords: `皮肤 主题 配色 skin theme ${s.name} ${s.subtitle} ${s.id}`.toLowerCase(),
        icon: (
          <span
            className="w-4 h-4 rounded-full border border-strong shrink-0"
            style={{
              background: `linear-gradient(135deg, ${s.swatches[0]} 45%, ${s.swatches[2]} 55%)`,
            }}
          />
        ),
        badge:
          s.id === skin ? (
            <span className="px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-accent text-[10.5px] font-medium">
              当前
            </span>
          ) : undefined,
        onSelect: () => {
          onSelectSkin(s.id);
          onClose();
        },
      });
    }

    return list;
  }, [
    chats,
    agentConfig,
    agentRunning,
    skin,
    onClose,
    onJumpToThread,
    onOpenPersonMemory,
    onSelectTab,
    onOpenSubagentDrawer,
    onToggleAgentRunning,
    onToggleDesktopPet,
    onPreviewPetReminder,
    onStartPetFocusTimer,
    onOpenPetBoard,
    onOpenAuthModal,
    onSelectSkin,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      // Default balanced view when query is empty: top 6 visible recent chats + nav + actions + skins
      const topChats = items.filter((i) => i.group === "chats" && !i.hiddenByDefault).slice(0, 6);
      const rest = items.filter((i) => i.group !== "chats");
      return [...topChats, ...rest];
    }
    const tokens = q.split(/\s+/).filter(Boolean);
    return items.filter((item) => tokens.every((t) => item.keywords.includes(t)));
  }, [items, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    itemRefs.current[activeIndex]?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  if (!open) return null;

  const GROUP_LABELS: Record<CommandItem["group"], string> = {
    chats: "微信会话直达",
    nav: "工作区页面",
    actions: "快捷操作",
    skins: "界面主题皮肤",
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (filtered.length > 0) {
        setActiveIndex((prev) => (prev + 1) % filtered.length);
      }
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (filtered.length > 0) {
        setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
      }
      return;
    }
    if (e.key === "Enter" && filtered[activeIndex]) {
      e.preventDefault();
      filtered[activeIndex].onSelect();
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] bg-[var(--bg-backdrop)] backdrop-blur-[3px] flex items-start justify-center pt-[12vh] px-4 animate-fade-up"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-[560px] rounded-2xl bg-surface border border-strong overflow-hidden flex flex-col max-h-[70vh]"
        style={{ boxShadow: "var(--shadow-modal)" }}
        onKeyDown={handleKeyDown}
      >
        {/* Search Input Bar */}
        <div className="px-4 py-3 border-b border-hairline flex items-center gap-2.5 shrink-0">
          <Search className="w-4 h-4 text-accent shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索联系人、跳转页面、切换皮肤或执行快捷操作…"
            className="flex-1 bg-transparent text-[14px] text-primary placeholder:text-faint outline-none"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="text-faint hover:text-primary p-1 rounded"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : (
            <span className="px-1.5 py-0.5 rounded bg-surface-2 border border-hairline text-[11px] font-mono text-faint">
              ESC
            </span>
          )}
        </div>

        {/* Results */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-[13px] text-muted">
              未找到匹配的联系人或指令
            </div>
          ) : (
            filtered.map((item, idx) => {
              const prevGroup = idx > 0 ? filtered[idx - 1].group : null;
              const showHeader = item.group !== prevGroup;
              const active = idx === activeIndex;
              return (
                <React.Fragment key={item.id}>
                  {showHeader && (
                    <div className="px-2.5 pt-2 pb-1 text-[11px] font-semibold tracking-wider text-faint flex items-center gap-1.5">
                      {item.group === "skins" && <Palette className="w-3 h-3" />}
                      <span>{GROUP_LABELS[item.group]}</span>
                    </div>
                  )}
                  <button
                    ref={(el) => {
                      itemRefs.current[idx] = el;
                    }}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={item.onSelect}
                    className={`w-full px-3 py-2 rounded-xl flex items-center justify-between gap-3 text-left transition-colors ${
                      active ? "bg-[var(--bg-active)] text-primary" : "text-secondary hover:bg-[var(--bg-hover)]"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <span className="shrink-0 flex items-center justify-center">{item.icon}</span>
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-medium text-primary truncate">
                          {item.title}
                        </div>
                        {item.subtitle && (
                          <div className="text-[11.5px] text-muted truncate">{item.subtitle}</div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {item.badge}
                      {item.shortcut && (
                        <span className="px-1.5 py-0.5 rounded bg-surface-2 border border-hairline text-[11px] font-mono text-faint">
                          {item.shortcut}
                        </span>
                      )}
                      {active && <CornerDownLeft className="w-3.5 h-3.5 text-accent" />}
                    </div>
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
