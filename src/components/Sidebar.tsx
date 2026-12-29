import React, { useState } from "react";
import {
  BookOpenText,
  Check,
  ChevronRight,
  Cpu,
  Loader2,
  MessageSquare,
  Moon,
  Pencil,
  QrCode,
  Smile,
  Sparkles,
  Sun,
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
  WeChatAccount,
} from "@shared/types";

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
  theme: "dark" | "light";
  onToggleTheme: () => void;
  onToggleAgentRunning: (next: boolean) => void;
  onOpenAuthModal: () => void;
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
  providers,
  unreadTotal,
  stickerCount,
  errorLogCount,
  memoryDirty,
  togglingAgent,
  theme,
  onToggleTheme,
  onToggleAgentRunning,
  onOpenAuthModal,
  onRenameAccount,
}) => {
  const [editingAccount, setEditingAccount] = useState(false);
  const [accountNameDraft, setAccountNameDraft] = useState("");
  const [savingAccountName, setSavingAccountName] = useState(false);
  const activeAccount =
    accounts.find((a) => a.id === hubStatus.activeAccountId) ||
    accounts.find((a) => a.authenticated) ||
    accounts[0] ||
    null;

  const isWeChatOnline = Boolean(hubStatus.healthy && activeAccount?.authenticated);
  const isHubUpOnly = Boolean(hubStatus.running && !isWeChatOnline);

  const activeHarness = agentConfig.activeHarness || agentState.activeHarness || "codex";
  const activeProviderId = agentConfig.activeProviderIds?.[activeHarness];
  const activeProvider =
    providers.find((p) => p.id === activeProviderId) ||
    providers.find((p) => p.harness === activeHarness) ||
    null;
  const activeProviderLabel =
    activeProvider?.name || agentState.activeProviderName || "未配置 Provider";

  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: React.ReactNode;
    badge?: React.ReactNode;
  }> = [
    {
      id: "chat",
      label: "对话工作台",
      icon: <MessageSquare className="w-[15px] h-[15px]" />,
      badge:
        unreadTotal > 0 ? (
          <span className="px-1.5 py-0.5 text-[10px] font-mono font-medium rounded-full bg-indigo-500/20 text-indigo-400">
            {unreadTotal > 99 ? "99+" : unreadTotal}
          </span>
        ) : null,
    },
    {
      id: "harness",
      label: "模型与 Harness",
      icon: <Cpu className="w-[15px] h-[15px]" />,
      badge: (
        <span className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-surface-3 text-muted">
          {HARNESS_LABELS[activeHarness].short}
        </span>
      ),
    },
    {
      id: "memory",
      label: "全局记忆与人设",
      icon: <BookOpenText className="w-[15px] h-[15px]" />,
      badge: memoryDirty ? (
        <span
          className="w-2 h-2 rounded-full bg-amber-500"
          title="memory.md 有未保存修改"
        />
      ) : null,
    },
    {
      id: "automation",
      label: "自动化与朋友圈",
      icon: <Sparkles className="w-[15px] h-[15px]" />,
      badge:
        agentConfig.proactive.enabled || agentConfig.moments.enabled ? (
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
        ) : null,
    },
    {
      id: "stickers",
      label: "表情包图库",
      icon: <Smile className="w-[15px] h-[15px]" />,
      badge:
        stickerCount > 0 ? (
          <span className="text-[11px] font-mono text-faint">{stickerCount}</span>
        ) : null,
    },
    {
      id: "logs",
      label: "运行日志",
      icon: <Terminal className="w-[15px] h-[15px]" />,
      badge:
        errorLogCount > 0 ? (
          <span className="px-1.5 py-0.5 text-[10px] font-mono rounded-full bg-rose-500/15 text-rose-400">
            {errorLogCount}
          </span>
        ) : null,
    },
  ];

  return (
    <aside className="w-[252px] shrink-0 h-full bg-sidebar border-r border-hairline flex flex-col select-none">
      {/* macOS hiddenInset titlebar drag strip with 76px traffic-light clearance */}
      <div className="h-10 pl-[76px] pr-3 flex items-center justify-between titlebar-drag shrink-0">
        <span className="text-[11px] font-mono tracking-tight text-faint">
          STUDIO
        </span>
        {agentConfig.dryRun && (
          <span className="no-drag px-1.5 py-0.5 text-[10px] font-medium rounded bg-amber-500/15 text-amber-400 border border-amber-500/25">
            演练
          </span>
        )}
      </div>

      {/* App Brand & Master Agent Toggle */}
      <div className="px-3 pb-3 space-y-2.5 shrink-0">
        <div className="flex items-center justify-between px-1">
          <div className="min-w-0">
            <h1 className="text-[13.5px] font-semibold tracking-tight text-primary truncate">
              WeChat Agent Studio
            </h1>
          </div>
        </div>

        {/* Live Agent Master Switch Pill */}
        <button
          type="button"
          onClick={() => onToggleAgentRunning(!agentState.running)}
          disabled={togglingAgent}
          className="no-drag w-full px-3 py-2.5 rounded-xl border border-hairline bg-surface hover:border-strong transition-all flex items-center justify-between gap-2 text-left group"
          title={agentState.running ? "点击暂停自动回复引擎" : "点击启动自动回复引擎"}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              {agentState.running && (
                <span className="live-dot-ring absolute inline-flex h-full w-full rounded-full bg-emerald-400" />
              )}
              <span
                className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                  agentState.running ? "bg-emerald-500" : "bg-zinc-500/60"
                }`}
              />
            </span>
            <div className="min-w-0">
              <div className="text-[12.5px] font-medium text-primary leading-tight">
                {agentState.running ? "自动回复运行中" : "自动回复已暂停"}
              </div>
              <div className="text-[11px] text-muted truncate mt-0.5 font-mono">
                {agentState.inFlightThreads.length > 0
                  ? `处理中 ${agentState.inFlightThreads.length} 个会话`
                  : agentState.running
                    ? `${agentState.sessionCount} 个活跃会话`
                    : "点击开启后台守护"}
              </div>
            </div>
          </div>

          {/* macOS Pill Switch */}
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

        {/* WeChat Connection Card */}
        <div className="rounded-xl border border-hairline bg-surface p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="px-1.5 py-0.5 text-[10.5px] font-medium rounded bg-surface-2 text-muted border border-hairline">
              {hubConfig.mode === "embedded" ? "内置独立引擎" : "直连现有 Hub"}
            </span>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isWeChatOnline
                    ? "bg-emerald-500"
                    : isHubUpOnly
                      ? "bg-amber-500"
                      : "bg-rose-500/80"
                }`}
              />
              <span
                className={
                  isWeChatOnline
                    ? "text-emerald-500"
                    : isHubUpOnly
                      ? "text-amber-500"
                      : "text-muted"
                }
              >
                {isWeChatOnline ? "在线" : isHubUpOnly ? "待扫码" : "未连接"}
              </span>
            </span>
          </div>

          <div className="px-0.5 min-w-0">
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
                className="flex items-center gap-1 no-drag"
              >
                <input
                  type="text"
                  autoFocus
                  value={accountNameDraft}
                  onChange={(e) => setAccountNameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setEditingAccount(false);
                  }}
                  placeholder="输入账号显示名"
                  className="studio-input flex-1 min-w-0 px-2 py-0.5 text-[12px]"
                />
                <button
                  type="submit"
                  disabled={savingAccountName}
                  className="studio-btn studio-btn-primary w-6 h-6 p-0 shrink-0"
                  title="保存"
                >
                  {savingAccountName ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Check className="w-3 h-3" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingAccount(false)}
                  className="studio-btn studio-btn-ghost w-6 h-6 p-0 shrink-0"
                  title="取消"
                >
                  <X className="w-3 h-3" />
                </button>
              </form>
            ) : (
              <div className="flex items-center justify-between gap-1 group">
                <div
                  className="text-[12.5px] font-medium text-primary truncate cursor-pointer"
                  title={activeAccount ? "双击修改账号名称" : undefined}
                  onDoubleClick={() => {
                    if (!activeAccount) return;
                    setAccountNameDraft(activeAccount.alias || activeAccount.ownUsername || "");
                    setEditingAccount(true);
                  }}
                >
                  {activeAccount
                    ? activeAccount.alias || activeAccount.ownUsername || activeAccount.id
                    : "未登录微信账号"}
                </div>
                {activeAccount && (
                  <button
                    type="button"
                    onClick={() => {
                      setAccountNameDraft(activeAccount.alias || activeAccount.ownUsername || "");
                      setEditingAccount(true);
                    }}
                    className="no-drag text-faint hover:text-primary p-0.5 rounded shrink-0 opacity-70 hover:opacity-100"
                    title="修改登录账号显示名"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}
            <div className="text-[11px] font-mono text-faint truncate">
              {activeAccount?.ownUsername
                ? activeAccount.ownUsername
                : hubStatus.url || `127.0.0.1:${hubConfig.embeddedPort}`}
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenAuthModal}
            className="no-drag w-full studio-btn studio-btn-secondary py-1.5 px-2.5 text-[12px]"
          >
            <QrCode className="w-3.5 h-3.5 text-muted" />
            <span>扫码登录 / 账号管理</span>
          </button>
        </div>

        {/* Active Harness Pill */}
        <button
          type="button"
          onClick={() => onSelectTab("harness")}
          className="no-drag w-full px-2.5 py-2 rounded-xl border border-hairline bg-surface hover:border-strong transition-colors flex items-center justify-between gap-2 text-left"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-[10.5px] font-mono px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-400 font-medium">
                {HARNESS_LABELS[activeHarness].label}
              </span>
            </div>
            <div className="text-[11.5px] text-secondary truncate mt-1">
              {activeProviderLabel}
            </div>
          </div>
          <ChevronRight className="w-3.5 h-3.5 text-faint shrink-0" />
        </button>
      </div>

      {/* Navigation List */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-1 space-y-0.5">
        <div className="px-2 pb-1 text-[10.5px] font-medium uppercase tracking-wider text-faint">
          工作区
        </div>
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`no-drag w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[12.5px] font-medium transition-colors ${
                active
                  ? "bg-surface text-primary border border-hairline shadow-sm"
                  : "text-muted hover:text-primary hover:bg-[var(--bg-hover)] border border-transparent"
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span className={active ? "text-indigo-400" : "text-muted"}>
                  {item.icon}
                </span>
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge && <span className="shrink-0">{item.badge}</span>}
            </button>
          );
        })}
      </nav>

      {/* Sidebar Bottom Footer */}
      <div className="p-2.5 border-t border-hairline flex items-center justify-between gap-2 shrink-0">
        <span className="px-1.5 text-[11px] font-mono text-faint truncate">
          Studio · v0.1.0
        </span>

        <button
          type="button"
          onClick={onToggleTheme}
          className="no-drag studio-btn studio-btn-secondary h-8 px-2.5 text-[11.5px] shrink-0"
          title={theme === "dark" ? "切换到浅色模式" : "切换到暗色模式"}
          aria-label="切换主题"
        >
          {theme === "dark" ? (
            <>
              <Sun className="w-3.5 h-3.5 text-amber-400" />
              <span>浅色</span>
            </>
          ) : (
            <>
              <Moon className="w-3.5 h-3.5 text-indigo-500" />
              <span>暗色</span>
            </>
          )}
        </button>
      </div>
    </aside>
  );
};
