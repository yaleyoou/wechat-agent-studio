import path from "node:path";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, screen, shell } from "electron";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_RENDERER_HTML = path.resolve(__dirname, "../../dist/index.html");
const PRELOAD_PATH = path.resolve(__dirname, "./preload.cjs");

export function clampMainWindowToVisibleDisplay(win: BrowserWindow): void {
  if (win.isDestroyed() || win.isFullScreen() || win.isMinimized()) return;
  try {
    const bounds = win.getBounds();
    const display = screen.getDisplayMatching(bounds) || screen.getPrimaryDisplay();
    const area = display.workArea;
    const width = Math.min(bounds.width, area.width);
    const height = Math.min(bounds.height, area.height);
    const x = Math.max(area.x, Math.min(bounds.x, area.x + area.width - width));
    const y = Math.max(area.y, Math.min(bounds.y, area.y + area.height - height));
    if (
      x !== bounds.x ||
      y !== bounds.y ||
      width !== bounds.width ||
      height !== bounds.height
    ) {
      win.setBounds({ x, y, width, height }, false);
    }
  } catch {
    // ignore display query race
  }
}

function bringToFront(win: BrowserWindow): void {
  if (win.isDestroyed()) return;
  clampMainWindowToVisibleDisplay(win);
  win.show();
  win.moveTop();
  win.focus();
}

export function revealWorkbench(win: BrowserWindow): void {
  if (process.platform === "darwin") {
    if (app.isHidden()) app.show();
    app.focus({ steal: true });
  }
  // macOS completes deminiaturization asynchronously. Reassert focus after the animation.
  if (win.isMinimized()) win.restore();
  bringToFront(win);
  if (win.webContents.isCrashed()) win.webContents.reloadIgnoringCache();
}

export function createWorkbenchWindow(backgroundColor: string, reportFailure: (reason: string) => void): BrowserWindow {
  const win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    title: "WeChat Agent Studio",
    transparent: false,
    backgroundColor,
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    trafficLightPosition: process.platform === "darwin" ? { x: 14, y: 13 } : undefined,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      void shell.openExternal(url);
    }
    return { action: "deny" };
  });

  win.on("restore", () => bringToFront(win));
  win.webContents.on("render-process-gone", (_event, details) => {
    if (!win.isDestroyed()) reportFailure(`工作台渲染进程退出：${details.reason} (${details.exitCode})`);
  });
  win.webContents.on("preload-error", () => reportFailure("工作台预加载脚本失败"));
  const devUrl = !app.isPackaged && process.env.VITE_DEV_SERVER_URL;
  const loading = devUrl ? win.loadURL(devUrl) : win.loadFile(DIST_RENDERER_HTML);
  void loading.catch((err: NodeJS.ErrnoException) => {
    if (!win.isDestroyed() && err.code !== "ERR_ABORTED") {
      reportFailure(`工作台页面加载失败：${err.code || "unknown"}`);
    }
  });
  return win;
}
