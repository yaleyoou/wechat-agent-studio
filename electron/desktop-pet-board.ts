import path from "node:path";
import { fileURLToPath } from "node:url";
import { BrowserWindow, ipcMain, screen } from "electron";
import { memoStyle } from "./pet-board-memo-style.js";
import { memoHeader, memoScript, memoPopoverStyle } from "./pet-board-memo.js";
import { calendarMarkup, calendarScript, calendarStyle } from "./pet-board-calendar.js";
import { clockMarkup, clockScript, clockStyle } from "./pet-board-clock.js";
import { DEFAULT_PET_BOARD_STATE } from "../shared/types.js";
import type {
  AssistantMessage,
  DesktopPetFocusTimerSnapshot,
  MemoNote,
  PetBoardOptions,
  PetBoardState,
  PetBoardTab,
  ScheduledTask,
  UiSkinId,
} from "../shared/types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PET_BOARD_PRELOAD_PATH = path.resolve(__dirname, "./pet-board-preload.cjs");

function normalizeTransparency(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.min(100, Math.round(value)))
    : fallback;
}

export interface PersistedPetBoardLayout {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  pinned?: boolean;
  alwaysOnTop?: boolean;
  activeTab?: PetBoardTab;
  backgroundTransparency?: number;
  weatherCity?: string;
}

export interface PetBoardSyncPayload {
  state: PetBoardState;
  isLight: boolean;
  weatherCity?: string;
  petName: string;
  memos: MemoNote[];
  scheduledTasks: ScheduledTask[];
  assistantMessages: AssistantMessage[];
  assistantBusy: boolean;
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
    --paper: 22 22 22;
    --ink: 245 245 245;
    --paper-alpha: ${1 - DEFAULT_PET_BOARD_STATE.backgroundTransparency / 100};
    --bg: rgb(var(--paper) / var(--paper-alpha));
    --line: rgb(var(--ink) / min(.09, calc(.22 * var(--paper-alpha))));
    --line-strong: rgb(var(--ink) / min(.18, calc(.4 * var(--paper-alpha))));
    --surface-hover: rgb(var(--ink) / .1);
    --input: rgb(var(--paper) / calc(.32 * var(--paper-alpha)));
    --popover: rgb(var(--paper) / .96);
    --text: #f5f5f5;
    --secondary: #e3e3e3;
    --muted: #d1d1d1;
    --faint: #c5c5c5;
    --accent: #ff9700;
    --check-ink: #241805;
    --warning: #ffd078;
    --danger: #ff9494;
    --danger-soft: rgb(255 110 110 / .16);
    --halo-ink: 0 0 0;
    --halo: 0 1px 3px rgb(var(--halo-ink) / calc(1 - var(--paper-alpha))),
            0 0 1px rgb(var(--halo-ink) / calc(1 - var(--paper-alpha)));
    --ring-shadow: rgb(0 0 0 / .65);
  }
  body[data-light="true"] {
    color-scheme: light;
    --paper: 250 250 248;
    --ink: 30 30 30;
    --text: #191919;
    --secondary: #303030;
    --muted: #424242;
    --faint: #535353;
    --accent: #a95700;
    --check-ink: #fff;
    --warning: #884500;
    --danger: #b12028;
    --halo-ink: 255 255 255;
    --ring-shadow: rgb(255 255 255 / .85);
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
  .toolbar, .body, .pane, .scroll, .memo-row, .memo-compose, .chat-list, .chat-compose, .timer-pane {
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
    border-radius: 8px;
    text-shadow: var(--halo);
  }
  .toolbar {
    position: relative;
    height: 40px;
    display: flex;
    align-items: center;
    gap: 15px;
    padding: 0 10px 0 14px;
    border-bottom: 1px solid var(--line);
    -webkit-app-region: drag;
    flex-shrink: 0;
  }
  .tabs {
    display: flex;
    align-items: stretch;
    align-self: stretch;
    gap: 15px;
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
    font-size: 11.5px;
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
  }
  .tab:hover { color: var(--secondary); }
  .tab.active { color: var(--text); }
  .tab.active::after { background: var(--accent); }
  .toolbar-actions {
    display: flex;
    align-items: center;
    gap: 2px;
    margin-left: auto;
    -webkit-app-region: no-drag;
  }
  .tool-button {
    width: 26px;
    height: 26px;
    padding: 0;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--muted);
    cursor: pointer;
    font-size: 16px;
    line-height: 1;
  }
  .tool-button:hover { background: var(--surface-hover); color: var(--text); }
  .tool-button.close:hover { background: var(--danger-soft); color: var(--danger); }
  .more-menu {
    position: absolute;
    z-index: 10;
    top: 36px;
    max-height: calc(100% - 52px);
    overflow: auto;
    right: 12px;
    width: 178px;
    padding: 4px;
    -webkit-app-region: no-drag;
    text-shadow: none;
    border: 1px solid var(--line-strong);
    border-radius: 7px;
    background: var(--popover);
    box-shadow: 0 6px 20px rgb(0 0 0 / .16);
  }
  .hidden { display: none !important; }
  .transparency-control {
    display: grid;
    grid-template-columns: 1fr auto;
    padding: 4px 9px 3px;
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
  .menu-item {
    display: block;
    width: 100%;
    height: 25px;
    padding: 0 9px;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--secondary);
    cursor: pointer;
    font-size: 12px;
    text-align: left;
  }
  .menu-item:hover { background: var(--surface-hover); color: var(--text); }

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
    font-size: 11px;
  }
  .filter:hover { color: var(--secondary); }
  .filter.active { color: var(--text); }
  .schedule-list { padding: 2px 15px 18px; }
  .schedule-group { margin-top: 12px; }
  .group-title {
    height: 26px;
    display: flex;
    align-items: center;
    color: var(--muted);
    font-size: 10px;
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
    font-size: 10px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .schedule-source {
    color: var(--muted);
    font-size: 10px;
    white-space: nowrap;
  }
  .schedule-source.wechat { color: var(--secondary); }
  .schedule-source.assistant { color: var(--accent); }

  /* In memo mode only the individual panels carry colour. Keep all the
     chrome out of the flow so that hovering never moves a task. */
  .shell[data-tab="memos"] { background: transparent; box-shadow: none; text-shadow: none; }
  .shell[data-tab="memos"] .toolbar {
    display: none;
    position: absolute;
    z-index: 9;
    left: 14px;
    top: 47px;
    width: min(328px, calc(100% - 28px));
    padding: 0 6px 0 12px;
    background: var(--popover);
    border-radius: 7px;
    box-shadow: 0 3px 12px #0003;
    -webkit-app-region: no-drag;
  }
  .shell[data-tab="memos"].navigating .toolbar { display: flex; }
  .shell[data-tab="memos"] .more-menu { top: 47px; }
  .glass-panel {
    overflow: hidden;
    min-height: 0;
    min-width: 0;
    border-radius: 8px;
    background: var(--bg);
    box-shadow: inset 0 0 0 1px rgb(var(--ink) / min(.09, calc(.36 * var(--paper-alpha))));
  }
  #boardClock, #boardCalendar { display: none; }
  #paneMemos { position: relative; }
  #paneMemos:not(.composing) :is(.memo-compose, .custom-date) { display: none; }
  #paneMemos.composing .memo-compose { background: var(--popover); }
  #btnCalendar { margin-left: auto; color: var(--accent); }
  .shell[data-tab="schedule"].calendar-open .body { display: flex; flex-direction: column; }
  .shell[data-tab="schedule"].calendar-open #paneSchedule { flex: none; height: auto; }
  .shell[data-tab="schedule"].calendar-open #scheduleList { display: none; }
  .shell[data-tab="schedule"].calendar-open #boardCalendar {
    display: block; flex: 1; background: transparent; box-shadow: none; border-radius: 0;
  }
  @media (min-width: 640px) and (min-height: 470px) {
    .shell[data-tab="memos"] .body {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      grid-template-rows: 245px minmax(0, 1fr);
      gap: 2px;
    }
    .shell[data-tab="memos"] #boardClock { display: block; }
    .shell[data-tab="memos"] #boardCalendar { display: block; grid-column: 1 / -1; }
  }
  ${memoStyle}
  ${memoPopoverStyle}
  ${clockStyle}
  ${calendarStyle}

  .memo-compose {
    display: flex;
    align-items: center;
    gap: 7px;
    min-height: 42px;
    padding: 6px 16px 8px;
    border-top: 1px solid var(--line);
    flex-shrink: 0;
  }
  .memo-input {
    min-width: 0;
    flex: 1;
    height: 28px;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--text);
    font-size: 13px;
  }
  .memo-input::placeholder { color: var(--muted); }
  .memo-input:focus { outline: none; }
  .remind-select {
    width: 75px;
    height: 26px;
    padding: 0 2px;
    border: 0;
    background: transparent;
    color: var(--muted);
    cursor: pointer;
    font-size: 10px;
  }
  .memo-save {
    width: 25px;
    height: 25px;
    padding: 0;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--secondary);
    cursor: pointer;
    font-size: 14px;
  }
  .memo-save:hover { background: var(--surface-hover); color: var(--accent); }
  .custom-date {
    display: none;
    position: absolute;
    right: 45px;
    bottom: 45px;
    z-index: 5;
    height: 28px;
    padding: 0 5px;
    border: 1px solid var(--line-strong);
    border-radius: 5px;
    background: var(--popover);
    color: var(--secondary);
    font-size: 11px;
  }
  .custom-date.show { display: block; }
  .chat-list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 14px;
    scrollbar-width: thin;
    scrollbar-color: var(--line-strong) transparent;
  }
  .chat-list::-webkit-scrollbar { width: 6px; }
  .chat-list::-webkit-scrollbar-thumb { background: var(--line-strong); border-radius: 99px; }
  .message {
    max-width: 88%;
    margin-bottom: 16px;
    color: var(--secondary);
    font-size: 12px;
    line-height: 1.6;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .message.user {
    margin-left: auto;
    padding: 7px 9px;
    border-left: 2px solid var(--accent);
    color: var(--text);
  }
  .message.assistant { padding-left: 9px; border-left: 1px solid var(--line-strong); }
  .message.system {
    max-width: 100%;
    padding: 6px 8px;
    border: 1px solid var(--line);
    color: var(--muted);
    font-size: 10.5px;
  }
  .message-actions { display: flex; gap: 5px; margin-top: 5px; flex-wrap: wrap; }
  .message-action { color: var(--muted); font-size: 10px; }
  .chat-compose {
    display: flex;
    align-items: flex-end;
    gap: 7px;
    padding: 9px 12px 11px;
    border-top: 1px solid var(--line);
    flex-shrink: 0;
  }
  .chat-input {
    min-width: 0;
    min-height: 29px;
    max-height: 96px;
    flex: 1;
    padding: 6px 8px;
    resize: none;
    border: 1px solid var(--line);
    border-radius: 5px;
    background: var(--input);
    color: var(--text);
    font-size: 11.5px;
    line-height: 1.45;
  }
  .chat-input:focus { border-color: var(--accent); outline: none; }
  .chat-input::placeholder { color: var(--muted); }
  .send {
    height: 25px;
    padding: 0 9px;
    border: 1px solid var(--line-strong);
    border-radius: 5px;
    background: transparent;
    color: var(--secondary);
    cursor: pointer;
    font-size: 10.5px;
  }
  .send:hover { border-color: var(--accent); color: var(--accent); }
  .send.busy { border-color: var(--warning); color: var(--warning); }

  .timer-pane { padding: 24px 15px 15px; overflow-y: auto; }
  .timer-value {
    color: var(--text);
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 54px;
    font-weight: 500;
    letter-spacing: -0.07em;
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }
  .timer-label {
    min-height: 18px;
    margin-top: 8px;
    color: var(--muted);
    font-size: 11px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .timer-status {
    margin-top: 4px;
    color: var(--faint);
    font-size: 10px;
  }
  .timer-rule { height: 1px; margin: 22px 0 15px; background: var(--line); }
  .timer-caption { color: var(--muted); font-size: 10px; }
  .timer-presets { display: flex; gap: 6px; margin-top: 8px; }
  .timer-preset {
    height: 30px;
    flex: 1;
    border: 1px solid var(--line);
    border-radius: 5px;
    background: transparent;
    color: var(--secondary);
    cursor: pointer;
    font-size: 10px;
  }
  .timer-preset:hover { border-color: var(--accent); color: var(--accent); }
  .timer-form { display: grid; grid-template-columns: 76px 1fr auto; gap: 6px; margin-top: 8px; }
  .timer-field {
    min-width: 0;
    height: 30px;
    padding: 0 7px;
    border: 1px solid var(--line);
    border-radius: 5px;
    background: var(--input);
    color: var(--secondary);
    font-size: 10.5px;
  }
  .timer-field:focus { border-color: var(--accent); outline: none; }
  .timer-start, .timer-cancel {
    height: 30px;
    padding: 0 9px;
    border: 1px solid var(--line-strong);
    border-radius: 5px;
    background: transparent;
    color: var(--secondary);
    cursor: pointer;
    font-size: 10.5px;
    white-space: nowrap;
  }
  .timer-start:hover { border-color: var(--accent); color: var(--accent); }
  .timer-cancel:hover { border-color: var(--danger); color: var(--danger); }
  .empty {
    padding: 20px 10px;
    color: var(--muted);
    font-size: 11px;
    text-align: center;
  }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { transition-duration: 0.01ms !important; }
  }
</style>
</head>
<body>
  <div class="shell">
    <header class="toolbar">
      <nav class="tabs" aria-label="桌宠工具">
        <button class="tab active" data-tab="schedule">日程</button>
        <button class="tab" data-tab="memos">便签 <span id="memoCount"></span></button>
        <button class="tab" data-tab="assistant">对话</button>
        <button class="tab" data-tab="timer">计时</button>
      </nav>
      <div class="toolbar-actions">
        <button class="tool-button" id="btnMore" title="更多" aria-controls="moreMenu" aria-expanded="false">…</button>
        <button class="tool-button close" id="btnClose" title="收起">×</button>
      </div>
    </header>
    <div class="more-menu hidden" id="moreMenu">
      <div class="transparency-control">
        <label for="transparency">背景透明度</label>
        <output id="transparencyValue" for="transparency"></output>
        <input id="transparency" type="range" min="0" max="100" step="1" />
      </div>
      <button class="menu-item" id="btnCompose">新建便签　⌘N</button>
      <button class="menu-item" id="btnLayout">展开桌面看板</button>
      <button class="menu-item" id="btnPin">固定到桌面</button>
      <button class="menu-item" id="btnTop">保持置顶</button>
      <button class="menu-item" id="btnMain">打开主窗口</button>
    </div>

    <main class="body">
      <section class="pane active" id="paneSchedule">
        <div class="filter-bar">
          <button class="filter active" data-schedule-filter="all">全部</button>
          <button class="filter" data-schedule-filter="wechat">微信</button>
          <button class="filter" data-schedule-filter="assistant">个人助手</button>
          <button class="filter" id="btnCalendar" aria-pressed="false">月历</button>
        </div>
        <div class="scroll schedule-list" id="scheduleList"></div>
      </section>

      <section class="pane glass-panel" id="paneMemos">
        ${memoHeader}
        <div class="scroll memo-list" id="memoList"></div>
        <div class="memo-compose">
          <button class="memo-save" id="cancelCompose" aria-label="取消新建">×</button>
          <input class="memo-input" id="memoTitleInput" placeholder="写一条便签…" autocomplete="off" />
          <select class="remind-select" id="remindSelect" aria-label="提醒时间">
            <option value="none">不提醒</option>
            <option value="15m">15 分钟</option>
            <option value="1h">1 小时</option>
            <option value="tonight">今晚 20:00</option>
            <option value="tomorrow">明早 09:00</option>
            <option value="custom">自定义</option>
          </select>
          <button class="memo-save" id="btnAddMemo" title="保存">↵</button>
        </div>
        <input class="custom-date" type="datetime-local" id="customDtInput" aria-label="自定义提醒时间" />
      </section>

      ${clockMarkup}
      <section id="boardCalendar" class="glass-panel" aria-label="日历">${calendarMarkup}</section>

      <section class="pane" id="paneAssistant">
        <div class="chat-list" id="chatList"></div>
        <div class="chat-compose">
          <textarea class="chat-input" id="chatInput" rows="1" placeholder="发消息…" aria-label="给个人助手发消息"></textarea>
          <button class="send" id="btnSendChat">发送</button>
        </div>
      </section>

      <section class="pane" id="paneTimer">
        <div class="timer-pane">
          <div class="timer-value" id="timerTime">00:00</div>
          <div class="timer-label" id="timerLabel"></div>
          <div class="timer-status" id="timerStatus">未开始</div>
          <div class="timer-rule"></div>
          <div class="timer-caption">快速开始</div>
          <div class="timer-presets">
            <button class="timer-preset" data-min="15">15 分钟</button>
            <button class="timer-preset" data-min="25">25 分钟</button>
            <button class="timer-preset" data-min="45">45 分钟</button>
            <button class="timer-preset" data-min="60">60 分钟</button>
          </div>
          <div class="timer-form">
            <input class="timer-field" type="number" min="1" max="240" value="25" id="customMinInput" aria-label="分钟数" />
            <input class="timer-field" type="text" id="customTimerLabel" placeholder="名称" aria-label="计时名称" />
            <button class="timer-start" id="btnStartCustomTimer">开始</button>
          </div>
          <button class="timer-cancel" id="btnCancelTimer" style="display:none; margin-top:8px;">结束计时</button>
        </div>
      </section>
    </main>
  </div>

  <script>
    const bridge = window.petBoardBridge;
    let payload = null;
    let selectedRemind = "none";
    let scheduleFilter = "all";
    let showDoneMemos = false;
    const $ = (id) => document.getElementById(id);

    function escapeHtml(value) {
      return String(value || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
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
      const now = new Date();
      const sameDay = date.toDateString() === now.toDateString();
      return sameDay ? "今天 " + fmtTime(ts) : fmtDate(ts) + " " + fmtTime(ts);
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

    const shell = document.querySelector('.shell');
    function switchTab(tab) {
      if (tab !== shell.dataset.tab) {
        showMenu(false);
        showNavigation(false);
        shell.dataset.tab = tab;
      }
      document.querySelectorAll(".tab").forEach((button) => button.classList.toggle("active", button.dataset.tab === tab));
      $("paneSchedule").classList.toggle("active", tab === "schedule");
      $("paneMemos").classList.toggle("active", tab === "memos");
      $("paneAssistant").classList.toggle("active", tab === "assistant");
      $("paneTimer").classList.toggle("active", tab === "timer");
      if (tab === "assistant") {
        requestAnimationFrame(() => { $("chatList").scrollTop = $("chatList").scrollHeight; });
      }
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

    ${memoScript}
    ${calendarScript}
    ${clockScript}

    function renderAssistant() {
      const list = $("chatList");
      const messages = ((payload && payload.assistantMessages) || []).slice(-40);
      const busy = Boolean(payload && payload.assistantBusy);
      const send = $("btnSendChat");
      send.textContent = busy ? "停止" : "发送";
      send.classList.toggle("busy", busy);
      let html = "";
      messages.forEach((message) => {
        const actions = (message.actions || []).map((action) => '<span class="message-action">' + escapeHtml(action.label) + '</span>').join(" · ");
        html += '<div class="message ' + escapeHtml(message.role) + '">' + escapeHtml(message.text) + (actions ? '<div class="message-actions">' + actions + '</div>' : '') + '</div>';
      });
      if (busy) html += '<div class="message assistant">处理中…</div>';
      list.innerHTML = html;
      list.scrollTop = list.scrollHeight;
    }

    function renderTimer() {
      const timer = payload && payload.focusTimer;
      const active = Boolean(timer && timer.active && timer.endAt && timer.endAt > Date.now());
      $("timerTime").textContent = active ? fmtRemain(timer.endAt) : "00:00";
      $("timerLabel").textContent = active ? (timer.label || "") : "";
      $("timerStatus").textContent = active ? "正在计时" : "未开始";
      $("btnCancelTimer").style.display = active ? "block" : "none";
    }

    function fmtRemain(endAt) {
      const seconds = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
      return String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
    }

    const transparency = $("transparency");
    let previewingTransparency = false;
    function paintTransparency(percent) {
      document.body.style.setProperty("--paper-alpha", String(1 - percent / 100));
      transparency.value = String(percent);
      $("transparencyValue").value = percent + "%";
    }
    // Preview without IPC or disk writes. A timer or memo sync must not interrupt a drag.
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
      if (!previewingTransparency) paintTransparency(state.backgroundTransparency);
      switchTab(state.activeTab || "schedule");
      $("btnPin").textContent = state.pinned ? "取消固定" : "固定到桌面";
      $("btnTop").textContent = state.alwaysOnTop ? "取消置顶" : "保持置顶";
      renderSchedule();
      renderMemos();
      renderBoardClock();
      renderCalendar();
      renderAssistant();
      renderTimer();
    }

    function computeRemindAt() {
      if (selectedRemind === "none") return null;
      if (selectedRemind === "15m") return Date.now() + 15 * 60_000;
      if (selectedRemind === "1h") return Date.now() + 60 * 60_000;
      const now = new Date();
      if (selectedRemind === "tonight") {
        const date = new Date(now);
        date.setHours(20, 0, 0, 0);
        if (date.getTime() <= Date.now()) date.setDate(date.getDate() + 1);
        return date.getTime();
      }
      if (selectedRemind === "tomorrow") {
        const date = new Date(now);
        date.setDate(date.getDate() + 1);
        date.setHours(9, 0, 0, 0);
        return date.getTime();
      }
      if (selectedRemind === "custom") {
        const value = $("customDtInput").value;
        const ms = Date.parse(value);
        return Number.isFinite(ms) ? ms : null;
      }
      return null;
    }

    async function submitMemo() {
      const title = $("memoTitleInput").value.trim();
      if (!title) return;
      const remindAt = computeRemindAt();
      if (selectedRemind === 'custom' && !remindAt) {
        $('customDtInput').focus();
        return;
      }
      await bridge.upsertMemo({ title, remindAt, color: "default", source: "pet" });
      $("memoTitleInput").value = "";
      $("remindSelect").value = selectedRemind = "none";
      $("customDtInput").value = "";
      $("customDtInput").classList.remove("show");
      showComposer(false);
    }

    async function submitChat() {
      if (payload && payload.assistantBusy) {
        await bridge.abortAssistant();
        return;
      }
      const text = $("chatInput").value.trim();
      if (!text) return;
      $("chatInput").value = "";
      await bridge.sendAssistant(text);
    }

    document.querySelectorAll(".tab").forEach(button => {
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
    const overview = matchMedia('(min-width: 640px) and (min-height: 470px)');
    overview.onchange = () => { showMenu(false); renderBoardClock(); };
    function showNavigation(open) {
      shell.classList.toggle('navigating', open);
      $('btnMemoNav').setAttribute('aria-expanded', String(open));
    }
    function showMenu(open) {
      $('moreMenu').classList.toggle('hidden', !open);
      $('btnMore').setAttribute('aria-expanded', String(open));
      $('btnMemoSettings').setAttribute('aria-expanded', String(open));
      if (!open) return;
      showNavigation(false);
      const memo = shell.dataset.tab === 'memos';
      $('moreMenu').style.right = (memo ? innerWidth - $('paneMemos').offsetWidth + 12 : 12) + 'px';
      $('btnCompose').hidden = !memo;
      $('btnLayout').textContent = overview.matches && memo ? '切换到独立便签' : '展开桌面看板';
    }
    function showComposer(open) {
      showMenu(false);
      showNavigation(false);
      $('paneMemos').classList.toggle('composing', open);
      if (open) {
        if (showDoneMemos) { showDoneMemos = false; renderMemos(); }
        $('memoTitleInput').focus();
      }
    }
    $('btnCalendar').onclick = () => {
      const open = shell.classList.toggle('calendar-open');
      $('btnCalendar').textContent = open ? '清单' : '月历';
      $('btnCalendar').setAttribute('aria-pressed', String(open));
      if (open) renderCalendar();
    };
    $('btnMemoNav').onclick = () => showNavigation(!shell.classList.contains('navigating'));
    $('btnMemoSettings').onclick = $('btnMore').onclick = () => showMenu($('moreMenu').classList.contains('hidden'));
    $('btnCompose').onclick = () => showComposer(true);
    $('cancelCompose').onclick = () => showComposer(false);
    $('paneMemos').addEventListener('click', event => {
      if (event.target.matches('#memoList, #paneMemos, .empty')) showComposer(true);
    });
    $('btnLayout').onclick = () => {
      showMenu(false);
      const compact = overview.matches && shell.dataset.tab === 'memos';
      bridge.setOptions({ tab:'memos', panelSize: compact ? 'compact' : 'overview' });
    };
    window.addEventListener('blur', () => { showNavigation(false); showMenu(false); });
    document.addEventListener('click', event => {
      if (!event.target.closest('#moreMenu, #btnMore, #btnMemoSettings')) showMenu(false);
      if (!event.target.closest('#btnMemoNav, .toolbar')) showNavigation(false);
    });
    $("btnPin").onclick = () => bridge.setOptions({ pinned: !(payload && payload.state && payload.state.pinned) });
    $("btnTop").onclick = () => bridge.setOptions({ alwaysOnTop: !(payload && payload.state && payload.state.alwaysOnTop) });
    $("btnMain").onclick = () => bridge.openMainAssistant();
    $("btnClose").onclick = () => bridge.hideBoard();
    $("btnAddMemo").onclick = () => void submitMemo();
    $("memoTitleInput").addEventListener("keydown", (event) => { if (event.key === "Enter" && !event.isComposing) { event.preventDefault(); void submitMemo(); } });
    $("remindSelect").onchange = () => { selectedRemind = $("remindSelect").value; $("customDtInput").classList.toggle("show", selectedRemind === "custom"); };
    $("btnSendChat").onclick = () => void submitChat();
    $("chatInput").addEventListener("keydown", (event) => { if (event.key === "Enter" && !event.shiftKey && !event.isComposing) { event.preventDefault(); void submitChat(); } });
    document.querySelectorAll(".timer-preset").forEach((button) => { button.onclick = () => bridge.setFocusTimer(Number(button.dataset.min), button.dataset.min + " 分钟"); });
    $("btnStartCustomTimer").onclick = () => {
      const mins = Math.max(1, Math.min(240, Math.round(Number($("customMinInput").value) || 25)));
      bridge.setFocusTimer(mins, $("customTimerLabel").value.trim() || mins + " 分钟");
    };
    $("btnCancelTimer").onclick = () => bridge.setFocusTimer(0);
    document.addEventListener("keydown", (event) => {
      if (event.defaultPrevented || event.isComposing) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'n' && shell.dataset.tab === 'memos') {
        event.preventDefault();
        showComposer(true);
        return;
      }
      if (event.key !== 'Escape') return;
      if (!$('moreMenu').classList.contains('hidden')) {
        showMenu(false);
        $(shell.dataset.tab === 'memos' ? 'btnMemoSettings' : 'btnMore').focus();
      } else if (shell.classList.contains('navigating')) showNavigation(false);
      else if (!$('cityForm').classList.contains('hidden')) $('cityCancel').click();
      else if ($('paneMemos').classList.contains('composing')) showComposer(false);
      else if (payload && !payload.state.pinned) bridge.hideBoard();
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
  private readonly onSendAssistant: (text: string) => Promise<unknown>;
  private readonly onAbortAssistant: () => Promise<unknown>;
  private readonly onSetFocusTimer: (minutes: number, label?: string) => Promise<unknown>;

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
    onSendAssistant: (text: string) => Promise<unknown>;
    onAbortAssistant: () => Promise<unknown>;
    onSetFocusTimer: (minutes: number, label?: string) => Promise<unknown>;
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
    this.onSendAssistant = opts.onSendAssistant;
    this.onAbortAssistant = opts.onAbortAssistant;
    this.onSetFocusTimer = opts.onSetFocusTimer;

    this.savedLayout = this.loadLayout() || {};
    this.state = {
      visible: false,
      pinned: Boolean(this.savedLayout.pinned),
      alwaysOnTop: this.savedLayout.alwaysOnTop !== false,
      backgroundTransparency: normalizeTransparency(
        this.savedLayout.backgroundTransparency,
        DEFAULT_PET_BOARD_STATE.backgroundTransparency,
      ),
      activeTab:
        this.savedLayout.activeTab === "schedule" ||
        this.savedLayout.activeTab === "memos" ||
        this.savedLayout.activeTab === "assistant" ||
        this.savedLayout.activeTab === "timer"
          ? this.savedLayout.activeTab
          : DEFAULT_PET_BOARD_STATE.activeTab,
    };

    this.registerIpc();
  }

  private registerIpc(): void {
    ipcMain.handle("studio-pet-board:getState", () => this.makeFullPayload());
    ipcMain.handle("studio-pet-board:setOptions", async (_e, patch) => {
      return this.setOptions(patch || {});
    });
    ipcMain.handle("studio-pet-board:upsertMemo", async (_e, input) => {
      const res = await this.onUpsertMemo(input || {});
      this.pushSync();
      return res;
    });
    ipcMain.handle("studio-pet-board:toggleMemoDone", async (_e, id: string, done?: boolean) => {
      const res = await this.onToggleMemoDone(id, done);
      this.pushSync();
      return res;
    });
    ipcMain.handle("studio-pet-board:snoozeMemo", async (_e, id: string, minutes: number) => {
      const res = await this.onSnoozeMemo(id, minutes);
      this.pushSync();
      return res;
    });
    ipcMain.handle("studio-pet-board:deleteMemo", async (_e, id: string) => {
      const res = await this.onDeleteMemo(id);
      this.pushSync();
      return res;
    });
    ipcMain.handle("studio-pet-board:sendAssistant", async (_e, text: string) => {
      return this.onSendAssistant(text);
    });
    ipcMain.handle("studio-pet-board:abortAssistant", async () => {
      return this.onAbortAssistant();
    });
    ipcMain.handle("studio-pet-board:setFocusTimer", async (_e, minutes: number, label?: string) => {
      return this.onSetFocusTimer(minutes, label);
    });
    ipcMain.on("studio-pet-board:openMainAssistant", () => {
      this.onOpenMainAssistant();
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

  private persistLayoutFromWindow(): void {
    const { pinned, alwaysOnTop, activeTab, backgroundTransparency } = this.state;
    this.savedLayout = {
      ...this.savedLayout,
      ...(this.win && !this.win.isDestroyed() ? this.win.getBounds() : {}),
      pinned,
      alwaysOnTop,
      activeTab,
      backgroundTransparency,
    };
    this.saveLayout(this.savedLayout);
  }

  private computeInitialBounds(): { x: number; y: number; width: number; height: number } {
    const compact = this.state.activeTab === "memos";
    const width = Math.max(320, Math.min(1280, this.savedLayout.width || (compact ? 366 : 372)));
    const height = Math.max(245, Math.min(1000, this.savedLayout.height || (compact ? 245 : 536)));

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
      // Place panel cleanly to the left of the pet if there's space, otherwise to the right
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
      height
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
      minWidth: 320,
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
      if (this.state.pinned) this.persistLayoutFromWindow();
    });
    win.on("resized", () => {
      if (this.state.pinned) this.persistLayoutFromWindow();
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

    if (
      opts?.toggle &&
      this.state.visible &&
      this.win &&
      !this.win.isDestroyed() &&
      this.win.isVisible() &&
      (!opts.tab || opts.tab === this.state.activeTab) &&
      opts.pinned === undefined
    ) {
      this.hide();
      return this.getState();
    }

    if (opts?.tab) this.selectTab(opts.tab);
    if (typeof opts?.pinned === "boolean") this.state.pinned = opts.pinned;

    const ok = await this.ensureWindow();
    if (!ok || !this.win || this.win.isDestroyed()) return this.getState();

    if (!this.state.pinned && !this.win.isVisible()) {
      const b = this.computeInitialBounds();
      this.win.setBounds(b, false);
    }

    this.applyWindowFlags();
    this.state.visible = true;
    this.persistLayoutFromWindow();
    this.pushSync();
    this.win.show();
    this.win.focus();
    this.onStateChanged?.(this.getState());
    return this.getState();
  }

  // Only swap the two default footprints. A manually resized or wide board
  // keeps its geometry when changing tabs.
  private selectTab(tab: PetBoardTab): void {
    const wasMemo = this.state.activeTab === "memos";
    this.state.activeTab = tab;
    const memo = tab === "memos";
    if (wasMemo === memo) return;
    const bounds = this.win?.getBounds() ?? this.savedLayout;
    if (bounds.width !== (memo ? 372 : 366) || bounds.height !== (memo ? 536 : 245)) return;
    const size = memo ? { width: 366, height: 245 } : { width: 372, height: 536 };
    if (this.win) {
      const { x, y } = this.win.getBounds();
      this.win.setBounds(this.clampBounds(x, y, size.width, size.height), false);
    } else {
      Object.assign(this.savedLayout, size);
    }
  }

  async setOptions(patch: PetBoardOptions): Promise<PetBoardState> {
    if (typeof patch.pinned === "boolean") this.state.pinned = patch.pinned;
    if (typeof patch.alwaysOnTop === "boolean") this.state.alwaysOnTop = patch.alwaysOnTop;
    this.state.backgroundTransparency = normalizeTransparency(
      patch.backgroundTransparency,
      this.state.backgroundTransparency,
    );
    if (patch.tab) this.selectTab(patch.tab);
    if (typeof patch.weatherCity === "string") this.savedLayout.weatherCity = patch.weatherCity.trim().slice(0, 48);
    if (this.win && !this.win.isDestroyed() && (patch.panelSize === "compact" || patch.panelSize === "overview")) {
      const { x, y } = this.win.getBounds();
      const compact = patch.panelSize === "compact";
      this.win.setBounds(this.clampBounds(x, y, compact ? 366 : 734, compact ? 245 : 612), false);
    }

    if (patch.visible === false) {
      this.persistLayoutFromWindow();
      this.hide();
      return this.getState();
    }
    if (patch.visible === true) {
      return this.open({ tab: this.state.activeTab, pinned: this.state.pinned });
    }

    this.applyWindowFlags();
    this.persistLayoutFromWindow();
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
    ipcMain.removeHandler("studio-pet-board:sendAssistant");
    ipcMain.removeHandler("studio-pet-board:abortAssistant");
    ipcMain.removeHandler("studio-pet-board:setFocusTimer");
    ipcMain.removeAllListeners("studio-pet-board:openMainAssistant");
    ipcMain.removeAllListeners("studio-pet-board:hide");
    if (this.win && !this.win.isDestroyed()) {
      this.win.destroy();
    }
    this.win = null;
  }
}
