import { BrowserWindow, nativeTheme, screen } from "electron";
import type { IncomingNotificationPayload } from "../shared/types.js";

const BANNER_WIDTH = 376;
const BANNER_HEIGHT = 112;
const AUTO_HIDE_MS = 6000;
const HIDE_ANIM_MS = 180;

const BANNER_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: transparent;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Helvetica Neue", sans-serif;
    -webkit-font-smoothing: antialiased;
    user-select: none;
  }
  .wrap {
    padding: 10px 12px 14px 12px;
    width: 100%;
    height: 100%;
  }
  .card {
    position: relative;
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    height: 86px;
    padding: 12px 14px;
    border-radius: 16px;
    cursor: pointer;
    opacity: 0;
    transform: translateX(22px) scale(0.97);
    transition: opacity 0.2s cubic-bezier(0.22, 1, 0.36, 1),
                transform 0.24s cubic-bezier(0.22, 1, 0.36, 1),
                border-color 0.16s ease;
    -webkit-backdrop-filter: blur(22px) saturate(160%);
    backdrop-filter: blur(22px) saturate(160%);
  }
  .card.visible {
    opacity: 1;
    transform: translateX(0) scale(1);
  }
  .card.hiding {
    opacity: 0;
    transform: translateX(16px) scale(0.98);
    transition: opacity 0.16s ease, transform 0.16s ease;
  }
  body.dark .card {
    background: rgba(24, 24, 30, 0.94);
    border: 1px solid rgba(255, 255, 255, 0.14);
    box-shadow: 0 12px 30px rgba(0, 0, 0, 0.48), 0 2px 6px rgba(0, 0, 0, 0.26);
    color: #f4f4f6;
  }
  body.dark .card:hover {
    border-color: rgba(16, 185, 129, 0.48);
  }
  body.light .card {
    background: rgba(255, 255, 255, 0.96);
    border: 1px solid rgba(15, 23, 42, 0.11);
    box-shadow: 0 10px 26px rgba(15, 23, 42, 0.16), 0 2px 6px rgba(15, 23, 42, 0.06);
    color: #111827;
  }
  body.light .card:hover {
    border-color: rgba(16, 185, 129, 0.55);
  }
  .avatar {
    position: relative;
    width: 42px;
    height: 42px;
    border-radius: 12px;
    background: linear-gradient(135deg, #10b981 0%, #059669 100%);
    color: #ffffff;
    font-size: 16px;
    font-weight: 600;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    box-shadow: 0 4px 12px rgba(16, 185, 129, 0.32);
  }
  .avatar.has-photo {
    background: rgba(128, 128, 140, 0.16);
    box-shadow: 0 3px 10px rgba(0, 0, 0, 0.22);
  }
  .avatar-img {
    display: none;
    width: 100%;
    height: 100%;
    border-radius: 12px;
    object-fit: cover;
  }
  .dot {
    position: absolute;
    right: -2px;
    bottom: -2px;
    width: 11px;
    height: 11px;
    border-radius: 999px;
    background: #34d399;
    border: 2px solid #18181e;
  }
  body.light .dot {
    border-color: #ffffff;
  }
  .content {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .title-wrap {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }
  .title {
    font-size: 13.5px;
    font-weight: 600;
    letter-spacing: -0.01em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .app-tag {
    font-size: 11px;
    font-weight: 500;
    padding: 1px 6px;
    border-radius: 5px;
    flex-shrink: 0;
  }
  body.dark .app-tag {
    background: rgba(16, 185, 129, 0.16);
    color: #6ee7b7;
  }
  body.light .app-tag {
    background: rgba(16, 185, 129, 0.12);
    color: #047857;
  }
  .meta {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }
  .time {
    font-size: 11px;
    opacity: 0.56;
  }
  .close-btn {
    width: 20px;
    height: 20px;
    border-radius: 6px;
    border: none;
    background: transparent;
    color: inherit;
    opacity: 0.5;
    font-size: 15px;
    line-height: 1;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    transition: opacity 0.12s ease, background 0.12s ease;
  }
  .close-btn:hover {
    opacity: 1;
    background: rgba(128, 128, 140, 0.22);
  }
  .preview {
    font-size: 12.5px;
    line-height: 1.38;
    opacity: 0.8;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    word-break: break-word;
  }
</style>
</head>
<body class="dark">
  <div class="wrap">
    <div id="card" class="card" role="button" tabindex="0">
      <div id="avatarBox" class="avatar">
        <img id="avatarImg" class="avatar-img" alt="" />
        <span id="initial">微</span>
        <span class="dot"></span>
      </div>
      <div class="content">
        <div class="top">
          <div class="title-wrap">
            <span id="title" class="title">微信新消息</span>
            <span id="tag" class="app-tag">微信</span>
          </div>
          <div class="meta">
            <span class="time">刚刚</span>
            <button id="closeBtn" class="close-btn" type="button" title="关闭">×</button>
          </div>
        </div>
        <div id="preview" class="preview"></div>
      </div>
    </div>
  </div>
  <script>
    const card = document.getElementById("card");
    const closeBtn = document.getElementById("closeBtn");
    const titleEl = document.getElementById("title");
    const tagEl = document.getElementById("tag");
    const previewEl = document.getElementById("preview");
    const initialEl = document.getElementById("initial");
    const avatarBox = document.getElementById("avatarBox");
    const avatarImg = document.getElementById("avatarImg");

    card.addEventListener("click", () => {
      window.location.href = "https://studio-banner.local/open";
    });
    card.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      window.location.href = "https://studio-banner.local/close";
    });
    closeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      window.location.href = "https://studio-banner.local/close";
    });

    window.__updateBanner = (data) => {
      document.body.className = data.dark ? "dark" : "light";
      titleEl.textContent = data.peerLabel || "微信新消息";
      tagEl.textContent = data.tag || "微信";
      previewEl.textContent = data.preview || "[新消息]";
      initialEl.textContent = data.initial || "微";
      if (data.avatarDataUrl) {
        avatarImg.src = data.avatarDataUrl;
        avatarImg.style.display = "block";
        initialEl.style.display = "none";
        avatarBox.classList.add("has-photo");
      } else {
        avatarImg.removeAttribute("src");
        avatarImg.style.display = "none";
        initialEl.style.display = "";
        avatarBox.classList.remove("has-photo");
      }
      card.classList.remove("hiding", "visible");
      void card.offsetWidth;
      card.classList.add("visible");
      return true;
    };

    window.__beginHide = () => {
      card.classList.remove("visible");
      card.classList.add("hiding");
    };
  </script>
</body>
</html>`;

function pickInitial(name: string): string {
  const clean = (name || "").trim();
  if (!clean) return "微";
  const chars = Array.from(clean);
  return (chars[0] || "微").toUpperCase();
}

export class NotificationBanner {
  private win: BrowserWindow | null = null;
  private readyPromise: Promise<boolean> | null = null;
  private hideTimer: NodeJS.Timeout | null = null;
  private finishHideTimer: NodeJS.Timeout | null = null;
  private currentPayload: IncomingNotificationPayload | null = null;
  private showSeq = 0;
  private destroyed = false;
  private readonly onOpen: (payload: IncomingNotificationPayload) => void;

  constructor(opts: { onOpen: (payload: IncomingNotificationPayload) => void }) {
    this.onOpen = opts.onOpen;
  }

  private ensureWindow(): Promise<boolean> {
    if (this.destroyed) return Promise.resolve(false);
    if (this.win && !this.win.isDestroyed() && this.readyPromise) {
      return this.readyPromise;
    }

    const win = new BrowserWindow({
      width: BANNER_WIDTH,
      height: BANNER_HEIGHT,
      frame: false,
      transparent: true,
      backgroundColor: "#00000000",
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      hasShadow: false,
      show: false,
      type: process.platform === "darwin" ? "panel" : undefined,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    if (process.platform === "darwin") {
      win.setAlwaysOnTop(true, "pop-up-menu", 1);
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    } else {
      win.setAlwaysOnTop(true, "floating");
    }

    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (event, url) => {
      event.preventDefault();
      if (url.startsWith("https://studio-banner.local/open")) {
        const payload = this.currentPayload;
        this.hideImmediate();
        if (payload) {
          this.onOpen(payload);
        }
      } else if (url.startsWith("https://studio-banner.local/close")) {
        this.hideImmediate();
      }
    });

    win.on("closed", () => {
      if (this.win === win) {
        this.win = null;
        this.readyPromise = null;
      }
    });

    this.win = win;
    const dataUrl = `data:text/html;charset=utf-8,${encodeURIComponent(BANNER_HTML)}`;
    this.readyPromise = win
      .loadURL(dataUrl)
      .then(() => true)
      .catch(() => {
        if (this.win === win) {
          this.readyPromise = null;
        }
        return false;
      });
    return this.readyPromise;
  }

  private positionOnActiveDisplay(): void {
    if (!this.win || this.win.isDestroyed()) return;
    try {
      const cursor = screen.getCursorScreenPoint();
      const display = screen.getDisplayNearestPoint(cursor) || screen.getPrimaryDisplay();
      const area = display.workArea;
      const x = Math.max(area.x + 6, Math.round(area.x + area.width - BANNER_WIDTH - 10));
      const y = Math.max(area.y + 4, Math.round(area.y + 8));
      this.win.setPosition(x, y, false);
    } catch {
      const area = screen.getPrimaryDisplay().workArea;
      this.win.setPosition(
        Math.max(area.x + 6, Math.round(area.x + area.width - BANNER_WIDTH - 10)),
        Math.max(area.y + 4, Math.round(area.y + 8)),
        false
      );
    }
  }

  repositionIfVisible(): void {
    if (this.win && !this.win.isDestroyed() && this.win.isVisible()) {
      this.positionOnActiveDisplay();
    }
  }

  private clearTimers(): void {
    if (this.hideTimer) {
      clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
    if (this.finishHideTimer) {
      clearTimeout(this.finishHideTimer);
      this.finishHideTimer = null;
    }
  }

  async show(payload: IncomingNotificationPayload): Promise<boolean> {
    if (this.destroyed) return false;
    const seq = ++this.showSeq;
    this.clearTimers();

    try {
      const loaded = await this.ensureWindow();
      if (!loaded || seq !== this.showSeq || this.destroyed || !this.win || this.win.isDestroyed()) {
        return false;
      }

      this.positionOnActiveDisplay();

      const updateData = {
        dark: nativeTheme.shouldUseDarkColors,
        peerLabel: payload.peerLabel || "微信新消息",
        preview: (payload.preview || "[新消息]").slice(0, 140),
        initial: pickInitial(payload.peerLabel),
        avatarDataUrl: payload.avatarDataUrl || null,
        tag: payload.isGroup ? "群聊" : "微信",
      };

      const rendered = await this.win.webContents.executeJavaScript(
        `Boolean(window.__updateBanner && window.__updateBanner(${JSON.stringify(updateData)}));`,
        true
      );
      if (!rendered || seq !== this.showSeq || this.destroyed || !this.win || this.win.isDestroyed()) {
        return false;
      }

      this.currentPayload = payload;
      this.clearTimers();
      this.win.showInactive();
      if (process.platform === "darwin") {
        this.win.setAlwaysOnTop(true, "pop-up-menu", 1);
      }

      this.hideTimer = setTimeout(() => {
        if (seq === this.showSeq) {
          this.hideGraceful();
        }
      }, AUTO_HIDE_MS);

      return true;
    } catch {
      return false;
    }
  }

  getCurrentThreadId(): string | null {
    if (!this.win || this.win.isDestroyed() || !this.win.isVisible()) return null;
    return this.currentPayload?.threadId || null;
  }

  hideGraceful(): void {
    this.clearTimers();
    if (!this.win || this.win.isDestroyed() || !this.win.isVisible()) return;
    void this.win.webContents
      .executeJavaScript(`window.__beginHide && window.__beginHide();`, true)
      .catch(() => {});
    this.finishHideTimer = setTimeout(() => {
      this.hideImmediate();
    }, HIDE_ANIM_MS);
  }

  hideImmediate(): void {
    this.clearTimers();
    if (this.win && !this.win.isDestroyed() && this.win.isVisible()) {
      this.win.hide();
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.clearTimers();
    if (this.win && !this.win.isDestroyed()) {
      this.win.destroy();
    }
    this.win = null;
    this.readyPromise = null;
  }
}
