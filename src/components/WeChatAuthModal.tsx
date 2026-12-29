import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  LogOut,
  Pencil,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  Server,
  Smartphone,
  Square,
  UserCheck,
  X,
} from "lucide-react";
import type {
  HubConfig,
  HubStatus,
  QrLoginOperation,
  WeChatAccount,
} from "@shared/types";

interface WeChatAuthModalProps {
  open: boolean;
  onClose: () => void;
  hubConfig: HubConfig;
  hubStatus: HubStatus;
  accounts: WeChatAccount[];
  onAfterChange: () => Promise<void>;
  onNotify: (level: "info" | "success" | "warn" | "error", text: string) => void;
}

const SUCCESS_QR_STATES = new Set(["completed", "succeeded"]);
const CANCELLED_QR_STATES = new Set(["cancelled", "canceled"]);
const FAILED_QR_STATES = new Set(["failed", "expired"]);
const POST_SCAN_QR_STATES = new Set([
  "awaiting_approval",
  "authenticating",
  "scanned",
  "confirming",
]);
const TERMINAL_QR_STATES = new Set([
  ...SUCCESS_QR_STATES,
  ...CANCELLED_QR_STATES,
  ...FAILED_QR_STATES,
]);

function getQrStateCopy(state: string, error?: string | null): {
  title: string;
  desc: string;
  tone: "neutral" | "amber" | "emerald" | "rose";
} {
  switch (state) {
    case "starting":
    case "queued":
    case "pending":
    case "awaiting_qr":
      return {
        title: "正在生成微信登录二维码",
        desc: "正在向内置微信引擎申请二维码，请稍候...",
        tone: "neutral",
      };
    case "qr_ready":
    case "awaiting_scan":
      return {
        title: "等待扫码",
        desc: "请打开手机微信「扫一扫」扫描上方二维码",
        tone: "amber",
      };
    case "awaiting_approval":
    case "scanned":
    case "confirming":
      return {
        title: "已扫码，请在手机确认",
        desc: "请在手机微信上点击「登录」按钮完成授权",
        tone: "emerald",
      };
    case "authenticating":
      return {
        title: "手机已确认，正在建立连接",
        desc: "正在完成微信认证并同步账号状态，请稍候...",
        tone: "emerald",
      };
    case "completed":
    case "succeeded":
      return {
        title: "登录成功！",
        desc: "微信账号已成功接入，联系人与会话列表已同步",
        tone: "emerald",
      };
    case "cancelled":
    case "canceled":
      return {
        title: "已取消扫码",
        desc: "你可以随时点击下方按钮重新发起二维码登录",
        tone: "neutral",
      };
    case "expired":
      return {
        title: "二维码已过期",
        desc: error || "二维码已超时失效，请点击刷新二维码重试",
        tone: "rose",
      };
    case "failed":
      return {
        title: "登录失败",
        desc: error || "二维码已过期或连接中断，请刷新二维码重试",
        tone: "rose",
      };
    default:
      return {
        title: `登录状态：${state}`,
        desc: error || "正在同步状态...",
        tone: "neutral",
      };
  }
}

export const WeChatAuthModal: React.FC<WeChatAuthModalProps> = ({
  open,
  onClose,
  hubConfig,
  hubStatus,
  accounts,
  onAfterChange,
  onNotify,
}) => {
  const [modeTab, setModeTab] = useState<"embedded" | "external">(hubConfig.mode);
  const [embeddedPort, setEmbeddedPort] = useState(String(hubConfig.embeddedPort || 16174));
  const [externalUrl, setExternalUrl] = useState(hubConfig.externalUrl || "http://127.0.0.1:6174");
  const [externalTokenFile, setExternalTokenFile] = useState(
    hubConfig.externalTokenFile || "~/.config/agent-wechat/desktop.token",
  );
  const [externalToken, setExternalToken] = useState(hubConfig.externalToken || "");
  const [showToken, setShowToken] = useState(false);

  const [newAlias, setNewAlias] = useState("");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [editingAccountId, setEditingAccountId] = useState<string | null>(null);
  const [editingAlias, setEditingAlias] = useState("");
  const [qrOp, setQrOp] = useState<QrLoginOperation | null>(null);

  const qrOpRef = useRef<QrLoginOperation | null>(null);
  qrOpRef.current = qrOp;
  const handledSuccessOpRef = useRef<string | null>(null);

  const handleQrSuccess = useCallback(
    async (op: QrLoginOperation) => {
      const opKey = op.operationId || `${op.accountId}:${op.state}`;
      if (handledSuccessOpRef.current === opKey) return;
      handledSuccessOpRef.current = opKey;
      onNotify("success", "微信扫码登录成功！");
      if (window.studio) {
        await window.studio.selectAccount(op.accountId).catch(() => {});
      }
      await onAfterChange();
    },
    [onAfterChange, onNotify],
  );

  // Sync local inputs when modal opens
  useEffect(() => {
    if (open) {
      setModeTab(hubConfig.mode);
      setEmbeddedPort(String(hubConfig.embeddedPort || 16174));
      setExternalUrl(hubConfig.externalUrl || "http://127.0.0.1:6174");
      setExternalTokenFile(
        hubConfig.externalTokenFile || "~/.config/agent-wechat/desktop.token",
      );
      setExternalToken(hubConfig.externalToken || "");
    } else {
      setQrOp(null);
      handledSuccessOpRef.current = null;
    }
  }, [open, hubConfig]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // Poll QR login state every 1.5s while active
  useEffect(() => {
    if (!open || !qrOp || TERMINAL_QR_STATES.has(qrOp.state) || !window.studio) {
      return;
    }
    let cancelled = false;
    let inFlight = false;
    const accountId = qrOp.accountId;
    const operationId = qrOp.operationId;

    const timer = window.setInterval(async () => {
      if (cancelled || inFlight || !window.studio) return;
      inFlight = true;
      try {
        const next = await window.studio.pollQrLogin(accountId, operationId);
        if (cancelled) return;
        if (TERMINAL_QR_STATES.has(next.state)) {
          cancelled = true;
          window.clearInterval(timer);
        }
        setQrOp(next);
        if (SUCCESS_QR_STATES.has(next.state)) {
          await handleQrSuccess(next);
        } else if (FAILED_QR_STATES.has(next.state)) {
          onNotify(
            "error",
            next.error ||
              (next.state === "expired"
                ? "微信登录二维码已过期，请刷新重试"
                : "微信扫码登录失败"),
          );
        }
      } catch (err) {
        if (!cancelled) {
          cancelled = true;
          window.clearInterval(timer);
          setQrOp((prev) =>
            prev
              ? {
                  ...prev,
                  state: "failed",
                  error: err instanceof Error ? err.message : String(err),
                }
              : null,
          );
        }
      } finally {
        inFlight = false;
      }
    }, 1500);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [open, qrOp?.operationId, qrOp?.accountId, qrOp?.state, handleQrSuccess, onNotify]);

  const ensureEmbeddedHubReady = useCallback(async () => {
    if (!window.studio) throw new Error("未连接到 Electron 主进程");
    const parsedPort = Math.max(1024, Math.min(65535, Number(embeddedPort) || 16174));
    if (hubConfig.mode !== "embedded" || hubConfig.embeddedPort !== parsedPort) {
      await window.studio.updateHubConfig({
        mode: "embedded",
        embeddedPort: parsedPort,
      });
    }
    if (!hubStatus.running || !hubStatus.healthy || hubConfig.mode !== "embedded") {
      await window.studio.startHub();
    }
  }, [embeddedPort, hubConfig.mode, hubConfig.embeddedPort, hubStatus.running, hubStatus.healthy]);

  const handleStartEmbedded = async () => {
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法启动内置引擎");
      return;
    }
    setBusyAction("start-embedded");
    try {
      const parsedPort = Math.max(1024, Math.min(65535, Number(embeddedPort) || 16174));
      await window.studio.updateHubConfig({ mode: "embedded", embeddedPort: parsedPort });
      const status = await window.studio.startHub();
      await onAfterChange();
      if (status.error) {
        onNotify("error", `引擎启动异常：${status.error}`);
      } else {
        onNotify("success", `内置独立引擎已就绪 (${status.url})`);
      }
    } catch (err) {
      onNotify("error", `启动内置引擎失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleStopHub = async () => {
    if (!window.studio) return;
    setBusyAction("stop-hub");
    try {
      await window.studio.stopHub();
      setQrOp(null);
      await onAfterChange();
      onNotify("info", "已停止微信引擎连接");
    } catch (err) {
      onNotify("error", `停止失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateAndScan = async () => {
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法生成真实微信二维码");
      return;
    }
    setBusyAction("create-qr");
    try {
      await ensureEmbeddedHubReady();
      const acc = await window.studio.createAccount(newAlias.trim() || undefined);
      setNewAlias("");
      handledSuccessOpRef.current = null;
      const op = await window.studio.startQrLogin(acc.id, true);
      setQrOp(op);
      if (SUCCESS_QR_STATES.has(op.state)) {
        await handleQrSuccess(op);
      } else {
        await onAfterChange();
      }
    } catch (err) {
      onNotify("error", `发起扫码登录失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleRescanAccount = async (accountId: string) => {
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法发起扫码");
      return;
    }
    setBusyAction(`qr-${accountId}`);
    try {
      if (modeTab === "embedded") {
        await ensureEmbeddedHubReady();
      }
      const prev = qrOpRef.current;
      if (prev && !TERMINAL_QR_STATES.has(prev.state)) {
        await window.studio.cancelQrLogin(prev.accountId, prev.operationId).catch(() => {});
      }
      handledSuccessOpRef.current = null;
      const op = await window.studio.startQrLogin(accountId, true);
      setQrOp(op);
      if (SUCCESS_QR_STATES.has(op.state)) {
        await handleQrSuccess(op);
      }
    } catch (err) {
      onNotify("error", `请求二维码失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleCancelQr = async () => {
    if (!qrOp) return;
    if (window.studio && !TERMINAL_QR_STATES.has(qrOp.state)) {
      await window.studio.cancelQrLogin(qrOp.accountId, qrOp.operationId).catch(() => {});
    }
    setQrOp(null);
  };

  const handleSelectAccount = async (accountId: string) => {
    if (!window.studio) return;
    setBusyAction(`select-${accountId}`);
    try {
      await window.studio.selectAccount(accountId);
      await onAfterChange();
      onNotify("success", "已切换当前活跃微信账号");
    } catch (err) {
      onNotify("error", `切换账号失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleLogoutAccount = async (accountId: string) => {
    if (!window.studio) return;
    setBusyAction(`logout-${accountId}`);
    try {
      await window.studio.logoutAccount(accountId);
      if (qrOp?.accountId === accountId) setQrOp(null);
      await onAfterChange();
      onNotify("info", "账号已退出登录");
    } catch (err) {
      onNotify("error", `退出登录失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleRefreshAccounts = async () => {
    if (!window.studio) return;
    setBusyAction("refresh-accounts");
    try {
      await window.studio.refreshAccounts();
      await onAfterChange();
    } catch (err) {
      onNotify("error", `刷新账号列表失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveExternal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法连接外部 Hub");
      return;
    }
    setBusyAction("save-external");
    try {
      await window.studio.updateHubConfig({
        mode: "external",
        externalUrl: externalUrl.trim() || "http://127.0.0.1:6174",
        externalTokenFile: externalTokenFile.trim(),
        externalToken: externalToken.trim() || undefined,
      });
      const status = await window.studio.startHub();
      await window.studio.refreshAccounts().catch(() => {});
      await onAfterChange();
      if (status.error) {
        onNotify("error", `连接 Hub 失败：${status.error}`);
      } else {
        onNotify("success", `已连接到外部 Hub (${status.url})`);
      }
    } catch (err) {
      onNotify("error", `连接失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveAccountAlias = async (accountId: string) => {
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法重命名账号");
      return;
    }
    setBusyAction(`rename-${accountId}`);
    try {
      await window.studio.renameAccount(accountId, editingAlias.trim());
      await onAfterChange();
      setEditingAccountId(null);
      onNotify("success", editingAlias.trim() ? `已将账号改名为「${editingAlias.trim()}」` : "已恢复默认账号名");
    } catch (err) {
      onNotify("error", `改名失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusyAction(null);
    }
  };

  if (!open) return null;

  const qrCopy = qrOp ? getQrStateCopy(qrOp.state, qrOp.error) : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-up"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[640px] max-h-[88vh] flex flex-col rounded-2xl bg-surface border border-strong overflow-hidden"
        style={{ boxShadow: "var(--shadow-modal)" }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-hairline flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-indigo-500/15 border border-indigo-500/25 flex items-center justify-center text-indigo-400 shrink-0">
              <QrCode className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-[14.5px] font-semibold text-primary leading-tight">
                微信连接与扫码登录
              </h2>
              <div className="flex items-center gap-2 mt-0.5 text-[11.5px] text-muted font-mono truncate">
                <span
                  className={`inline-block w-1.5 h-1.5 rounded-full ${
                    hubStatus.healthy
                      ? "bg-emerald-500"
                      : hubStatus.running
                        ? "bg-amber-500"
                        : "bg-zinc-500"
                  }`}
                />
                <span>{hubStatus.url || `http://127.0.0.1:${hubConfig.embeddedPort}`}</span>
                {hubStatus.version && <span>· v{hubStatus.version}</span>}
                {hubStatus.pid && <span>· PID {hubStatus.pid}</span>}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="studio-btn studio-btn-ghost w-8 h-8 p-0"
            aria-label="关闭"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-5 pt-3.5 pb-2 shrink-0">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-surface-2 border border-hairline">
            <button
              type="button"
              onClick={() => setModeTab("embedded")}
              className={`py-2 px-3 rounded-lg text-[12.5px] font-medium transition-all flex items-center justify-center gap-2 ${
                modeTab === "embedded"
                  ? "bg-surface text-primary shadow-sm border border-hairline"
                  : "text-muted hover:text-primary border border-transparent"
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>内置独立引擎（扫码登录微信）</span>
            </button>
            <button
              type="button"
              onClick={() => setModeTab("external")}
              className={`py-2 px-3 rounded-lg text-[12.5px] font-medium transition-all flex items-center justify-center gap-2 ${
                modeTab === "external"
                  ? "bg-surface text-primary shadow-sm border border-hairline"
                  : "text-muted hover:text-primary border border-transparent"
              }`}
            >
              <Server className="w-3.5 h-3.5" />
              <span>直连现有 Hub</span>
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 py-3 space-y-4">
          {hubStatus.error && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 flex items-start gap-2.5 text-[12px] text-rose-400">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="min-w-0 break-words">{hubStatus.error}</div>
            </div>
          )}

          {modeTab === "embedded" ? (
            <>
              {/* Embedded Engine Status Bar */}
              <div className="p-3.5 rounded-xl bg-surface-2/70 border border-hairline flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-[12.5px] font-medium text-primary">
                        内置独立引擎状态
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10.5px] font-medium ${
                          hubConfig.mode === "embedded" && hubStatus.healthy
                            ? "bg-emerald-500/15 text-emerald-500"
                            : "bg-surface-3 text-muted"
                        }`}
                      >
                        {hubConfig.mode === "embedded" && hubStatus.healthy
                          ? "运行正常"
                          : hubConfig.mode === "embedded" && hubStatus.running
                            ? "启动中"
                            : "未启用"}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11.5px] text-muted font-mono">
                      <span>监听端口</span>
                      <input
                        type="number"
                        value={embeddedPort}
                        onChange={(e) => setEmbeddedPort(e.target.value)}
                        className="studio-input w-20 px-2 py-0.5 text-[11.5px] font-mono"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  {hubConfig.mode === "embedded" && hubStatus.running ? (
                    <button
                      type="button"
                      onClick={handleStopHub}
                      disabled={busyAction !== null}
                      className="studio-btn studio-btn-secondary px-2.5 py-1.5 text-[12px]"
                    >
                      {busyAction === "stop-hub" ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Square className="w-3 h-3 text-rose-400" />
                      )}
                      <span>停止引擎</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleStartEmbedded}
                      disabled={busyAction !== null}
                      className="studio-btn studio-btn-primary px-3 py-1.5 text-[12px]"
                    >
                      {busyAction === "start-embedded" ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Play className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {hubConfig.mode === "embedded" ? "启动引擎" : "切换并启动引擎"}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {/* QR Code Active Stage OR New Account Launcher */}
              {qrOp ? (
                <div className="p-5 rounded-2xl bg-surface-2/60 border border-hairline flex flex-col items-center text-center space-y-4">
                  {/* Crisp White QR Card */}
                  <div className="w-56 h-56 rounded-2xl bg-white p-3.5 shadow-md flex items-center justify-center relative overflow-hidden">
                    {SUCCESS_QR_STATES.has(qrOp.state) ? (
                      <div className="flex flex-col items-center gap-2.5 text-emerald-600">
                        <CheckCircle2 className="w-14 h-14 text-emerald-500" />
                        <span className="text-[13px] font-semibold">微信已登录</span>
                      </div>
                    ) : FAILED_QR_STATES.has(qrOp.state) ? (
                      <div className="flex flex-col items-center gap-2.5 text-rose-500 px-3">
                        <AlertCircle className="w-12 h-12 text-rose-500" />
                        <span className="text-[12.5px] font-medium text-zinc-700">
                          {qrOp.state === "expired" ? "二维码已过期" : "登录未完成"}
                        </span>
                      </div>
                    ) : CANCELLED_QR_STATES.has(qrOp.state) ? (
                      <div className="flex flex-col items-center gap-2 text-zinc-500">
                        <X className="w-10 h-10 text-zinc-400" />
                        <span className="text-[12.5px]">已取消扫码</span>
                      </div>
                    ) : POST_SCAN_QR_STATES.has(qrOp.state) ? (
                      <div className="flex flex-col items-center gap-2.5 text-emerald-600 px-3">
                        <Smartphone className="w-12 h-12 text-emerald-500" />
                        <span className="text-[12.5px] font-medium text-zinc-700">
                          {qrOp.state === "authenticating"
                            ? "正在完成登录..."
                            : "请在手机微信确认"}
                        </span>
                      </div>
                    ) : qrOp.qrDataUrl ? (
                      <img
                        src={qrOp.qrDataUrl}
                        alt="微信扫码登录二维码"
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-2 text-zinc-500">
                        <Loader2 className="w-7 h-7 animate-spin text-indigo-500" />
                        <span className="text-[11.5px]">获取二维码中...</span>
                      </div>
                    )}
                  </div>

                  {/* Live State Text */}
                  {qrCopy && (
                    <div className="space-y-1 max-w-sm">
                      <div className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold">
                        {!TERMINAL_QR_STATES.has(qrOp.state) && (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400" />
                        )}
                        <span
                          className={
                            qrCopy.tone === "emerald"
                              ? "text-emerald-500"
                              : qrCopy.tone === "amber"
                                ? "text-amber-400"
                                : qrCopy.tone === "rose"
                                  ? "text-rose-400"
                                  : "text-primary"
                          }
                        >
                          {qrCopy.title}
                        </span>
                      </div>
                      <p className="text-[12px] text-muted">{qrCopy.desc}</p>
                      <p className="text-[10.5px] font-mono text-faint">
                        account: {qrOp.accountId} · state: {qrOp.state}
                      </p>
                    </div>
                  )}

                  {/* Actions */}
                  <div className="flex items-center gap-2">
                    {SUCCESS_QR_STATES.has(qrOp.state) ? (
                      <>
                        <button
                          type="button"
                          onClick={onClose}
                          className="studio-btn studio-btn-primary px-4 py-1.5 text-[12px]"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>完成并关闭</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setQrOp(null)}
                          className="studio-btn studio-btn-ghost px-3 py-1.5 text-[12px]"
                        >
                          收起
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => handleRescanAccount(qrOp.accountId)}
                          disabled={busyAction !== null}
                          className="studio-btn studio-btn-secondary px-3 py-1.5 text-[12px]"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${
                              busyAction === `qr-${qrOp.accountId}` ? "animate-spin" : ""
                            }`}
                          />
                          <span>刷新二维码</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleCancelQr}
                          className="studio-btn studio-btn-ghost px-3 py-1.5 text-[12px]"
                        >
                          {TERMINAL_QR_STATES.has(qrOp.state) ? "收起" : "取消扫码"}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-surface-2/50 border border-hairline space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-[13px] font-medium text-primary">
                        添加微信账号（应用内扫码）
                      </h3>
                      <p className="text-[11.5px] text-muted mt-0.5">
                        内置独立引擎无需额外终端，直接在桌面端完成扫码登录与会话同步。
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newAlias}
                      onChange={(e) => setNewAlias(e.target.value)}
                      placeholder="账号备注名（可选，如：工作号 / 主号）"
                      className="studio-input flex-1 px-3 py-1.5 text-[12.5px]"
                    />
                    <button
                      type="button"
                      onClick={handleCreateAndScan}
                      disabled={busyAction !== null}
                      className="studio-btn studio-btn-primary px-3.5 py-1.5 text-[12.5px] shrink-0"
                    >
                      {busyAction === "create-qr" ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Plus className="w-3.5 h-3.5" />
                      )}
                      <span>新建账号并扫码登录</span>
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            /* External Hub Mode */
            <form
              onSubmit={handleSaveExternal}
              className="p-4 rounded-xl bg-surface-2/50 border border-hairline space-y-3.5"
            >
              <div>
                <h3 className="text-[13px] font-medium text-primary">
                  直连本机或局域网已运行的 Hub
                </h3>
                <p className="text-[11.5px] text-muted mt-0.5">
                  复用你已启动的 <span className="font-mono">wx / agent-wechat</span> 守护进程，不抢占已有微信登录态。
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11.5px] font-medium text-secondary">Hub URL</label>
                <input
                  type="text"
                  value={externalUrl}
                  onChange={(e) => setExternalUrl(e.target.value)}
                  placeholder="http://127.0.0.1:6174"
                  className="studio-input w-full px-3 py-2 text-[12.5px] font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11.5px] font-medium text-secondary">
                  Token 文件路径
                </label>
                <input
                  type="text"
                  value={externalTokenFile}
                  onChange={(e) => setExternalTokenFile(e.target.value)}
                  placeholder="~/.config/agent-wechat/desktop.token"
                  className="studio-input w-full px-3 py-2 text-[12.5px] font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11.5px] font-medium text-secondary">
                  内联 Token（可选，填写后优先于 Token 文件）
                </label>
                <div className="relative">
                  <input
                    type={showToken ? "text" : "password"}
                    value={externalToken}
                    onChange={(e) => setExternalToken(e.target.value)}
                    placeholder="留空则自动读取上方 Token 文件"
                    className="studio-input w-full pl-3 pr-9 py-2 text-[12.5px] font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowToken((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-primary"
                  >
                    {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="submit"
                  disabled={busyAction !== null}
                  className="studio-btn studio-btn-primary px-4 py-2 text-[12.5px]"
                >
                  {busyAction === "save-external" ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Server className="w-3.5 h-3.5" />
                  )}
                  <span>保存并连接</span>
                </button>
              </div>
            </form>
          )}

          {/* Existing Accounts Switcher (shared across both tabs) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-[12px] font-medium text-muted uppercase tracking-wider">
                已有账号 ({accounts.length})
              </h3>
              <button
                type="button"
                onClick={handleRefreshAccounts}
                disabled={busyAction !== null}
                className="studio-btn studio-btn-ghost px-2 py-1 text-[11.5px]"
              >
                <RefreshCw
                  className={`w-3 h-3 ${
                    busyAction === "refresh-accounts" ? "animate-spin" : ""
                  }`}
                />
                <span>刷新列表</span>
              </button>
            </div>

            {accounts.length === 0 ? (
              <div className="p-5 rounded-xl border border-dashed border-hairline text-center text-[12px] text-muted">
                当前 Hub 暂无已注册账号
              </div>
            ) : (
              <div className="space-y-1.5">
                {accounts.map((acc) => {
                  const isActive = acc.id === hubStatus.activeAccountId;
                  return (
                    <div
                      key={acc.id}
                      className={`p-3 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
                        isActive
                          ? "bg-indigo-500/8 border-indigo-500/30"
                          : "bg-surface-2/40 border-hairline"
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        {editingAccountId === acc.id ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              void handleSaveAccountAlias(acc.id);
                            }}
                            className="flex items-center gap-1.5"
                          >
                            <input
                              type="text"
                              autoFocus
                              value={editingAlias}
                              onChange={(e) => setEditingAlias(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Escape") setEditingAccountId(null);
                              }}
                              placeholder="输入新的账号显示名"
                              className="studio-input flex-1 max-w-[220px] px-2.5 py-1 text-[12px]"
                            />
                            <button
                              type="submit"
                              disabled={busyAction !== null}
                              className="studio-btn studio-btn-primary px-2 py-1 text-[11.5px]"
                            >
                              {busyAction === `rename-${acc.id}` ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Check className="w-3 h-3" />
                              )}
                              <span>保存</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingAccountId(null)}
                              className="studio-btn studio-btn-ghost px-1.5 py-1 text-[11.5px]"
                            >
                              取消
                            </button>
                          </form>
                        ) : (
                          <div className="flex items-center gap-2">
                            <span className="text-[13px] font-medium text-primary truncate">
                              {acc.alias || acc.ownUsername || acc.id}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingAccountId(acc.id);
                                setEditingAlias(acc.alias || acc.ownUsername || "");
                              }}
                              className="text-faint hover:text-primary p-0.5 rounded shrink-0"
                              title="修改账号名称"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10.5px] font-medium ${
                                acc.authenticated
                                  ? "bg-emerald-500/15 text-emerald-500"
                                  : "bg-amber-500/15 text-amber-400"
                              }`}
                            >
                              {acc.authenticated ? "已登录" : "待扫码"}
                            </span>
                            {isActive && (
                              <span className="px-1.5 py-0.5 rounded text-[10.5px] font-medium bg-indigo-500/15 text-indigo-400">
                                当前使用
                              </span>
                            )}
                          </div>
                        )}
                        <div className="text-[11px] font-mono text-faint truncate">
                          {acc.ownUsername ? `${acc.ownUsername} · ` : ""}
                          id={acc.id} · {acc.connection || "idle"}
                          {acc.contactSyncReady ? " · 联系人已同步" : ""}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {!isActive && (
                          <button
                            type="button"
                            onClick={() => handleSelectAccount(acc.id)}
                            disabled={busyAction !== null}
                            className="studio-btn studio-btn-secondary px-2.5 py-1 text-[11.5px]"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>切换</span>
                          </button>
                        )}
                        {modeTab === "embedded" && (
                          <button
                            type="button"
                            onClick={() => handleRescanAccount(acc.id)}
                            disabled={busyAction !== null}
                            className="studio-btn studio-btn-secondary px-2.5 py-1 text-[11.5px]"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            <span>重新扫码登录</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleLogoutAccount(acc.id)}
                          disabled={busyAction !== null}
                          className="studio-btn studio-btn-ghost w-7 h-7 p-0 text-muted hover:text-rose-400"
                          title="退出登录"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
