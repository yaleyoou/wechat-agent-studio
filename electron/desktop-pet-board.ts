import path from "node:path";
import { fileURLToPath } from "node:url";
import { BrowserWindow, ipcMain, screen } from "electron";
import { memoStyle } from "./pet-board-memo-style.js";
import { memoDetailMarkup, memoHeader, memoScript } from "./pet-board-memo.js";
import { reminderMarkup, reminderScript, reminderStyle } from "./pet-board-reminder.js";
import { calendarMarkup, calendarScript, calendarStyle } from "./pet-board-calendar.js";
import { clockMarkup, clockScript, clockStyle } from "./pet-board-clock.js";
import { DEFAULT_PET_BOARD_STATE } from "../shared/types.js";
import type {
  DesktopPetFocusTimerSnapshot,
  MemoNote,
  PetBoardLayoutMode,
  PetBoardOptions,
  PetBoardState,
  PetBoardTab,
  ScheduledTask,
  UiSkinId,
} from "../shared/types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PET_BOARD_PRELOAD_PATH = path.resolve(__dirname, "./pet-board-preload.cjs");

const PANEL_SIZES = {
  compact: { width: 340, height: 280 },
  standard: { width: 380, height: 440 },
  wide: { width: 480, height: 580 },
  overview: { width: 744, height: 620 },
  timer: { width: 324, height: 388 },
  schedule: { width: 384, height: 520 },
} as const;

function normalizeTransparency(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.min(100, Math.round(value)))
    : fallback;
}

function normalizeFontScale(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  const clamped = Math.max(0.8, Math.min(1.4, value));
  return Math.round(clamped * 100) / 100;
}

function normalizeBoardTitle(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim().slice(0, 32);
  return trimmed || DEFAULT_PET_BOARD_STATE.boardTitle;
}

function normalizeBoardEmoji(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  return value.trim().slice(0, 8);
}

function normalizeLayoutMode(value: unknown, fallback: PetBoardLayoutMode): PetBoardLayoutMode {
  return value === "sticky" || value === "overview" ? value : fallback;
}

function normalizeTab(value: unknown, fallback: PetBoardTab): PetBoardTab {
  return value === "schedule" || value === "memos" || value === "timer" ? value : fallback;
}

export interface PersistedPetBoardLayout {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  stickyWidth?: number;
  stickyHeight?: number;
  overviewWidth?: number;
  overviewHeight?: number;
  scheduleWidth?: number;
  scheduleHeight?: number;
  pinned?: boolean;
  alwaysOnTop?: boolean;
  activeTab?: PetBoardTab;
  backgroundTransparency?: number;
  fontScale?: number;
  boardTitle?: string;
  boardEmoji?: string;
  layoutMode?: PetBoardLayoutMode;
  weatherCity?: string;
}

export interface PetBoardSyncPayload {
  state: PetBoardState;
  isLight: boolean;
  weatherCity?: string;
  petName: string;
  memos: MemoNote[];
  scheduledTasks: ScheduledTask[];
  focusTimer: DesktopPetFocusTimerSnapshot;
}

const PET_BOARD_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<style>
  /* Never apply opacity to the window or its content. Tint exactly one layer. */
  body {
    color-scheme: dark;
    --paper: 26 24 21;
    --ink: 245 242 236;
    --paper-alpha: ${1 - DEFAULT_PET_BOARD_STATE.backgroundTransparency / 100};
    --bg: rgb(var(--paper) / var(--paper-alpha));
    --line: rgb(var(--ink) / min(.1, calc(.24 * var(--paper-alpha))));
    --line-strong: rgb(var(--ink) / min(.2, calc(.42 * var(--paper-alpha))));
    --surface-hover: rgb(var(--ink) / .1);
    --input: rgb(var(--paper) / calc(.36 * var(--paper-alpha)));
    --popover: rgb(var(--paper) / .96);
    --text: #f5f2eb;
    --secondary: #e2ddd4;
    --muted: #c8c2b7;
    --faint: #ada79c;
    --accent: #ff9700;
    --check-ink: #241805;
    --warning: #ffd078;
    --danger: #ff7a74;
    --danger-soft: rgb(255 110 110 / .16);
    --halo-ink: 0 0 0;
    --halo: 0 1px 3px rgb(var(--halo-ink) / calc(1 - var(--paper-alpha))),
            0 0 1px rgb(var(--halo-ink) / calc(1 - var(--paper-alpha)));
  }
  body[data-light="true"] {
    color-scheme: light;
    --paper: 252 249 240;
    --ink: 28 26 23;
    --text: #1c1a17;
    --secondary: #34312c;
    --muted: #58544c;
    --faint: #757067;
    --accent: #b45a00;
    --check-ink: #fff;
    --warning: #8a4700;
    --danger: #b7222b;
    --halo-ink: 255 255 255;
  }

  * { box-sizing: border-box; }
  html, body {
    width: 100%;
    height: 100%;
    margin: 0;
    overflow: hidden;
    background: transparent;
    color: var(--text);
    font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  button, input, textarea, select { font: inherit; text-shadow: inherit; }
  .toolbar, .body, .pane, .scroll, .memo-row, .timer-pane {
    background: transparent;
  }
  button { color: inherit; }
  button:focus-visible, input:focus-visible, textarea:focus-visible, select:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .shell {
    position: relative;
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--bg);
    box-shadow: inset 0 0 0 1px var(--line-strong);
    border-radius: 10px;
    text-shadow: var(--halo);
  }
  .toolbar {
    position: relative;
    height: 40px;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 10px 0 14px;
    border-bottom: 1px solid var(--line);
    -webkit-app-region: drag;
    flex-shrink: 0;
  }
  .tabs {
    display: flex;
    align-items: stretch;
    align-self: stretch;
    gap: 14px;
    min-width: 0;
    -webkit-app-region: no-drag;
  }
  .tab {
    position: relative;
    padding: 0 1px;
    border: 0;
    background: transparent;
    color: var(--muted);
    cursor: pointer;
    font-size: 12px;
    font-weight: 550;
    white-space: nowrap;
  }
  .tab::after {
    position: absolute;
    right: 0;
    bottom: -1px;
    left: 0;
    height: 2px;
    content: "";
    background: transparent;
    border-radius: 2px;
  }
  .tab:hover { color: var(--secondary); }
  .tab.active { color: var(--text); }
  .tab.active::after { background: var(--accent); }
  .toolbar-actions {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-left: auto;
    -webkit-app-region: no-drag;
  }
  .toolbar-main-btn {
    height: 23px;
    padding: 0 8px;
    border: 0;
    border-radius: 99px;
    background: rgb(255 151 0 / .14);
    color: var(--accent);
    cursor: pointer;
    font-size: 11px;
    font-weight: 550;
    white-space: nowrap;
    text-shadow: none;
  }
  .toolbar-main-btn:hover { background: rgb(255 151 0 / .24); }
  .tool-button {
    width: 26px;
    height: 26px;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--muted);
    cursor: pointer;
    font-size: 16px;
    line-height: 1;
  }
  .tool-button:hover { background: var(--surface-hover); color: var(--text); }
  .tool-button.close:hover { background: var(--danger-soft); color: var(--danger); }

  /* Polished macOS-style #moreMenu */
  .more-menu {
    position: absolute;
    z-index: 30;
    top: 42px;
    right: 12px;
    width: 216px;
    max-height: calc(100% - 54px);
    overflow-y: auto;
    padding: 6px;
    -webkit-app-region: no-drag;
    text-shadow: none;
    border: 1px solid var(--line-strong);
    border-radius: 10px;
    background: var(--popover);
    box-shadow: 0 12px 30px rgb(0 0 0 / .28);
  }
  .hidden { display: none !important; }
  .transparency-control {
    display: grid;
    grid-template-columns: 1fr auto;
    padding: 4px 8px 5px;
    gap: 5px;
    font-size: 12px;
    color: var(--text);
  }
  .transparency-control output { color: var(--secondary); font-variant-numeric: tabular-nums; }
  .transparency-control input {
    grid-column: 1 / -1;
    width: 100%;
    margin: 0;
    accent-color: var(--accent);
    cursor: pointer;
  }
  .menu-control-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 4px 8px;
    font-size: 12px;
    color: var(--secondary);
  }
  .menu-segmented {
    display: inline-flex;
    align-items: center;
    border: 1px solid var(--line-strong);
    border-radius: 6px;
    overflow: hidden;
    background: rgb(var(--ink) / .04);
  }
  .menu-seg-btn {
    height: 22px;
    padding: 0 7px;
    border: 0;
    border-right: 1px solid var(--line);
    background: transparent;
    color: var(--secondary);
    cursor: pointer;
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .menu-seg-btn:last-child { border-right: 0; }
  .menu-seg-btn:hover { background: var(--surface-hover); color: var(--text); }
  .menu-seg-btn[aria-pressed="true"] {
    background: rgb(255 151 0 / .18);
    color: var(--accent);
    font-weight: 600;
  }
  .menu-divider {
    height: 1px;
    margin: 5px 4px;
    background: var(--line);
  }
  .menu-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    width: 100%;
    height: 27px;
    padding: 0 8px;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--secondary);
    cursor: pointer;
    font-size: 12px;
    text-align: left;
  }
  .menu-item:hover { background: var(--surface-hover); color: var(--text); }
  .menu-item[hidden] { display: none; }
  .menu-item-left { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
  .menu-check {
    display: inline-block;
    width: 12px;
    text-align: center;
    color: var(--accent);
    font-weight: 700;
    font-size: 11px;
  }
  .menu-item kbd {
    font: 10.5px/1 -apple-system, sans-serif;
    color: var(--muted);
    padding: 2px 4px;
    border-radius: 4px;
    background: rgb(var(--ink) / .07);
  }
  .menu-ext { color: var(--muted); font-size: 11px; }

  .body { flex: 1; min-height: 0; overflow: hidden; }
  .pane {
    display: none;
    width: 100%;
    height: 100%;
    min-height: 0;
    flex-direction: column;
    overflow: hidden;
  }
  .pane.active { display: flex; }
  .scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    scrollbar-width: thin;
    scrollbar-color: var(--line-strong) transparent;
  }
  .scroll::-webkit-scrollbar { width: 6px; }
  .scroll::-webkit-scrollbar-thumb { background: var(--line-strong); border-radius: 99px; }

  /* Schedule pane */
  .filter-bar {
    display: flex;
    align-items: center;
    gap: 14px;
    height: 40px;
    padding: 0 15px;
    border-bottom: 1px solid var(--line);
    flex-shrink: 0;
  }
  .filter {
    height: 40px;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--muted);
    cursor: pointer;
    font-size: 11.5px;
  }
  .filter:hover { color: var(--secondary); }
  .filter.active { color: var(--text); font-weight: 600; }
  .schedule-list { padding: 2px 15px 18px; }
  .schedule-group { margin-top: 12px; }
  .group-title {
    height: 26px;
    display: flex;
    align-items: center;
    color: var(--muted);
    font-size: 10.5px;
    font-weight: 650;
  }
  .schedule-row {
    min-height: 46px;
    display: grid;
    grid-template-columns: 48px minmax(0, 1fr) auto;
    align-items: center;
    gap: 9px;
    border-top: 1px solid var(--line);
  }
  .schedule-time {
    color: var(--secondary);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
  }
  .schedule-main { min-width: 0; }
  .schedule-title {
    overflow: hidden;
    color: var(--text);
    font-size: 12.5px;
    font-weight: 550;
    line-height: 1.35;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .schedule-detail {
    margin-top: 2px;
    overflow: hidden;
    color: var(--muted);
    font-size: 10.5px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .schedule-source {
    color: var(--muted);
    font-size: 10.5px;
    white-space: nowrap;
  }
  .schedule-source.wechat { color: var(--secondary); }
  .schedule-source.assistant { color: var(--accent); }

  /* Memo mode: individual glass panels carry the tinted background. */
  .shell[data-tab="memos"] { background: transparent; box-shadow: none; text-shadow: none; }
  .shell[data-tab="memos"] .toolbar {
    display: none;
    position: absolute;
    z-index: 15;
    left: 12px;
    top: 46px;
    width: min(328px, calc(100% - 24px));
    padding: 0 6px 0 12px;
    background: var(--popover);
    border: 1px solid var(--line-strong);
    border-radius: 9px;
    box-shadow: 0 8px 24px rgb(0 0 0 / .28);
    -webkit-app-region: no-drag;
    text-shadow: none;
  }
  .shell[data-tab="memos"].navigating .toolbar { display: flex; }
  .shell[data-tab="memos"] .more-menu { top: 46px; }
  .glass-panel {
    overflow: hidden;
    min-height: 0;
    min-width: 0;
    border-radius: 10px;
    background: var(--bg);
    box-shadow: inset 0 0 0 1px rgb(var(--ink) / min(.11, calc(.38 * var(--paper-alpha))));
  }
  #boardClock, #boardCalendar { display: none; }
  #paneMemos { position: relative; }
  #btnCalendar { margin-left: auto; color: var(--accent); }
  .shell[data-tab="schedule"].calendar-open .body { display: flex; flex-direction: column; }
  .shell[data-tab="schedule"].calendar-open #paneSchedule { flex: none; height: auto; }
  .shell[data-tab="schedule"].calendar-open #scheduleList { display: none; }
  .shell[data-tab="schedule"].calendar-open #boardCalendar {
    display: block; flex: 1; background: transparent; box-shadow: none; border-radius: 0;
  }

  /* Explicit overview layout controlled ONLY by layoutMode (never forced by window size). */
  .shell[data-tab="memos"][data-layout="overview"] .body {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-template-rows: 245px minmax(0, 1fr);
    gap: 5px;
  }
  .shell[data-tab="memos"][data-layout="overview"] #boardClock { display: flex; }
  .shell[data-tab="memos"][data-layout="overview"] #boardCalendar { display: block; grid-column: 1 / -1; }

  ${memoStyle}
  ${reminderStyle}
  ${clockStyle}
  ${calendarStyle}

  /* Apple Watch / macOS Clock Minimal Timer Tab */
  #paneTimer button, #paneTimer input { text-shadow: none; }
  .timer-pane {
    height: 100%;
    padding: 12px 18px 14px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    overflow-y: auto;
    -webkit-app-region: no-drag;
  }
  .timer-view {
    width: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
  }
  .timer-view[hidden] { display: none !important; }

  .timer-ring-row {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
  }
  .timer-ring-wrap {
    position: relative;
    width: 192px;
    height: 192px;
    display: grid;
    place-items: center;
    flex-shrink: 0;
  }
  .timer-ring-svg {
    position: absolute;
    inset: 0;
    width: 192px;
    height: 192px;
    overflow: visible;
  }
  .timer-ring-track {
    fill: none;
    stroke: rgb(var(--ink) / .13);
    stroke-width: 6;
  }
  .timer-ring-progress {
    fill: none;
    stroke: var(--accent);
    stroke-width: 6;
    stroke-linecap: round;
    transform: rotate(-90deg);
    transform-origin: 96px 96px;
    transition: stroke-dashoffset 260ms linear, stroke 350ms ease, opacity 200ms ease;
  }
  .timer-ring-progress.urgent { stroke: #ff5a5f; }
  .timer-ring-progress.paused { opacity: .52; }
  .timer-ring-idle {
    fill: none;
    stroke: rgb(255 151 0 / .42);
    stroke-width: 6;
    stroke-linecap: round;
    transform: rotate(-90deg);
    transform-origin: 96px 96px;
  }
  .timer-ring-inner {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    max-width: 156px;
    text-align: center;
    gap: 4px;
  }
  .timer-digits {
    color: var(--text);
    font-family: -apple-system, "SF Pro Display", "Helvetica Neue", sans-serif;
    font-size: 40px;
    font-weight: 300;
    letter-spacing: -0.03em;
    line-height: 1.05;
    font-variant-numeric: tabular-nums;
  }
  .timer-digits.long { font-size: 32px; }
  .timer-label {
    max-width: 146px;
    color: var(--secondary);
    font-size: 12px;
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .timer-label:empty { display: none; }
  .timer-eta-pill {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 9px;
    border-radius: 99px;
    background: rgb(var(--ink) / .08);
    color: var(--muted);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .timer-eta-pill.paused {
    background: rgb(255 151 0 / .16);
    color: var(--accent);
  }
  .timer-idle-sub {
    color: var(--muted);
    font-size: 11.5px;
  }

  .timer-step-btn {
    width: 34px;
    height: 34px;
    border: 1px solid var(--line-strong);
    border-radius: 50%;
    background: rgb(var(--ink) / .05);
    color: var(--secondary);
    cursor: pointer;
    font-size: 12px;
    font-weight: 550;
    font-variant-numeric: tabular-nums;
    flex-shrink: 0;
  }
  .timer-step-btn:hover { border-color: var(--accent); color: var(--accent); background: rgb(255 151 0 / .12); }

  .timer-presets {
    width: 100%;
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 6px;
  }
  .timer-preset {
    height: 29px;
    padding: 0;
    border: 1px solid var(--line-strong);
    border-radius: 99px;
    background: transparent;
    color: var(--secondary);
    cursor: pointer;
    font-size: 11.5px;
    font-variant-numeric: tabular-nums;
  }
  .timer-preset:hover { border-color: var(--accent); color: var(--text); }
  .timer-preset[aria-pressed="true"] {
    background: rgb(255 151 0 / .18);
    border-color: var(--accent);
    color: var(--accent);
    font-weight: 600;
  }

  .timer-title-input {
    width: 100%;
    height: 32px;
    padding: 0 11px;
    border: 1px solid var(--line-strong);
    border-radius: 8px;
    background: rgb(var(--ink) / .06);
    color: var(--text);
    font-size: 12.5px;
    text-align: center;
  }
  .timer-title-input:focus { border-color: var(--accent); outline: none; }
  .timer-title-input::placeholder { color: var(--muted); }

  .timer-primary-btn {
    width: 100%;
    height: 35px;
    border: 0;
    border-radius: 99px;
    background: var(--accent);
    color: var(--check-ink);
    cursor: pointer;
    font-size: 13px;
    font-weight: 600;
  }
  .timer-primary-btn:hover { filter: brightness(1.07); }

  .timer-run-controls {
    width: 100%;
    display: grid;
    grid-template-columns: 1fr 1.35fr 1fr;
    gap: 8px;
    margin-top: 8px;
  }
  .timer-ctrl-btn {
    height: 36px;
    border-radius: 99px;
    border: 1px solid var(--line-strong);
    background: rgb(var(--ink) / .06);
    color: var(--secondary);
    cursor: pointer;
    font-size: 12.5px;
    font-weight: 550;
  }
  .timer-ctrl-btn:hover { background: var(--surface-hover); color: var(--text); }
  .timer-ctrl-btn.ghost { background: transparent; color: var(--muted); }
  .timer-ctrl-btn.ghost:hover { border-color: var(--danger); color: var(--danger); background: var(--danger-soft); }
  .timer-ctrl-btn.primary {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--check-ink);
    font-weight: 650;
  }
  .timer-ctrl-btn.primary:hover { filter: brightness(1.07); color: var(--check-ink); }

  /* Subtle bottom-right resize grip */
  .resize-grip {
    position: fixed;
    right: 4px;
    bottom: 4px;
    width: 12px;
    height: 12px;
    pointer-events: none;
    z-index: 40;
    color: var(--muted);
    opacity: 0;
    transition: opacity 160ms ease;
  }
  .shell:hover .resize-grip { opacity: .42; }

  .empty {
    padding: 20px 10px;
    color: var(--muted);
    font-size: 11.5px;
    text-align: center;
  }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { transition-duration: 0.01ms !important; }
  }
</style>
</head>
<body>
  <div class="shell" data-tab="memos" data-layout="sticky">
    <header class="toolbar">
      <nav class="tabs" aria-label="桌宠工具">
        <button type="button" class="tab" data-tab="schedule">日程</button>
        <button type="button" class="tab active" data-tab="memos">便签 <span id="memoCount"></span></button>
        <button type="button" class="tab" data-tab="timer">计时</button>
      </nav>
      <div class="toolbar-actions">
        <button type="button" class="toolbar-main-btn" id="btnToolbarMain" title="前往主工作台与个人助手对话">主工作台</button>
        <button type="button" class="tool-button" id="btnMore" title="更多" aria-controls="moreMenu" aria-expanded="false">…</button>
        <button type="button" class="tool-button close" id="btnClose" title="收起">×</button>
      </div>
    </header>

    <div class="more-menu hidden" id="moreMenu">
      <div class="transparency-control">
        <label for="transparency">背景透明度</label>
        <output id="transparencyValue" for="transparency"></output>
        <input id="transparency" type="range" min="0" max="100" step="1" />
      </div>
      <div class="menu-control-row">
        <span>字号缩放</span>
        <div class="menu-segmented" role="group" aria-label="字号缩放">
          <button type="button" class="menu-seg-btn" id="btnZoomOut" title="缩小字号 (⌘-)">A-</button>
          <button type="button" class="menu-seg-btn" id="btnZoomReset" title="重置字号 (⌘0)">100%</button>
          <button type="button" class="menu-seg-btn" id="btnZoomIn" title="放大字号 (⌘+)">A+</button>
        </div>
      </div>
      <div class="menu-divider"></div>
      <div class="menu-control-row" id="sizeControlRow">
        <span>窗口尺寸</span>
        <div class="menu-segmented" role="group" aria-label="窗口尺寸">
          <button type="button" class="menu-seg-btn" data-panel-size="compact">紧凑</button>
          <button type="button" class="menu-seg-btn" data-panel-size="standard">标准</button>
          <button type="button" class="menu-seg-btn" data-panel-size="wide">宽大</button>
        </div>
      </div>
      <button type="button" class="menu-item" id="btnCompose"><span>新建便签</span><kbd>⌘N</kbd></button>
      <button type="button" class="menu-item" id="btnLayout"><span id="btnLayoutLabel">展开桌面看板</span></button>
      <div class="menu-divider"></div>
      <button type="button" class="menu-item" id="btnPin">
        <span class="menu-item-left"><span class="menu-check" id="pinCheck"></span><span>固定到桌面</span></span>
      </button>
      <button type="button" class="menu-item" id="btnTop">
        <span class="menu-item-left"><span class="menu-check" id="topCheck"></span><span>保持置顶</span></span>
      </button>
      <div class="menu-divider"></div>
      <button type="button" class="menu-item" id="btnMain">
        <span>返回主工作台对话</span><span class="menu-ext">↗</span>
      </button>
    </div>

    <main class="body">
      <section class="pane" id="paneSchedule">
        <div class="filter-bar">
          <button type="button" class="filter active" data-schedule-filter="all">全部</button>
          <button type="button" class="filter" data-schedule-filter="wechat">微信</button>
          <button type="button" class="filter" data-schedule-filter="assistant">个人助手</button>
          <button type="button" class="filter" id="btnCalendar" aria-pressed="false">月历</button>
        </div>
        <div class="scroll schedule-list" id="scheduleList"></div>
      </section>

      <section class="pane active glass-panel" id="paneMemos">
        ${memoHeader}
        <div class="memo-search-bar" id="memoSearchBar" hidden>
          <svg class="memo-search-icon" viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
            <circle cx="7" cy="7" r="4.6"/><path d="m10.8 10.8 3 3"/>
          </svg>
          <input type="text" id="memoSearchInput" class="memo-search-input" placeholder="筛选便签… (Esc 关闭)" autocomplete="off" />
          <button type="button" id="btnMemoSearchClear" class="memo-search-clear" aria-label="清除搜索">×</button>
        </div>
        <div class="memo-archive-bar" id="memoArchiveBar" hidden>
          <span id="memoArchiveCount">已归档</span>
          <button type="button" id="btnClearArchived" class="memo-archive-clear">清空已归档</button>
        </div>
        <div class="scroll memo-list" id="memoList"></div>
        <div id="memoUndoToast" role="status" aria-live="polite" hidden>
          <span class="undo-text" id="memoUndoText"></span>
          <button type="button" class="undo-btn" id="btnMemoUndo">撤销 ⌘Z</button>
          <div class="undo-progress" id="memoUndoProgress"></div>
        </div>
        <div class="memo-quick-box" id="memoQuickBox">
          <div class="compose-title-row">
            <span class="compose-plus-glyph" aria-hidden="true">+</span>
            <button type="button" class="compose-emoji-btn" id="btnComposeEmoji" aria-label="选择便签图标" title="选择图标"></button>
            <input class="memo-input" id="memoTitleInput" placeholder="记一条便签，回车添加…" autocomplete="off" />
            <kbd class="compose-kbd">⌘N</kbd>
            <button type="button" class="compose-close" id="cancelCompose" aria-label="收起编辑栏" title="收起 (Esc)">×</button>
          </div>
          <div class="compose-extras">
            <button type="button" class="compose-smart-hint" id="composeSmartHint" hidden></button>
            <textarea class="memo-notes-input" id="memoContentInput" rows="1" placeholder="补充详情…（Shift+Enter 换行，Enter 添加）" hidden></textarea>
            <div class="compose-bar">
              <button type="button" class="compose-chip" id="btnComposeRemind">🔔 提醒</button>
              <button type="button" class="compose-chip" id="btnComposeNotes" aria-pressed="false" title="添加详细备注">≡ 备注</button>
              <div class="color-dots" id="composeColors"></div>
              <button type="button" class="compose-chip" id="btnComposePin" aria-pressed="false" title="置顶便签">↑ 置顶</button>
              <button type="button" class="compose-submit" id="btnAddMemo">添加</button>
            </div>
          </div>
        </div>
        ${memoDetailMarkup}
      </section>

      ${clockMarkup}
      <section id="boardCalendar" class="glass-panel" aria-label="日历">${calendarMarkup}</section>

      <section class="pane" id="paneTimer">
        <div class="timer-pane">
          <div id="timerRunningView" class="timer-view" hidden>
            <div class="timer-ring-wrap">
              <svg class="timer-ring-svg" viewBox="0 0 192 192" aria-hidden="true">
                <circle class="timer-ring-track" cx="96" cy="96" r="84" />
                <circle class="timer-ring-progress" id="timerRingProgress" cx="96" cy="96" r="84" stroke-dasharray="527.79" stroke-dashoffset="0" />
              </svg>
              <div class="timer-ring-inner">
                <div class="timer-digits" id="timerTime">25:00</div>
                <div class="timer-label" id="timerLabel"></div>
                <div class="timer-eta-pill" id="timerEtaPill"></div>
              </div>
            </div>
            <div class="timer-run-controls">
              <button type="button" class="timer-ctrl-btn ghost" id="btnCancelTimer">取消</button>
              <button type="button" class="timer-ctrl-btn primary" id="btnPauseTimer">暂停</button>
              <button type="button" class="timer-ctrl-btn" id="btnExtendTimer">+5m</button>
            </div>
          </div>

          <div id="timerIdleView" class="timer-view">
            <div class="timer-ring-row">
              <button type="button" class="timer-step-btn" id="btnTimerMinus" aria-label="减少 5 分钟">−5</button>
              <div class="timer-ring-wrap">
                <svg class="timer-ring-svg" viewBox="0 0 192 192" aria-hidden="true">
                  <circle class="timer-ring-track" cx="96" cy="96" r="84" />
                  <circle class="timer-ring-idle" id="timerRingIdle" cx="96" cy="96" r="84" stroke-dasharray="527.79" stroke-dashoffset="0" />
                </svg>
                <div class="timer-ring-inner">
                  <div class="timer-digits" id="timerPreviewTime">25:00</div>
                  <div class="timer-idle-sub">专注时长</div>
                </div>
              </div>
              <button type="button" class="timer-step-btn" id="btnTimerPlus" aria-label="增加 5 分钟">+5</button>
            </div>
            <div class="timer-presets" id="timerPresets" role="group" aria-label="快捷时长">
              <button type="button" class="timer-preset" data-min="5" aria-pressed="false">5m</button>
              <button type="button" class="timer-preset" data-min="15" aria-pressed="false">15m</button>
              <button type="button" class="timer-preset" data-min="25" aria-pressed="true">25m</button>
              <button type="button" class="timer-preset" data-min="45" aria-pressed="false">45m</button>
              <button type="button" class="timer-preset" data-min="60" aria-pressed="false">60m</button>
            </div>
            <input class="timer-title-input" type="text" id="customTimerLabel" maxlength="40" placeholder="专注内容（可选，回车开始）" aria-label="专注内容" autocomplete="off" />
            <button type="button" class="timer-primary-btn" id="btnStartCustomTimer">开始专注</button>
          </div>
        </div>
      </section>
    </main>

    <svg class="resize-grip" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" aria-hidden="true">
      <path d="M10.5 3.5 3.5 10.5M10.5 7 7 10.5M10.5 10.5h0"/>
    </svg>
  </div>

  ${reminderMarkup}

  <script>
    const bridge = window.petBoardBridge;
    let payload = null;
    let scheduleFilter = "all";
    let showDoneMemos = false;
    let currentFontScale = 1;
    let selectedTimerMinutes = 25;
    const $ = (id) => document.getElementById(id);
    const shell = document.querySelector(".shell");

    function escapeHtml(value) {
      return String(value || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    }

    function fmtTime(ts) {
      if (!ts) return "";
      const date = new Date(ts);
      return String(date.getHours()).padStart(2, "0") + ":" + String(date.getMinutes()).padStart(2, "0");
    }

    function fmtDate(ts) {
      const date = new Date(ts);
      return String(date.getMonth() + 1).padStart(2, "0") + "/" + String(date.getDate()).padStart(2, "0");
    }

    function fmtDue(ts) {
      if (!ts) return "";
      const date = new Date(ts);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const tomorrow = new Date(today);
      tomorrow.setDate(tomorrow.getDate() + 1);
      const dStart = new Date(date);
      dStart.setHours(0, 0, 0, 0);
      if (dStart.getTime() === today.getTime()) return "今天 " + fmtTime(ts);
      if (dStart.getTime() === tomorrow.getTime()) return "明天 " + fmtTime(ts);
      return fmtDate(ts) + " " + fmtTime(ts);
    }

    function fmtDurationMs(ms) {
      const totalSec = Math.max(0, Math.ceil(ms / 1000));
      const hours = Math.floor(totalSec / 3600);
      const mins = Math.floor((totalSec % 3600) / 60);
      const secs = totalSec % 60;
      if (hours > 0) {
        return hours + ":" + String(mins).padStart(2, "0") + ":" + String(secs).padStart(2, "0");
      }
      return String(mins).padStart(2, "0") + ":" + String(secs).padStart(2, "0");
    }

    function dayGroup(ts) {
      if (!ts) return "之后";
      const date = new Date(ts);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const tomorrow = new Date(today);
      tomorrow.setDate(tomorrow.getDate() + 1);
      const dateStart = new Date(date);
      dateStart.setHours(0, 0, 0, 0);
      if (dateStart.getTime() === today.getTime()) return "今天";
      if (dateStart.getTime() === tomorrow.getTime()) return "明天";
      return fmtDate(ts);
    }

    function sourceForTask(task) {
      return task.targetThreadId === "__assistant__" ? "assistant" : "wechat";
    }

    function showNavigation(open) {
      shell.classList.toggle("navigating", open);
      const navBtn = $("btnMemoNav");
      if (navBtn) navBtn.setAttribute("aria-expanded", String(open));
    }

    function showMenu(open) {
      $("moreMenu").classList.toggle("hidden", !open);
      $("btnMore").setAttribute("aria-expanded", String(open));
      const memoSettings = $("btnMemoSettings");
      if (memoSettings) memoSettings.setAttribute("aria-expanded", String(open));
      if (!open) return;
      showNavigation(false);
      const memo = shell.dataset.tab === "memos";
      const isOverview = shell.dataset.layout === "overview";
      if (memo && isOverview) {
        $("moreMenu").style.right = Math.max(12, innerWidth - $("paneMemos").offsetWidth + 10) + "px";
      } else {
        $("moreMenu").style.right = "12px";
      }
      $("btnCompose").hidden = !memo;
      $("btnLayout").hidden = !memo;
      $("sizeControlRow").hidden = !memo;
      $("btnLayoutLabel").textContent = isOverview ? "收起为便签" : "展开桌面看板";
    }

    function switchTab(tab) {
      const normalized = tab === "schedule" || tab === "memos" || tab === "timer" ? tab : "memos";
      if (normalized !== shell.dataset.tab) {
        showMenu(false);
        showNavigation(false);
        if (typeof memoDetail !== "undefined" && memoDetail.isOpen()) void memoDetail.close();
        if (typeof reminderPicker !== "undefined" && reminderPicker.isOpen()) reminderPicker.close(false);
        shell.dataset.tab = normalized;
      }
      document.querySelectorAll(".tab").forEach((button) => {
        button.classList.toggle("active", button.dataset.tab === normalized);
      });
      $("paneSchedule").classList.toggle("active", normalized === "schedule");
      $("paneMemos").classList.toggle("active", normalized === "memos");
      $("paneTimer").classList.toggle("active", normalized === "timer");
    }

    function renderSchedule() {
      const list = $("scheduleList");
      const tasks = ((payload && payload.scheduledTasks) || [])
        .filter((task) => task.enabled && task.status === "active")
        .filter((task) => scheduleFilter === "all" || sourceForTask(task) === scheduleFilter)
        .sort((a, b) => (a.nextRunAt || Number.MAX_SAFE_INTEGER) - (b.nextRunAt || Number.MAX_SAFE_INTEGER));
      if (tasks.length === 0) {
        list.innerHTML = '<div class="empty">暂无日程</div>';
        return;
      }
      const groups = new Map();
      tasks.forEach((task) => {
        const key = dayGroup(task.nextRunAt);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(task);
      });
      let html = "";
      groups.forEach((items, group) => {
        html += '<div class="schedule-group"><div class="group-title">' + escapeHtml(group) + '</div>';
        items.forEach((task) => {
          const source = sourceForTask(task);
          const sourceText = source === "assistant" ? "个人助手" : "微信 · YxY";
          const detail = task.schedule && task.schedule.kind === "daily" ? "每天" : (task.schedule && task.schedule.kind === "weekly" ? "每周" : "一次");
          html += '<div class="schedule-row">' +
            '<div class="schedule-time">' + escapeHtml(task.nextRunAt ? fmtTime(task.nextRunAt) : "—") + '</div>' +
            '<div class="schedule-main"><div class="schedule-title">' + escapeHtml(task.title) + '</div><div class="schedule-detail">' + escapeHtml(detail) + '</div></div>' +
            '<div class="schedule-source ' + source + '">' + escapeHtml(sourceText) + '</div>' +
          '</div>';
        });
        html += '</div>';
      });
      list.innerHTML = html;
    }

    ${reminderScript}
    ${memoScript}
    ${calendarScript}
    ${clockScript}

    // Apple Watch / macOS Clock Timer rendering & controls
    const RING_CIRCUMFERENCE = 2 * Math.PI * 84;
    function renderIdleTimerPreview() {
      const ms = selectedTimerMinutes * 60_000;
      const digits = $("timerPreviewTime");
      digits.textContent = fmtDurationMs(ms);
      digits.classList.toggle("long", selectedTimerMinutes >= 60);
      const frac = Math.max(0.06, Math.min(1, selectedTimerMinutes / 60));
      $("timerRingIdle").style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - frac));
      $("timerPresets").querySelectorAll(".timer-preset").forEach((btn) => {
        btn.setAttribute("aria-pressed", String(Number(btn.dataset.min) === selectedTimerMinutes));
      });
    }

    function renderTimer() {
      renderClockTimerPill();
      const timer = payload && payload.focusTimer;
      const isPaused = Boolean(timer && timer.active && timer.paused);
      const remMs = timer && timer.active
        ? (isPaused
            ? Math.max(0, Number(timer.remainingMs || 0))
            : (timer.endAt ? Math.max(0, timer.endAt - Date.now()) : Math.max(0, Number(timer.remainingMs || 0))))
        : 0;
      const active = Boolean(timer && timer.active && (isPaused || remMs > 0));

      $("timerRunningView").hidden = !active;
      $("timerIdleView").hidden = active;

      if (!active) {
        renderIdleTimerPreview();
        return;
      }

      const totalMs = Math.max(remMs, (Number(timer.durationMinutes) || 25) * 60_000, 1000);
      const ratio = Math.max(0, Math.min(1, remMs / totalMs));
      const ring = $("timerRingProgress");
      ring.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - ratio));
      ring.classList.toggle("urgent", !isPaused && remMs <= 60_000);
      ring.classList.toggle("paused", isPaused);

      const digits = $("timerTime");
      digits.textContent = fmtDurationMs(remMs);
      digits.classList.toggle("long", remMs >= 3_600_000);
      $("timerLabel").textContent = timer.label || "";

      const etaPill = $("timerEtaPill");
      etaPill.classList.toggle("paused", isPaused);
      if (isPaused) {
        etaPill.textContent = "⏸ 已暂停";
      } else {
        const endTs = timer.endAt || (Date.now() + remMs);
        etaPill.textContent = "🔔 预计 " + fmtTime(endTs) + " 结束";
      }
      $("btnPauseTimer").textContent = isPaused ? "继续" : "暂停";
    }

    function startSelectedTimer() {
      const mins = Math.max(1, Math.min(240, Math.round(selectedTimerMinutes || 25)));
      const label = $("customTimerLabel").value.trim() || (mins + " 分钟专注");
      $("customTimerLabel").value = "";
      void bridge.setFocusTimer(mins, label);
    }

    $("btnTimerMinus").onclick = (event) => {
      const step = event.shiftKey ? 1 : 5;
      selectedTimerMinutes = Math.max(1, selectedTimerMinutes - step);
      renderIdleTimerPreview();
    };
    $("btnTimerPlus").onclick = (event) => {
      const step = event.shiftKey ? 1 : 5;
      selectedTimerMinutes = Math.min(240, selectedTimerMinutes + step);
      renderIdleTimerPreview();
    };
    $("timerPresets").addEventListener("click", (event) => {
      const btn = event.target.closest(".timer-preset");
      if (!btn) return;
      selectedTimerMinutes = Number(btn.dataset.min) || 25;
      renderIdleTimerPreview();
    });
    $("customTimerLabel").addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.isComposing) {
        event.preventDefault();
        startSelectedTimer();
      }
    });
    $("btnStartCustomTimer").onclick = () => startSelectedTimer();
    $("btnCancelTimer").onclick = () => void bridge.setFocusTimer(0);
    $("btnPauseTimer").onclick = () => void bridge.pauseFocusTimer();
    $("btnExtendTimer").onclick = () => void bridge.extendFocusTimer(5);
    renderIdleTimerPreview();

    // Font zoom (0.8 - 1.4, driven by --memo-scale)
    function paintFontScale(scale) {
      const clamped = Math.round(Math.max(0.8, Math.min(1.4, Number(scale) || 1)) * 100) / 100;
      currentFontScale = clamped;
      $("paneMemos").style.setProperty("--memo-scale", String(clamped));
      $("btnZoomReset").textContent = Math.round(clamped * 100) + "%";
    }
    function setFontScale(scale) {
      paintFontScale(scale);
      bridge.setOptions({ fontScale: currentFontScale });
    }
    function adjustFontScale(delta) {
      setFontScale(currentFontScale + delta);
    }
    $("btnZoomOut").onclick = () => adjustFontScale(-0.1);
    $("btnZoomReset").onclick = () => setFontScale(1);
    $("btnZoomIn").onclick = () => adjustFontScale(0.1);

    let lastWheelZoomAt = 0;
    document.addEventListener("wheel", (event) => {
      if (!(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      const now = Date.now();
      if (now - lastWheelZoomAt < 110) return;
      lastWheelZoomAt = now;
      adjustFontScale(event.deltaY < 0 ? 0.1 : -0.1);
    }, { passive: false });

    // Background transparency slider (preview without IPC or disk writes)
    const transparency = $("transparency");
    let previewingTransparency = false;
    function paintTransparency(percent) {
      document.body.style.setProperty("--paper-alpha", String(1 - percent / 100));
      transparency.value = String(percent);
      $("transparencyValue").value = percent + "%";
    }
    transparency.oninput = () => {
      previewingTransparency = transparency.valueAsNumber !== payload?.state.backgroundTransparency;
      paintTransparency(transparency.valueAsNumber);
    };
    transparency.onpointercancel = () => {
      previewingTransparency = false;
      if (payload) paintTransparency(payload.state.backgroundTransparency);
    };
    transparency.onchange = () => {
      previewingTransparency = false;
      bridge.setOptions({ backgroundTransparency: transparency.valueAsNumber });
    };

    function renderAll(next) {
      payload = next;
      if (!payload) return;
      document.body.setAttribute("data-light", payload.isLight ? "true" : "false");
      const state = payload.state || {};
      if (!previewingTransparency) paintTransparency(state.backgroundTransparency ?? 75);
      paintFontScale(state.fontScale ?? 1);
      shell.dataset.layout = state.layoutMode === "overview" ? "overview" : "sticky";
      syncBoardHeader(state);
      switchTab(state.activeTab || "memos");
      $("pinCheck").textContent = state.pinned ? "✓" : "";
      $("topCheck").textContent = state.alwaysOnTop ? "✓" : "";
      $("btnLayoutLabel").textContent = shell.dataset.layout === "overview" ? "收起为便签" : "展开桌面看板";
      renderSchedule();
      renderMemos();
      renderBoardClock();
      renderCalendar();
      renderTimer();
    }

    document.querySelectorAll(".tab").forEach((button) => {
      button.onclick = () => { showNavigation(false); bridge.setOptions({ tab: button.dataset.tab }); };
    });
    document.querySelectorAll("[data-schedule-filter]").forEach((button) => {
      button.onclick = () => {
        scheduleFilter = button.dataset.scheduleFilter;
        document.querySelectorAll("[data-schedule-filter]").forEach((item) => item.classList.toggle("active", item === button));
        renderSchedule();
        renderCalendar();
      };
    });
    document.querySelectorAll("[data-panel-size]").forEach((button) => {
      button.onclick = () => {
        showMenu(false);
        bridge.setOptions({ tab: "memos", layoutMode: "sticky", panelSize: button.dataset.panelSize });
      };
    });

    $("btnCalendar").onclick = () => {
      const open = shell.classList.toggle("calendar-open");
      $("btnCalendar").textContent = open ? "清单" : "月历";
      $("btnCalendar").setAttribute("aria-pressed", String(open));
      if (open) renderCalendar();
    };
    $("btnMemoNav").onclick = () => showNavigation(!shell.classList.contains("navigating"));
    $("btnMemoSettings").onclick = $("btnMore").onclick = () => showMenu($("moreMenu").classList.contains("hidden"));
    $("btnCompose").onclick = () => showComposer(true);
    $("paneMemos").addEventListener("click", (event) => {
      if (event.target.matches("#memoList, .empty")) showComposer(true);
    });
    $("btnLayout").onclick = () => {
      showMenu(false);
      const nextMode = shell.dataset.layout === "overview" ? "sticky" : "overview";
      bridge.setOptions({ tab: "memos", layoutMode: nextMode });
    };
    window.addEventListener("blur", () => { showNavigation(false); showMenu(false); });
    document.addEventListener("click", (event) => {
      if (!event.target.closest("#moreMenu, #btnMore, #btnMemoSettings")) showMenu(false);
      if (!event.target.closest("#btnMemoNav, .toolbar")) showNavigation(false);
    });
    $("btnPin").onclick = () => bridge.setOptions({ pinned: !(payload && payload.state && payload.state.pinned) });
    $("btnTop").onclick = () => bridge.setOptions({ alwaysOnTop: !(payload && payload.state && payload.state.alwaysOnTop) });
    $("btnMain").onclick = $("btnToolbarMain").onclick = () => bridge.openMainAssistant();
    $("btnClose").onclick = () => bridge.hideBoard();

    document.addEventListener("keydown", (event) => {
      if (event.defaultPrevented || event.isComposing) return;
      const activeTag = (document.activeElement && document.activeElement.tagName) || "";
      const typingInInput = activeTag === "INPUT" || activeTag === "TEXTAREA" || activeTag === "SELECT";

      if (event.metaKey || event.ctrlKey) {
        const key = event.key;
        if (key.toLowerCase() === "n" && shell.dataset.tab === "memos") {
          event.preventDefault();
          showComposer(true);
          return;
        }
        if (key.toLowerCase() === "f" && shell.dataset.tab === "memos" && !memoDetail.isOpen()) {
          event.preventDefault();
          if (typeof memoSearch !== "undefined") memoSearch.toggle(true);
          return;
        }
        if (key.toLowerCase() === "z" && !event.shiftKey && !typingInInput && shell.dataset.tab === "memos") {
          if (typeof memoUndo !== "undefined" && memoUndo.hasPending()) {
            event.preventDefault();
            void memoUndo.trigger();
            return;
          }
        }
        if (key === "=" || key === "+") {
          event.preventDefault();
          adjustFontScale(0.1);
          return;
        }
        if (key === "-" || key === "_") {
          event.preventDefault();
          adjustFontScale(-0.1);
          return;
        }
        if (key === "0") {
          event.preventDefault();
          setFontScale(1);
          return;
        }
        if (key.toLowerCase() === "s" && memoDetail.isOpen()) {
          event.preventDefault();
          void memoDetail.saveAndClose();
          return;
        }
      }

      if (
        !typingInInput &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        shell.dataset.tab === "memos" &&
        !memoDetail.isOpen() &&
        !reminderPicker.isOpen() &&
        !emojiPicker.isOpen() &&
        $("moreMenu").classList.contains("hidden") &&
        typeof handleMemoListKeydown === "function"
      ) {
        if (handleMemoListKeydown(event)) return;
      }

      if (event.key !== "Escape") return;
      if (reminderPicker.isOpen()) {
        event.preventDefault();
        reminderPicker.close(true);
      } else if (emojiPicker.isOpen()) {
        event.preventDefault();
        emojiPicker.close(true);
      } else if (typeof memoCtxMenu !== "undefined" && memoCtxMenu.isOpen()) {
        event.preventDefault();
        memoCtxMenu.close();
      } else if (!$("moreMenu").classList.contains("hidden")) {
        showMenu(false);
        $(shell.dataset.tab === "memos" ? "btnMemoSettings" : "btnMore").focus();
      } else if (shell.classList.contains("navigating")) {
        showNavigation(false);
      } else if (!$("cityForm").classList.contains("hidden")) {
        $("cityCancel").click();
      } else if (memoDetail.isOpen()) {
        void memoDetail.close();
      } else if (typeof memoSearch !== "undefined" && memoSearch.isOpen()) {
        memoSearch.toggle(false);
      } else if ($("paneMemos").classList.contains("composing")) {
        showComposer(false);
      } else if (payload && !payload.state.pinned) {
        bridge.hideBoard();
      }
    });

    bridge.onSync((data) => renderAll(data));
    bridge.getInitialState().then((data) => renderAll(data));

    let minute = Math.floor(Date.now() / 60000);
    setInterval(() => {
      renderTimer();
      const next = Math.floor(Date.now() / 60000);
      if (minute === next || !payload) return;
      const crossedMidnight = new Date(minute * 60000).toDateString() !== new Date().toDateString();
      minute = next;
      renderBoardClock();
      renderMemos();
      if (crossedMidnight) { renderCalendar(); renderSchedule(); }
    }, 1000);
  </script>
</body>
</html>
`;

export class PetBoardManager {
  private win: BrowserWindow | null = null;
  private readyPromise: Promise<boolean> | null = null;
  private destroyed = false;
  private state: PetBoardState;
  private savedLayout: PersistedPetBoardLayout;
  private uiSkin: UiSkinId = "obsidian";
  private programmaticResizeUntil = 0;

  private readonly loadLayout: () => PersistedPetBoardLayout | null;
  private readonly saveLayout: (layout: PersistedPetBoardLayout) => void;
  private readonly getAnchorBounds: () => { x: number; y: number; width: number; height: number } | null;
  private readonly buildSyncPayload: () => Omit<PetBoardSyncPayload, "state" | "isLight">;
  private readonly onStateChanged?: (state: PetBoardState) => void;
  private readonly onOpenMainAssistant: () => void;
  private readonly onUpsertMemo: (input: Record<string, unknown>) => Promise<unknown> | unknown;
  private readonly onToggleMemoDone: (id: string, done?: boolean) => Promise<unknown> | unknown;
  private readonly onSnoozeMemo: (id: string, minutes: number) => Promise<unknown> | unknown;
  private readonly onDeleteMemo: (id: string) => Promise<unknown> | unknown;
  private readonly onReorderMemos?: (orderedIds: string[]) => Promise<unknown> | unknown;
  private readonly onSetFocusTimer: (minutes: number, label?: string) => Promise<unknown> | unknown;
  private readonly onPauseFocusTimer?: () => Promise<unknown> | unknown;
  private readonly onExtendFocusTimer?: (deltaMinutes: number) => Promise<unknown> | unknown;

  constructor(opts: {
    initialSkin?: UiSkinId;
    loadLayout: () => PersistedPetBoardLayout | null;
    saveLayout: (layout: PersistedPetBoardLayout) => void;
    getAnchorBounds: () => { x: number; y: number; width: number; height: number } | null;
    buildSyncPayload: () => Omit<PetBoardSyncPayload, "state" | "isLight">;
    onStateChanged?: (state: PetBoardState) => void;
    onOpenMainAssistant: () => void;
    onUpsertMemo: (input: Record<string, unknown>) => Promise<unknown> | unknown;
    onToggleMemoDone: (id: string, done?: boolean) => Promise<unknown> | unknown;
    onSnoozeMemo: (id: string, minutes: number) => Promise<unknown> | unknown;
    onDeleteMemo: (id: string) => Promise<unknown> | unknown;
    onReorderMemos?: (orderedIds: string[]) => Promise<unknown> | unknown;
    onSetFocusTimer: (minutes: number, label?: string) => Promise<unknown> | unknown;
    onPauseFocusTimer?: () => Promise<unknown> | unknown;
    onExtendFocusTimer?: (deltaMinutes: number) => Promise<unknown> | unknown;
  }) {
    this.uiSkin = opts.initialSkin || "obsidian";
    this.loadLayout = opts.loadLayout;
    this.saveLayout = opts.saveLayout;
    this.getAnchorBounds = opts.getAnchorBounds;
    this.buildSyncPayload = opts.buildSyncPayload;
    this.onStateChanged = opts.onStateChanged;
    this.onOpenMainAssistant = opts.onOpenMainAssistant;
    this.onUpsertMemo = opts.onUpsertMemo;
    this.onToggleMemoDone = opts.onToggleMemoDone;
    this.onSnoozeMemo = opts.onSnoozeMemo;
    this.onDeleteMemo = opts.onDeleteMemo;
    this.onReorderMemos = opts.onReorderMemos;
    this.onSetFocusTimer = opts.onSetFocusTimer;
    this.onPauseFocusTimer = opts.onPauseFocusTimer;
    this.onExtendFocusTimer = opts.onExtendFocusTimer;

    this.savedLayout = this.loadLayout() || {};
    const rawTab = (this.savedLayout as { activeTab?: unknown }).activeTab;
    this.state = {
      visible: false,
      pinned: Boolean(this.savedLayout.pinned),
      alwaysOnTop: this.savedLayout.alwaysOnTop !== false,
      backgroundTransparency: normalizeTransparency(
        this.savedLayout.backgroundTransparency,
        DEFAULT_PET_BOARD_STATE.backgroundTransparency,
      ),
      activeTab: normalizeTab(rawTab, DEFAULT_PET_BOARD_STATE.activeTab),
      fontScale: normalizeFontScale(
        this.savedLayout.fontScale,
        DEFAULT_PET_BOARD_STATE.fontScale,
      ),
      boardTitle: normalizeBoardTitle(
        this.savedLayout.boardTitle,
        DEFAULT_PET_BOARD_STATE.boardTitle,
      ),
      boardEmoji: normalizeBoardEmoji(
        this.savedLayout.boardEmoji,
        DEFAULT_PET_BOARD_STATE.boardEmoji,
      ),
      layoutMode: normalizeLayoutMode(
        this.savedLayout.layoutMode,
        DEFAULT_PET_BOARD_STATE.layoutMode,
      ),
    };

    this.registerIpc();
  }

  private registerIpc(): void {
    ipcMain.handle("studio-pet-board:getState", () => this.makeFullPayload());
    ipcMain.handle("studio-pet-board:setOptions", async (_e, patch) => {
      return this.setOptions(patch || {});
    });
    ipcMain.handle("studio-pet-board:upsertMemo", async (_e, input) => {
      const res = await this.onUpsertMemo?.(input || {});
      this.pushSync();
      return res;
    });
    ipcMain.handle("studio-pet-board:toggleMemoDone", async (_e, id: string, done?: boolean) => {
      const res = await this.onToggleMemoDone?.(id, done);
      this.pushSync();
      return res;
    });
    ipcMain.handle("studio-pet-board:snoozeMemo", async (_e, id: string, minutes: number) => {
      const res = await this.onSnoozeMemo?.(id, minutes);
      this.pushSync();
      return res;
    });
    ipcMain.handle("studio-pet-board:deleteMemo", async (_e, id: string) => {
      const res = await this.onDeleteMemo?.(id);
      this.pushSync();
      return res;
    });
    ipcMain.handle("studio-pet-board:reorderMemos", async (_e, orderedIds: string[]) => {
      const res = await this.onReorderMemos?.(Array.isArray(orderedIds) ? orderedIds : []);
      this.pushSync();
      return res;
    });
    ipcMain.handle("studio-pet-board:setFocusTimer", async (_e, minutes: number, label?: string) => {
      const res = await this.onSetFocusTimer?.(minutes, label);
      this.pushSync();
      return res;
    });
    ipcMain.handle("studio-pet-board:pauseFocusTimer", async () => {
      const res = await this.onPauseFocusTimer?.();
      this.pushSync();
      return res ?? { ok: false };
    });
    ipcMain.handle("studio-pet-board:extendFocusTimer", async (_e, deltaMinutes: number) => {
      const res = await this.onExtendFocusTimer?.(deltaMinutes);
      this.pushSync();
      return res ?? { ok: false };
    });
    ipcMain.on("studio-pet-board:openMainAssistant", () => {
      this.onOpenMainAssistant?.();
    });
    ipcMain.on("studio-pet-board:hide", () => {
      this.hide();
    });
  }

  getState(): PetBoardState {
    return { ...this.state };
  }

  async captureOwnWindow(): Promise<Buffer | null> {
    if (!this.win || this.win.isDestroyed()) return null;
    try {
      return (await this.win.webContents.capturePage()).toPNG();
    } catch {
      return null;
    }
  }

  private makeFullPayload(): PetBoardSyncPayload {
    const isLight = this.uiSkin === "mist" || this.uiSkin === "latte";
    return {
      ...this.buildSyncPayload(),
      state: this.getState(),
      isLight,
      weatherCity: this.savedLayout.weatherCity,
    };
  }

  private persistLayoutFromWindow(includePosition = this.state.pinned): void {
    const {
      pinned,
      alwaysOnTop,
      activeTab,
      backgroundTransparency,
      fontScale,
      boardTitle,
      boardEmoji,
      layoutMode,
    } = this.state;
    const winBounds = this.win && !this.win.isDestroyed() ? this.win.getBounds() : null;
    const next: PersistedPetBoardLayout = {
      ...this.savedLayout,
      pinned,
      alwaysOnTop,
      activeTab,
      backgroundTransparency,
      fontScale,
      boardTitle,
      boardEmoji,
      layoutMode,
    };
    if (winBounds) {
      if (includePosition) {
        next.x = winBounds.x;
        next.y = winBounds.y;
      }
      next.width = winBounds.width;
      next.height = winBounds.height;
      if (activeTab === "memos") {
        if (layoutMode === "overview") {
          next.overviewWidth = winBounds.width;
          next.overviewHeight = winBounds.height;
        } else {
          next.stickyWidth = winBounds.width;
          next.stickyHeight = winBounds.height;
        }
      } else if (activeTab === "schedule") {
        next.scheduleWidth = winBounds.width;
        next.scheduleHeight = winBounds.height;
      }
    }
    this.savedLayout = next;
    this.saveLayout(this.savedLayout);
  }

  private desiredSizeFor(tab: PetBoardTab, layoutMode: PetBoardLayoutMode): { width: number; height: number } {
    if (tab === "timer") {
      return { width: PANEL_SIZES.timer.width, height: PANEL_SIZES.timer.height };
    }
    if (tab === "schedule") {
      const width = this.savedLayout.scheduleWidth ?? PANEL_SIZES.schedule.width;
      const height = this.savedLayout.scheduleHeight ?? PANEL_SIZES.schedule.height;
      return {
        width: Math.max(320, Math.min(1280, width)),
        height: Math.max(245, Math.min(1000, height)),
      };
    }
    if (layoutMode === "overview") {
      const width = Math.max(660, this.savedLayout.overviewWidth ?? PANEL_SIZES.overview.width);
      const height = Math.max(520, this.savedLayout.overviewHeight ?? PANEL_SIZES.overview.height);
      return {
        width: Math.min(1280, width),
        height: Math.min(1000, height),
      };
    }
    const width = this.savedLayout.stickyWidth ?? this.savedLayout.width ?? PANEL_SIZES.standard.width;
    const height = this.savedLayout.stickyHeight ?? this.savedLayout.height ?? PANEL_SIZES.standard.height;
    return {
      width: Math.max(300, Math.min(1280, width)),
      height: Math.max(245, Math.min(1000, height)),
    };
  }

  private applyProgrammaticBounds(x: number, y: number, width: number, height: number): void {
    if (!this.win || this.win.isDestroyed()) return;
    this.programmaticResizeUntil = Date.now() + 150;
    this.win.setBounds(this.clampBounds(x, y, width, height), false);
  }

  private computeInitialBounds(): { x: number; y: number; width: number; height: number } {
    const { width, height } = this.desiredSizeFor(this.state.activeTab, this.state.layoutMode);

    if (
      this.state.pinned &&
      typeof this.savedLayout.x === "number" &&
      typeof this.savedLayout.y === "number"
    ) {
      return this.clampBounds(this.savedLayout.x, this.savedLayout.y, width, height);
    }

    const anchor = this.getAnchorBounds();
    if (anchor) {
      const display = screen.getDisplayMatching(anchor) || screen.getPrimaryDisplay();
      const area = display.workArea;
      const preferLeftX = anchor.x - width - 10;
      const x =
        preferLeftX >= area.x + 8
          ? preferLeftX
          : Math.min(area.x + area.width - width - 12, anchor.x + anchor.width + 10);
      const y = anchor.y + anchor.height - height;
      return this.clampBounds(x, y, width, height);
    }

    const area = screen.getPrimaryDisplay().workArea;
    return this.clampBounds(
      area.x + area.width - width - 24,
      area.y + area.height - height - 24,
      width,
      height,
    );
  }

  private clampBounds(x: number, y: number, width: number, height: number) {
    try {
      const display =
        screen.getDisplayMatching({ x: Math.round(x), y: Math.round(y), width, height }) ||
        screen.getPrimaryDisplay();
      const area = display.workArea;
      width = Math.min(width, area.width - 16);
      height = Math.min(height, area.height - 16);
      return {
        x: Math.max(area.x + 8, Math.min(area.x + area.width - width - 8, Math.round(x))),
        y: Math.max(area.y + 8, Math.min(area.y + area.height - height - 8, Math.round(y))),
        width,
        height,
      };
    } catch {
      return { x: 100, y: 100, width, height };
    }
  }

  private ensureWindow(): Promise<boolean> {
    if (this.destroyed) return Promise.resolve(false);
    if (this.win && !this.win.isDestroyed() && this.readyPromise) {
      return this.readyPromise;
    }

    const bounds = this.computeInitialBounds();
    const win = new BrowserWindow({
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      minWidth: 300,
      minHeight: 245,
      maxWidth: 1280,
      maxHeight: 1000,
      frame: false,
      transparent: true,
      backgroundColor: "#00000000",
      resizable: true,
      movable: true,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: this.state.alwaysOnTop,
      hasShadow: false,
      show: false,
      webPreferences: {
        preload: PET_BOARD_PRELOAD_PATH,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    if (process.platform === "darwin") {
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
      if (this.state.alwaysOnTop) {
        win.setAlwaysOnTop(true, "floating", 1);
      }
    }

    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (e) => e.preventDefault());

    win.on("moved", () => {
      if (this.state.pinned) this.persistLayoutFromWindow(true);
    });
    win.on("resized", () => {
      if (Date.now() < this.programmaticResizeUntil) return;
      // Persist width & height regardless of pinned state so user sizing is never lost.
      this.persistLayoutFromWindow(this.state.pinned);
    });
    win.on("closed", () => {
      if (this.win === win) {
        this.win = null;
        this.readyPromise = null;
        this.state.visible = false;
        this.onStateChanged?.(this.getState());
      }
    });

    this.win = win;
    const dataUrl = `data:text/html;charset=utf-8,${encodeURIComponent(PET_BOARD_HTML)}`;
    this.readyPromise = win
      .loadURL(dataUrl)
      .then(() => true)
      .catch(() => false);
    return this.readyPromise;
  }

  async open(opts?: {
    tab?: PetBoardTab;
    pinned?: boolean;
    toggle?: boolean;
  }): Promise<PetBoardState> {
    if (this.destroyed) return this.getState();

    const nextTab = opts?.tab ? normalizeTab(opts.tab, this.state.activeTab) : undefined;
    if (
      opts?.toggle &&
      this.state.visible &&
      this.win &&
      !this.win.isDestroyed() &&
      this.win.isVisible() &&
      (!nextTab || nextTab === this.state.activeTab) &&
      opts.pinned === undefined
    ) {
      this.hide();
      return this.getState();
    }

    if (nextTab) this.selectTab(nextTab);
    if (typeof opts?.pinned === "boolean") this.state.pinned = opts.pinned;

    const ok = await this.ensureWindow();
    if (!ok || !this.win || this.win.isDestroyed()) return this.getState();

    if (!this.state.pinned && !this.win.isVisible()) {
      const b = this.computeInitialBounds();
      this.applyProgrammaticBounds(b.x, b.y, b.width, b.height);
    }

    this.applyWindowFlags();
    this.state.visible = true;
    this.persistLayoutFromWindow(this.state.pinned);
    this.pushSync();
    this.win.show();
    this.win.focus();
    this.onStateChanged?.(this.getState());
    return this.getState();
  }

  private snapshotCurrentModeSize(): void {
    if (!this.win || this.win.isDestroyed()) return;
    const { width, height } = this.win.getBounds();
    if (this.state.activeTab === "memos") {
      if (this.state.layoutMode === "overview") {
        this.savedLayout.overviewWidth = width;
        this.savedLayout.overviewHeight = height;
      } else {
        this.savedLayout.stickyWidth = width;
        this.savedLayout.stickyHeight = height;
      }
    } else if (this.state.activeTab === "schedule") {
      this.savedLayout.scheduleWidth = width;
      this.savedLayout.scheduleHeight = height;
    }
  }

  private selectTab(tab: PetBoardTab): void {
    const nextTab = normalizeTab(tab, this.state.activeTab);
    if (nextTab === this.state.activeTab) return;
    this.snapshotCurrentModeSize();
    this.state.activeTab = nextTab;
    const size = this.desiredSizeFor(nextTab, this.state.layoutMode);
    if (this.win && !this.win.isDestroyed()) {
      const { x, y } = this.win.getBounds();
      this.applyProgrammaticBounds(x, y, size.width, size.height);
    } else {
      this.savedLayout.width = size.width;
      this.savedLayout.height = size.height;
    }
  }

  async setOptions(patch: PetBoardOptions): Promise<PetBoardState> {
    if (typeof patch.pinned === "boolean") this.state.pinned = patch.pinned;
    if (typeof patch.alwaysOnTop === "boolean") this.state.alwaysOnTop = patch.alwaysOnTop;
    this.state.backgroundTransparency = normalizeTransparency(
      patch.backgroundTransparency,
      this.state.backgroundTransparency,
    );
    this.state.fontScale = normalizeFontScale(patch.fontScale, this.state.fontScale);
    if (typeof patch.boardTitle === "string") {
      this.state.boardTitle = normalizeBoardTitle(patch.boardTitle, this.state.boardTitle);
    }
    if (typeof patch.boardEmoji === "string") {
      this.state.boardEmoji = normalizeBoardEmoji(patch.boardEmoji, this.state.boardEmoji);
    }
    if (typeof patch.weatherCity === "string") {
      this.savedLayout.weatherCity = patch.weatherCity.trim().slice(0, 48);
    }

    if (patch.tab) {
      this.selectTab(patch.tab);
    }

    const prevLayoutMode = this.state.layoutMode;
    let appliedSizePreset = false;

    if (patch.panelSize) {
      if (patch.panelSize === "overview") {
        if (prevLayoutMode !== "overview") this.snapshotCurrentModeSize();
        this.state.layoutMode = "overview";
        const size = {
          width: Math.max(660, this.savedLayout.overviewWidth ?? PANEL_SIZES.overview.width),
          height: Math.max(520, this.savedLayout.overviewHeight ?? PANEL_SIZES.overview.height),
        };
        this.savedLayout.overviewWidth = size.width;
        this.savedLayout.overviewHeight = size.height;
        if (this.win && !this.win.isDestroyed()) {
          const { x, y } = this.win.getBounds();
          this.applyProgrammaticBounds(x, y, size.width, size.height);
        } else {
          this.savedLayout.width = size.width;
          this.savedLayout.height = size.height;
        }
        appliedSizePreset = true;
      } else if (
        patch.panelSize === "compact" ||
        patch.panelSize === "standard" ||
        patch.panelSize === "wide"
      ) {
        if (prevLayoutMode === "overview") this.snapshotCurrentModeSize();
        this.state.layoutMode = "sticky";
        const size = PANEL_SIZES[patch.panelSize];
        this.savedLayout.stickyWidth = size.width;
        this.savedLayout.stickyHeight = size.height;
        if (this.win && !this.win.isDestroyed()) {
          const { x, y } = this.win.getBounds();
          this.applyProgrammaticBounds(x, y, size.width, size.height);
        } else {
          this.savedLayout.width = size.width;
          this.savedLayout.height = size.height;
        }
        appliedSizePreset = true;
      }
    }

    if (!appliedSizePreset && (patch.layoutMode === "sticky" || patch.layoutMode === "overview")) {
      if (patch.layoutMode !== prevLayoutMode) {
        this.snapshotCurrentModeSize();
        this.state.layoutMode = patch.layoutMode;
        if (this.state.activeTab === "memos") {
          const size = this.desiredSizeFor("memos", this.state.layoutMode);
          if (this.win && !this.win.isDestroyed()) {
            const { x, y } = this.win.getBounds();
            this.applyProgrammaticBounds(x, y, size.width, size.height);
          } else {
            this.savedLayout.width = size.width;
            this.savedLayout.height = size.height;
          }
        }
      }
    }

    if (patch.visible === false) {
      this.persistLayoutFromWindow(this.state.pinned);
      this.hide();
      return this.getState();
    }
    if (patch.visible === true) {
      return this.open({ tab: this.state.activeTab, pinned: this.state.pinned });
    }

    this.applyWindowFlags();
    this.persistLayoutFromWindow(this.state.pinned);
    this.pushSync();
    this.onStateChanged?.(this.getState());
    return this.getState();
  }

  hide(): void {
    this.state.visible = false;
    if (this.win && !this.win.isDestroyed()) {
      this.win.hide();
    }
    this.onStateChanged?.(this.getState());
  }

  async restoreIfPinned(): Promise<void> {
    if (this.state.pinned) {
      await this.open({ pinned: true, tab: this.state.activeTab });
    }
  }

  private applyWindowFlags(): void {
    if (!this.win || this.win.isDestroyed()) return;
    const onTop = this.state.pinned ? this.state.alwaysOnTop : true;
    if (process.platform === "darwin") {
      this.win.setAlwaysOnTop(onTop, onTop ? "floating" : "normal", 1);
    } else {
      this.win.setAlwaysOnTop(onTop);
    }
  }

  syncSkin(skin: UiSkinId): void {
    this.uiSkin = skin;
    this.pushSync();
  }

  pushSync(): void {
    if (this.destroyed || !this.win || this.win.isDestroyed()) return;
    try {
      this.win.webContents.send("studio-pet-board:sync", this.makeFullPayload());
    } catch {
      // ignore transient window race
    }
  }

  destroy(): void {
    this.destroyed = true;
    ipcMain.removeHandler("studio-pet-board:getState");
    ipcMain.removeHandler("studio-pet-board:setOptions");
    ipcMain.removeHandler("studio-pet-board:upsertMemo");
    ipcMain.removeHandler("studio-pet-board:toggleMemoDone");
    ipcMain.removeHandler("studio-pet-board:snoozeMemo");
    ipcMain.removeHandler("studio-pet-board:deleteMemo");
    ipcMain.removeHandler("studio-pet-board:reorderMemos");
    ipcMain.removeHandler("studio-pet-board:setFocusTimer");
    ipcMain.removeHandler("studio-pet-board:pauseFocusTimer");
    ipcMain.removeHandler("studio-pet-board:extendFocusTimer");
    ipcMain.removeAllListeners("studio-pet-board:openMainAssistant");
    ipcMain.removeAllListeners("studio-pet-board:hide");
    if (this.win && !this.win.isDestroyed()) {
      this.win.destroy();
    }
    this.win = null;
  }
}
