import React, { useEffect, useRef, useState } from "react";
import {
  BookOpenText,
  Cat,
  Check,
  Cpu,
  Loader2,
  MessageSquare,
  Palette,
  Pencil,
  QrCode,
  Search,
  Smile,
  Sparkles,
  Terminal,
  X,
} from "lucide-react";
import type {
  AgentConfig,
  AgentRuntimeState,
  HarnessId,
  HubConfig,
  HubStatus,
  ProviderProfile,
  UiSkinId,
  WeChatAccount,
} from "@shared/types";
import { UI_SKINS, UI_SKIN_MAP } from "../themes";

export type NavTab =
  | "chat"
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
  unreadTotal: number;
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
  unreadTotal,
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
  onRenameAccount,
}) => {
  const [editingAccount, setEditingAccount] = useState(false);
  const [accountNameDraft, setAccountNameDraft] = useState("");
  const [savingAccountName, setSavingAccountName] = useState(false);
  const [skinOpen, setSkinOpen] = useState(false);
  const skinMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!skinOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (skinMenuRef.current && !skinMenuRef.current.contains(e.target as Node)) {
        setSkinOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSkinOpen(false);
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [skinOpen]);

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
      label: "自动化与朋友圈",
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
    <aside className="w-[232px] shrink-0 h-full bg-sidebar border-r border-hairline flex flex-col select-none">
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

      {/* Compact Bottom Control Dock */}
      <div className="px-2.5 pb-2.5 pt-2 space-y-2 border-t border-hairline shrink-0">
        {/* Clickable Background Tasks Monitor Pill (Codex-style live tasks button) */}
        <button
          type="button"
          onClick={onOpenSubagentDrawer}
          className={`no-drag w-full px-3 py-2 rounded-xl transition-colors flex items-center justify-between gap-2 text-left ${
            activeSubCount > 0
              ? "bg-[var(--cyan-soft)] hover:brightness-105 text-primary border border-cyan-500/25"
              : "bg-surface hover:bg-surface-2/80 text-secondary"
          }`}
          style={{ boxShadow: "var(--shadow-card)" }}
          title="点击查看所有后台任务的实时执行进度与历史记录"
        >
          <span className="flex items-center gap-2 min-w-0">
            {activeSubCount > 0 ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-tone shrink-0" />
            ) : (
              <Cpu className="w-3.5 h-3.5 text-muted shrink-0" />
            )}
            <span className="text-[12.5px] font-medium truncate">
              {activeSubCount > 0 ? "后台任务运行中" : "后台任务"}
            </span>
          </span>
          {activeSubCount > 0 ? (
            <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-cyan-500/20 text-cyan-tone text-[11px] font-semibold tabular-nums inline-flex items-center justify-center shrink-0">
              {activeSubCount}
            </span>
          ) : recentSubCount > 0 ? (
            <span className="text-[11.5px] text-faint tabular-nums shrink-0">
              {recentSubCount} 条
            </span>
          ) : (
            <span className="text-[11.5px] text-faint shrink-0">空闲</span>
          )}
        </button>

        {/* Master Auto-Reply Switch */}
        <button
          type="button"
          onClick={() => onToggleAgentRunning(!agentState.running)}
          disabled={togglingAgent}
          className="no-drag w-full px-3 py-2.5 rounded-xl bg-surface hover:bg-surface-2/80 transition-colors flex items-center justify-between gap-2 text-left"
          style={{ boxShadow: "var(--shadow-card)" }}
          title={
            agentState.running
              ? `后台自动回复运行中（${agentState.sessionCount} 个活跃会话），点击暂停`
              : "点击开启后台自动回复守护"
          }
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              {agentState.running && (
                <span className="live-dot-ring absolute inline-flex h-full w-full rounded-full bg-emerald-400" />
              )}
              <span
                className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                  agentState.running ? "bg-emerald-500" : "bg-zinc-400/60"
                }`}
              />
            </span>
            <div className="min-w-0">
              <div className="text-[13px] font-medium text-primary leading-tight truncate">
                {agentState.running ? "自动回复开启" : "自动回复暂停"}
              </div>
              {busyCount > 0 && (
                <div className="text-[12px] text-accent truncate mt-0.5 tabular-nums">
                  正在处理 {busyCount} 项任务
                </div>
              )}
            </div>
          </div>

          <div
            className={`w-9 h-5 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
              agentState.running ? "bg-emerald-500" : "bg-surface-3"
            }`}
          >
            {togglingAgent ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-white mx-auto" />
            ) : (
              <span
                className={`w-4 h-4 rounded-full bg-white shadow-sm transform transition-transform ${
                  agentState.running ? "translate-x-4" : "translate-x-0"
                }`}
              />
            )}
          </div>
        </button>

        {/* WeChat Account Profile Pill */}
        <div
          className="rounded-xl bg-surface px-2.5 py-2 transition-colors"
          style={{ boxShadow: "var(--shadow-card)" }}
        >
          {editingAccount && activeAccount ? (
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
          ) : (
            <div className="flex items-center gap-2.5 group">
              <button
                type="button"
                onClick={onOpenAuthModal}
                className="no-drag flex-1 flex items-center gap-2.5 min-w-0 text-left rounded-lg py-0.5 hover:opacity-90 transition-opacity"
                title={
                  activeAccount
                    ? `${accountDisplayName}${activeAccount.ownUsername ? ` (${activeAccount.ownUsername})` : ""} · ${hubConfig.mode === "embedded" ? "内置独立引擎" : "外部 Hub"} · 点击管理微信账号与扫码登录`
                    : "点击扫码登录微信账号"
                }
              >
                <div className="relative shrink-0">
                  <div className="w-8 h-8 rounded-full bg-surface-2 flex items-center justify-center text-[13px] font-semibold text-secondary">
                    {activeAccount ? accountInitial : <QrCode className="w-4 h-4 text-muted" />}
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
                  <div
                    className="text-[13px] font-medium text-primary truncate leading-tight"
                    onDoubleClick={(e) => {
                      if (!activeAccount) return;
                      e.stopPropagation();
                      setAccountNameDraft(
                        activeAccount.alias || activeAccount.ownUsername || "",
                      );
                      setEditingAccount(true);
                    }}
                  >
                    {accountDisplayName}
                  </div>
                  <div className="text-[12px] text-muted truncate mt-0.5">
                    {isWeChatOnline ? "微信在线" : isHubUpOnly ? "待扫码登录" : "未连接微信"}
                  </div>
                </div>
              </button>

              {activeAccount && (
                <button
                  type="button"
                  onClick={() => {
                    setAccountNameDraft(
                      activeAccount.alias || activeAccount.ownUsername || "",
                    );
                    setEditingAccount(true);
                  }}
                  className="no-drag opacity-0 group-hover:opacity-100 text-muted hover:text-primary p-1.5 rounded-lg hover:bg-[var(--bg-hover)] transition-all shrink-0"
                  title="修改登录账号名称"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Footer Version + Desktop Pet Quick Toggle + 6-Skin Theme Picker */}
        <div className="px-1 pt-0.5 flex items-center justify-between gap-1.5">
          <span className="text-[11.5px] font-mono text-faint shrink-0">v0.2.0</span>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onToggleDesktopPet}
              className={`no-drag studio-btn h-8 px-2 text-[12px] ${
                petEnabled
                  ? "bg-[var(--accent-soft)] text-accent border border-[var(--accent-border)]"
                  : "studio-btn-ghost text-muted"
              }`}
              title={petEnabled ? "桌面灵宠运行中（点击隐藏，或在自动化→生图与桌面切换形象）" : "点击召唤桌面灵宠"}
              aria-label="切换桌面灵宠"
            >
              <Cat className="w-3.5 h-3.5 shrink-0" />
              <span>桌宠</span>
            </button>

            <div className="relative" ref={skinMenuRef}>
              <button
                type="button"
                onClick={() => setSkinOpen((v) => !v)}
                className="no-drag studio-btn studio-btn-ghost h-8 px-2 text-[12px] shrink-0"
                title={`当前皮肤：${activeSkinMeta.name}（点击切换 6 套主题皮肤）`}
                aria-label="切换主题皮肤"
              >
                <span
                  className="w-3 h-3 rounded-full border border-strong shrink-0"
                  style={{
                    background: `linear-gradient(135deg, ${activeSkinMeta.swatches[0]} 45%, ${activeSkinMeta.swatches[2]} 55%)`,
                  }}
                />
                <span>{activeSkinMeta.name}</span>
              </button>

              {skinOpen && (
                <div
                  className="no-drag absolute right-0 bottom-full mb-2 w-[212px] rounded-2xl bg-surface border border-strong p-2.5 z-50 animate-fade-up"
                  style={{ boxShadow: "var(--shadow-modal)" }}
                >
                  <div className="px-1 pb-2 flex items-center justify-between">
                    <span className="text-[12px] font-semibold text-primary flex items-center gap-1.5">
                      <Palette className="w-3.5 h-3.5 text-accent" />
                      <span>界面皮肤</span>
                    </span>
                    <span className="text-[11px] text-faint">6 套质感配色</span>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    {UI_SKINS.map((item) => {
                      const selected = item.id === skin;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            onSelectSkin(item.id);
                            setSkinOpen(false);
                          }}
                          className={`text-left p-2 rounded-xl border transition-all ${
                            selected
                              ? "border-accent bg-[var(--accent-soft)]"
                              : "border-hairline bg-surface-2/50 hover:bg-[var(--bg-hover)] hover:border-strong"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5 mb-1.5">
                            <div className="flex items-center -space-x-1">
                              <span
                                className="w-3.5 h-3.5 rounded-full ring-1 ring-black/15"
                                style={{ backgroundColor: item.swatches[0] }}
                              />
                              <span
                                className="w-3.5 h-3.5 rounded-full ring-1 ring-black/15"
                                style={{ backgroundColor: item.swatches[2] }}
                              />
                              <span
                                className="w-3.5 h-3.5 rounded-full ring-1 ring-black/15"
                                style={{ backgroundColor: item.swatches[3] }}
                              />
                            </div>
                            {selected && <Check className="w-3.5 h-3.5 text-accent shrink-0" />}
                          </div>
                          <div className="text-[12.5px] font-medium text-primary leading-tight">
                            {item.name}
                          </div>
                          <div className="text-[10.5px] text-muted truncate mt-0.5">
                            {item.subtitle}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
};
