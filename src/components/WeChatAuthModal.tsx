import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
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

function formatAuthError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || "");
  const cleaned = raw.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i, "").trim();
  if (/operation_in_progress|409/i.test(cleaned)) {
    return "后台已有重连或扫码任务正在执行，请稍等几秒再点击重试";
  }
  if (/login_failed/i.test(cleaned)) {
    return "连接微信登录服务器超时（若该账号走新加坡等海外节点，请开启 Clash Verge TUN 模式后重试）";
  }
  return cleaned || "未知错误";
}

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
        desc: "正在向内置微信引擎申请二维码，请稍候…",
        tone: "neutral",
      };
    case "qr_ready":
    case "awaiting_scan":
      return {
        title: "请使用微信扫一扫",
        desc: "打开手机微信扫描上方二维码完成登录",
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
        title: "正在建立连接",
        desc: "手机已确认，正在同步微信账号与会话列表…",
        tone: "emerald",
      };
    case "completed":
    case "succeeded":
      return {
        title: "登录成功",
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
        desc: error || "二维码已超时失效，请点击刷新重试",
        tone: "rose",
      };
    case "failed":
      return {
        title: "登录失败",
        desc:
          error && error !== "login_failed"
            ? error
            : "连接微信服务器超时或已中断（若该账号走新加坡等海外节点，请开启 Clash Verge TUN 模式后重试）",
        tone: "rose",
      };
    default:
      return {
        title: `登录状态：${state}`,
        desc: error || "正在同步状态…",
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
  const [engineSettingsOpen, setEngineSettingsOpen] = useState(false);

  const [newAlias, setNewAlias] = useState("");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [editingAccountId, setEditingAccountId] = useState<string | null>(null);
  const [editingAlias, setEditingAlias] = useState("");
  const [confirmLogoutId, setConfirmLogoutId] = useState<string | null>(null);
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

  // Sync local inputs only when modal transitions closed -> open
  const wasOpenRef = useRef(false);
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setModeTab(hubConfig.mode);
      setEmbeddedPort(String(hubConfig.embeddedPort || 16174));
      setExternalUrl(hubConfig.externalUrl || "http://127.0.0.1:6174");
      setExternalTokenFile(
        hubConfig.externalTokenFile || "~/.config/agent-wechat/desktop.token",
      );
      setExternalToken(hubConfig.externalToken || "");
      setEngineSettingsOpen(Boolean(hubStatus.error) || !hubStatus.healthy);
      setConfirmLogoutId(null);
    } else if (!open && wasOpenRef.current) {
      setQrOp(null);
      setConfirmLogoutId(null);
      handledSuccessOpRef.current = null;
    }
    wasOpenRef.current = open;
  }, [open, hubConfig, hubStatus.error, hubStatus.healthy]);

  useEffect(() => {
    if (!confirmLogoutId) return;
    const t = window.setTimeout(() => setConfirmLogoutId(null), 3500);
    return () => window.clearTimeout(t);
  }, [confirmLogoutId]);

  const handleRequestClose = useCallback(() => {
    if (busyAction !== null) return;
    const activeQr = qrOpRef.current;
    if (activeQr && !TERMINAL_QR_STATES.has(activeQr.state) && window.studio) {
      void window.studio.cancelQrLogin(activeQr.accountId, activeQr.operationId).catch(() => {});
    }
    onClose();
  }, [busyAction, onClose]);

  // Close on Escape (or disarm logout confirm first)
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (confirmLogoutId) {
          setConfirmLogoutId(null);
          return;
        }
        handleRequestClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, confirmLogoutId, handleRequestClose]);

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
    if (busyAction) return;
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
    if (!window.studio || busyAction) return;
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
    if (busyAction) return;
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法生成真实微信二维码");
      return;
    }
    setBusyAction("create-qr");
    let createdAccount = false;
    try {
      await ensureEmbeddedHubReady();
      const acc = await window.studio.createAccount(newAlias.trim() || undefined);
      createdAccount = true;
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
      if (createdAccount) {
        await onAfterChange().catch(() => {});
      }
      onNotify("error", `发起扫码登录失败：${formatAuthError(err)}`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleRescanAccount = async (accountId: string) => {
    if (busyAction) return;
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
      onNotify("error", `请求二维码失败：${formatAuthError(err)}`);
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
    if (!window.studio || busyAction) return;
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
    if (!window.studio || busyAction) return;
    setConfirmLogoutId(null);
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
    if (!window.studio || busyAction) return;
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
    if (busyAction) return;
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
    if (busyAction) return;
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法重命名账号");
      return;
    }
    setBusyAction(`rename-${accountId}`);
    try {
      await window.studio.renameAccount(accountId, editingAlias.trim());
      await onAfterChange();
      setEditingAccountId(null);
      onNotify(
        "success",
        editingAlias.trim()
          ? `已将账号改名为「${editingAlias.trim()}」`
          : "已恢复默认账号名",
      );
    } catch (err) {
      onNotify("error", `改名失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusyAction(null);
    }
  };

  if (!open) return null;

  const qrCopy = qrOp ? getQrStateCopy(qrOp.state, qrOp.error) : null;
  const embeddedHealthy = hubConfig.mode === "embedded" && hubStatus.healthy;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-[var(--bg-backdrop)] backdrop-blur-[2px] animate-fade-up"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) handleRequestClose();
      }}
    >
      <div
        className="w-full max-w-[600px] max-h-[86vh] flex flex-col rounded-2xl bg-surface border border-strong overflow-hidden"
        style={{ boxShadow: "var(--shadow-modal)" }}
      >
        {/* Clean Modal Header */}
        <div className="px-5 py-4 border-b border-hairline flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <h2 className="text-[15px] font-semibold text-primary truncate">
              微信连接与扫码登录
            </h2>
            <span
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[12px] font-medium shrink-0 ${
                hubStatus.healthy
                  ? "bg-[var(--emerald-soft)] text-emerald-tone"
                  : hubStatus.running
                    ? "bg-[var(--amber-soft)] text-amber-tone"
                    : "bg-surface-2 text-muted"
              }`}
              title={[
                hubStatus.url || `http://127.0.0.1:${hubConfig.embeddedPort}`,
                hubStatus.version ? `v${hubStatus.version}` : "",
                hubStatus.pid ? `PID ${hubStatus.pid}` : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  hubStatus.healthy
                    ? "bg-emerald-500"
                    : hubStatus.running
                      ? "bg-amber-500"
                      : "bg-zinc-400"
                }`}
              />
              <span>
                {hubStatus.healthy ? "已连接" : hubStatus.running ? "启动中" : "未连接"}
              </span>
            </span>
          </div>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={handleRequestClose}
            className="studio-btn studio-btn-ghost w-8 h-8 p-0 disabled:opacity-40"
            aria-label="关闭"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Segmented Switcher */}
        <div className="px-5 pt-4 pb-1 shrink-0">
          <div className="studio-segment w-full grid grid-cols-2">
            <button
              type="button"
              data-active={modeTab === "embedded"}
              onClick={() => setModeTab("embedded")}
              className="studio-segment-item !py-1.5"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>应用内扫码登录</span>
            </button>
            <button
              type="button"
              data-active={modeTab === "external"}
              onClick={() => setModeTab("external")}
              className="studio-segment-item !py-1.5"
            >
              <Server className="w-3.5 h-3.5" />
              <span>连接外部 Hub</span>
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {hubStatus.error && (
            <div className="p-3.5 rounded-xl bg-[var(--rose-soft)] border border-rose-500/25 flex items-start gap-2.5 text-[12.5px] text-rose-tone">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="min-w-0 break-words">{hubStatus.error}</div>
            </div>
          )}

          {modeTab === "embedded" ? (
            <>
              {/* Primary Action: QR Code Active Stage OR New Account Launcher */}
              {qrOp ? (
                <div className="p-6 rounded-2xl bg-surface-2/55 border border-hairline flex flex-col items-center text-center space-y-4">
                  {/* Crisp White QR Card */}
                  <div className="w-56 h-56 rounded-2xl bg-white p-3.5 shadow-md flex items-center justify-center relative overflow-hidden">
                    {SUCCESS_QR_STATES.has(qrOp.state) ? (
                      <div className="flex flex-col items-center gap-2.5 text-emerald-600">
                        <CheckCircle2 className="w-14 h-14 text-emerald-500" />
                        <span className="text-[13.5px] font-semibold">微信已登录</span>
                      </div>
                    ) : FAILED_QR_STATES.has(qrOp.state) ? (
                      <div className="flex flex-col items-center gap-2.5 text-rose-500 px-3">
                        <AlertCircle className="w-12 h-12 text-rose-500" />
                        <span className="text-[13px] font-medium text-zinc-700">
                          {qrOp.state === "expired" ? "二维码已过期" : "登录未完成"}
                        </span>
                      </div>
                    ) : CANCELLED_QR_STATES.has(qrOp.state) ? (
                      <div className="flex flex-col items-center gap-2 text-zinc-500">
                        <X className="w-10 h-10 text-zinc-400" />
                        <span className="text-[13px]">已取消扫码</span>
                      </div>
                    ) : POST_SCAN_QR_STATES.has(qrOp.state) ? (
                      <div className="flex flex-col items-center gap-2.5 text-emerald-600 px-3">
                        <Smartphone className="w-12 h-12 text-emerald-500" />
                        <span className="text-[13px] font-medium text-zinc-700">
                          {qrOp.state === "authenticating"
                            ? "正在完成登录…"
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
                        <span className="text-[12.5px]">获取二维码中…</span>
                      </div>
                    )}
                  </div>

                  {/* Live State Text */}
                  {qrCopy && (
                    <div className="space-y-1 max-w-sm">
                      <div className="inline-flex items-center gap-1.5 text-[14px] font-semibold">
                        {!TERMINAL_QR_STATES.has(qrOp.state) && (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
                        )}
                        <span
                          className={
                            qrCopy.tone === "emerald"
                              ? "text-emerald-tone"
                              : qrCopy.tone === "amber"
                                ? "text-amber-tone"
                                : qrCopy.tone === "rose"
                                  ? "text-rose-tone"
                                  : "text-primary"
                          }
                        >
                          {qrCopy.title}
                        </span>
                      </div>
                      <p className="text-[13px] text-muted">{qrCopy.desc}</p>
                    </div>
                  )}

                  {/* Actions */}
                  <div className="flex items-center gap-2">
                    {SUCCESS_QR_STATES.has(qrOp.state) ? (
                      <>
                        <button
                          type="button"
                          onClick={onClose}
                          className="studio-btn studio-btn-primary h-8 px-4 text-[12.5px]"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>完成并关闭</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setQrOp(null)}
                          className="studio-btn studio-btn-ghost h-8 px-3 text-[12.5px]"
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
                          className="studio-btn studio-btn-secondary h-8 px-3.5 text-[12.5px]"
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
                          className="studio-btn studio-btn-ghost h-8 px-3 text-[12.5px]"
                        >
                          {TERMINAL_QR_STATES.has(qrOp.state) ? "收起" : "取消扫码"}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-surface-2/50 border border-hairline space-y-3">
                  <div>
                    <h3 className="text-[13.5px] font-semibold text-primary">
                      添加微信账号
                    </h3>
                    <p className="text-[12.5px] text-muted mt-0.5">
                      使用内置独立引擎直接生成二维码，无需额外终端即可完成登录。
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newAlias}
                      onChange={(e) => setNewAlias(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handleCreateAndScan();
                        }
                      }}
                      placeholder="账号备注名（可选，如：工作号）"
                      className="studio-input flex-1 h-9 px-3 text-[13px]"
                    />
                    <button
                      type="button"
                      onClick={handleCreateAndScan}
                      disabled={busyAction !== null}
                      className="studio-btn studio-btn-primary h-9 px-4 text-[13px] shrink-0"
                    >
                      {busyAction === "create-qr" ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Plus className="w-3.5 h-3.5" />
                      )}
                      <span>新建并扫码</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Collapsible Engine Settings Disclosure */}
              <div className="rounded-xl border border-hairline bg-surface-2/35 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setEngineSettingsOpen((v) => !v)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <div className="flex items-center gap-2 text-[12.5px] text-secondary">
                    {engineSettingsOpen ? (
                      <ChevronDown className="w-3.5 h-3.5 text-muted" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-muted" />
                    )}
                    <span className="font-medium text-primary">内置引擎设置</span>
                    <span className="text-muted font-mono">
                      · 端口 {embeddedPort}
                    </span>
                  </div>
                  <span
                    className={`text-[12px] font-medium ${
                      embeddedHealthy ? "text-emerald-tone" : "text-muted"
                    }`}
                  >
                    {embeddedHealthy
                      ? "运行正常"
                      : hubConfig.mode === "embedded" && hubStatus.running
                        ? "启动中"
                        : "未启动"}
                  </span>
                </button>

                {engineSettingsOpen && (
                  <div className="px-3.5 pb-3.5 pt-2 border-t border-hairline flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-[12.5px] text-muted">
                      <span>监听端口</span>
                      <input
                        type="number"
                        value={embeddedPort}
                        onChange={(e) => setEmbeddedPort(e.target.value)}
                        className="studio-input w-24 h-8 px-2.5 text-[12.5px] font-mono"
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      {hubConfig.mode === "embedded" && hubStatus.running ? (
                        <button
                          type="button"
                          onClick={handleStopHub}
                          disabled={busyAction !== null}
                          className="studio-btn studio-btn-secondary h-8 px-3 text-[12.5px]"
                        >
                          {busyAction === "stop-hub" ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Square className="w-3 h-3 text-rose-tone" />
                          )}
                          <span>停止引擎</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={handleStartEmbedded}
                          disabled={busyAction !== null}
                          className="studio-btn studio-btn-primary h-8 px-3.5 text-[12.5px]"
                        >
                          {busyAction === "start-embedded" ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Play className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {hubConfig.mode === "embedded" ? "启动引擎" : "切换并启动"}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            /* External Hub Mode */
            <form
              onSubmit={handleSaveExternal}
              className="p-4 rounded-xl bg-surface-2/50 border border-hairline space-y-3.5"
            >
              <div>
                <h3 className="text-[13.5px] font-semibold text-primary">
                  连接已有 Hub 服务
                </h3>
                <p className="text-[12.5px] text-muted mt-0.5">
                  复用本机或局域网已运行的 <span className="font-mono">wx / agent-wechat</span> 守护进程。
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="text-[12.5px] font-medium text-secondary">Hub URL</label>
                <input
                  type="text"
                  value={externalUrl}
                  onChange={(e) => setExternalUrl(e.target.value)}
                  placeholder="http://127.0.0.1:6174"
                  className="studio-input w-full h-9 px-3 text-[13px] font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[12.5px] font-medium text-secondary">
                  Token 文件路径
                </label>
                <input
                  type="text"
                  value={externalTokenFile}
                  onChange={(e) => setExternalTokenFile(e.target.value)}
                  placeholder="~/.config/agent-wechat/desktop.token"
                  className="studio-input w-full h-9 px-3 text-[13px] font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[12.5px] font-medium text-secondary">
                  内联 Token（可选，填写后优先于文件）
                </label>
                <div className="relative">
                  <input
                    type={showToken ? "text" : "password"}
                    value={externalToken}
                    onChange={(e) => setExternalToken(e.target.value)}
                    placeholder="留空则自动读取上方 Token 文件"
                    className="studio-input w-full h-9 pl-3 pr-9 text-[13px] font-mono"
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
                  className="studio-btn studio-btn-primary h-9 px-4 text-[13px]"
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

          {/* Existing Accounts Switcher */}
          <div className="space-y-2.5 pt-1">
            <div className="flex items-center justify-between">
              <h3 className="text-[13px] font-medium text-secondary">
                已有账号 ({accounts.length})
              </h3>
              <button
                type="button"
                onClick={handleRefreshAccounts}
                disabled={busyAction !== null}
                className="studio-btn studio-btn-ghost h-7 px-2.5 text-[12px]"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    busyAction === "refresh-accounts" ? "animate-spin" : ""
                  }`}
                />
                <span>刷新</span>
              </button>
            </div>

            {accounts.length === 0 ? (
              <div className="p-5 rounded-xl border border-dashed border-hairline text-center text-[13px] text-muted">
                当前暂无已登录的微信账号
              </div>
            ) : (
              <div className="space-y-2">
                {accounts.map((acc) => {
                  const isActive = acc.id === hubStatus.activeAccountId;
                  return (
                    <div
                      key={acc.id}
                      className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 transition-colors group ${
                        isActive
                          ? "bg-[var(--accent-soft)] border-[var(--accent-border)]"
                          : "bg-surface-2/45 border-hairline"
                      }`}
                    >
                      <div
                        className="min-w-0 flex-1 space-y-1"
                        title={`账号 ID：${acc.id}`}
                      >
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
                                if (e.key === "Escape") {
                                  e.stopPropagation();
                                  setEditingAccountId(null);
                                }
                              }}
                              placeholder="输入新的账号显示名"
                              className="studio-input flex-1 max-w-[220px] h-8 px-2.5 text-[12.5px]"
                            />
                            <button
                              type="submit"
                              disabled={busyAction !== null}
                              className="studio-btn studio-btn-primary h-8 px-2.5 text-[12px]"
                            >
                              {busyAction === `rename-${acc.id}` ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Check className="w-3.5 h-3.5" />
                              )}
                              <span>保存</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingAccountId(null)}
                              className="studio-btn studio-btn-ghost h-8 px-2 text-[12px]"
                            >
                              取消
                            </button>
                          </form>
                        ) : (
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[13.5px] font-semibold text-primary truncate">
                              {acc.alias || acc.ownUsername || acc.id}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingAccountId(acc.id);
                                setEditingAlias(acc.alias || acc.ownUsername || "");
                              }}
                              className="text-faint hover:text-primary p-1 rounded opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity shrink-0"
                              title="修改账号名称"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[12px] font-medium ${
                                acc.authenticated
                                  ? "bg-[var(--emerald-soft)] text-emerald-tone"
                                  : "bg-[var(--amber-soft)] text-amber-tone"
                              }`}
                            >
                              {acc.authenticated ? "已登录" : "待扫码"}
                            </span>
                            {isActive && (
                              <span className="px-2 py-0.5 rounded-full text-[12px] font-medium bg-[var(--accent-soft)] text-accent">
                                当前使用
                              </span>
                            )}
                          </div>
                        )}
                        <div className="text-[12px] font-mono text-muted truncate">
                          {acc.ownUsername || acc.id}
                          {acc.contactSyncReady ? " · 联系人已同步" : ""}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {!isActive && (
                          <button
                            type="button"
                            onClick={() => handleSelectAccount(acc.id)}
                            disabled={busyAction !== null}
                            className="studio-btn studio-btn-secondary h-8 px-2.5 text-[12.5px]"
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
                            className="studio-btn studio-btn-secondary h-8 px-2.5 text-[12.5px]"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            <span>重新扫码</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (confirmLogoutId === acc.id) {
                              void handleLogoutAccount(acc.id);
                            } else {
                              setConfirmLogoutId(acc.id);
                            }
                          }}
                          disabled={busyAction !== null}
                          className={`studio-btn h-8 text-[12px] ${
                            confirmLogoutId === acc.id
                              ? "px-2.5 bg-[var(--rose-soft)] text-rose-tone font-medium"
                              : "studio-btn-ghost w-8 p-0 text-muted hover:text-rose-tone"
                          }`}
                          title={confirmLogoutId === acc.id ? "再次点击确认退出登录" : "退出登录"}
                        >
                          {confirmLogoutId === acc.id ? (
                            <span>确认退出?</span>
                          ) : (
                            <LogOut className="w-3.5 h-3.5" />
                          )}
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
