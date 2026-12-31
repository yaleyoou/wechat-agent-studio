import React, { useEffect, useRef, useState } from "react";
import {
  BookOpenText,
  Bot,
  Cat,
  Check,
  ChevronRight,
  Cpu,
  Loader2,
  MessageSquare,
  Palette,
  Pencil,
  QrCode,
  Search,
  Settings,
  Smile,
  Sparkles,
  Terminal,
  X,
} from "lucide-react";
import type {
  AgentConfig,
  AgentRuntimeState,
  HarnessId,
  HarnessUsageSnapshot,
  HubConfig,
  HubStatus,
  ProviderProfile,
  UiSkinId,
  WeChatAccount,
} from "@shared/types";
import { UI_SKINS, UI_SKIN_MAP } from "../themes";
import { QuotaStatusChip } from "./QuotaStatusChip";

export type NavTab =
  | "chat"
  | "assistant"
  | "harness"
  | "memory"
  | "automation"
  | "stickers"
  | "logs";

export const HARNESS_LABELS: Record<HarnessId, { label: string; short: string }> = {
  codex: { label: "Codex CLI", short: "Codex" },
  claude: { label: "Claude Code", short: "CC" },
  agy: { label: "Antigravity CLI", short: "AGY" },
};

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  hubConfig: HubConfig;
  hubStatus: HubStatus;
  accounts: WeChatAccount[];
  agentConfig: AgentConfig;
  agentState: AgentRuntimeState;
  providers: ProviderProfile[];
  harnessUsage?: HarnessUsageSnapshot[];
  onRefreshUsage?: (force?: boolean) => Promise<void>;
  unreadTotal: number;
  pendingMemoCount?: number;
  stickerCount: number;
  errorLogCount: number;
  memoryDirty: boolean;
  togglingAgent: boolean;
  skin: UiSkinId;
  onSelectSkin: (skin: UiSkinId) => void;
  onToggleDesktopPet: () => void;
  onToggleAgentRunning: (next: boolean) => void;
  onOpenAuthModal: () => void;
  onOpenSubagentDrawer: () => void;
  onOpenCommandPalette: () => void;
  onOpenSettings: (section?: string) => void;
  onRenameAccount: (accountId: string, alias: string) => Promise<void>;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  hubConfig,
  hubStatus,
  accounts,
  agentConfig,
  agentState,
  harnessUsage,
  onRefreshUsage,
  unreadTotal,
  pendingMemoCount = 0,
  errorLogCount,
  memoryDirty,
  togglingAgent,
  skin,
  onSelectSkin,
  onToggleDesktopPet,
  onToggleAgentRunning,
  onOpenAuthModal,
  onOpenSubagentDrawer,
  onOpenCommandPalette,
  onOpenSettings,
  onRenameAccount,
}) => {
  const [editingAccount, setEditingAccount] = useState(false);
  const [accountNameDraft, setAccountNameDraft] = useState("");
  const [savingAccountName, setSavingAccountName] = useState(false);
  const [appMenuOpen, setAppMenuOpen] = useState(false);
  const appMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!appMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (appMenuRef.current && !appMenuRef.current.contains(e.target as Node)) {
        setAppMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAppMenuOpen(false);
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [appMenuOpen]);

  const activeSkinMeta = UI_SKIN_MAP[skin] || UI_SKIN_MAP.obsidian;
  const petEnabled = agentConfig.desktopPet?.enabled !== false;

  const activeAccount =
    accounts.find((a) => a.id === hubStatus.activeAccountId) ||
    accounts.find((a) => a.authenticated) ||
    accounts[0] ||
    null;

  const isWeChatOnline = Boolean(hubStatus.healthy && activeAccount?.authenticated);
  const isHubUpOnly = Boolean(hubStatus.running && !isWeChatOnline);
  const accountDisplayName = activeAccount
    ? activeAccount.alias || activeAccount.ownUsername || activeAccount.id
    : "连接微信账号";
  const accountInitial = Array.from(accountDisplayName.trim())[0]?.toUpperCase() || "W";

  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: React.ReactNode;
    badge?: React.ReactNode;
  }> = [
    {
      id: "chat",
      label: "对话工作台",
      icon: <MessageSquare className="w-4 h-4" />,
      badge:
        unreadTotal > 0 ? (
          <span className="min-w-[20px] h-5 px-1.5 text-[11px] font-semibold tabular-nums rounded-full bg-[var(--accent-soft)] text-accent inline-flex items-center justify-center">
            {unreadTotal > 99 ? "99+" : unreadTotal}
          </span>
        ) : null,
    },
    {
      id: "assistant",
      label: "个人助手",
      icon: <Bot className="w-4 h-4" />,
      badge:
        pendingMemoCount > 0 ? (
          <span
            className="min-w-[20px] h-5 px-1.5 text-[11px] font-semibold tabular-nums rounded-full bg-[var(--amber-soft)] text-amber-tone inline-flex items-center justify-center"
            title={`${pendingMemoCount} 条待办便签`}
          >
            {pendingMemoCount > 99 ? "99+" : pendingMemoCount}
          </span>
        ) : null,
    },
    {
      id: "harness",
      label: "模型与 Harness",
      icon: <Cpu className="w-4 h-4" />,
    },
    {
      id: "memory",
      label: "全局记忆与人设",
      icon: <BookOpenText className="w-4 h-4" />,
      badge: memoryDirty ? (
        <span
          className="w-2 h-2 rounded-full bg-[var(--amber)]"
          title="memory.md 有未保存修改"
        />
      ) : null,
    },
    {
      id: "automation",
      label: "自动化与日程",
      icon: <Sparkles className="w-4 h-4" />,
      badge:
        agentConfig.proactive.enabled || agentConfig.moments.enabled ? (
          <span
            className="w-1.5 h-1.5 rounded-full bg-[var(--emerald)]"
            title="已开启主动聊天或朋友圈自动互动"
          />
        ) : null,
    },
    {
      id: "stickers",
      label: "表情包图库",
      icon: <Smile className="w-4 h-4" />,
    },
    {
      id: "logs",
      label: "运行日志",
      icon: <Terminal className="w-4 h-4" />,
      badge:
        errorLogCount > 0 ? (
          <span className="min-w-[20px] h-5 px-1.5 text-[11px] font-semibold tabular-nums rounded-full bg-[var(--rose-soft)] text-rose-tone inline-flex items-center justify-center">
            {errorLogCount > 99 ? "99+" : errorLogCount}
          </span>
        ) : null,
    },
  ];

  const activeSubCount = agentState.activeSubagents?.length || 0;
  const recentSubCount = agentState.recentSubagents?.length || 0;
  const busyCount = agentState.inFlightThreads.length + activeSubCount;

  return (
    <aside className="relative z-30 w-[232px] shrink-0 h-full bg-sidebar border-r border-hairline flex flex-col select-none">
      {/* Unified 52px macOS titlebar strip aligned across all panes */}
      <div className="page-header pl-[78px] pr-2.5 border-b border-hairline flex items-center justify-between gap-1.5 titlebar-drag">
        <span className="text-[14px] font-semibold tracking-[-0.015em] text-primary truncate">
          WeChat Agent
        </span>
        <div className="flex items-center gap-1 shrink-0 no-drag">
          {agentConfig.dryRun && (
            <span
              className="px-1.5 py-0.5 text-[11.5px] font-medium rounded-md bg-[var(--amber-soft)] text-amber-tone shrink-0"
              title="当前处于演练模式，不会真实发送微信消息"
            >
              演练
            </span>
          )}
          <button
            type="button"
            onClick={onOpenCommandPalette}
            className="h-7 px-2 rounded-lg bg-surface hover:bg-surface-2 border border-hairline text-muted hover:text-primary text-[11.5px] font-mono inline-flex items-center gap-1 transition-colors"
            title="全局搜索联系人、页面与快捷操作 (⌘K)"
          >
            <Search className="w-3 h-3" />
            <span>⌘K</span>
          </button>
        </div>
      </div>

      {/* Primary Workspace Navigation (Linear / Codex Desktop top-first hierarchy) */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-1">
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`no-drag w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-[10px] text-[13.5px] transition-colors ${
                active
                  ? "bg-[var(--bg-active)] text-primary font-medium"
                  : "text-secondary hover:text-primary hover:bg-[var(--bg-hover)] font-normal"
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span className={active ? "text-accent" : "text-muted"}>
                  {item.icon}
                </span>
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge && <span className="shrink-0">{item.badge}</span>}
            </button>
          );
        })}
      </nav>

      {/* Compact Codex-Style Bottom Dock (zero bottom-edge clipping on 13" screens) */}
      <div className="px-2.5 pb-2.5 pt-2 space-y-1.5 border-t border-hairline shrink-0">
        {/* Live Multi-Engine Quota Status Bar */}
        <QuotaStatusChip usage={harnessUsage} onRefresh={onRefreshUsage} />

        {/* Compact Status & Controls Strip */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onToggleAgentRunning(!agentState.running)}
            disabled={togglingAgent}
            className="no-drag flex-1 min-w-0 px-2.5 py-2 rounded-xl bg-surface hover:bg-surface-2/80 transition-colors flex items-center justify-between gap-2 text-left"
            style={{ boxShadow: "var(--shadow-card)" }}
            title={
              agentState.running
                ? `后台自动回复运行中（${agentState.sessionCount} 个活跃会话），点击暂停`
                : "点击开启后台自动回复守护"
            }
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="relative flex h-2 w-2 shrink-0">
                {agentState.running && (
                  <span className="live-dot-ring absolute inline-flex h-full w-full rounded-full bg-emerald-400" />
                )}
                <span
                  className={`relative inline-flex rounded-full h-2 w-2 ${
                    agentState.running ? "bg-emerald-500" : "bg-zinc-400/60"
                  }`}
                />
              </span>
              <span className="text-[12.5px] font-medium text-primary truncate">
                {agentState.running ? "自动回复" : "已暂停"}
              </span>
            </div>

            <div
              className={`w-8 h-[18px] rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                agentState.running ? "bg-emerald-500" : "bg-surface-3"
              }`}
            >
              {togglingAgent ? (
                <Loader2 className="w-3 h-3 animate-spin text-white mx-auto" />
              ) : (
                <span
                  className={`w-3.5 h-3.5 rounded-full bg-white shadow-sm transform transition-transform ${
                    agentState.running ? "translate-x-3.5" : "translate-x-0"
                  }`}
                />
              )}
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenSubagentDrawer}
            className={`no-drag shrink-0 h-[36px] px-2.5 rounded-xl transition-colors inline-flex items-center gap-1.5 ${
              activeSubCount > 0
                ? "bg-[var(--cyan-soft)] text-cyan-tone border border-cyan-500/30"
                : "bg-surface hover:bg-surface-2/80 text-muted hover:text-primary"
            }`}
            style={{ boxShadow: "var(--shadow-card)" }}
            title={
              activeSubCount > 0
                ? `${activeSubCount} 个后台任务运行中，点击查看轨迹`
                : `后台任务监视器（近期 ${recentSubCount} 条记录）`
            }
          >
            {activeSubCount > 0 ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <Cpu className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="text-[12px] font-medium tabular-nums">
              {activeSubCount > 0 ? activeSubCount : busyCount > 0 ? busyCount : "任务"}
            </span>
          </button>
        </div>

        {/* Codex-Style Bottom-Left Account + Settings Menu Trigger */}
        <div className="relative" ref={appMenuRef}>
          {editingAccount && activeAccount ? (
            <div
              className="rounded-xl bg-surface px-2.5 py-2"
              style={{ boxShadow: "var(--shadow-card)" }}
            >
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (savingAccountName) return;
                  setSavingAccountName(true);
                  try {
                    await onRenameAccount(activeAccount.id, accountNameDraft);
                    setEditingAccount(false);
                  } finally {
                    setSavingAccountName(false);
                  }
                }}
                className="flex items-center gap-1.5 no-drag"
              >
                <input
                  type="text"
                  autoFocus
                  value={accountNameDraft}
                  onChange={(e) => setAccountNameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      e.stopPropagation();
                      setEditingAccount(false);
                    }
                  }}
                  placeholder="输入账号显示名"
                  className="studio-input flex-1 min-w-0 px-2 py-1 text-[12.5px]"
                />
                <button
                  type="submit"
                  disabled={savingAccountName}
                  className="studio-btn studio-btn-primary w-7 h-7 p-0 shrink-0"
                  title="保存"
                >
                  {savingAccountName ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingAccount(false)}
                  className="studio-btn studio-btn-ghost w-7 h-7 p-0 shrink-0"
                  title="取消"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setAppMenuOpen((v) => !v)}
              className={`no-drag w-full rounded-xl px-2.5 py-2 transition-colors flex items-center justify-between gap-2 text-left ${
                appMenuOpen
                  ? "bg-[var(--bg-active)]"
                  : "bg-surface hover:bg-surface-2/85"
              }`}
              style={{ boxShadow: "var(--shadow-card)" }}
              title="打开菜单：桌面灵宠、切换皮肤、设置 (⌘,) 与微信账号"
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <div className="relative shrink-0">
                  <div className="w-7 h-7 rounded-full bg-surface-2 flex items-center justify-center text-[12.5px] font-semibold text-secondary">
                    {activeAccount ? accountInitial : <QrCode className="w-3.5 h-3.5 text-muted" />}
                  </div>
                  <span
                    className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-[var(--bg-surface)] ${
                      isWeChatOnline
                        ? "bg-emerald-500"
                        : isHubUpOnly
                          ? "bg-amber-500"
                          : "bg-zinc-400"
                    }`}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[12.5px] font-medium text-primary truncate leading-tight">
                    {accountDisplayName}
                  </div>
                  <div className="text-[11px] text-muted truncate mt-0.5">
                    {isWeChatOnline ? "微信在线" : isHubUpOnly ? "待扫码登录" : "未连接微信"}
                  </div>
                </div>
              </div>
              <Settings className="w-4 h-4 text-muted shrink-0" />
            </button>
          )}

          {/* Codex-style Upward Floating App & Settings Menu */}
          {appMenuOpen && (
            <div
              className="no-drag absolute left-0 bottom-full mb-2 w-[244px] rounded-2xl bg-surface border border-strong p-1.5 z-50 animate-fade-up"
              style={{ boxShadow: "var(--shadow-modal)" }}
            >
              {/* Account Header */}
              <div className="px-2.5 py-2 flex items-center justify-between gap-2 border-b border-hairline mb-1">
                <div className="min-w-0">
                  <div className="text-[12.5px] font-semibold text-primary truncate">
                    {accountDisplayName}
                  </div>
                  <div className="text-[11px] text-muted truncate">
                    {isWeChatOnline
                      ? `${hubConfig.mode === "embedded" ? "内置引擎" : "外部 Hub"} · 在线`
                      : "点击下方管理微信连接"}
                  </div>
                </div>
                {activeAccount && (
                  <button
                    type="button"
                    onClick={() => {
                      setAppMenuOpen(false);
                      setAccountNameDraft(
                        activeAccount.alias || activeAccount.ownUsername || "",
                      );
                      setEditingAccount(true);
                    }}
                    className="p-1.5 rounded-lg text-muted hover:text-primary hover:bg-[var(--bg-hover)] transition-colors shrink-0"
                    title="修改账号备注名"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Desktop Pet Toggle */}
              <button
                type="button"
                onClick={() => {
                  onToggleDesktopPet();
                  setAppMenuOpen(false);
                }}
                className="w-full px-2.5 py-2 rounded-xl text-[13px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center justify-between gap-2"
              >
                <span className="flex items-center gap-2.5">
                  <Cat className="w-4 h-4 text-accent" />
                  <span>{petEnabled ? "隐藏桌面灵宠" : "显示桌面灵宠"}</span>
                </span>
                <span
                  className={`text-[11px] px-1.5 py-0.5 rounded-md ${
                    petEnabled
                      ? "bg-[var(--emerald-soft)] text-emerald-tone"
                      : "bg-surface-2 text-faint"
                  }`}
                >
                  {petEnabled ? "开启" : "关闭"}
                </span>
              </button>

              {/* Settings (⌘,) */}
              <button
                type="button"
                onClick={() => {
                  setAppMenuOpen(false);
                  onOpenSettings("general");
                }}
                className="w-full px-2.5 py-2 rounded-xl text-[13px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center justify-between gap-2"
              >
                <span className="flex items-center gap-2.5">
                  <Settings className="w-4 h-4 text-muted" />
                  <span>设置</span>
                </span>
                <kbd className="text-[11px] font-mono text-faint px-1.5 py-0.5 rounded bg-surface-2">
                  ⌘,
                </kbd>
              </button>

              {/* WeChat Connection & QR Login */}
              <button
                type="button"
                onClick={() => {
                  setAppMenuOpen(false);
                  onOpenAuthModal();
                }}
                className="w-full px-2.5 py-2 rounded-xl text-[13px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center justify-between gap-2"
              >
                <span className="flex items-center gap-2.5">
                  <QrCode className="w-4 h-4 text-muted" />
                  <span>微信连接与扫码登录</span>
                </span>
                <ChevronRight className="w-3.5 h-3.5 text-faint" />
              </button>

              {/* Quick 6-Skin Swatch Bar + Customize Link */}
              <div className="mt-1 pt-2 px-2.5 pb-1.5 border-t border-hairline space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11.5px] text-muted flex items-center gap-1.5">
                    <Palette className="w-3.5 h-3.5" />
                    <span>快捷换肤 · {activeSkinMeta.name}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setAppMenuOpen(false);
                      onOpenSettings("appearance");
                    }}
                    className="text-[11px] text-accent hover:underline"
                  >
                    自定义
                  </button>
                </div>
                <div className="flex items-center justify-between gap-1">
                  {UI_SKINS.map((item) => {
                    const selected = item.id === skin;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onSelectSkin(item.id)}
                        title={`${item.name} · ${item.subtitle}`}
                        className={`w-7 h-7 rounded-full flex items-center justify-center transition-transform hover:scale-110 ${
                          selected
                            ? "ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--bg-surface)]"
                            : "ring-1 ring-black/15"
                        }`}
                        style={{
                          background: `linear-gradient(135deg, ${item.swatches[0]} 45%, ${item.swatches[2]} 55%)`,
                        }}
                      >
                        {selected && <Check className="w-3 h-3 text-white drop-shadow" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Clean Footer */}
              <div className="mt-1 pt-1.5 px-2.5 pb-0.5 border-t border-hairline flex items-center justify-between text-[11px] text-faint">
                <span>WeChat Agent Studio</span>
                <span className="font-mono">v0.2.0</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
