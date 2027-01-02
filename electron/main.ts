import { execFile, spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import dns from "node:dns/promises";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  app,
  BrowserWindow,
  clipboard,
  desktopCapturer,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  powerMonitor,
  screen,
  shell,
  systemPreferences,
  Tray,
} from "electron";
import {
  ASSISTANT_THREAD_ID,
  DEFAULT_PET_BOARD_STATE,
  type ActivityEvent,
  type AgentConfig,
  type AppSnapshot,
  type AssistantAttachment,
  type CustomDesktopPetItem,
  type DesktopPetActionId,
  type DistillStyleRequest,
  type FetchModelsRequest,
  type HarnessDetection,
  type HarnessId,
  type HubConfig,
  type IncomingNotificationPayload,
  type MacPermissionsStatus,
  type OwnWindowCaptureResult,
  type MessageFileActionResult,
  type MessageFileInfoResult,
  type PetBoardOptions,
  type PetBoardTab,
  type ProviderProfile,
  type ScrapeDesktopWeChatRequest,
  type SendAssistantMessageRequest,
  type StickerDnsDiagnosticResult,
  type ThreadMemoryEpisode,
  type UpsertMemoInput,
  type UpsertScheduledTaskInput,
  type WeChatAccount,
  type WeChatChat,
} from "../shared/types.js";
import { AgentEngine } from "./agent/index.js";
import { clampMainWindowToVisibleDisplay, createWorkbenchWindow, revealWorkbench } from "./workbench-window.js";
import { resolvePetBoardTaskScope } from "./agent/pet-board-scope.js";
import { createScreenCapture, permissionFailure } from "./screen-capture.js";
import {
  copyFilePathToMacClipboard,
  decodeDataUrl,
  readMagicSample,
  sanitizeAttachmentFilename,
} from "./media-actions.js";
import { runDesktopWeChatScrape } from "./agent/desktop-wechat-scraper.js";
import { CliMonitorManager } from "./cli-monitor.js";
import {
  DesktopPetManager,
  type DesktopPetFocusTimer,
  type DesktopPetPosition,
} from "./desktop-pet.js";
import {
  PetBoardManager,
  type PersistedPetBoardLayout,
} from "./desktop-pet-board.js";
import { ImageGenService, ProviderManager } from "./harness/index.js";
import { NotificationBanner } from "./notification-banner.js";
import { AppStore } from "./store/app-store.js";
import { HubManager } from "./wechat/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");

const studioScreen = createScreenCapture(
  () => systemPreferences.getMediaAccessStatus("screen"), desktopCapturer,
);

async function captureOwnWindow(target: "main" | "desktopPet" | "petBoard" = "main"): Promise<OwnWindowCaptureResult> {
  try {
    const png =
      target === "desktopPet"
        ? await desktopPet?.captureOwnWindow()
        : target === "petBoard"
          ? await petBoard?.captureOwnWindow()
          : mainWindow && !mainWindow.isDestroyed()
            ? (await mainWindow.webContents.capturePage()).toPNG()
            : null;
    if (!png) return { ok: false, error: "目标自有窗口当前不可用" };
    const outPath = path.join(os.tmpdir(), `was-own-window-${Date.now()}-${randomUUID().slice(0, 8)}.png`);
    await fsp.writeFile(outPath, png, { flag: "wx", mode: 0o600 });
    return {
      ok: true,
      path: outPath,
      method: "electron.capturePage",
      screenRecordingRequired: false,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

async function captureOwnerTarget(target: string) {
  if (target === "main" || target === "desktopPet" || target === "petBoard") return captureOwnWindow(target);
  const [kind, id] = target.split("/");
  if (kind !== "window" && kind !== "screen") return { ok: false, error: "未知截图目标" };
  const png = await studioScreen.capture(kind, Number(id));
  const file = path.join(os.tmpdir(), `was-screen-${randomUUID()}.png`);
  await fsp.writeFile(file, png, { flag: "wx", mode: 0o600 });
  return { ok: true, path: file };
}

const MAX_RECENT_LOGS = 250;
const LOG_RETENTION_DAYS = 14;
const PAUSE_FOREVER_TS = 4_102_444_800_000; // 2100-01-01

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let notificationBanner: NotificationBanner | null = null;
let desktopPet: DesktopPetManager | null = null;
let petBoard: PetBoardManager | null = null;
let cliMonitor: CliMonitorManager | null = null;
let isQuitting = false;
let activeViewState: { tab: string; threadId: string | null } = { tab: "chat", threadId: null };
let lastSoundAt = 0;
let store: AppStore;
let hubManager: HubManager;
let providerManager: ProviderManager;
let imageGenService: ImageGenService;
let agentEngine: AgentEngine;

let cachedAccounts: WeChatAccount[] = [];
let cachedChats: WeChatChat[] = [];
let resolvedYxyThreadId: string | null = null;
let cachedHarnesses: HarnessDetection[] = [];
const recentLogs: ActivityEvent[] = [];
let rendererReadyForNav = false;
const pendingRendererPushes: Array<{ channel: string; payload: unknown }> = [];

function resolveIconPath(filename: string): string | null {
  const candidates: string[] = [];
  const resPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  if (typeof resPath === "string" && resPath) {
    candidates.push(path.join(resPath, "icons", filename));
  }
  candidates.push(path.join(REPO_ROOT, "resources", "icons", filename));
  for (const c of candidates) {
    try {
      if (fs.existsSync(c)) return c;
    } catch {
      // continue
    }
  }
  return null;
}

function getLogsDir(): string {
  const dir = path.join(store.baseDir, "logs");
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  return dir;
}

function todayLogFilename(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `studio-${y}-${m}-${d}.jsonl`;
}

function redactSensitive(text: string): string {
  let out = text
    .replace(/\bsk-[A-Za-z0-9_-]{12,}\b/g, "[REDACTED_KEY]")
    .replace(/\bwxk_[A-Za-z0-9_-]{12,}\b/g, "[REDACTED_TOKEN]")
    .replace(/(Bearer\s+)[A-Za-z0-9._-]{16,}/gi, "$1[REDACTED]");
  if (providerManager) {
    for (const p of providerManager.listProviders()) {
      if (p.apiKey && p.apiKey.length >= 8) {
        out = out.split(p.apiKey).join("[REDACTED_KEY]");
      }
    }
  }
  if (store) {
    const imgKey = store.getAgentConfig().imageGen?.apiKey;
    if (imgKey && imgKey.length >= 8) {
      out = out.split(imgKey).join("[REDACTED_KEY]");
    }
    const extTok = store.getHubConfig().externalToken;
    if (extTok && extTok.length >= 8) {
      out = out.split(extTok).join("[REDACTED_TOKEN]");
    }
  }
  return out;
}

function persistActivityLog(evt: ActivityEvent): void {
  if (!store) return;
  try {
    const dir = getLogsDir();
    const safeEvt: ActivityEvent = {
      ...evt,
      title: redactSensitive(evt.title),
      ...(evt.detail ? { detail: redactSensitive(evt.detail) } : {}),
    };
    const filePath = path.join(dir, todayLogFilename());
    void fsp
      .appendFile(filePath, `${JSON.stringify(safeEvt)}\n`, { encoding: "utf8", mode: 0o600 })
      .catch(() => {});
  } catch {
    // Non-fatal disk logging failure
  }
}

function hydrateRecentLogsFromDisk(): void {
  if (!store) return;
  try {
    const dir = getLogsDir();
    const files = fs
      .readdirSync(dir)
      .filter((f) => /^studio-\d{4}-\d{2}-\d{2}\.jsonl$/.test(f))
      .sort();

    // Prune logs older than retention window
    const cutoffMs = Date.now() - LOG_RETENTION_DAYS * 86_400_000;
    for (const f of files) {
      const full = path.join(dir, f);
      try {
        if (fs.statSync(full).mtimeMs < cutoffMs) {
          fs.unlinkSync(full);
        }
      } catch {
        // ignore
      }
    }

    const recentFiles = files.slice(-2);
    const loaded: ActivityEvent[] = [];
    for (const f of recentFiles) {
      const full = path.join(dir, f);
      if (!fs.existsSync(full)) continue;
      const lines = fs.readFileSync(full, "utf8").split(/\r?\n/).filter(Boolean);
      for (const line of lines.slice(-MAX_RECENT_LOGS)) {
        try {
          const parsed = JSON.parse(line) as ActivityEvent;
          if (parsed && parsed.id && parsed.ts && parsed.title) {
            loaded.push(parsed);
          }
        } catch {
          // ignore malformed line
        }
      }
    }
    const tail = loaded.slice(-180);
    recentLogs.splice(0, recentLogs.length, ...tail);
  } catch {
    // ignore hydrate failures
  }
}

function pushToRenderer(channel: string, payload: unknown): void {
  if (!mainWindow || mainWindow.isDestroyed() || mainWindow.webContents.isCrashed()) return;
  mainWindow.webContents.send(channel, payload);
}

function flushPendingRendererPushes(): void {
  if (!rendererReadyForNav || !mainWindow || mainWindow.isDestroyed()) return;
  if (pendingRendererPushes.length === 0) return;
  const items = pendingRendererPushes.splice(0, pendingRendererPushes.length);
  for (const item of items) {
    mainWindow.webContents.send(item.channel, item.payload);
  }
}

function pushWhenReady(channel: string, payload: unknown): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const wc = mainWindow.webContents;
  if (!rendererReadyForNav || wc.isLoadingMainFrame()) {
    // Coalesce duplicate channel pushes (keep latest target)
    const existingIdx = pendingRendererPushes.findIndex((p) => p.channel === channel);
    if (existingIdx >= 0) {
      pendingRendererPushes.splice(existingIdx, 1);
    }
    pendingRendererPushes.push({ channel, payload });
    return;
  }
  wc.send(channel, payload);
}

function showAndFocusWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    mainWindow = createWindow();
  }
  revealWorkbench(mainWindow);
}

function updateTrayMenu(): void {
  if (!tray) return;
  const hubSt = hubManager?.getStatus();
  const agentSt = agentEngine?.getRuntimeState();
  const cfg = store?.getAgentConfig();
  const activeAcc =
    cachedAccounts.find((a) => a.id === hubSt?.activeAccountId) ||
    cachedAccounts.find((a) => a.authenticated) ||
    null;

  const accountLabel = activeAcc
    ? `${activeAcc.alias || activeAcc.ownUsername || activeAcc.id}${activeAcc.authenticated ? " · 在线" : " · 待扫码"}`
    : hubSt?.healthy
      ? "内置引擎就绪 · 待登录"
      : "微信未连接";
  const aiRunning = Boolean(agentSt?.running);

  tray.setToolTip(`WeChat Agent Studio · ${accountLabel} · AI ${aiRunning ? "接管中" : "已暂停"}`);

  const menu = Menu.buildFromTemplate([
    {
      label: `WeChat Agent Studio (${accountLabel})`,
      enabled: false,
    },
    { type: "separator" },
    {
      label: "打开主窗口",
      click: () => showAndFocusWindow(),
    },
    { type: "separator" },
    {
      type: "checkbox",
      label: "AI 自动回复",
      checked: aiRunning,
      click: async () => {
        try {
          const next = !agentEngine.getRuntimeState().running;
          store.updateAgentConfig({ autoReplyEnabled: next });
          if (next) {
            if (hubManager.getStatus().healthy) {
              await agentEngine.start();
            }
          } else {
            agentEngine.pauseAutoReply();
          }
          emitState({
            agentConfig: store.getAgentConfig(),
            agentState: agentEngine.getRuntimeState(),
          });
          updateTrayMenu();
        } catch (err) {
          emitActivity(
            "error",
            "system",
            "菜单栏切换自动回复失败",
            err instanceof Error ? err.message : String(err)
          );
        }
      },
    },
    {
      type: "checkbox",
      label: "显示桌面灵宠",
      checked: cfg?.desktopPet?.enabled !== false,
      click: () => {
        const cur = store.getAgentConfig();
        const basePet = cur.desktopPet ?? {
          enabled: true,
          character: "cyber-cat" as const,
          size: "md" as const,
          opacity: 1,
          locked: false,
          notifyIncoming: true,
          notifyReminders: true,
          showTaskStatus: true,
        };
        const nextVal = !(basePet.enabled !== false);
        const nextCfg = store.updateAgentConfig({
          desktopPet: { ...basePet, enabled: nextVal },
        });
        emitState({ agentConfig: nextCfg });
        updateTrayMenu();
      },
    },
    {
      type: "checkbox",
      label: "新消息桌面弹窗",
      checked: cfg?.desktopNotifications !== false,
      click: () => {
        const nextVal = !(store.getAgentConfig().desktopNotifications !== false);
        const nextCfg = store.updateAgentConfig({ desktopNotifications: nextVal });
        emitState({ agentConfig: nextCfg });
        updateTrayMenu();
      },
    },
    {
      type: "checkbox",
      label: "新消息提示音",
      checked: cfg?.notificationSound !== false,
      click: () => {
        const nextVal = !(store.getAgentConfig().notificationSound !== false);
        const nextCfg = store.updateAgentConfig({ notificationSound: nextVal });
        emitState({ agentConfig: nextCfg });
        updateTrayMenu();
      },
    },
    {
      type: "checkbox",
      label: "登录系统时自动启动",
      checked: Boolean(cfg?.openAtLogin),
      click: () => {
        const nextVal = !Boolean(store.getAgentConfig().openAtLogin);
        try {
          app.setLoginItemSettings({ openAtLogin: nextVal });
        } catch {
          // ignore on unsupported dev launch
        }
        const nextCfg = store.updateAgentConfig({ openAtLogin: nextVal });
        emitState({ agentConfig: nextCfg });
        updateTrayMenu();
      },
    },
    { type: "separator" },
    {
      label: "打开日志目录",
      click: () => {
        void shell.openPath(getLogsDir());
      },
    },
    {
      label: "彻底退出 WeChat Agent Studio",
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(menu);
}

function setupTray(): void {
  if (tray) return;
  const iconFile = resolveIconPath("trayTemplate.png");
  const icon = iconFile ? nativeImage.createFromPath(iconFile) : nativeImage.createEmpty();
  if (process.platform === "darwin") {
    icon.setTemplateImage(true);
  }
  tray = new Tray(icon);
  tray.on("click", () => {
    if (process.platform !== "darwin") {
      showAndFocusWindow();
    }
  });
  tray.on("double-click", () => showAndFocusWindow());
  updateTrayMenu();
}

function playNotificationSound(opts?: { force?: boolean }): void {
  const now = Date.now();
  if (!opts?.force && now - lastSoundAt < 1500) return;
  lastSoundAt = now;

  if (process.platform === "darwin") {
    const candidates = [
      "/System/Library/Sounds/Glass.aiff",
      "/System/Library/Sounds/Pop.aiff",
      "/System/Library/Sounds/Ping.aiff",
    ];
    const soundFile = candidates.find((p) => {
      try {
        return fs.existsSync(p);
      } catch {
        return false;
      }
    });
    if (soundFile) {
      execFile("/usr/bin/afplay", ["-v", "0.75", soundFile], (err) => {
        if (err) shell.beep();
      });
      return;
    }
  }
  shell.beep();
}

function getNotificationBanner(): NotificationBanner {
  if (!notificationBanner) {
    notificationBanner = new NotificationBanner({
      onOpen: (payload) => {
        showAndFocusWindow();
        if (payload.threadId) {
          pushWhenReady("studio:navigateToThread", payload.threadId);
        }
      },
    });
  }
  return notificationBanner;
}

function maybeNotifyIncoming(
  info: IncomingNotificationPayload,
  opts?: { force?: boolean }
): void {
  if (!store) return;
  const cfg = store.getAgentConfig();
  const force = Boolean(opts?.force);
  const soundEnabled = force || cfg.notificationSound !== false;
  const popupEnabled = force || cfg.desktopNotifications !== false;
  if (!soundEnabled && !popupEnabled) return;

  const isWindowFocused = Boolean(
    mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible() && mainWindow.isFocused()
  );
  const viewingSameThread =
    !force &&
    isWindowFocused &&
    activeViewState.tab === "chat" &&
    Boolean(info.threadId) &&
    activeViewState.threadId === info.threadId;

  if (viewingSameThread) return;

  const payload: IncomingNotificationPayload = {
    ...info,
    avatarDataUrl: info.avatarDataUrl ?? readCachedContactAvatarDataUrl(info.threadId),
    ts: info.ts || Date.now(),
  };

  if (soundEnabled) {
    playNotificationSound({ force });
  }

  void desktopPet?.notifyIncomingMessage(payload);

  if (!popupEnabled) return;

  if (!isWindowFocused || force) {
    if (process.platform === "darwin") {
      try {
        app.dock?.bounce("informational");
      } catch {
        // Non-fatal
      }
    }

    void getNotificationBanner()
      .show(payload)
      .then((shown) => {
        if (shown) return;
        // Fallback to native Notification only if floating banner failed to render
        if (Notification.isSupported()) {
          try {
            const n = new Notification({
              title: `微信新消息 · ${payload.peerLabel}`,
              body: payload.preview.slice(0, 120),
              silent: true,
            });
            n.on("click", () => {
              showAndFocusWindow();
              if (payload.threadId) {
                pushWhenReady("studio:navigateToThread", payload.threadId);
              }
            });
            n.show();
          } catch {
            // Non-fatal notification failure
          }
        }
      });
  } else {
    // Window is frontmost, but user is on another tab or another chat — show sleek clickable in-app banner
    pushToRenderer("studio:incomingNotification", payload);
  }
}

function applyManualSendAutoPause(threadId: string): void {
  if (!store || !threadId) return;
  const cfg = store.getAgentConfig();
  const mins = Number(cfg.manualSendPauseMinutes ?? 0);
  if (!Number.isFinite(mins) || mins <= 0) return;

  const isWhitelisted =
    cfg.allowAllDirect ||
    cfg.allowDirectThreads.includes(threadId) ||
    cfg.allowGroupThreads.includes(threadId);
  if (!isWhitelisted) return;

  const until = Date.now() + mins * 60_000;
  const curUntil = cfg.pausedThreads?.[threadId] || 0;
  if (curUntil >= PAUSE_FOREVER_TS) return; // Keep manual indefinite pause

  const nextPaused: Record<string, number> = {
    ...(cfg.pausedThreads || {}),
    [threadId]: Math.max(curUntil, until),
  };
  const nextCfg = store.updateAgentConfig({ pausedThreads: nextPaused });
  agentEngine?.abortThreadTurn(threadId);
  emitState({ agentConfig: nextCfg });
  emitActivity(
    "info",
    "chat",
    `你已手动回复，本会话自动暂停 AI 接管 ${mins} 分钟（可随时恢复）`,
    undefined,
    { threadId }
  );
}

function mimeFromFilePath(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  const map: Record<string, string> = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".bmp": "image/bmp",
  };
  return map[ext] || "image/png";
}

const AVATAR_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const AVATAR_FAIL_COOLDOWN_MS = 30 * 60 * 1000; // 30 min cooldown for unavailable avatars
const AVATAR_SKIP_IDS = new Set([
  "filehelper",
  "weixin",
  "fmessage",
  "medianote",
  "newsapp",
  "mphelper",
  "qmessage",
  "tmessage",
  "floatbottle",
  "shakeapp",
  "lbsapp",
  "weibo",
  "qqmail",
  "qqsync",
  "tucao",
  "voiceinputapp",
  "voicevoipapp",
]);

function isAvatarEligibleContactId(contactId: string): boolean {
  const id = (contactId || "").trim();
  if (!id) return false;
  if (id.endsWith("@chatroom")) return false;
  if (AVATAR_SKIP_IDS.has(id.toLowerCase())) return false;
  return true;
}

function getAvatarCachePath(accountId: string, contactId: string): string {
  const dir = path.join(store.workspaceDir, "ui-cache", "avatars");
  const key = createHash("sha256").update(`${accountId}:${contactId}`).digest("hex").slice(0, 24);
  return path.join(dir, `${key}.jpg`);
}

function readCachedContactAvatarDataUrl(contactId: string): string | null {
  try {
    if (!store || !hubManager || !isAvatarEligibleContactId(contactId)) return null;
    const accountId = hubManager.getActiveAccountId();
    if (!accountId) return null;
    const filePath = getAvatarCachePath(accountId, contactId.trim());
    if (!fs.existsSync(filePath)) return null;
    const st = fs.statSync(filePath);
    if (!st.isFile() || st.size === 0) return null;
    return readImageDataUrl(filePath);
  } catch {
    return null;
  }
}

function detectRealImageMime(buf: Buffer): string | null {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return "image/png";
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  if (buf.length >= 6 && buf.subarray(0, 6).toString("ascii").startsWith("GIF8")) {
    return "image/gif";
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  if (buf.length >= 2 && buf[0] === 0x42 && buf[1] === 0x4d) {
    return "image/bmp";
  }
  return null;
}

function readImageDataUrl(filePath: string): string | null {
  try {
    const st = fs.statSync(filePath);
    if (!st.isFile() || st.size === 0 || st.size > 12 * 1024 * 1024) return null;
    const buf = fs.readFileSync(filePath);
    const mime = detectRealImageMime(buf);
    if (!mime) return null;
    return `data:${mime};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

function convertToPngViaFfmpeg(srcPath: string, outPng: string): Promise<boolean> {
  return new Promise((resolve) => {
    const ffmpegBin = hubManager.resolveBinary("ffmpeg");
    const tmpPng = `${outPng}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}.tmp.png`;
    execFile(
      ffmpegBin,
      ["-y", "-i", srcPath, "-frames:v", "1", "-vf", "scale='min(1920,iw)':-2", tmpPng],
      { timeout: 15_000 },
      (err) => {
        try {
          if (!err && fs.existsSync(tmpPng) && fs.statSync(tmpPng).size > 0) {
            fs.renameSync(tmpPng, outPng);
            resolve(true);
            return;
          }
        } catch {
          // fall through
        }
        try {
          if (fs.existsSync(tmpPng)) fs.unlinkSync(tmpPng);
        } catch {
          // ignore
        }
        resolve(false);
      }
    );
  });
}

function emitActivity(
  level: ActivityEvent["level"],
  category: ActivityEvent["category"],
  title: string,
  detail?: string,
  extra?: Partial<ActivityEvent>
): void {
  const evt: ActivityEvent = {
    id: randomUUID(),
    ts: new Date().toISOString(),
    level,
    category,
    title,
    detail,
    ...extra,
  };
  recordActivity(evt);
}

function recordActivity(evt: ActivityEvent): void {
  recentLogs.push(evt);
  if (recentLogs.length > MAX_RECENT_LOGS) {
    recentLogs.splice(0, recentLogs.length - MAX_RECENT_LOGS);
  }
  persistActivityLog(evt);
  pushToRenderer("studio:activity", evt);
}

function isCurrentlyInSleepHours(cfg: AgentConfig): boolean {
  const hr = cfg.humanRealism;
  if (!hr?.sleepWindowEnabled) return false;
  const [start, end] = hr.sleepHoursBeijing || [1.5, 8.5];
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Shanghai",
    hour: "numeric",
    minute: "numeric",
    hour12: false,
  }).formatToParts(new Date());
  const h = Number(fmt.find((p) => p.type === "hour")?.value || 0);
  const m = Number(fmt.find((p) => p.type === "minute")?.value || 0);
  const cur = (h === 24 ? 0 : h) + m / 60;
  return start <= end ? cur >= start && cur < end : cur >= start || cur < end;
}

function syncDesktopPetRuntime(): void {
  if (!desktopPet || !agentEngine || !store) return;
  const st = agentEngine.getRuntimeState();
  const cfg = store.getAgentConfig();
  const subs = st.activeSubagents || [];
  void desktopPet.syncRuntime({
    inFlightCount: st.inFlightThreads.length,
    subagentCount: subs.length,
    latestStep: subs[0]?.latestStep || subs[0]?.task?.slice(0, 18) || "",
    sleeping: isCurrentlyInSleepHours(cfg),
    online: Boolean(hubManager?.getStatus().healthy),
  });
}

function syncPetMemoBadges(): void {
  if (!agentEngine) return;
  const memos = agentEngine.listMemos();
  const now = Date.now();
  const pending = memos.filter((m) => !m.done);
  const overdue = pending.filter((m) => Boolean(m.remindAt && m.remindAt <= now));
  void desktopPet?.syncMemoBadge({
    pendingCount: pending.length,
    overdueCount: overdue.length,
  });
}

function isPersonalPetBoardTask(task: { targetThreadId: string; targetLabel?: string }): boolean {
  const scope = resolvePetBoardTaskScope(
    store.getAgentConfig(),
    cachedChats,
    task,
    resolvedYxyThreadId,
  );
  resolvedYxyThreadId = scope.yxyThreadId;
  return scope.visible;
}

function emitState(patch: Partial<AppSnapshot>): void {
  pushToRenderer("studio:stateChanged", patch);
  if (patch.hubStatus || patch.accounts || patch.agentState || patch.agentConfig) {
    updateTrayMenu();
  }
  if (patch.agentConfig) {
    agentEngine?.usageTracker.invalidateCache();
    const nextCfg = patch.agentConfig;
    if (nextCfg.uiSkin && mainWindow && !mainWindow.isDestroyed()) {
      try {
        mainWindow.setBackgroundColor(SKIN_BG_HEX[nextCfg.uiSkin] || "#0f1012");
      } catch {
        // ignore
      }
    }
    if (desktopPet && nextCfg.desktopPet) {
      desktopPet.setPetName(nextCfg.petPersona?.name);
      void desktopPet.syncConfig(nextCfg.desktopPet, nextCfg.uiSkin);
    }
    if (cliMonitor && nextCfg.desktopPet) {
      cliMonitor.setConfig({
        enabled: nextCfg.desktopPet.monitorCliAgents !== false,
        soundEnabled: nextCfg.desktopPet.cliMonitorSound !== false,
        soundPreset: nextCfg.desktopPet.cliMonitorSoundPreset ?? "hero",
      });
    }
    if (petBoard && nextCfg.uiSkin) {
      petBoard.syncSkin(nextCfg.uiSkin);
    }
  }
  if (patch.agentState || patch.hubStatus || patch.agentConfig) {
    syncDesktopPetRuntime();
  }
  if (patch.memos) {
    syncPetMemoBadges();
  }
  if (
    patch.memos ||
    patch.scheduledTasks ||
    patch.agentState ||
    patch.petFocusTimer ||
    patch.agentConfig
  ) {
    petBoard?.pushSync();
  }
}

function requireClientAndAccount(): {
  client: NonNullable<ReturnType<HubManager["getClient"]>>;
  accountId: string;
} {
  const client = hubManager.getClient();
  if (!client) {
    throw new Error("WeChat Hub 尚未连接，请先启动内置引擎或连接现有 Hub。");
  }
  const accountId = hubManager.getActiveAccountId();
  if (!accountId) {
    throw new Error("当前没有选中的微信账号，请先在账号弹窗中扫码登录或选择账号。");
  }
  return { client, accountId };
}

async function refreshAccountsInternal(): Promise<WeChatAccount[]> {
  const client = hubManager.getClient();
  if (!client) {
    cachedAccounts = [];
    emitState({ accounts: [] });
    return [];
  }
  try {
    const rawAccounts = await client.listAccounts();
    const customAliases = store.getAgentConfig().accountAliases || {};
    const accounts = rawAccounts.map((acc) => {
      const custom = customAliases[acc.id]?.trim();
      return custom ? { ...acc, alias: custom } : acc;
    });
    cachedAccounts = accounts;
    const current = hubManager.getActiveAccountId();
    if (!current || !accounts.some((a) => a.id === current)) {
      const preferred = accounts.find((a) => a.authenticated) || accounts[0] || null;
      hubManager.setActiveAccountId(preferred ? preferred.id : null);
    }
    emitState({ accounts, hubStatus: hubManager.getStatus() });
    return accounts;
  } catch (err) {
    emitActivity("warn", "hub", "刷新微信账号列表失败", err instanceof Error ? err.message : String(err));
    return cachedAccounts;
  }
}

async function buildSnapshot(): Promise<AppSnapshot> {
  return {
    hubConfig: store.getHubConfig(),
    hubStatus: hubManager.getStatus(),
    accounts: cachedAccounts,
    agentConfig: store.getAgentConfig(),
    agentState: agentEngine.getRuntimeState(),
    providers: providerManager.listProviders(),
    harnesses: cachedHarnesses,
    memoryText: store.getMemory(),
    petMemoryText: agentEngine.getPetMemory(),
    stickers: agentEngine.listStickers(),
    scheduledTasks: agentEngine.listScheduledTasks(),
    memos: agentEngine.listMemos(),
    assistantMessages: agentEngine.listAssistantMessages(),
    assistantSessions: agentEngine.listAssistantSessions(),
    lookAroundSuggestions: agentEngine.listLookAroundSuggestions(),
    petFocusTimer: desktopPet?.getFocusTimerSnapshot() ?? { active: false },
    petBoardState: petBoard?.getState() ?? DEFAULT_PET_BOARD_STATE,
    recentLogs: recentLogs.slice(-150),
  };
}

const SKIN_BG_HEX: Record<string, string> = {
  obsidian: "#0f1012",
  mist: "#ffffff",
  jade: "#0b110e",
  latte: "#faf6f0",
  nord: "#131820",
  aurora: "#110e19",
};

function createWindow(): BrowserWindow {
  rendererReadyForNav = false;
  const savedSkin = store?.getAgentConfig()?.uiSkin || "obsidian";
  const win = createWorkbenchWindow(SKIN_BG_HEX[savedSkin] || "#0f1012", (reason) => {
    if (!isQuitting && mainWindow === win) emitActivity("error", "system", reason);
  });
  win.webContents.on("did-start-navigation", (_e, _url, isInPlace, isMainFrame) => {
    if (isMainFrame && !isInPlace) rendererReadyForNav = false;
  });
  win.webContents.on("render-process-gone", () => {
    if (mainWindow === win) rendererReadyForNav = false;
  });

  win.on("close", (event) => {
    if (process.platform === "darwin" && !isQuitting && tray) {
      event.preventDefault();
      win.hide();
    }
  });

  win.on("focus", () => {
    const bannerThread = notificationBanner?.getCurrentThreadId();
    if (
      bannerThread &&
      activeViewState.tab === "chat" &&
      activeViewState.threadId === bannerThread
    ) {
      notificationBanner?.hideGraceful();
    }
  });

  win.on("closed", () => {
    if (mainWindow === win) {
      mainWindow = null;
      rendererReadyForNav = false;
    }
  });

  return win;
}

function mimeForImageExt(ext: string): string | null {
  const clean = ext.toLowerCase();
  if (clean === ".png") return "image/png";
  if (clean === ".jpg" || clean === ".jpeg") return "image/jpeg";
  if (clean === ".webp") return "image/webp";
  if (clean === ".gif") return "image/gif";
  if (clean === ".svg") return "image/svg+xml";
  return null;
}

function resolveSafeCustomAssetPath(filename: string): string | null {
  if (!filename || typeof filename !== "string" || !store) return null;
  const base = path.basename(filename.trim());
  if (!base || base === "." || base === ".." || base.includes("/") || base.includes("\\")) {
    return null;
  }
  const full = path.resolve(store.customAssetsDir, base);
  if (!full.startsWith(path.resolve(store.customAssetsDir) + path.sep)) return null;
  return full;
}

function readCustomAssetDataUrl(filename: string): string | null {
  try {
    const full = resolveSafeCustomAssetPath(filename);
    if (!full || !fs.existsSync(full)) return null;
    const lst = fs.lstatSync(full);
    if (lst.isSymbolicLink() || !lst.isFile() || lst.size <= 0 || lst.size > 16 * 1024 * 1024) {
      return null;
    }
    const mime = mimeForImageExt(path.extname(full));
    if (!mime) return null;
    const buf = fs.readFileSync(full);
    return `data:${mime};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

function registerIpcHandlers(): void {
  // Bootstrap & state
  ipcMain.handle("studio:getSnapshot", async () => {
    if (!cachedHarnesses.length) {
      cachedHarnesses = await providerManager.detectAll().catch(() => []);
    }
    if (hubManager.getClient()) {
      await refreshAccountsInternal();
    }
    return buildSnapshot();
  });

  ipcMain.handle("studio:importLegacyBot", async () => {
    const res = await store.importLegacyBot();
    agentEngine.reloadPersistedState();
    emitActivity(res.imported ? "success" : "info", "system", "导入旧版 Bot 配置", res.message);
    emitState({
      agentConfig: store.getAgentConfig(),
      memoryText: store.getMemory(),
      stickers: agentEngine.listStickers(),
      hubStatus: hubManager.getStatus(),
    });
    return res;
  });

  // WeChat Hub & QR Auth
  ipcMain.handle("studio:updateHubConfig", async (_e, patch: Partial<HubConfig>) => {
    if (agentEngine.isDaemonActive()) await agentEngine.stop();
    const status = await hubManager.updateConfig(patch);
    await refreshAccountsInternal();
    if (status.healthy) {
      await agentEngine.start();
    }
    emitState({
      hubConfig: store.getHubConfig(),
      hubStatus: hubManager.getStatus(),
      accounts: cachedAccounts,
      agentState: agentEngine.getRuntimeState(),
    });
    return hubManager.getStatus();
  });

  ipcMain.handle("studio:startHub", async () => {
    const status = await hubManager.start();
    await refreshAccountsInternal();
    if (status.healthy && !agentEngine.isDaemonActive()) {
      await agentEngine.start();
    }
    emitState({
      hubStatus: hubManager.getStatus(),
      accounts: cachedAccounts,
      agentState: agentEngine.getRuntimeState(),
    });
    return hubManager.getStatus();
  });

  ipcMain.handle("studio:stopHub", async () => {
    if (agentEngine.isDaemonActive()) {
      await agentEngine.stop();
    }
    await hubManager.stop();
    cachedAccounts = [];
    const status = hubManager.getStatus();
    emitState({
      hubStatus: status,
      accounts: [],
      agentState: agentEngine.getRuntimeState(),
    });
    return status;
  });

  ipcMain.handle("studio:refreshAccounts", async () => refreshAccountsInternal());

  ipcMain.handle("studio:createAccount", async (_e, alias?: string) => {
    const client = hubManager.getClient();
    if (!client) throw new Error("Hub 未运行，无法创建微信账号槽位。");
    const acc = await client.createAccount(alias);
    hubManager.setActiveAccountId(acc.id);
    await refreshAccountsInternal();
    emitActivity("success", "hub", `已创建账号槽位 ${acc.alias || acc.id}`);
    return acc;
  });

  ipcMain.handle("studio:selectAccount", async (_e, accountId: string) => {
    if (agentEngine.isDaemonActive()) await agentEngine.stop();
    hubManager.setActiveAccountId(accountId);
    const status = hubManager.getStatus();
    if (status.healthy) await agentEngine.start();
    emitState({ hubStatus: status, agentState: agentEngine.getRuntimeState() });
    return status;
  });

  ipcMain.handle("studio:renameAccount", async (_e, accountId: string, alias: string) => {
    const cleanId = String(accountId || "").trim();
    const cleanAlias = String(alias || "").trim();
    if (!cleanId) throw new Error("账号 ID 不能为空");

    const cur = store.getAgentConfig();
    const nextAliases: Record<string, string> = { ...(cur.accountAliases || {}) };
    if (cleanAlias) {
      nextAliases[cleanId] = cleanAlias;
    } else {
      delete nextAliases[cleanId];
    }
    const nextCfg = store.updateAgentConfig({ accountAliases: nextAliases });
    emitState({ agentConfig: nextCfg });

    const client = hubManager.getClient();
    if (client && cleanAlias) {
      try {
        await client.renameAccount(cleanId, cleanAlias);
      } catch {
        // Hub alias may restrict charset (e.g. ASCII slug); local accountAliases still applies cleanly.
      }
    }

    const updated = await refreshAccountsInternal();
    emitActivity(
      "success",
      "hub",
      cleanAlias ? `已重命名登录账号：${cleanAlias}` : "已恢复账号默认名称",
      cleanId
    );
    return updated;
  });

  const reportedSucceededQrOps = new Set<string>();
  const finalizeQrLoginSuccess = async (accountId: string, opId: string) => {
    const key = opId || `${accountId}:succeeded`;
    if (reportedSucceededQrOps.has(key)) return;
    reportedSucceededQrOps.add(key);
    if (reportedSucceededQrOps.size > 100) {
      const oldest = reportedSucceededQrOps.values().next().value;
      if (oldest) reportedSucceededQrOps.delete(oldest);
    }
    hubManager.setActiveAccountId(accountId);
    await refreshAccountsInternal();
    emitActivity("success", "hub", "微信扫码登录成功", accountId);
  };

  ipcMain.handle("studio:startQrLogin", async (_e, accountId: string, forceQr?: boolean) => {
    const client = hubManager.getClient();
    if (!client) throw new Error("Hub 未运行，无法发起扫码登录。");
    emitActivity("info", "hub", "发起微信扫码登录", accountId);
    const op = await client.startLogin(accountId, forceQr);
    if (op.state === "completed" || op.state === "succeeded") {
      await finalizeQrLoginSuccess(accountId, op.operationId);
    }
    return op;
  });

  ipcMain.handle("studio:pollQrLogin", async (_e, accountId: string, operationId: string) => {
    const client = hubManager.getClient();
    if (!client) throw new Error("Hub 未运行");
    const op = await client.pollLogin(accountId, operationId);
    if (op.state === "completed" || op.state === "succeeded") {
      await finalizeQrLoginSuccess(accountId, op.operationId || operationId);
    }
    return op;
  });

  ipcMain.handle("studio:cancelQrLogin", async (_e, accountId: string, operationId: string) => {
    const client = hubManager.getClient();
    if (!client) return;
    await client.cancelLogin(accountId, operationId);
  });

  ipcMain.handle("studio:logoutAccount", async (_e, accountId: string) => {
    const client = hubManager.getClient();
    if (!client) throw new Error("Hub 未运行");
    await client.logoutLocal(accountId);
    await refreshAccountsInternal();
    emitActivity("info", "hub", "已退出微信登录（本地保留历史）", accountId);
  });

  // Chats & Messages
  ipcMain.handle("studio:listChats", async (_e, limit = 60) => {
    const client = hubManager.getClient();
    const accountId = hubManager.getActiveAccountId();
    if (!client || !accountId) return [];
    cachedChats = await client.listChats(accountId, limit);
    return cachedChats;
  });

  ipcMain.handle("studio:listContacts", async (_e, search?: string) => {
    const client = hubManager.getClient();
    const accountId = hubManager.getActiveAccountId();
    if (!client || !accountId) return [];
    return client.listContacts(accountId, search);
  });

  type AvatarResult = { ok: boolean; dataUrl?: string; cached?: boolean; error?: string };
  const avatarInFlight = new Map<string, Promise<AvatarResult>>();
  const avatarFailUntil = new Map<string, number>();
  const avatarQueue: Array<() => void> = [];
  let avatarActiveJobs = 0;
  const AVATAR_MAX_CONCURRENCY = 2;

  const scheduleAvatarJob = <T>(fn: () => Promise<T>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const run = () => {
        avatarActiveJobs++;
        fn()
          .then(resolve, reject)
          .finally(() => {
            setTimeout(() => {
              avatarActiveJobs = Math.max(0, avatarActiveJobs - 1);
              const next = avatarQueue.shift();
              if (next) next();
            }, 220);
          });
      };
      if (avatarActiveJobs < AVATAR_MAX_CONCURRENCY) {
        run();
      } else {
        avatarQueue.push(run);
      }
    });

  ipcMain.handle(
    "studio:getContactAvatar",
    async (_e, contactId: string, opts?: { refresh?: boolean }): Promise<AvatarResult> => {
      const cleanId = String(contactId || "").trim();
      const forceRefresh = Boolean(opts?.refresh);
      if (!isAvatarEligibleContactId(cleanId)) {
        return { ok: false, error: "not_applicable" };
      }

      const client = hubManager.getClient();
      const accountId = hubManager.getActiveAccountId();
      if (!client || !accountId) {
        return { ok: false, error: "hub_unavailable" };
      }

      const cacheKey = `${accountId}:${cleanId}`;
      const cachePath = getAvatarCachePath(accountId, cleanId);

      // Instant local disk cache hit (< 7 days old)
      if (!forceRefresh && fs.existsSync(cachePath)) {
        try {
          const st = fs.statSync(cachePath);
          if (st.isFile() && st.size > 0 && Date.now() - st.mtimeMs < AVATAR_CACHE_TTL_MS) {
            const dataUrl = readImageDataUrl(cachePath);
            if (dataUrl) {
              return { ok: true, dataUrl, cached: true };
            }
          }
        } catch {
          // Proceed to fetch
        }
      }

      // Skip repeatedly hammering unavailable avatars unless user explicitly requested refresh
      if (!forceRefresh) {
        const cooldownUntil = avatarFailUntil.get(cacheKey) || 0;
        if (cooldownUntil > Date.now()) {
          return { ok: false, error: "cooldown" };
        }
      } else {
        avatarFailUntil.delete(cacheKey);
      }

      const flightKey = forceRefresh ? `${cacheKey}:refresh` : cacheKey;
      const existing = avatarInFlight.get(flightKey);
      if (existing) return existing;

      const task = scheduleAvatarJob(async (): Promise<AvatarResult> => {
        try {
          const res = await client.downloadContactAvatar(accountId, cleanId, cachePath, forceRefresh);
          if (res.ok && res.filePath) {
            const dataUrl = readImageDataUrl(res.filePath);
            if (dataUrl) {
              avatarFailUntil.delete(cacheKey);
              return { ok: true, dataUrl, cached: false };
            }
          }
          // Fall back to stale cached avatar if refresh failed
          if (forceRefresh && fs.existsSync(cachePath)) {
            const stale = readImageDataUrl(cachePath);
            if (stale) {
              return { ok: true, dataUrl: stale, cached: true };
            }
          }
          avatarFailUntil.set(cacheKey, Date.now() + AVATAR_FAIL_COOLDOWN_MS);
          return { ok: false, error: res.errorReason || "unavailable" };
        } catch (err) {
          avatarFailUntil.set(cacheKey, Date.now() + AVATAR_FAIL_COOLDOWN_MS);
          return { ok: false, error: err instanceof Error ? err.message : String(err) };
        } finally {
          avatarInFlight.delete(flightKey);
        }
      });

      avatarInFlight.set(flightKey, task);
      return task;
    }
  );

  ipcMain.handle("studio:renameChat", async (_e, threadId: string, name: string, syncToWeChat = false) => {
    const cleanId = String(threadId || "").trim();
    const cleanName = String(name || "").trim();
    if (!cleanId) throw new Error("会话 ID 不能为空");

    const current = store.getAgentConfig();
    const nextAliases: Record<string, string> = { ...(current.threadAliases || {}) };
    if (cleanName) {
      nextAliases[cleanId] = cleanName;
    } else {
      delete nextAliases[cleanId];
    }
    const nextCfg = store.updateAgentConfig({ threadAliases: nextAliases });
    emitState({ agentConfig: nextCfg });

    let syncedToWeChat = false;
    let warning: string | undefined;
    if (syncToWeChat) {
      try {
        const { client, accountId } = requireClientAndAccount();
        await client.setWeChatRemark(accountId, cleanId, cleanName);
        syncedToWeChat = true;
      } catch (err) {
        warning = err instanceof Error ? err.message : String(err);
      }
    }

    emitActivity(
      warning ? "warn" : "success",
      "chat",
      cleanName ? `已重命名会话：${cleanName}` : "已恢复会话默认名称",
      warning ? `本地已保存，同步微信备注失败：${warning}` : syncedToWeChat ? "已同步更新微信备注" : undefined,
      { threadId: cleanId }
    );
    return { ok: true, syncedToWeChat, warning };
  });

  ipcMain.handle("studio:markChatRead", async (_e, threadId: string) => {
    const cleanId = String(threadId || "").trim();
    if (!cleanId) return { ok: false };
    const client = hubManager.getClient();
    const accountId = hubManager.getActiveAccountId();
    if (!client || !accountId) return { ok: false };
    await client.markChatRead(accountId, cleanId);
    return { ok: true };
  });

  ipcMain.handle("studio:pinChat", async (_e, threadId: string, pinned: boolean) => {
    const cleanId = String(threadId || "").trim();
    if (!cleanId) throw new Error("会话 ID 不能为空");
    const { client, accountId } = requireClientAndAccount();
    await client.pinChat(accountId, cleanId, Boolean(pinned));
    emitActivity("info", "chat", pinned ? "已置顶会话" : "已取消置顶", cleanId, {
      threadId: cleanId,
    });
    return { ok: true };
  });

  ipcMain.handle("studio:muteChat", async (_e, threadId: string, muted: boolean) => {
    const cleanId = String(threadId || "").trim();
    if (!cleanId) throw new Error("会话 ID 不能为空");
    const { client, accountId } = requireClientAndAccount();
    await client.muteChat(accountId, cleanId, Boolean(muted));
    emitActivity("info", "chat", muted ? "已开启会话免打扰" : "已取消会话免打扰", cleanId, {
      threadId: cleanId,
    });
    return { ok: true };
  });

  ipcMain.handle("studio:listMessages", async (_e, threadId: string, limit = 50) => {
    const { client, accountId } = requireClientAndAccount();
    return client.listMessages(accountId, threadId, limit);
  });

  ipcMain.handle(
    "studio:listMessagesPage",
    async (_e, threadId: string, opts?: { limit?: number; cursor?: string | null; search?: string }) => {
      const { client, accountId } = requireClientAndAccount();
      return client.listMessagesPage(accountId, threadId, opts);
    }
  );

  ipcMain.handle("studio:getMessage", async (_e, messageId: string) => {
    const { client, accountId } = requireClientAndAccount();
    return client.getMessage(accountId, messageId);
  });

  const mediaPreviewInFlight = new Map<
    string,
    Promise<{ ok: boolean; dataUrl?: string; filePath?: string; error?: string }>
  >();

  ipcMain.handle(
    "studio:getMessageMediaPreview",
    async (_e, threadId: string, messageId: string, kindHint?: "image" | "sticker", itemId?: string) => {
      try {
        const { client, accountId } = requireClientAndAccount();
        const cacheDir = path.join(store.workspaceDir, "ui-cache", "media");
        fs.mkdirSync(cacheDir, { recursive: true, mode: 0o700 });
        const cleanItemId = typeof itemId === "string" ? itemId.trim() : "";
        const key = createHash("sha256")
          .update(`${accountId}:${threadId}:${messageId}${cleanItemId ? `:item:${cleanItemId}` : ""}`)
          .digest("hex")
          .slice(0, 22);

        const existingTask = mediaPreviewInFlight.get(key);
        if (existingTask) return await existingTask;

        const task = (async () => {
          // Return valid cached file immediately if present
          for (const ext of [".png", ".jpg", ".gif", ".webp"]) {
            const cached = path.join(cacheDir, `${key}${ext}`);
            if (fs.existsSync(cached)) {
              const dataUrl = readImageDataUrl(cached);
              if (dataUrl) return { ok: true, dataUrl, filePath: cached };
              try {
                fs.unlinkSync(cached);
              } catch {
                // remove poisoned/invalid cached file
              }
            }
          }

          const rawTarget = path.join(
            cacheDir,
            `${key}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}.bin`
          );
          const dl = await client.downloadMessageMedia(
            accountId,
            threadId,
            messageId,
            rawTarget,
            kindHint === "sticker" ? "best" : "best",
            cleanItemId || undefined
          );
          if (!dl.filePath || !fs.existsSync(dl.filePath)) {
            return { ok: false, error: dl.errorReason || "媒体下载失败" };
          }

          const directDataUrl = readImageDataUrl(dl.filePath);
          if (directDataUrl) {
            const ct = directDataUrl.slice(5, directDataUrl.indexOf(";")).toLowerCase();
            const ext = ct.includes("gif")
              ? ".gif"
              : ct.includes("webp")
                ? ".webp"
                : ct.includes("jpeg")
                  ? ".jpg"
                  : ".png";
            const finalPath = path.join(cacheDir, `${key}${ext}`);
            try {
              fs.renameSync(dl.filePath, finalPath);
            } catch {
              fs.copyFileSync(dl.filePath, finalPath);
              try {
                fs.unlinkSync(dl.filePath);
              } catch {
                // ignore
              }
            }
            return { ok: true, dataUrl: directDataUrl, filePath: finalPath };
          }

          // Non-browser format (HEIC / wxgf / oversized PNG) -> convert to PNG safely via temp output
          const pngFallback = path.join(cacheDir, `${key}.png`);
          const converted = await convertToPngViaFfmpeg(dl.filePath, pngFallback);
          try {
            if (fs.existsSync(dl.filePath)) fs.unlinkSync(dl.filePath);
          } catch {
            // ignore
          }
          if (converted) {
            const convertedUrl = readImageDataUrl(pngFallback);
            if (convertedUrl) return { ok: true, dataUrl: convertedUrl, filePath: pngFallback };
          }
          return { ok: false, error: "媒体文件过大或格式无法预览" };
        })();

        mediaPreviewInFlight.set(key, task);
        try {
          return await task;
        } finally {
          if (mediaPreviewInFlight.get(key) === task) {
            mediaPreviewInFlight.delete(key);
          }
        }
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    }
  );

  const fileInfoCache = new Map<string, MessageFileInfoResult>();

  const getFileCacheDir = (threadId: string, messageId: string): string => {
    const accId = hubManager.getActiveAccountId() || "default";
    const key = createHash("sha256").update(`${accId}:${threadId}:${messageId}`).digest("hex").slice(0, 22);
    return path.join(store.workspaceDir, "ui-cache", "files", key);
  };

  const findCachedAttachmentInDir = (
    dir: string
  ): { filePath: string; filename: string; byteLength: number } | null => {
    try {
      if (!fs.existsSync(dir)) return null;
      const entries = fs.readdirSync(dir);
      for (const name of entries) {
        if (!name || name.startsWith(".") || name.endsWith(".downloading")) continue;
        const full = path.join(dir, name);
        const st = fs.statSync(full);
        if (st.isFile() && st.size > 0) {
          return { filePath: full, filename: name, byteLength: st.size };
        }
      }
      return null;
    } catch {
      return null;
    }
  };

  const findCachedMediaPreviewFile = (
    threadId: string,
    messageId: string
  ): { filePath: string; filename: string; byteLength: number } | null => {
    try {
      const accId = hubManager.getActiveAccountId() || "default";
      const cacheDir = path.join(store.workspaceDir, "ui-cache", "media");
      const key = createHash("sha256")
        .update(`${accId}:${threadId}:${messageId}`)
        .digest("hex")
        .slice(0, 22);
      for (const ext of [".png", ".jpg", ".gif", ".webp"]) {
        const candidate = path.join(cacheDir, `${key}${ext}`);
        if (fs.existsSync(candidate)) {
          const st = fs.statSync(candidate);
          if (st.isFile() && st.size > 0) {
            return { filePath: candidate, filename: `wechat-image${ext}`, byteLength: st.size };
          }
        }
      }
      return null;
    } catch {
      return null;
    }
  };

  const writeImageToClipboard = async (opts: {
    filePath?: string | null;
    dataUrl?: string | null;
  }): Promise<{ ok: boolean; error?: string }> => {
    const cleanPath = String(opts.filePath || "").trim();
    if (cleanPath && fs.existsSync(cleanPath)) {
      let img = nativeImage.createFromPath(cleanPath);
      if (img.isEmpty()) {
        // Fallback for non-standard formats (e.g. wxgf/heic/webp) via ffmpeg -> PNG
        const tmpPng = path.join(os.tmpdir(), `was-clip-${randomUUID()}.png`);
        try {
          const ok = await convertToPngViaFfmpeg(cleanPath, tmpPng);
          if (ok && fs.existsSync(tmpPng)) {
            img = nativeImage.createFromPath(tmpPng);
          }
        } finally {
          try {
            if (fs.existsSync(tmpPng)) fs.unlinkSync(tmpPng);
          } catch {
            // ignore
          }
        }
      }
      if (!img.isEmpty()) {
        clipboard.writeImage(img);
        return { ok: true };
      }
    }

    const rawDataUrl = String(opts.dataUrl || "").trim();
    if (rawDataUrl) {
      let img = nativeImage.createFromDataURL(rawDataUrl);
      if (img.isEmpty()) {
        const decoded = decodeDataUrl(rawDataUrl);
        if (decoded) {
          img = nativeImage.createFromBuffer(decoded.buffer);
        }
      }
      if (!img.isEmpty()) {
        clipboard.writeImage(img);
        return { ok: true };
      }
    }
    return { ok: false, error: "图片数据无效或文件已不存在，无法复制到剪贴板" };
  };

  ipcMain.handle(
    "studio:getMessageFileInfo",
    async (_e, threadId: string, messageId: string): Promise<MessageFileInfoResult> => {
      try {
        const cacheKey = `${threadId}:${messageId}`;
        const cached = fileInfoCache.get(cacheKey);
        const dir = getFileCacheDir(threadId, messageId);
        const onDisk = findCachedAttachmentInDir(dir);
        if (onDisk) {
          const result: MessageFileInfoResult = {
            ok: true,
            filename: onDisk.filename,
            byteLength: onDisk.byteLength,
            kind: cached?.kind ?? "file",
            contentType: cached?.contentType ?? null,
            state: "available",
            cachedPath: onDisk.filePath,
          };
          fileInfoCache.set(cacheKey, result);
          return result;
        }
        if (cached?.ok && cached.filename) {
          return cached;
        }

        const { client, accountId } = requireClientAndAccount();
        const info = await client.inspectMessageMedia(accountId, threadId, messageId);
        if (!info.ok) {
          return { ok: false, error: info.errorReason || "未能获取文件信息" };
        }
        const result: MessageFileInfoResult = {
          ok: true,
          filename: info.filename,
          byteLength: info.byteLength,
          kind: info.kind,
          contentType: info.contentType,
          state: info.state,
          cachedPath: null,
        };
        if (fileInfoCache.size > 300) {
          const oldest = fileInfoCache.keys().next().value;
          if (oldest) fileInfoCache.delete(oldest);
        }
        fileInfoCache.set(cacheKey, result);
        return result;
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    }
  );

  ipcMain.handle(
    "studio:openMessageFile",
    async (
      _e,
      threadId: string,
      messageId: string,
      mode: "open" | "reveal" | "saveAs" | "copyImage" | "copyFile" = "open"
    ): Promise<MessageFileActionResult> => {
      try {
        const cacheKey = `${threadId}:${messageId}`;
        const dir = getFileCacheDir(threadId, messageId);
        fs.mkdirSync(dir, { recursive: true, mode: 0o700 });

        let localFile =
          findCachedAttachmentInDir(dir) || findCachedMediaPreviewFile(threadId, messageId);
        if (!localFile) {
          const { client, accountId } = requireClientAndAccount();
          const tmpTarget = path.join(dir, `.dl-${Date.now()}.downloading`);
          const dl = await client.downloadMessageMedia(
            accountId,
            threadId,
            messageId,
            tmpTarget,
            "best"
          );
          if (!dl.filePath || !fs.existsSync(dl.filePath)) {
            return { ok: false, error: dl.errorReason || "文件下载失败" };
          }
          const knownInfo = fileInfoCache.get(cacheKey);
          const safeName = sanitizeAttachmentFilename(
            dl.filename || knownInfo?.filename,
            dl.contentType || knownInfo?.contentType,
            knownInfo?.kind,
            readMagicSample(dl.filePath)
          );
          const finalPath = path.join(dir, safeName);
          try {
            if (fs.existsSync(finalPath)) fs.unlinkSync(finalPath);
            fs.renameSync(dl.filePath, finalPath);
          } catch {
            fs.copyFileSync(dl.filePath, finalPath);
            try {
              fs.unlinkSync(dl.filePath);
            } catch {
              // ignore
            }
          }
          const st = fs.statSync(finalPath);
          localFile = { filePath: finalPath, filename: safeName, byteLength: st.size };
          fileInfoCache.set(cacheKey, {
            ok: true,
            filename: safeName,
            byteLength: st.size,
            kind: knownInfo?.kind ?? "file",
            contentType: dl.contentType || knownInfo?.contentType || null,
            state: "available",
            cachedPath: finalPath,
          });
        }

        if (mode === "copyImage") {
          const res = await writeImageToClipboard({ filePath: localFile.filePath });
          if (!res.ok) return { ok: false, error: res.error || "复制图片失败" };
          return {
            ok: true,
            filePath: localFile.filePath,
            filename: localFile.filename,
            byteLength: localFile.byteLength,
          };
        }

        if (mode === "copyFile") {
          const res = await copyFilePathToMacClipboard(localFile.filePath);
          if (!res.ok) return { ok: false, error: res.error || "复制文件失败" };
          return {
            ok: true,
            filePath: localFile.filePath,
            filename: localFile.filename,
            byteLength: localFile.byteLength,
          };
        }

        if (mode === "saveAs") {
          const picked = await dialog.showSaveDialog(mainWindow ?? undefined!, {
            title: "另存微信文件",
            defaultPath: localFile.filename,
          });
          if (picked.canceled || !picked.filePath) {
            return { ok: false, canceled: true };
          }
          fs.copyFileSync(localFile.filePath, picked.filePath);
          return {
            ok: true,
            filePath: picked.filePath,
            filename: path.basename(picked.filePath),
            byteLength: localFile.byteLength,
          };
        }

        if (mode === "reveal") {
          shell.showItemInFolder(localFile.filePath);
          return {
            ok: true,
            filePath: localFile.filePath,
            filename: localFile.filename,
            byteLength: localFile.byteLength,
          };
        }

        const openErr = await shell.openPath(localFile.filePath);
        if (openErr) {
          return { ok: false, error: `打开文件失败：${openErr}` };
        }
        return {
          ok: true,
          filePath: localFile.filePath,
          filename: localFile.filename,
          byteLength: localFile.byteLength,
        };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    }
  );

  ipcMain.handle("studio:openExternalUrl", async (_e, url: string) => {
    const clean = String(url || "").trim();
    if (!/^https?:\/\//i.test(clean)) return { ok: false };
    await shell.openExternal(clean);
    return { ok: true };
  });

  ipcMain.handle("studio:transcribeMessageVoice", async (_e, messageId: string) => {
    try {
      const { client, accountId } = requireClientAndAccount();
      const text = await client.transcribeVoice(accountId, messageId);
      if (!text || !text.trim()) {
        return { ok: false, error: "暂未识别出语音文字" };
      }
      return { ok: true, text: text.trim() };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle(
    "studio:sendText",
    async (
      _e,
      threadId: string,
      text: string,
      quote?: { messageId?: string; serverId?: string; quoteText?: string }
    ) => {
      const { client, accountId } = requireClientAndAccount();
      const res = await client.sendText(
        accountId,
        threadId,
        text,
        `studio-manual-${randomUUID()}`,
        quote
      );
      void client.markChatRead(accountId, threadId).catch(() => {});
      applyManualSendAutoPause(threadId);
      emitActivity(
        "success",
        "chat",
        quote?.messageId || quote?.serverId ? "手动引用回复消息" : "手动发送消息",
        text.slice(0, 60),
        { threadId }
      );
      return { ok: true, id: res.id };
    }
  );

  ipcMain.handle(
    "studio:sendImageFile",
    async (
      _e,
      threadId: string,
      filePath?: string,
      quote?: { messageId?: string; serverId?: string; quoteText?: string }
    ) => {
      try {
        const { client, accountId } = requireClientAndAccount();
        let targetPath = (filePath || "").trim();
        if (!targetPath) {
          const picked = await dialog.showOpenDialog(mainWindow ?? undefined!, {
            title: "选择要发送的图片",
            properties: ["openFile"],
            filters: [{ name: "图片文件", extensions: ["png", "jpg", "jpeg", "gif", "webp", "bmp"] }],
          });
          if (picked.canceled || !picked.filePaths[0]) {
            return { ok: false, canceled: true };
          }
          targetPath = picked.filePaths[0];
        }
        if (!fs.existsSync(targetPath) || !fs.statSync(targetPath).isFile()) {
          return { ok: false, error: "所选路径不是有效文件（暂不支持直接发送文件夹）" };
        }
        const res = await client.sendImage(
          accountId,
          threadId,
          targetPath,
          `studio-img-${randomUUID()}`,
          quote
        );
        void client.markChatRead(accountId, threadId).catch(() => {});
        applyManualSendAutoPause(threadId);
        emitActivity(
          "success",
          "chat",
          quote?.messageId || quote?.serverId ? "手动引用发送图片" : "手动发送图片",
          path.basename(targetPath),
          { threadId }
        );
        return { ok: true, id: res.id, filePath: targetPath };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    }
  );

  ipcMain.handle("studio:sendAttachmentFile", async (_e, threadId: string, filePath?: string) => {
    try {
      const { client, accountId } = requireClientAndAccount();
      let targetPath = (filePath || "").trim();
      if (!targetPath) {
        const picked = await dialog.showOpenDialog(mainWindow ?? undefined!, {
          title: "选择要发送的文件",
          properties: ["openFile"],
        });
        if (picked.canceled || !picked.filePaths[0]) {
          return { ok: false, canceled: true };
        }
        targetPath = picked.filePaths[0];
      }
      if (!fs.existsSync(targetPath) || !fs.statSync(targetPath).isFile()) {
        return { ok: false, error: "所选路径不是有效文件（暂不支持直接发送文件夹）" };
      }
      const res = await client.sendFile(accountId, threadId, targetPath, `studio-file-${randomUUID()}`);
      void client.markChatRead(accountId, threadId).catch(() => {});
      applyManualSendAutoPause(threadId);
      emitActivity("success", "chat", "手动发送文件", path.basename(targetPath), { threadId });
      return { ok: true, id: res.id, filePath: targetPath };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle(
    "studio:sendClipboardImage",
    async (
      _e,
      threadId: string,
      dataUrl: string,
      filename?: string,
      quote?: { messageId?: string; serverId?: string; quoteText?: string }
    ) => {
      try {
        const { client, accountId } = requireClientAndAccount();
        const match = /^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/.exec(dataUrl || "");
        if (!match) {
          return { ok: false, error: "剪贴板图片格式无效" };
        }
        const subtype = match[1].toLowerCase();
        const ext = subtype.includes("jpeg") || subtype.includes("jpg") ? ".jpg" : subtype.includes("gif") ? ".gif" : ".png";
        const buf = Buffer.from(match[2], "base64");
        if (buf.length === 0 || buf.length > 20 * 1024 * 1024) {
          return { ok: false, error: "图片为空或超过 20MB 限制" };
        }
        const dir = path.join(store.workspaceDir, "outbox", "manual-paste");
        fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
        const base = (filename || `paste-${Date.now()}`).replace(/[^a-zA-Z0-9._-]/g, "_").replace(/\.[^.]+$/, "");
        const outPath = path.join(dir, `${base}-${Date.now()}${ext}`);
        fs.writeFileSync(outPath, buf, { mode: 0o600 });
        const res = await client.sendImage(
          accountId,
          threadId,
          outPath,
          `studio-paste-${randomUUID()}`,
          quote
        );
        void client.markChatRead(accountId, threadId).catch(() => {});
        applyManualSendAutoPause(threadId);
        emitActivity("success", "chat", "发送剪贴板截图", path.basename(outPath), { threadId });
        return { ok: true, id: res.id };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    }
  );

  ipcMain.handle("studio:sendSticker", async (_e, threadId: string, stickerId: string) => {
    const { client, accountId } = requireClientAndAccount();
    const res = await client.sendSticker(accountId, threadId, stickerId, `studio-sticker-${randomUUID()}`);
    void client.markChatRead(accountId, threadId).catch(() => {});
    applyManualSendAutoPause(threadId);
    emitActivity("success", "sticker", "发送表情包", stickerId, { threadId });
    return { ok: true, id: res.id };
  });

  ipcMain.handle("studio:generateReplyOnce", async (_e, threadId: string, promptOverride?: string) => {
    return agentEngine.generateReplyOnce(threadId, promptOverride);
  });

  ipcMain.handle("studio:pauseThreadAi", async (_e, threadId: string, minutes: number | "forever") => {
    const cleanId = String(threadId || "").trim();
    const current = store.getAgentConfig();
    const nextPaused: Record<string, number> = { ...(current.pausedThreads || {}) };
    if (minutes === "forever") {
      nextPaused[cleanId] = PAUSE_FOREVER_TS;
      agentEngine.abortThreadTurn(cleanId);
      emitActivity("info", "chat", "已手动暂停本会话 AI 接管", "直到手动恢复", { threadId: cleanId });
    } else if (typeof minutes === "number" && minutes > 0) {
      nextPaused[cleanId] = Date.now() + minutes * 60_000;
      agentEngine.abortThreadTurn(cleanId);
      emitActivity("info", "chat", `已暂停本会话 AI 接管 ${minutes} 分钟`, undefined, { threadId: cleanId });
    } else {
      delete nextPaused[cleanId];
      emitActivity("success", "chat", "已恢复本会话 AI 自动接管", undefined, { threadId: cleanId });
    }
    const nextCfg = store.updateAgentConfig({ pausedThreads: nextPaused });
    emitState({ agentConfig: nextCfg });
    return nextCfg;
  });

  ipcMain.handle("studio:abortThreadTurn", async (_e, threadId: string) => {
    const aborted = agentEngine.abortThreadTurn(String(threadId || "").trim());
    return { ok: true, aborted };
  });

  ipcMain.handle("studio:abortSubagent", async (_e, subagentId: string) => {
    const aborted = agentEngine.abortSubagent(String(subagentId || "").trim());
    return { ok: true, aborted };
  });

  // Harnesses & Providers
  ipcMain.handle("studio:detectHarnesses", async () => {
    cachedHarnesses = await providerManager.detectAll();
    emitState({ harnesses: cachedHarnesses });
    return cachedHarnesses;
  });

  ipcMain.handle("studio:listProviders", async () => providerManager.listProviders());

  ipcMain.handle(
    "studio:upsertProvider",
    async (_e, profile: Omit<ProviderProfile, "createdAt" | "updatedAt"> & { createdAt?: number }) => {
      const saved = providerManager.upsertProvider(profile);
      emitActivity("success", "harness", `已保存 ${saved.harness} Provider：${saved.name}`);
      emitState({ providers: providerManager.listProviders(), agentState: agentEngine.getRuntimeState() });
      return saved;
    }
  );

  ipcMain.handle("studio:deleteProvider", async (_e, providerId: string) => {
    const target = providerManager.getProvider(providerId);
    providerManager.deleteProvider(providerId);
    let nextCfg = store.getAgentConfig();
    if (target && nextCfg.activeProviderIds[target.harness] === providerId) {
      nextCfg = store.updateAgentConfig({
        activeProviderIds: {
          ...nextCfg.activeProviderIds,
          [target.harness]: `${target.harness}-system`,
        },
      });
    }
    emitActivity("info", "harness", "已删除 Provider", providerId);
    emitState({
      providers: providerManager.listProviders(),
      agentConfig: nextCfg,
      agentState: agentEngine.getRuntimeState(),
    });
  });

  ipcMain.handle("studio:selectHarnessProvider", async (_e, harness: HarnessId, providerId: string) => {
    const current = store.getAgentConfig();
    const next = store.updateAgentConfig({
      activeHarness: harness,
      activeProviderIds: {
        ...current.activeProviderIds,
        [harness]: providerId,
      },
    });
    const prov = providerManager.getProvider(providerId);
    emitActivity("success", "harness", `已切换默认引擎 → ${harness} (${prov?.name || providerId})`, undefined, {
      harness,
    });
    emitState({ agentConfig: next, agentState: agentEngine.getRuntimeState() });
    return next;
  });

  ipcMain.handle("studio:importLocalProviders", async () => {
    const res = await providerManager.importFromLocalSystem();
    emitActivity("success", "harness", `已从本机导入 ${res.imported.length} 套配置`, res.notes.join("；"));
    emitState({ providers: providerManager.listProviders() });
    return res;
  });

  ipcMain.handle("studio:fetchProviderModels", async (_e, req: FetchModelsRequest) => {
    const res = await providerManager.fetchModels(req);
    if (res.ok) {
      emitActivity(
        "success",
        "harness",
        `已拉取 ${req.harness} 模型列表 (${res.models.length} 个)`,
        res.source
      );
      if (req.providerId) {
        emitState({ providers: providerManager.listProviders() });
      }
    } else {
      emitActivity("warn", "harness", `拉取 ${req.harness} 模型列表失败`, res.error);
    }
    return res;
  });

  ipcMain.handle("studio:testProvider", async (_e, providerId: string) => {
    const prov = providerManager.getProvider(providerId);
    emitActivity("info", "harness", `正在测速：${prov?.name || providerId}`);
    const res = await providerManager.testProvider(providerId, store.workspaceDir);
    emitActivity(
      res.ok ? "success" : "error",
      "harness",
      res.ok ? `测速通过 (${res.latencyMs}ms)` : `测速失败 (${res.latencyMs}ms)`,
      res.ok ? res.replyPreview : res.error
    );
    return res;
  });

  // Agent config, Memory, Automation
  ipcMain.handle("studio:updateAgentConfig", async (_e, patch: Partial<AgentConfig>) => {
    const prev = store.getAgentConfig();
    const next = store.updateAgentConfig(patch);
    if (typeof patch.autoReplyEnabled === "boolean" && patch.autoReplyEnabled !== prev.autoReplyEnabled) {
      if (next.autoReplyEnabled) {
        if (hubManager.getStatus().healthy) {
          await agentEngine.start();
        }
      } else {
        agentEngine.pauseAutoReply();
      }
    }
    emitState({ agentConfig: next, agentState: agentEngine.getRuntimeState() });
    return next;
  });

  ipcMain.handle("studio:toggleAgentRunning", async (_e, running: boolean) => {
    store.updateAgentConfig({ autoReplyEnabled: running });
    if (running) {
      if (hubManager.getStatus().healthy) {
        await agentEngine.start();
      }
    } else {
      agentEngine.pauseAutoReply();
    }
    const state = agentEngine.getRuntimeState();
    emitState({ agentConfig: store.getAgentConfig(), agentState: state });
    return state;
  });

  ipcMain.handle("studio:getMemory", async () => store.getMemory());

  ipcMain.handle("studio:saveMemory", async (_e, content: string) => {
    await agentEngine.saveMemory(content);
    emitState({ memoryText: store.getMemory() });
    return { ok: true };
  });

  ipcMain.handle("studio:getPetMemory", async () => agentEngine.getPetMemory());

  ipcMain.handle("studio:savePetMemory", async (_e, content: string) => {
    await agentEngine.savePetMemory(content);
    return { ok: true };
  });

  ipcMain.handle("studio:pickChatExportFile", async () => {
    try {
      const picked = await dialog.showOpenDialog(mainWindow ?? undefined!, {
        title: "选择聊天记录导出文件",
        properties: ["openFile"],
        filters: [
          { name: "聊天记录文件", extensions: ["txt", "json", "csv", "md"] },
          { name: "所有文件", extensions: ["*"] },
        ],
      });
      if (picked.canceled || !picked.filePaths[0]) {
        return { ok: false, canceled: true };
      }
      const filePath = picked.filePaths[0];
      const st = fs.statSync(filePath);
      if (st.size > 4 * 1024 * 1024) {
        return { ok: false, error: "文件超过 4MB，请截取近期几百条日常聊天再导入" };
      }
      const content = fs.readFileSync(filePath, "utf8");
      return {
        ok: true,
        filename: path.basename(filePath),
        content,
        byteLength: st.size,
      };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle("studio:scrapeDesktopWeChat", async (_e, req: ScrapeDesktopWeChatRequest) => {
    if (process.platform === "darwin") {
      const screenStatus = studioScreen.status();
      if (screenStatus !== "granted") {
        return {
          ok: false,
          missingPermission: "screen" as const,
          captureProcess: "electron.desktopCapturer",
          captureErrorCode: "screen-recording-preflight" as const,
          capturePreflight: false,
          error: permissionFailure(screenStatus).message,
        };
      }
      const axGranted = systemPreferences.isTrustedAccessibilityClient(true);
      if (!axGranted) {
        return {
          ok: false,
          missingPermission: "accessibility" as const,
          error:
            "尚未授予 WeChat Agent Studio「辅助功能」权限（已为你弹出授权提示，在系统设置勾选后无需重启软件，直接再点一次抓取即可）。",
        };
      }
    }

    emitActivity(
      "info",
      "system",
      `正在从桌面版微信自动抓取聊天记录：${req.useCurrentWindow ? "当前已打开窗口" : req.contactName || ""}`,
      `计划向上翻页 ${req.pages || 10} 屏并按左右气泡分离发言`
    );
    const res = await runDesktopWeChatScrape(req, id => studioScreen.capture("window", id));
    if (res.ok) {
      emitActivity(
        "success",
        "system",
        `桌面微信抓取完成：${res.detectedTitle || req.contactName || "当前会话"}`,
        `共提取 ${res.totalTurns || 0} 条发言（本人 ${res.selfTurns || 0} 条 / 对方 ${res.peerTurns || 0} 条，共 ${res.pagesCaptured || 0} 屏）`
      );
    } else {
      emitActivity("warn", "system", "桌面微信抓取未完成", res.error);
    }
    return res;
  });

  ipcMain.handle("studio:distillSpeakingStyle", async (_e, req: DistillStyleRequest) => {
    const res = await agentEngine.distillSpeakingStyle(req);
    if (res.ok && req.applyToMemory) {
      emitState({ memoryText: store.getMemory() });
    }
    return res;
  });

  ipcMain.handle("studio:listThreadMemories", async () => agentEngine.listThreadMemories());

  ipcMain.handle("studio:getThreadMemory", async (_e, threadId: string) =>
    agentEngine.getThreadMemory(threadId)
  );

  ipcMain.handle(
    "studio:saveThreadMemory",
    async (
      _e,
      threadId: string,
      patch: {
        manualNotes?: string;
        autoFacts?: string[];
        pinnedFacts?: string[];
        episodes?: ThreadMemoryEpisode[];
      }
    ) => agentEngine.saveThreadMemory(threadId, patch)
  );

  ipcMain.handle(
    "studio:consolidateThreadMemory",
    async (_e, threadId: string, opts?: { rotateSession?: boolean }) =>
      agentEngine.consolidateThreadMemory(threadId, {
        rotateSession: Boolean(opts?.rotateSession),
        recursive: true,
        force: true,
        reason: "manual_ui",
      })
  );

  ipcMain.handle("studio:compactThreadMemory", async (_e, threadId: string) =>
    agentEngine.compactThreadMemory(threadId)
  );

  ipcMain.handle("studio:listContextTelemetry", async () =>
    agentEngine.listContextTelemetry()
  );

  ipcMain.handle("studio:getContextTelemetry", async (_e, threadId: string) =>
    agentEngine.getContextTelemetry(threadId)
  );

  ipcMain.handle("studio:deleteThreadMemory", async (_e, threadId: string) =>
    agentEngine.deleteThreadMemory(threadId)
  );

  ipcMain.handle("studio:listMemoryHistory", async (_e, scope: string) =>
    agentEngine.listMemoryHistory(scope)
  );

  ipcMain.handle("studio:undoMemoryHistory", async (_e, scope: string, rowId: string) =>
    agentEngine.undoMemoryHistory(scope, rowId)
  );

  ipcMain.handle("studio:resetSession", async (_e, threadId?: string) => {
    await agentEngine.resetSession(threadId);
    emitActivity("info", "chat", threadId ? "已清空该会话短期记忆" : "已清空全部短期会话记忆", threadId, {
      threadId,
    });
    emitState({ agentState: agentEngine.getRuntimeState() });
  });

  ipcMain.handle("studio:listScheduledTasks", async () => agentEngine.listScheduledTasks());

  ipcMain.handle("studio:upsertScheduledTask", async (_e, input: UpsertScheduledTaskInput) => {
    const task = await agentEngine.upsertScheduledTask(input);
    emitState({ scheduledTasks: agentEngine.listScheduledTasks() });
    return task;
  });

  ipcMain.handle("studio:toggleScheduledTask", async (_e, taskId: string, enabled: boolean) => {
    const task = agentEngine.toggleScheduledTask(taskId, enabled);
    emitState({ scheduledTasks: agentEngine.listScheduledTasks() });
    return task;
  });

  ipcMain.handle("studio:deleteScheduledTask", async (_e, taskId: string) => {
    const ok = agentEngine.deleteScheduledTask(taskId);
    emitState({ scheduledTasks: agentEngine.listScheduledTasks() });
    return { ok };
  });

  ipcMain.handle("studio:runScheduledTaskNow", async (_e, taskId: string) => {
    const res = await agentEngine.runScheduledTaskNow(taskId);
    emitState({ scheduledTasks: agentEngine.listScheduledTasks() });
    return res;
  });

  ipcMain.handle("studio:triggerProactiveNow", async (_e, threadId: string, dryRun?: boolean) => {
    return agentEngine.triggerProactiveNow(threadId, dryRun);
  });

  ipcMain.handle("studio:checkMomentsNow", async (_e, dryRun?: boolean) => {
    return agentEngine.checkMomentsNow(dryRun);
  });

  ipcMain.handle("studio:listMoments", async (_e, limit = 15) => {
    const client = hubManager.getClient();
    const accountId = hubManager.getActiveAccountId();
    if (!client || !accountId) return [];
    try {
      return await client.listMoments(accountId, limit);
    } catch (err) {
      emitActivity(
        "warn",
        "moments",
        "拉取朋友圈列表失败",
        err instanceof Error ? err.message : String(err)
      );
      return [];
    }
  });

  ipcMain.handle("studio:getMomentMediaPreview", async (_e, postId: string, index: number) => {
    try {
      const { client, accountId } = requireClientAndAccount();
      const cacheDir = path.join(store.workspaceDir, "ui-cache", "moments");
      fs.mkdirSync(cacheDir, { recursive: true, mode: 0o700 });
      const key = `${accountId.replace(/[^a-zA-Z0-9_-]/g, "_")}-${postId.replace(/[^a-zA-Z0-9_-]/g, "_")}-${index}`;
      const cached = path.join(cacheDir, `${key}.jpg`);
      if (fs.existsSync(cached)) {
        const dataUrl = readImageDataUrl(cached);
        if (dataUrl) return { ok: true, dataUrl };
      }
      const downloaded = await client.downloadMomentMedia(accountId, postId, index, cached, true);
      if (!downloaded || !fs.existsSync(downloaded)) {
        return { ok: false, error: "朋友圈配图下载失败" };
      }
      const dataUrl = readImageDataUrl(downloaded);
      if (!dataUrl) {
        return { ok: false, error: "朋友圈配图无法预览" };
      }
      return { ok: true, dataUrl };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle("studio:likeMoment", async (_e, postId: string) => {
    const { client, accountId } = requireClientAndAccount();
    await client.likeMoment(accountId, postId);
    emitActivity("success", "moments", "已点赞朋友圈", postId);
    return { ok: true };
  });

  ipcMain.handle(
    "studio:commentMoment",
    async (_e, postId: string, text: string, replyToCommentId?: string) => {
      const { client, accountId } = requireClientAndAccount();
      await client.commentMoment(
        accountId,
        postId,
        text,
        `studio-mom-${randomUUID()}`,
        replyToCommentId
      );
      emitActivity(
        "success",
        "moments",
        replyToCommentId ? "已回复朋友圈评论" : "已评论朋友圈",
        text
      );
      return { ok: true };
    }
  );

  ipcMain.handle("studio:syncStickers", async () => {
    const stickers = await agentEngine.syncStickers();
    emitState({ stickers, agentState: agentEngine.getRuntimeState() });
    return stickers;
  });

  ipcMain.handle(
    "studio:updateStickerMeta",
    async (_e, stickerId: string, patch: { meaning?: string; tags?: string[] }) => {
      const stickers = await agentEngine.updateStickerMeta(stickerId, patch);
      emitState({ stickers, agentState: agentEngine.getRuntimeState() });
      return stickers;
    }
  );

  ipcMain.handle("studio:importLocalSticker", async (_e, explicitFilePath?: string) => {
    try {
      let targetPath = typeof explicitFilePath === "string" ? explicitFilePath.trim() : "";
      if (!targetPath) {
        const picked = await dialog.showOpenDialog(mainWindow ?? undefined!, {
          title: "选择本地图片添加为微信收藏表情",
          properties: ["openFile"],
          filters: [{ name: "表情图片", extensions: ["png", "jpg", "jpeg", "gif", "webp"] }],
        });
        if (picked.canceled || !picked.filePaths[0]) {
          return { ok: false, canceled: true };
        }
        targetPath = picked.filePaths[0];
      }
      if (!fs.existsSync(targetPath) || !fs.statSync(targetPath).isFile()) {
        return { ok: false, error: "所选路径不是有效图片文件" };
      }
      const sticker = await agentEngine.importLocalSticker(targetPath);
      emitState({ stickers: agentEngine.listStickers(), agentState: agentEngine.getRuntimeState() });
      return { ok: true, sticker };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle("studio:removeSticker", async (_e, stickerId: string) => {
    const stickers = await agentEngine.removeSticker(stickerId);
    emitState({ stickers, agentState: agentEngine.getRuntimeState() });
    return stickers;
  });

  ipcMain.handle("studio:setOpenAtLogin", async (_e, enabled: boolean) => {
    const flag = Boolean(enabled);
    try {
      app.setLoginItemSettings({ openAtLogin: flag });
    } catch {
      // Best-effort in dev mode
    }
    const nextCfg = store.updateAgentConfig({ openAtLogin: flag });
    emitState({ agentConfig: nextCfg });
    updateTrayMenu();
    emitActivity("info", "system", flag ? "已开启登录系统时自动启动" : "已关闭登录系统时自动启动");
    return { ok: true, openAtLogin: flag };
  });

  const readMacPermissionsStatus = (): MacPermissionsStatus => {
    if (process.platform !== "darwin") {
      return {
        platform: process.platform,
        screenRecording: "granted",
        accessibility: true,
        fullDiskAccess: true,
      };
    }

    const screenRecording = studioScreen.status();

    let accessibility = false;
    try {
      accessibility = systemPreferences.isTrustedAccessibilityClient(false);
    } catch {
      accessibility = false;
    }

    // Standard read-only probe of macOS FDA-protected user directories (never modifies anything)
    let fullDiskAccess = false;
    const fdaProbePaths = [
      path.join(os.homedir(), "Library", "Safari"),
      path.join(os.homedir(), "Library", "Messages"),
    ];
    for (const p of fdaProbePaths) {
      try {
        if (fs.existsSync(p)) {
          fs.readdirSync(p);
          fullDiskAccess = true;
          break;
        }
      } catch {
        // EPERM / EACCES means Full Disk Access is not granted
      }
    }

    const appPath = app.isPackaged
      ? path.resolve(process.execPath, "..", "..", "..")
      : process.execPath;

    return {
      platform: process.platform,
      screenRecording,
      accessibility,
      fullDiskAccess,
      appPath,
    };
  };

  ipcMain.handle("studio:checkMacPermissions", async () => readMacPermissionsStatus());

  ipcMain.handle(
    "studio:requestMacPermission",
    async (_e, kind: "screen" | "accessibility" | "fullDisk" | "automation") => {
      if (process.platform !== "darwin") {
        return readMacPermissionsStatus();
      }

      if (kind === "screen") {
        await studioScreen.requestIfNeeded();
        if (studioScreen.status() === "granted") return readMacPermissionsStatus();
        await shell
          .openExternal("x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture")
          .catch(() => {});
      } else if (kind === "accessibility") {
        try {
          systemPreferences.isTrustedAccessibilityClient(true);
        } catch {
          // Non-fatal
        }
        await shell
          .openExternal("x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility")
          .catch(() => {});
      } else if (kind === "fullDisk") {
        await shell
          .openExternal("x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles")
          .catch(() => {});
      } else if (kind === "automation") {
        await shell
          .openExternal("x-apple.systempreferences:com.apple.preference.security?Privacy_Automation")
          .catch(() => {});
      }

      return readMacPermissionsStatus();
    }
  );

  ipcMain.handle("studio:testNotification", async () => {
    maybeNotifyIncoming(
      {
        threadId: activeViewState.threadId || "",
        peerLabel: "WeChat Agent Studio",
        preview: "声音与桌面弹窗已正常工作，后台收到新消息会在这里弹出，点击即可直达会话。",
        isGroup: false,
        whitelisted: true,
        ts: Date.now(),
      },
      { force: true }
    );
    return { ok: true };
  });

  ipcMain.handle(
    "studio:testDesktopPetEffect",
    async (_e, effect?: "reminder" | "message" | "happy" | "working" | DesktopPetActionId) => {
      if (desktopPet) {
        await desktopPet.triggerTestEffect(effect || "reminder");
      }
      return { ok: true };
    }
  );

  ipcMain.handle(
    "studio:startDesktopPetTimer",
    async (_e, minutes: number, label?: string) => {
      if (!desktopPet) return { ok: false, active: false };
      const res = await desktopPet.setFocusTimer(Number(minutes), label);
      if (res.ok) {
        emitActivity(
          "info",
          "schedule",
          res.active
            ? `已开启桌面灵宠专注倒计时：${res.label}`
            : "已取消桌面灵宠专注倒计时"
        );
      }
      return res;
    }
  );

  ipcMain.handle("studio:pauseDesktopPetTimer", async () => {
    if (!desktopPet) return { active: false };
    return desktopPet.togglePauseFocusTimer();
  });

  ipcMain.handle("studio:extendDesktopPetTimer", async (_e, deltaMinutes: number) => {
    if (!desktopPet) return { active: false };
    return desktopPet.extendFocusTimer(Number(deltaMinutes) || 5);
  });

  ipcMain.handle("studio:getPetFocusTimer", async () => {
    return desktopPet?.getFocusTimerSnapshot() ?? { active: false };
  });

  ipcMain.handle("studio:captureOwnWindow", (_e, target) => captureOwnWindow(target));

  ipcMain.handle(
    "studio:openPetBoard",
    async (_e, opts?: { tab?: PetBoardTab; pinned?: boolean; toggle?: boolean }) => {
      if (!petBoard) {
        return DEFAULT_PET_BOARD_STATE;
      }
      return petBoard.open(opts);
    }
  );

  ipcMain.handle(
    "studio:setPetBoardOptions",
    async (_e, patch: PetBoardOptions) => {
      if (!petBoard) {
        return DEFAULT_PET_BOARD_STATE;
      }
      return petBoard.setOptions(patch || {});
    }
  );

  ipcMain.handle("studio:resetDesktopPetPosition", async () => {
    if (desktopPet) {
      await desktopPet.resetPosition();
    }
    return { ok: true };
  });

  ipcMain.handle("studio:getCliMonitorStatus", async () => {
    if (!cliMonitor) {
      const tmp = new CliMonitorManager({ baseDir: store.baseDir });
      return { hooks: tmp.getHookStatus(), sessions: [] };
    }
    return { hooks: cliMonitor.getHookStatus(), sessions: cliMonitor.getSessions() };
  });

  ipcMain.handle("studio:installCliMonitorHooks", async () => {
    if (!cliMonitor) {
      cliMonitor = new CliMonitorManager({ baseDir: store.baseDir });
    }
    const hooks = cliMonitor.installHooks();
    const cur = store.getAgentConfig();
    if (cur.desktopPet?.cliMonitorHooksDisabled) {
      const updated = store.updateAgentConfig({
        desktopPet: { ...cur.desktopPet, cliMonitorHooksDisabled: false, monitorCliAgents: true },
      });
      emitState({ agentConfig: updated });
    }
    emitActivity("success", "system", "已安装终端 CLI 状态监控 Hook（AGY / Codex / Claude）");
    return { ok: true, hooks };
  });

  ipcMain.handle("studio:uninstallCliMonitorHooks", async () => {
    if (!cliMonitor) {
      const tmp = new CliMonitorManager({ baseDir: store.baseDir });
      return { ok: true, hooks: tmp.uninstallHooks() };
    }
    const hooks = cliMonitor.uninstallHooks();
    const cur = store.getAgentConfig();
    if (cur.desktopPet) {
      const updated = store.updateAgentConfig({
        desktopPet: { ...cur.desktopPet, cliMonitorHooksDisabled: true },
      });
      emitState({ agentConfig: updated });
    }
    emitActivity("info", "system", "已卸载终端 CLI 状态监控 Hook");
    return { ok: true, hooks };
  });

  ipcMain.handle("studio:testCliMonitorStars", async () => {
    if (!cliMonitor) return { ok: false };
    await cliMonitor.triggerTestDemo();
    return { ok: true };
  });

  ipcMain.handle(
    "studio:previewCliMonitorSound",
    async (_e, preset?: string, state?: "ready" | "waiting") => {
      if (!cliMonitor) return { ok: false };
      const validPresets = new Set(["hero", "purr", "pop", "tink", "submarine", "funk", "morse", "blow"]);
      const safePreset =
        typeof preset === "string" && validPresets.has(preset)
          ? (preset as "hero" | "purr" | "pop" | "tink" | "submarine" | "funk" | "morse" | "blow")
          : undefined;
      cliMonitor.previewSound(safePreset, state === "waiting" ? "waiting" : "ready");
      return { ok: true };
    }
  );

  ipcMain.handle("studio:dismissCliMonitorSession", async (_e, id: string) => {
    if (!cliMonitor) return { ok: false };
    return { ok: cliMonitor.dismissSession(String(id || "")) };
  });

  // Local Full-Access Personal Assistant (independent of WeChat)
  ipcMain.handle("studio:listAssistantSessions", async () => {
    return agentEngine.listAssistantSessions();
  });

  ipcMain.handle("studio:createAssistantSession", async (_e, title?: string) => {
    return agentEngine.createAssistantSession(title);
  });

  ipcMain.handle("studio:renameAssistantSession", async (_e, sessionId: string, title: string) => {
    return agentEngine.renameAssistantSession(sessionId, title);
  });

  ipcMain.handle("studio:deleteAssistantSession", async (_e, sessionId: string) => {
    return agentEngine.deleteAssistantSession(sessionId);
  });

  ipcMain.handle(
    "studio:forkAssistantSession",
    async (_e, fromSessionId: string, upToMessageId: string, title?: string) => {
      return agentEngine.forkAssistantSession(fromSessionId, upToMessageId, title);
    }
  );

  ipcMain.handle("studio:rewindAssistantMessage", async (_e, sessionId: string, messageId: string) => {
    return agentEngine.rewindAssistantMessage(sessionId, messageId);
  });

  ipcMain.handle("studio:listAssistantMessages", async (_e, sessionId?: string) => {
    return agentEngine.listAssistantMessages(sessionId);
  });

  ipcMain.handle("studio:sendAssistantMessage", async (_e, req: SendAssistantMessageRequest) => {
    return agentEngine.sendAssistantMessage(req);
  });

  ipcMain.handle("studio:clearAssistantHistory", async (_e, sessionId?: string) => {
    await agentEngine.clearAssistantHistory(sessionId);
    return { ok: true };
  });

  ipcMain.handle("studio:abortAssistantTurn", async (_e, sessionId?: string) => {
    const aborted = agentEngine.abortAssistantTurn(sessionId);
    return { ok: true, aborted };
  });

  ipcMain.handle("studio:pickAssistantAttachments", async () => {
    const picked = await dialog.showOpenDialog(mainWindow || undefined!, {
      title: "选择要发给个人助手的图片或文件",
      properties: ["openFile", "multiSelections"],
    });
    if (picked.canceled || !picked.filePaths.length) {
      return { ok: false, canceled: true };
    }
    const attachments: AssistantAttachment[] = [];
    for (const p of picked.filePaths.slice(0, 6)) {
      const ext = path.extname(p).toLowerCase();
      const isImg = [".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp"].includes(ext);
      let dataUrl: string | undefined;
      if (isImg) {
        try {
          const st = fs.statSync(p);
          if (st.size > 0 && st.size <= 8 * 1024 * 1024) {
            const mime =
              ext === ".png"
                ? "image/png"
                : ext === ".webp"
                  ? "image/webp"
                  : ext === ".gif"
                    ? "image/gif"
                    : "image/jpeg";
            dataUrl = `data:${mime};base64,${fs.readFileSync(p).toString("base64")}`;
          }
        } catch {
          // ignore
        }
      }
      attachments.push({
        kind: isImg ? "image" : "file",
        path: p,
        name: path.basename(p),
        ...(dataUrl ? { dataUrl } : {}),
      });
    }
    return { ok: true, attachments };
  });

  ipcMain.handle(
    "studio:saveAssistantClipboardImage",
    async (_e, dataUrl: string, filename?: string) => {
      try {
        const match = String(dataUrl || "").match(/^data:(image\/[\w.+-]+);base64,(.+)$/i);
        if (!match) return { ok: false, error: "无效的剪贴板图片格式" };
        const mime = match[1].toLowerCase();
        const ext = mime.includes("png") ? ".png" : mime.includes("webp") ? ".webp" : ".jpg";
        const dir = path.join(store.workspaceDir, "inbox", "assistant");
        await fsp.mkdir(dir, { recursive: true, mode: 0o700 });
        const safeName =
          (filename || `clipboard-${Date.now()}${ext}`).replace(/[^\w.\-\u4e00-\u9fa5]/g, "_");
        const dest = path.join(dir, `${Date.now()}-${safeName.endsWith(ext) ? safeName : safeName + ext}`);
        const buf = Buffer.from(match[2], "base64");
        await fsp.writeFile(dest, buf);
        return {
          ok: true,
          attachment: {
            kind: "image" as const,
            path: dest,
            name: path.basename(dest),
            dataUrl,
          },
        };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    }
  );

  ipcMain.handle("studio:openLocalFile", async (_e, filePath: string, reveal?: boolean) => {
    const clean = String(filePath || "").trim();
    if (!clean || !fs.existsSync(clean)) {
      return { ok: false, error: "文件不存在或已被移除" };
    }
    try {
      if (reveal) {
        shell.showItemInFolder(clean);
      } else {
        const err = await shell.openPath(clean);
        if (err) return { ok: false, error: err };
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle(
    "studio:copyImage",
    async (_e, input?: { filePath?: string | null; dataUrl?: string | null }) => {
      try {
        return await writeImageToClipboard({
          filePath: input?.filePath,
          dataUrl: input?.dataUrl,
        });
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    }
  );

  ipcMain.handle("studio:copyLocalFile", async (_e, filePath: string) => {
    return await copyFilePathToMacClipboard(filePath);
  });

  ipcMain.handle(
    "studio:saveLocalFileAs",
    async (
      _e,
      input?: { filePath?: string | null; dataUrl?: string | null; defaultName?: string | null }
    ) => {
      try {
        const cleanPath = String(input?.filePath || "").trim();
        const hasDiskFile = Boolean(cleanPath && fs.existsSync(cleanPath));
        const decoded = !hasDiskFile && input?.dataUrl ? decodeDataUrl(input.dataUrl) : null;
        if (!hasDiskFile && !decoded) {
          return { ok: false, error: "文件不存在且无可保存的数据" };
        }
        const fallbackName = hasDiskFile
          ? path.basename(cleanPath)
          : `studio-image${decoded?.ext || ".png"}`;
        const defaultName = sanitizeAttachmentFilename(
          input?.defaultName?.trim() || fallbackName,
          decoded?.mime,
          decoded ? "image" : undefined,
          hasDiskFile ? readMagicSample(cleanPath) : decoded?.buffer
        );
        const picked = await dialog.showSaveDialog(mainWindow ?? undefined!, {
          title: "另存为",
          defaultPath: defaultName,
        });
        if (picked.canceled || !picked.filePath) {
          return { ok: false, canceled: true };
        }
        if (hasDiskFile) {
          fs.copyFileSync(cleanPath, picked.filePath);
        } else if (decoded) {
          fs.writeFileSync(picked.filePath, decoded.buffer);
        }
        return { ok: true, filePath: picked.filePath };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    }
  );

  // macOS-style Memos & Reminders
  ipcMain.handle("studio:listMemos", async () => {
    return agentEngine.listMemos();
  });

  ipcMain.handle("studio:upsertMemo", async (_e, input: UpsertMemoInput) => {
    return agentEngine.upsertMemo(input);
  });

  ipcMain.handle("studio:toggleMemoDone", async (_e, id: string, done?: boolean) => {
    return agentEngine.toggleMemoDone(id, done);
  });

  ipcMain.handle("studio:snoozeMemo", async (_e, id: string, minutes: number) => {
    return agentEngine.snoozeMemo(id, minutes);
  });

  ipcMain.handle("studio:deleteMemo", async (_e, id: string) => {
    return { ok: agentEngine.deleteMemo(id) };
  });

  ipcMain.handle("studio:reorderMemos", async (_e, orderedIds: string[]) => {
    return agentEngine.reorderMemos(orderedIds);
  });

  ipcMain.handle(
    "studio:dispatchMemoAsTask",
    async (_e, memoId: string, opts?: { repoPath?: string; useWorktree?: boolean }) => {
      return agentEngine.dispatchMemoAsTask(memoId, opts);
    }
  );

  ipcMain.handle("studio:answerNeedsYou", async (_e, memoId: string, answer: string) => {
    return agentEngine.answerNeedsYou(memoId, answer);
  });

  ipcMain.handle("studio:followUpSubagent", async (_e, subId: string, prompt: string) => {
    return agentEngine.followUpSubagent(subId, prompt);
  });

  ipcMain.handle("studio:getHarnessUsage", async (_e, forceRefresh?: boolean) => {
    return agentEngine.getHarnessUsage(Boolean(forceRefresh));
  });

  ipcMain.handle("studio:runLookAround", async () => {
    return agentEngine.runLookAround();
  });

  ipcMain.handle("studio:dismissLookAroundSuggestion", async (_e, id: string) => {
    return agentEngine.dismissLookAroundSuggestion(id);
  });

  const pruneOrphanedCustomAssets = (): void => {
    try {
      if (!fs.existsSync(store.customAssetsDir)) return;
      const cfg = store.getAgentConfig();
      const referenced = new Set<string>();
      if (cfg.customAppearance?.wallpaperFile) referenced.add(cfg.customAppearance.wallpaperFile);
      for (const pet of cfg.desktopPet?.customPets || []) {
        if (pet.idleImageFile) referenced.add(pet.idleImageFile);
        if (pet.happyImageFile) referenced.add(pet.happyImageFile);
        if (pet.sleepImageFile) referenced.add(pet.sleepImageFile);
      }
      const now = Date.now();
      for (const entry of fs.readdirSync(store.customAssetsDir)) {
        if (referenced.has(entry)) continue;
        const full = resolveSafeCustomAssetPath(entry);
        if (!full) continue;
        try {
          const st = fs.lstatSync(full);
          if (st.isFile() && !st.isSymbolicLink() && now - st.mtimeMs > 30 * 60_000) {
            fs.unlinkSync(full);
          }
        } catch {
          // non-fatal
        }
      }
    } catch {
      // non-fatal
    }
  };
  pruneOrphanedCustomAssets();

  const cleanupUnreferencedCustomAsset = (filename: string | null | undefined): void => {
    if (!filename) return;
    const cfg = store.getAgentConfig();
    if (cfg.customAppearance?.wallpaperFile === filename) return;
    for (const pet of cfg.desktopPet?.customPets || []) {
      if (
        pet.idleImageFile === filename ||
        pet.happyImageFile === filename ||
        pet.sleepImageFile === filename
      ) {
        return;
      }
    }
    const full = resolveSafeCustomAssetPath(filename);
    if (full && fs.existsSync(full)) {
      try {
        fs.unlinkSync(full);
      } catch {
        // non-fatal cleanup
      }
    }
  };

  ipcMain.handle("studio:getCustomAssetDataUrl", async (_e, filename: string) => {
    const dataUrl = readCustomAssetDataUrl(filename);
    if (!dataUrl) {
      return { ok: false, error: "资源文件不存在或格式不受支持" };
    }
    return { ok: true, dataUrl };
  });

  ipcMain.handle("studio:pickWallpaperImage", async (_e, providedPath?: string) => {
    try {
      let srcPath = typeof providedPath === "string" ? providedPath.trim() : "";
      if (!srcPath) {
        const picked = await dialog.showOpenDialog(mainWindow ?? undefined!, {
          title: "选择自定义皮肤背景壁纸",
          properties: ["openFile"],
          filters: [{ name: "壁纸图片", extensions: ["png", "jpg", "jpeg", "webp", "gif"] }],
        });
        if (picked.canceled || !picked.filePaths[0]) {
          return { ok: false, canceled: true };
        }
        srcPath = picked.filePaths[0];
      }
      if (!fs.existsSync(srcPath) || !fs.statSync(srcPath).isFile()) {
        return { ok: false, error: "所选文件不存在" };
      }
      const st = fs.statSync(srcPath);
      if (st.size > 15 * 1024 * 1024) {
        return { ok: false, error: "壁纸图片请小于 15 MB" };
      }
      const ext = path.extname(srcPath).toLowerCase() || ".png";
      if (!mimeForImageExt(ext) || ext === ".svg") {
        return { ok: false, error: "仅支持 PNG、JPG、WebP 或 GIF 壁纸" };
      }
      await fsp.mkdir(store.customAssetsDir, { recursive: true, mode: 0o700 });
      const prevFile = store.getAgentConfig().customAppearance?.wallpaperFile;
      const destFile = `wallpaper-${Date.now()}-${randomUUID().slice(0, 6)}${ext}`;
      const destPath = path.join(store.customAssetsDir, destFile);
      await fsp.copyFile(srcPath, destPath);
      const curApp = store.getAgentConfig().customAppearance || {};
      const updated = store.updateAgentConfig({
        customAppearance: {
          ...curApp,
          wallpaperFile: destFile,
        },
      });
      if (prevFile && prevFile !== destFile) {
        cleanupUnreferencedCustomAsset(prevFile);
      }
      emitState({ agentConfig: updated });
      const dataUrl = readCustomAssetDataUrl(destFile);
      return { ok: true, file: destFile, dataUrl: dataUrl || undefined };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle("studio:clearWallpaperImage", async () => {
    const cur = store.getAgentConfig();
    const prevFile = cur.customAppearance?.wallpaperFile;
    const updated = store.updateAgentConfig({
      customAppearance: {
        ...(cur.customAppearance || {}),
        wallpaperFile: null,
      },
    });
    if (prevFile) {
      cleanupUnreferencedCustomAsset(prevFile);
    }
    emitState({ agentConfig: updated });
    return { ok: true, agentConfig: updated };
  });

  ipcMain.handle("studio:pickCustomPetImage", async (_e, providedPath?: string) => {
    try {
      let srcPath = typeof providedPath === "string" ? providedPath.trim() : "";
      if (!srcPath) {
        const picked = await dialog.showOpenDialog(mainWindow ?? undefined!, {
          title: "选择自定义桌面灵宠形象（推荐使用透明底 PNG / GIF / WebP / SVG）",
          properties: ["openFile"],
          filters: [{ name: "灵宠图片", extensions: ["png", "webp", "gif", "svg", "jpg", "jpeg"] }],
        });
        if (picked.canceled || !picked.filePaths[0]) {
          return { ok: false, canceled: true };
        }
        srcPath = picked.filePaths[0];
      }
      if (!fs.existsSync(srcPath) || !fs.statSync(srcPath).isFile()) {
        return { ok: false, error: "所选文件不存在" };
      }
      const st = fs.statSync(srcPath);
      if (st.size > 6 * 1024 * 1024) {
        return { ok: false, error: "灵宠图片请小于 6 MB" };
      }
      const ext = path.extname(srcPath).toLowerCase() || ".png";
      if (!mimeForImageExt(ext)) {
        return { ok: false, error: "仅支持 PNG、WebP、GIF、SVG 或 JPG 图片" };
      }
      await fsp.mkdir(store.customAssetsDir, { recursive: true, mode: 0o700 });
      const destFile = `pet-${Date.now()}-${randomUUID().slice(0, 6)}${ext}`;
      const destPath = path.join(store.customAssetsDir, destFile);
      await fsp.copyFile(srcPath, destPath);
      const dataUrl = readCustomAssetDataUrl(destFile);
      return { ok: true, file: destFile, dataUrl: dataUrl || undefined };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  const runDetachedChild = (
    cmd: string,
    args: string[],
    timeoutMs: number,
    timeoutLabel = "AI 生图超时，请检查生图 API 配置后重试"
  ): Promise<void> =>
    new Promise((resolve, reject) => {
      const child = spawn(cmd, args, {
        detached: true,
        stdio: ["ignore", "pipe", "pipe"],
      });
      let stderr = "";
      child.stderr?.on("data", (chunk: Buffer) => {
        if (stderr.length < 4096) stderr += chunk.toString("utf8");
      });
      let settled = false;
      const finish = (err?: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (err) reject(err);
        else resolve();
      };
      const timer = setTimeout(() => {
        try {
          if (child.pid) process.kill(-child.pid, "SIGKILL");
        } catch {
          try {
            child.kill("SIGKILL");
          } catch {
            // ignore
          }
        }
        finish(new Error(timeoutLabel));
      }, timeoutMs);
      child.on("error", (err) => finish(err));
      child.on("close", (code) => {
        if (code === 0) finish();
        else finish(new Error((stderr || `生图进程退出码 ${code ?? "unknown"}`).trim().slice(0, 260)));
      });
    });

  ipcMain.handle(
    "studio:testImageGen",
    async (_e, override?: Partial<AgentConfig["imageGen"]>) => {
      const started = Date.now();
      const cfg = store.getAgentConfig();
      const effectiveCfg: AgentConfig["imageGen"] = {
        ...cfg.imageGen,
        ...(override || {}),
      };
      const model = effectiveCfg.model?.trim() || "gpt-image-2.6-sunburst";
      let activeCodexProvider: ProviderProfile | undefined;
      try {
        activeCodexProvider = providerManager.getActiveProvider("codex", cfg.activeProviderIds);
      } catch {
        activeCodexProvider = undefined;
      }

      const testDir = path.join(os.tmpdir(), `was-img-test-${Date.now()}-${randomUUID().slice(0, 6)}`);
      const outPath = path.join(testDir, "preview.png");
      try {
        await fsp.mkdir(testDir, { recursive: true, mode: 0o700 });
        const scriptPath = await imageGenService.ensureToolScript(
          testDir,
          effectiveCfg,
          activeCodexProvider
        );
        emitActivity("info", "image", `正在测试生图模型：${model}`);
        await runDetachedChild(
          scriptPath,
          [
            "generate",
            "--prompt",
            "A minimal glossy 3D pastel cube icon centered on pure white background, clean studio lighting, no text",
            "--size",
            "1024x1024",
            "--quality",
            "low",
            "--out",
            outPath,
            "--force",
          ],
          90_000,
          "生图连通测试超时（>90s），请检查网络代理或生图 API 配置"
        );

        if (!fs.existsSync(outPath) || fs.statSync(outPath).size === 0) {
          return {
            ok: false,
            latencyMs: Date.now() - started,
            model,
            error: "生图执行完成但未生成图片文件",
          };
        }

        const latencyMs = Date.now() - started;
        let previewDataUrl: string | undefined;
        try {
          const img = nativeImage.createFromPath(outPath);
          if (!img.isEmpty()) {
            const thumb = img.resize({ width: 160, quality: "good" });
            previewDataUrl = `data:image/png;base64,${thumb.toPNG().toString("base64")}`;
          }
        } catch {
          // preview thumbnail is optional
        }

        emitActivity("success", "image", `生图测试通过 (${latencyMs}ms)`, model);
        return { ok: true, latencyMs, model, ...(previewDataUrl ? { previewDataUrl } : {}) };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        emitActivity("error", "image", `生图测试失败：${model}`, msg);
        return { ok: false, latencyMs: Date.now() - started, model, error: msg };
      } finally {
        try {
          fs.rmSync(testDir, { recursive: true, force: true });
        } catch {
          // ignore cleanup failure
        }
      }
    }
  );

  ipcMain.handle("studio:generateCustomPetImage", async (_e, rawPrompt: string) => {
    const prompt = String(rawPrompt || "").trim();
    if (!prompt) {
      return { ok: false, error: "请先描述你想生成的灵宠形象" };
    }
    try {
      const cfg = store.getAgentConfig();
      if (cfg.imageGen?.enabled === false) {
        return { ok: false, error: "生图能力当前已关闭，请先在「设置 → 生图与视觉」开启" };
      }
      let activeCodexProvider: ProviderProfile | undefined;
      try {
        activeCodexProvider = providerManager.getActiveProvider("codex", cfg.activeProviderIds);
      } catch {
        activeCodexProvider = undefined;
      }
      const toolsDir = path.join(store.workspaceDir, "tools");
      const scriptPath = await imageGenService.ensureToolScript(
        toolsDir,
        cfg.imageGen,
        activeCodexProvider
      );
      await fsp.mkdir(store.customAssetsDir, { recursive: true, mode: 0o700 });
      const destFile = `pet-ai-${Date.now()}-${randomUUID().slice(0, 6)}.png`;
      const destPath = path.join(store.customAssetsDir, destFile);
      const removeDestQuietly = () => {
        try {
          if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
        } catch {
          // ignore cleanup failure
        }
      };

      const fullPrompt = [
        `Cute chibi desktop pet mascot sticker illustration of: ${prompt}.`,
        "Centered full-body character with clean bold silhouette, expressive cute eyes, glossy soft shading, studio mascot icon style.",
        "Pure solid white background (#FFFFFF) with generous margin around the character, NO text, NO watermark, NO frame, NO drop shadow on edges.",
      ].join(" ");

      try {
        await runDetachedChild(
          scriptPath,
          [
            "generate",
            "--prompt",
            fullPrompt,
            "--size",
            "1024x1024",
            "--quality",
            cfg.imageGen?.defaultQuality || "medium",
            "--out",
            destPath,
            "--force",
          ],
          120_000
        );
      } catch (genErr) {
        removeDestQuietly();
        throw genErr;
      }

      if (!fs.existsSync(destPath) || fs.statSync(destPath).size === 0) {
        removeDestQuietly();
        return { ok: false, error: "生图完成但未输出图片文件" };
      }

      // Best-effort border flood-fill matting to convert solid white background into transparent PNG
      const mattingPy = `
import sys
from collections import deque
try:
    from PIL import Image
except Exception:
    sys.exit(0)
p = sys.argv[1]
im = Image.open(p).convert("RGBA")
im.thumbnail((512, 512), Image.LANCZOS)
w, h = im.size
px = im.load()
corners = [px[0, 0], px[w - 1, 0], px[0, h - 1], px[w - 1, h - 1]]
bg = tuple(int(sum(c[i] for c in corners) / 4) for i in range(3))
def close_to_bg(c):
    return abs(c[0] - bg[0]) + abs(c[1] - bg[1]) + abs(c[2] - bg[2]) <= 62
visited = bytearray(w * h)
q = deque()
for x in range(w):
    q.append((x, 0))
    q.append((x, h - 1))
for y in range(h):
    q.append((0, y))
    q.append((w - 1, y))
while q:
    x, y = q.popleft()
    idx = y * w + x
    if visited[idx]:
        continue
    visited[idx] = 1
    c = px[x, y]
    if close_to_bg(c):
        px[x, y] = (c[0], c[1], c[2], 0)
        if x > 0: q.append((x - 1, y))
        if x + 1 < w: q.append((x + 1, y))
        if y > 0: q.append((x, y - 1))
        if y + 1 < h: q.append((x, y + 1))
bbox = im.getbbox()
if bbox:
    im = im.crop(bbox)
im.save(p, "PNG", optimize=True)
`;
      const venvPythonCandidate = path.join(
        os.homedir(),
        ".codex",
        "skills",
        "mlsys-imagegen",
        ".venv",
        "bin",
        "python"
      );
      const mattingPython = fs.existsSync(venvPythonCandidate) ? venvPythonCandidate : "python3";
      await runDetachedChild(mattingPython, ["-c", mattingPy, destPath], 15_000).catch(() => {});

      const dataUrl = readCustomAssetDataUrl(destFile);
      if (!dataUrl) {
        removeDestQuietly();
        return { ok: false, error: "读取生成的灵宠图片失败" };
      }
      return { ok: true, file: destFile, dataUrl };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle(
    "studio:saveCustomDesktopPet",
    async (
      _e,
      input: {
        id?: string;
        name: string;
        description?: string;
        idleImageFile: string;
        happyImageFile?: string | null;
        sleepImageFile?: string | null;
        patLines?: string[];
        selectAfterSave?: boolean;
      }
    ) => {
      try {
        const cleanName = String(input?.name || "").trim().slice(0, 28);
        const idleFile = path.basename(String(input?.idleImageFile || "").trim());
        if (!cleanName) return { ok: false, error: "请给灵宠起个名字" };
        if (!idleFile || !readCustomAssetDataUrl(idleFile)) {
          return { ok: false, error: "请先上传或生成灵宠主形象图片" };
        }
        const curCfg = store.getAgentConfig();
        const basePet = curCfg.desktopPet ?? {
          enabled: true,
          character: "cyber-cat" as const,
          size: "md" as const,
          opacity: 1,
          locked: false,
          notifyIncoming: true,
          notifyReminders: true,
          showTaskStatus: true,
          customPets: [],
        };
        const existingList = [...(basePet.customPets || [])];
        const petId =
          input?.id && existingList.some((p) => p.id === input.id)
            ? input.id
            : `custom-${randomUUID().slice(0, 8)}`;
        const prevItem = existingList.find((p) => p.id === petId);
        if (!prevItem && existingList.length >= 16) {
          return { ok: false, error: "最多支持保存 16 个自定义灵宠，请先删除不常用的灵宠后再新增" };
        }
        const cleanHappy = input.happyImageFile ? path.basename(input.happyImageFile.trim()) : null;
        const cleanSleep = input.sleepImageFile ? path.basename(input.sleepImageFile.trim()) : null;
        const cleanPatLines = Array.isArray(input.patLines)
          ? input.patLines
              .map((s) => String(s || "").trim().slice(0, 80))
              .filter(Boolean)
              .slice(0, 8)
          : undefined;
        const nextItem: CustomDesktopPetItem = {
          id: petId,
          name: cleanName,
          ...(input.description?.trim() ? { description: input.description.trim().slice(0, 80) } : {}),
          idleImageFile: idleFile,
          ...(cleanHappy && readCustomAssetDataUrl(cleanHappy) ? { happyImageFile: cleanHappy } : {}),
          ...(cleanSleep && readCustomAssetDataUrl(cleanSleep) ? { sleepImageFile: cleanSleep } : {}),
          ...(cleanPatLines && cleanPatLines.length > 0 ? { patLines: cleanPatLines } : {}),
          createdAt: prevItem?.createdAt || Date.now(),
        };
        const nextList = prevItem
          ? existingList.map((p) => (p.id === petId ? nextItem : p))
          : [nextItem, ...existingList].slice(0, 16);
        const updated = store.updateAgentConfig({
          desktopPet: {
            ...basePet,
            customPets: nextList,
            ...(input.selectAfterSave !== false ? { character: petId, enabled: true } : {}),
          },
        });
        if (prevItem) {
          for (const oldFile of [prevItem.idleImageFile, prevItem.happyImageFile, prevItem.sleepImageFile]) {
            if (
              oldFile &&
              oldFile !== nextItem.idleImageFile &&
              oldFile !== nextItem.happyImageFile &&
              oldFile !== nextItem.sleepImageFile
            ) {
              cleanupUnreferencedCustomAsset(oldFile);
            }
          }
        }
        emitState({ agentConfig: updated });
        emitActivity("success", "system", `已保存自定义桌面灵宠：${nextItem.name}`);
        return { ok: true, pet: nextItem, agentConfig: updated };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    }
  );

  ipcMain.handle("studio:deleteCustomDesktopPet", async (_e, petId: string) => {
    try {
      const cleanId = String(petId || "").trim();
      const curCfg = store.getAgentConfig();
      const basePet = curCfg.desktopPet;
      if (!basePet) return { ok: false, error: "灵宠配置不存在" };
      const target = (basePet.customPets || []).find((p) => p.id === cleanId);
      if (!target) return { ok: false, error: "未找到该自定义灵宠" };
      const nextList = (basePet.customPets || []).filter((p) => p.id !== cleanId);
      const nextChar = basePet.character === cleanId ? "cyber-cat" : basePet.character;
      const updated = store.updateAgentConfig({
        desktopPet: {
          ...basePet,
          character: nextChar,
          customPets: nextList,
        },
      });
      cleanupUnreferencedCustomAsset(target.idleImageFile);
      cleanupUnreferencedCustomAsset(target.happyImageFile);
      cleanupUnreferencedCustomAsset(target.sleepImageFile);
      emitState({ agentConfig: updated });
      emitActivity("info", "system", `已删除自定义桌面灵宠：${target.name}`);
      return { ok: true, agentConfig: updated };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle("studio:checkStickerDns", async (): Promise<StickerDnsDiagnosticResult> => {
    const domains = ["emoji.qpic.cn", "vweixinf.tc.qq.com", "sgshort.wechat.com"];
    const isFakeIpAddr = (addr: string): boolean => {
      const s = addr.trim().toLowerCase();
      if (/^198\.1[89]\./.test(s)) return true;
      if (s.startsWith("2001:2::") || s.startsWith("fc00:") || s.startsWith("fd")) return true;
      return false;
    };
    const checkedDomains: StickerDnsDiagnosticResult["checkedDomains"] = [];
    for (const domain of domains) {
      try {
        const records = await dns.lookup(domain, { all: true });
        const addresses = records.map((r) => r.address);
        checkedDomains.push({
          domain,
          addresses,
          isFakeIp: addresses.some(isFakeIpAddr),
        });
      } catch {
        checkedDomains.push({ domain, addresses: [], isFakeIp: false });
      }
    }
    const blockedByFakeIp = checkedDomains.some(
      (d) => (d.domain.endsWith("qpic.cn") || d.domain.endsWith("qq.com")) && d.isFakeIp
    );
    const recommendedFilterYaml = [
      "dns:",
      "  fake-ip-filter:",
      "    - '+.qpic.cn'",
      "    - '+.qq.com'",
      "    - '+.qlogo.cn'",
      "    - '+.gtimg.cn'",
      "    - '+.wechat.com'",
      "    - '+.weixincdn.com'",
    ].join("\n");
    return {
      ok: true,
      blockedByFakeIp,
      checkedDomains,
      recommendedFilterYaml,
    };
  });

  ipcMain.handle("studio:openDataDir", async () => {
    await shell.openPath(store.baseDir);
    return { ok: true, path: store.baseDir };
  });

  ipcMain.on(
    "studio:reportActiveView",
    (_e, state: { tab?: string; threadId?: string | null }) => {
      activeViewState = {
        tab: typeof state?.tab === "string" && state.tab ? state.tab : "chat",
        threadId: typeof state?.threadId === "string" && state.threadId ? state.threadId : null,
      };
      const bannerThread = notificationBanner?.getCurrentThreadId();
      if (
        bannerThread &&
        activeViewState.tab === "chat" &&
        activeViewState.threadId === bannerThread &&
        mainWindow &&
        !mainWindow.isDestroyed() &&
        mainWindow.isFocused()
      ) {
        notificationBanner?.hideGraceful();
      }
      rendererReadyForNav = true;
      flushPendingRendererPushes();
    }
  );

  ipcMain.on("studio:setDockBadge", (_e, count: number) => {
    if (process.platform !== "darwin") return;
    try {
      const n = Number(count);
      const label = Number.isFinite(n) && n > 0 ? (n > 99 ? "99+" : String(Math.floor(n))) : "";
      app.dock?.setBadge(label);
    } catch {
      // Non-fatal
    }
  });

  ipcMain.handle("studio:openLogsDir", async () => {
    const dir = getLogsDir();
    await shell.openPath(dir);
    return { ok: true, path: dir };
  });

  ipcMain.handle("studio:clearRecentLogs", async () => {
    recentLogs.splice(0, recentLogs.length);
    return { ok: true };
  });

  ipcMain.handle("studio:exportDiagnostics", async () => {
    try {
      const picked = await dialog.showSaveDialog(mainWindow ?? undefined!, {
        title: "导出脱敏诊断报告",
        defaultPath: `wechat-agent-studio-diagnostics-${new Date().toISOString().slice(0, 10)}.json`,
        filters: [{ name: "JSON 文件", extensions: ["json"] }],
      });
      if (picked.canceled || !picked.filePath) {
        return { ok: false, canceled: true };
      }
      const cfg = store.getAgentConfig();
      const sanitizedProviders = providerManager.listProviders().map((p) => ({
        ...p,
        apiKey: p.apiKey ? `[REDACTED len=${p.apiKey.length}]` : "",
      }));
      const bundle = {
        exportedAt: new Date().toISOString(),
        appVersion: app.getVersion(),
        platform: process.platform,
        arch: process.arch,
        hubConfig: {
          ...store.getHubConfig(),
          externalToken: store.getHubConfig().externalToken ? "[REDACTED]" : undefined,
        },
        hubStatus: hubManager.getStatus(),
        accounts: cachedAccounts,
        harnesses: cachedHarnesses,
        providers: sanitizedProviders,
        agentConfig: {
          ...cfg,
          imageGen: {
            ...cfg.imageGen,
            apiKey: cfg.imageGen.apiKey ? "[REDACTED]" : "",
          },
        },
        agentState: agentEngine.getRuntimeState(),
        recentLogs: recentLogs.map((l) => ({
          ...l,
          title: redactSensitive(l.title),
          ...(l.detail ? { detail: redactSensitive(l.detail) } : {}),
        })),
      };
      fs.writeFileSync(picked.filePath, `${JSON.stringify(bundle, null, 2)}\n`, {
        encoding: "utf8",
        mode: 0o600,
      });
      emitActivity("success", "system", "已导出脱敏诊断报告", path.basename(picked.filePath));
      return { ok: true, filePath: picked.filePath };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });
}

let stopStoreWatcher: (() => void) | null = null;
let petRuntimeSyncTimer: NodeJS.Timeout | null = null;
let cliSessionsSyncTimer: NodeJS.Timeout | null = null;

async function bootstrapServices(): Promise<void> {
  store = new AppStore();
  hydrateRecentLogsFromDisk();

  hubManager = new HubManager({
    store,
    onStatusChange: (status) => {
      emitState({ hubStatus: status });
      if (status.healthy && agentEngine && !agentEngine.isDaemonActive()) {
        void refreshAccountsInternal().catch(() => {});
        void agentEngine.start().catch(() => {});
      }
    },
    onLog: (level, message, detail) => {
      emitActivity(level, "hub", message, detail);
    },
  });

  providerManager = new ProviderManager({
    isolatedRoot: path.join(store.baseDir, "isolated"),
    loadProviders: () => store.listProviders(),
    saveProviders: (list) => {
      store.saveProviders(list);
      agentEngine?.usageTracker.invalidateCache();
    },
  });

  imageGenService = new ImageGenService();

  agentEngine = new AgentEngine({
    ownerCapture: process.platform === "darwin" ? captureOwnerTarget : undefined,
    hubManager,
    providerManager,
    imageGenService,
    storeDir: store.baseDir,
    workspaceDir: store.workspaceDir,
    getConfig: () => store.getAgentConfig(),
    onActivity: (evt) => recordActivity(evt),
    onStateChanged: (patch) => emitState(patch),
    onMessageCommitted: (payload) => pushToRenderer("studio:messageCommitted", payload),
    onIncomingWhitelisted: (info) => maybeNotifyIncoming(info),
    onTaskTriggered: ({ task, summary }) => {
      if (!isPersonalPetBoardTask(task)) return;
      const cfg = store.getAgentConfig();
      if (cfg.notificationSound !== false) {
        playNotificationSound({ force: true });
      }
      void desktopPet?.notifyReminder({
        title: task.title,
        content: summary || task.content,
        threadId: task.targetThreadId,
        targetLabel: task.targetLabel,
        mode: task.mode,
        completed: true,
      });
    },
    onPetTimerCommand: async ({ minutes, label }) => {
      if (!desktopPet) return;
      const res = await desktopPet.setFocusTimer(minutes, label);
      if (res.ok) {
        emitActivity(
          "info",
          "schedule",
          res.active
            ? `已通过指令开启桌宠倒计时：${res.label}`
            : "已通过指令取消桌宠倒计时"
        );
      }
    },
    onMemoDue: (memo) => {
      const cfg = store.getAgentConfig();
      if (cfg.notificationSound !== false) {
        playNotificationSound({ force: true });
      }
      syncPetMemoBadges();
      petBoard?.pushSync();
      void desktopPet?.notifyMemoDue(memo);
      if (cfg.desktopPet?.enabled === false && cfg.desktopNotifications !== false) {
        void getNotificationBanner().show({
          threadId: "",
          peerLabel: `📝 便签提醒：${memo.title}`,
          preview: memo.content || "到点啦，记得处理这条便签～",
          isGroup: false,
          whitelisted: true,
          ts: Date.now(),
        });
      }
    },
    onNeedsYou: ({ title, question }) => {
      const cfg = store.getAgentConfig();
      if (cfg.notificationSound !== false) {
        playNotificationSound({ force: true });
      }
      void desktopPet?.notifyReminder({
        title: `等你拍板：${title}`,
        content: question || "后台任务暂停等待你的决定",
        threadId: ASSISTANT_THREAD_ID,
        mode: "subagent",
      });
    },
    onAssistantBackgroundReply: (msg) => {
      const cfg = store.getAgentConfig();
      if (cfg.notificationSound !== false) {
        playNotificationSound({ force: true });
      }
      void desktopPet?.notifyReminder({
        title: "个人助手后台任务完成",
        content: msg.text.slice(0, 140),
        threadId: ASSISTANT_THREAD_ID,
        mode: "subagent",
        completed: true,
      });
    },
    getPetFocusTimer: () => desktopPet?.getFocusTimerSnapshot() ?? { active: false },
    getCliMonitorSessions: () => cliMonitor?.getSessions() ?? [],
  });

  const initialCfg = store.getAgentConfig();
  desktopPet = new DesktopPetManager({
    initialConfig: initialCfg.desktopPet ?? {
      enabled: true,
      character: "cyber-cat",
      size: "md",
      opacity: 1,
      locked: false,
      notifyIncoming: true,
      notifyReminders: true,
      showTaskStatus: true,
    },
    initialSkin: initialCfg.uiSkin ?? "obsidian",
    loadPosition: () => {
      const saved = store.loadStateJson<Partial<DesktopPetPosition> | null>("desktop-pet.json", null);
      if (
        saved &&
        typeof saved.x === "number" &&
        Number.isFinite(saved.x) &&
        typeof saved.y === "number" &&
        Number.isFinite(saved.y)
      ) {
        return { x: saved.x, y: saved.y };
      }
      return null;
    },
    savePosition: (pos) => {
      store.saveStateJson("desktop-pet.json", pos);
    },
    loadFocusTimer: () => {
      const saved = store.loadStateJson<Partial<DesktopPetFocusTimer> | null>(
        "desktop-pet-timer.json",
        null
      );
      if (
        saved &&
        typeof saved.endAt === "number" &&
        Number.isFinite(saved.endAt) &&
        typeof saved.label === "string"
      ) {
        return {
          label: saved.label,
          endAt: saved.endAt,
          durationMinutes: Number(saved.durationMinutes) || 25,
          paused: Boolean(saved.paused),
          remainingMs:
            typeof saved.remainingMs === "number" && Number.isFinite(saved.remainingMs)
              ? saved.remainingMs
              : undefined,
          totalSeconds:
            typeof saved.totalSeconds === "number" && Number.isFinite(saved.totalSeconds)
              ? saved.totalSeconds
              : undefined,
        };
      }
      return null;
    },
    saveFocusTimer: (timer) => {
      store.saveStateJson("desktop-pet-timer.json", timer);
    },
    resolveAssetDataUrl: (filename) => readCustomAssetDataUrl(filename),
    onFocusTimerCompleted: ({ label }) => {
      const cfg = store.getAgentConfig();
      if (cfg.notificationSound !== false) {
        playNotificationSound({ force: true });
      }
      if (cfg.desktopPet?.enabled === false && cfg.desktopNotifications !== false) {
        void getNotificationBanner().show({
          threadId: "",
          peerLabel: `⏱ ${label} 到点啦`,
          preview: "专注时间圆满结束！起来喝口水、活动一下肩膀和眼睛吧～",
          isGroup: false,
          whitelisted: true,
          ts: Date.now(),
        });
      }
      emitActivity("success", "schedule", `桌面灵宠专注倒计时结束：${label}`);
    },
    onFocusTimerChanged: (snap) => {
      emitState({ petFocusTimer: snap });
    },
    onOpenMain: () => {
      showAndFocusWindow();
    },
    onOpenAssistant: () => {
      showAndFocusWindow();
      pushWhenReady("studio:navigateToAssistant", null);
    },
    onOpenPetPersona: () => {
      showAndFocusWindow();
      pushWhenReady("studio:openPetPersona", null);
    },
    onOpenSettings: (section) => {
      showAndFocusWindow();
      pushWhenReady("studio:openSettings", section);
    },
    getPetBoardPinned: () => Boolean(petBoard?.getState().pinned),
    onOpenBoard: (opts) => {
      void petBoard?.open(opts);
    },
    onCompleteMemo: (id) => {
      agentEngine.toggleMemoDone(id, true);
      syncPetMemoBadges();
    },
    onSnoozeMemo: (id, mins) => {
      agentEngine.snoozeMemo(id, mins);
      syncPetMemoBadges();
    },
    onOpenThread: (threadId) => {
      showAndFocusWindow();
      if (threadId === ASSISTANT_THREAD_ID) {
        pushWhenReady("studio:navigateToAssistant", null);
      } else if (threadId) {
        pushWhenReady("studio:navigateToThread", threadId);
      }
    },
    onOpenSubagents: () => {
      showAndFocusWindow();
      pushWhenReady("studio:openSubagentDrawer", null);
    },
    onFocusCliSession: (id) => {
      void cliMonitor?.focusAndAcknowledge(id);
    },
    onDismissCliSession: (id) => {
      cliMonitor?.dismissSession(id);
    },
    onDismissAllReadyCli: () => {
      cliMonitor?.dismissAllReady();
    },
    onDismissAllRunningCli: () => {
      cliMonitor?.dismissAllRunning();
    },
    onPatchConfig: (petPatch) => {
      const cur = store.getAgentConfig();
      const basePet = cur.desktopPet ?? {
        enabled: true,
        character: "cyber-cat" as const,
        size: "md" as const,
        opacity: 1,
        locked: false,
        notifyIncoming: true,
        notifyReminders: true,
        showTaskStatus: true,
      };
      const updated = store.updateAgentConfig({
        desktopPet: { ...basePet, ...petPatch },
      });
      emitState({ agentConfig: updated });
    },
  });

  petBoard = new PetBoardManager({
    initialSkin: initialCfg.uiSkin ?? "obsidian",
    loadLayout: () =>
      store.loadStateJson<PersistedPetBoardLayout | null>("pet-board.json", null),
    saveLayout: (layout) => {
      store.saveStateJson("pet-board.json", layout);
    },
    getAnchorBounds: () => desktopPet?.getBounds() ?? null,
    buildSyncPayload: () => ({
      petName: desktopPet?.getDisplayName() ?? "灵宠",
      memos: agentEngine.listMemos(),
      // The pet board is YxY's personal workspace plus the local assistant's schedule.
      scheduledTasks: agentEngine.listScheduledTasks().filter(isPersonalPetBoardTask),
      focusTimer: desktopPet?.getFocusTimerSnapshot() ?? { active: false },
    }),
    onStateChanged: (st) => {
      emitState({ petBoardState: st });
    },
    onOpenMainAssistant: () => {
      showAndFocusWindow();
      pushWhenReady("studio:navigateToAssistant", null);
    },
    onUpsertMemo: (input) => agentEngine.upsertMemo(input as unknown as UpsertMemoInput),
    onToggleMemoDone: (id, done) => agentEngine.toggleMemoDone(id, done),
    onSnoozeMemo: (id, minutes) => agentEngine.snoozeMemo(id, minutes),
    onDeleteMemo: (id) => agentEngine.deleteMemo(id),
    onReorderMemos: (orderedIds) => agentEngine.reorderMemos(orderedIds),
    onSetFocusTimer: async (minutes, label) => {
      if (!desktopPet) return { ok: false, active: false };
      return desktopPet.setFocusTimer(minutes, label);
    },
    onPauseFocusTimer: async () => {
      if (!desktopPet) return { active: false };
      return desktopPet.togglePauseFocusTimer();
    },
    onExtendFocusTimer: async (deltaMinutes) => {
      if (!desktopPet) return { active: false };
      return desktopPet.extendFocusTimer(deltaMinutes);
    },
  });

  cliMonitor = new CliMonitorManager({
    baseDir: store.baseDir,
    enabled: initialCfg.desktopPet?.monitorCliAgents !== false,
    soundEnabled: initialCfg.desktopPet?.cliMonitorSound !== false,
    soundPreset: initialCfg.desktopPet?.cliMonitorSoundPreset ?? "hero",
    onSessionsChanged: (sessions) => {
      void desktopPet?.syncCliSessions(sessions);
    },
    onSessionAlert: (session) => {
      void desktopPet?.notifyCliSessionAlert(session.state);
    },
  });
  if (
    initialCfg.desktopPet?.monitorCliAgents !== false &&
    !initialCfg.desktopPet?.cliMonitorHooksDisabled
  ) {
    try {
      cliMonitor.installHooks();
    } catch {
      // Best-effort auto-install on startup
    }
  }
  cliMonitor.start();

  desktopPet.setPetName(initialCfg.petPersona?.name);
  void desktopPet
    .syncConfig(
      initialCfg.desktopPet ?? {
        enabled: true,
        character: "cyber-cat",
        size: "md",
        opacity: 1,
        locked: false,
        notifyIncoming: true,
        notifyReminders: true,
        showTaskStatus: true,
      },
      initialCfg.uiSkin ?? "obsidian"
    )
    .then(() => {
      syncDesktopPetRuntime();
      syncPetMemoBadges();
      if (cliMonitor) {
        void desktopPet?.syncCliSessions(cliMonitor.getSessions());
      }
      void petBoard?.restoreIfPinned();
    });
  if (petRuntimeSyncTimer) clearInterval(petRuntimeSyncTimer);
  petRuntimeSyncTimer = setInterval(() => {
    syncDesktopPetRuntime();
  }, 60_000);
  petRuntimeSyncTimer.unref?.();
  if (cliSessionsSyncTimer) clearInterval(cliSessionsSyncTimer);
  cliSessionsSyncTimer = setInterval(() => {
    if (cliMonitor && desktopPet) {
      void desktopPet.syncCliSessions(cliMonitor.getSessions());
    }
  }, 2_000);
  cliSessionsSyncTimer.unref?.();

  const onDisplayReconfigured = () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      clampMainWindowToVisibleDisplay(mainWindow);
    }
    notificationBanner?.repositionIfVisible();
    desktopPet?.clampPositionOnDisplayChange();
  };
  screen.on("display-added", onDisplayReconfigured);
  screen.on("display-removed", onDisplayReconfigured);
  screen.on("display-metrics-changed", onDisplayReconfigured);

  registerIpcHandlers();
  setupTray();

  stopStoreWatcher = store.watchExternalFiles((changes) => {
    const patch: Partial<AppSnapshot> = {};
    const changedFiles: string[] = [];
    if (changes.agentConfigChanged) {
      const nextCfg = store.getAgentConfig();
      const nextAutoReply = Boolean(nextCfg.autoReplyEnabled);
      const curRunning = agentEngine.getRuntimeState().running;
      if (!nextAutoReply && curRunning) {
        agentEngine.pauseAutoReply();
      } else if (nextAutoReply && !curRunning && hubManager.getStatus().healthy) {
        void agentEngine.start().catch(() => {});
      }
      patch.agentConfig = nextCfg;
      patch.agentState = agentEngine.getRuntimeState();
      changedFiles.push("agent-config.json");
    }
    if (changes.providersChanged) {
      providerManager.reload();
      patch.providers = providerManager.listProviders();
      patch.agentState = agentEngine.getRuntimeState();
      changedFiles.push("providers.json");
    }
    if (changes.memoryChanged) {
      patch.memoryText = store.getMemory();
      changedFiles.push("memory.md");
    }
    if (changedFiles.length > 0) {
      emitState(patch);
      emitActivity(
        "info",
        "system",
        "检测到配置或记忆文件外部变更，已实时热同步",
        changedFiles.join("、")
      );
    }
  });

  try {
    powerMonitor.on("resume", () => {
      agentEngine?.notifySystemWake();
      desktopPet?.handleSystemWake();
    });
  } catch {
    // Ignore if powerMonitor unavailable in headless environment
  }

  // Sync openAtLogin setting on boot
  try {
    const savedOpen = Boolean(store.getAgentConfig().openAtLogin);
    if (app.isPackaged) {
      app.setLoginItemSettings({ openAtLogin: savedOpen });
    }
  } catch {
    // ignore
  }

  // Background non-blocking startup checks
  void providerManager
    .detectAll()
    .then((detected) => {
      cachedHarnesses = detected;
      emitState({ harnesses: detected });
    })
    .catch(() => {});

  void hubManager
    .start()
    .then(async (status) => {
      await refreshAccountsInternal();
      emitState({ hubStatus: hubManager.getStatus(), accounts: cachedAccounts });
      if (status.healthy) {
        await agentEngine.start();
        emitState({ agentState: agentEngine.getRuntimeState() });
      }
    })
    .catch((err) => {
      emitActivity("warn", "hub", "启动时连接 Hub 失败（可点击账号管理切换或扫码）", String(err));
    });
}

app.setName("WeChat Agent Studio");

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    showAndFocusWindow();
  });

  app.whenReady().then(async () => {
    await bootstrapServices();
    mainWindow = createWindow();

    app.on("activate", () => {
      showAndFocusWindow();
    });
  });
}

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

let shuttingDown = false;
app.on("before-quit", (event) => {
  isQuitting = true;
  if (shuttingDown) return;
  shuttingDown = true;
  event.preventDefault();
  try {
    if (petRuntimeSyncTimer) {
      clearInterval(petRuntimeSyncTimer);
      petRuntimeSyncTimer = null;
    }
    if (cliSessionsSyncTimer) {
      clearInterval(cliSessionsSyncTimer);
      cliSessionsSyncTimer = null;
    }
    stopStoreWatcher?.();
    stopStoreWatcher = null;
  } catch {
    // ignore
  }
  try {
    petBoard?.destroy();
    petBoard = null;
  } catch {
    // ignore
  }
  try {
    cliMonitor?.stop();
    cliMonitor = null;
  } catch {
    // ignore
  }
  try {
    desktopPet?.destroy();
    desktopPet = null;
  } catch {
    // ignore
  }
  try {
    agentEngine?.shutdownLocalServices();
  } catch {
    // ignore
  }
  try {
    notificationBanner?.destroy();
    notificationBanner = null;
  } catch {
    // ignore
  }
  try {
    tray?.destroy();
    tray = null;
  } catch {
    // ignore
  }
  (async () => {
    try {
      await agentEngine?.stop();
    } catch {
      // ignore
    }
    try {
      await hubManager?.stop();
    } catch {
      // ignore
    }
  })()
    .catch(() => {})
    .finally(() => {
      app.exit(0);
    });
});
