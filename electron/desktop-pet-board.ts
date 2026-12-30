import path from "node:path";
import { fileURLToPath } from "node:url";
import { BrowserWindow, ipcMain, screen } from "electron";
import type {
  AssistantMessage,
  DesktopPetFocusTimerSnapshot,
  MemoNote,
  PetBoardState,
  PetBoardTab,
  ScheduledTask,
  UiSkinId,
} from "../shared/types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PET_BOARD_PRELOAD_PATH = path.resolve(__dirname, "./pet-board-preload.cjs");

export interface PersistedPetBoardLayout {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  pinned?: boolean;
  alwaysOnTop?: boolean;
  activeTab?: PetBoardTab;
}

export interface PetBoardSyncPayload {
  state: PetBoardState;
  isLight: boolean;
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
<meta name="color-scheme" content="dark light" />
<style>
  :root {
    --bg: rgba(19, 20, 20, 0.985);
    --surface: #1d1f1e;
    --surface-hover: #252826;
    --input: #171918;
    --line: #303432;
    --line-strong: #454a47;
    --fg: #f2f4ef;
    --fg-secondary: #b2b8b1;
    --fg-muted: #7e877f;
    --fg-faint: #59615b;
    --accent: #d7f56a;
    --accent-ink: #18200d;
    --accent-soft: rgba(215, 245, 106, 0.12);
    --danger: #ee8b8b;
    --danger-soft: rgba(238, 139, 139, 0.12);
    --warning: #e4bb72;
    --warning-soft: rgba(228, 187, 114, 0.12);
    --shadow: 0 18px 50px rgba(0, 0, 0, 0.36);
  }
  body[data-light="true"] {
    --bg: rgba(249, 249, 246, 0.985);
    --surface: #f1f2ed;
    --surface-hover: #e8ebe4;
    --input: #ffffff;
    --line: #d9ded5;
    --line-strong: #c1c9bd;
    --fg: #20251f;
    --fg-secondary: #4e584d;
    --fg-muted: #727c70;
    --fg-faint: #9aa498;
    --accent: #536a19;
    --accent-ink: #f7f9ed;
    --accent-soft: rgba(83, 106, 25, 0.1);
    --danger: #b84848;
    --danger-soft: rgba(184, 72, 72, 0.1);
    --warning: #946817;
    --warning-soft: rgba(148, 104, 23, 0.1);
    --shadow: 0 18px 50px rgba(48, 57, 43, 0.12);
  }

  * { box-sizing: border-box; }
  html, body {
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: transparent;
    color: var(--fg);
    font-family: "Avenir Next", "PingFang SC", "SF Pro Display", sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  button, input, textarea { font: inherit; }
  button { color: inherit; }
  button:focus-visible, input:focus-visible, textarea:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .shell {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--bg);
    border: 1px solid var(--line-strong);
    border-radius: 15px;
    box-shadow: var(--shadow);
  }
  .topbar {
    height: 64px;
    padding: 0 16px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    border-bottom: 1px solid var(--line);
    -webkit-app-region: drag;
    flex-shrink: 0;
  }
  .identity {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }
  .identity-mark {
    width: 28px;
    height: 28px;
    display: grid;
    place-items: center;
    border: 1px solid var(--accent);
    border-radius: 8px;
    color: var(--accent);
    font-size: 13px;
    font-weight: 700;
    letter-spacing: -0.04em;
  }
  .identity-copy { min-width: 0; }
  .identity-overline {
    color: var(--fg-muted);
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.11em;
    line-height: 1.1;
    text-transform: uppercase;
  }
  .identity-title {
    margin-top: 3px;
    color: var(--fg);
    font-size: 13px;
    font-weight: 650;
    letter-spacing: -0.01em;
    white-space: nowrap;
  }
  .top-actions {
    display: flex;
    align-items: center;
    gap: 3px;
    -webkit-app-region: no-drag;
    flex-shrink: 0;
  }
  .top-action {
    min-height: 28px;
    padding: 0 8px;
    border: 1px solid transparent;
    border-radius: 7px;
    background: transparent;
    color: var(--fg-muted);
    cursor: pointer;
    font-size: 11px;
    font-weight: 600;
    transition: color 140ms ease, background 140ms ease, border-color 140ms ease;
  }
  .top-action:hover {
    color: var(--fg);
    background: var(--surface-hover);
    border-color: var(--line);
  }
  .top-action.active {
    color: var(--accent);
    background: var(--accent-soft);
    border-color: rgba(215, 245, 106, 0.26);
  }
  .top-action.close:hover {
    color: var(--danger);
    background: var(--danger-soft);
    border-color: rgba(238, 139, 139, 0.25);
  }

  .tabs {
    height: 43px;
    padding: 0 16px;
    display: flex;
    align-items: stretch;
    gap: 18px;
    border-bottom: 1px solid var(--line);
    flex-shrink: 0;
  }
  .tab {
    position: relative;
    min-width: 0;
    padding: 0 1px;
    border: 0;
    background: transparent;
    color: var(--fg-muted);
    cursor: pointer;
    font-size: 12px;
    font-weight: 600;
    white-space: nowrap;
  }
  .tab::after {
    content: "";
    position: absolute;
    right: 0;
    bottom: -1px;
    left: 0;
    height: 2px;
    background: transparent;
  }
  .tab:hover { color: var(--fg-secondary); }
  .tab.active { color: var(--fg); }
  .tab.active::after { background: var(--accent); }
  .tab-count {
    display: inline-flex;
    min-width: 16px;
    height: 16px;
    margin-left: 4px;
    padding: 0 4px;
    align-items: center;
    justify-content: center;
    border-radius: 4px;
    background: var(--surface);
    color: var(--fg-muted);
    font-size: 10px;
    font-variant-numeric: tabular-nums;
  }

  .body {
    flex: 1;
    min-height: 0;
    overflow: hidden;
  }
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
  .scroll::-webkit-scrollbar-thumb { background: var(--line-strong); border-radius: 999px; }

  .pane-intro {
    padding: 18px 17px 12px;
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 12px;
    flex-shrink: 0;
  }
  .pane-kicker {
    color: var(--accent);
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.11em;
    text-transform: uppercase;
  }
  .pane-title {
    margin-top: 4px;
    color: var(--fg);
    font-size: 20px;
    font-weight: 650;
    letter-spacing: -0.04em;
  }
  .pane-note {
    max-width: 150px;
    color: var(--fg-muted);
    font-size: 10.5px;
    line-height: 1.45;
    text-align: right;
  }

  .memo-compose {
    margin: 0 17px 9px;
    display: flex;
    align-items: center;
    gap: 8px;
    border-bottom: 1px solid var(--line-strong);
    flex-shrink: 0;
  }
  .compose-mark {
    width: 24px;
    height: 24px;
    display: grid;
    place-items: center;
    color: var(--accent);
    font-size: 20px;
    font-weight: 300;
  }
  .memo-input {
    min-width: 0;
    flex: 1;
    height: 36px;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--fg);
    font-size: 13px;
  }
  .memo-input::placeholder { color: var(--fg-faint); }
  .memo-input:focus { outline: none; }
  .memo-add {
    height: 27px;
    padding: 0 9px;
    border: 1px solid var(--line-strong);
    border-radius: 6px;
    background: transparent;
    color: var(--fg-secondary);
    cursor: pointer;
    font-size: 11px;
    font-weight: 650;
  }
  .memo-add:hover {
    border-color: var(--accent);
    color: var(--accent);
  }
  .memo-options {
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 0 17px 11px 49px;
    flex-wrap: wrap;
    flex-shrink: 0;
  }
  .option-label {
    margin-right: 2px;
    color: var(--fg-faint);
    font-size: 10px;
  }
  .option {
    height: 23px;
    padding: 0 7px;
    border: 1px solid var(--line);
    border-radius: 5px;
    background: transparent;
    color: var(--fg-muted);
    cursor: pointer;
    font-size: 10.5px;
  }
  .option:hover { color: var(--fg-secondary); border-color: var(--line-strong); }
  .option.active {
    border-color: rgba(215, 245, 106, 0.4);
    background: var(--accent-soft);
    color: var(--accent);
  }
  .custom-date {
    display: none;
    width: 100%;
    height: 28px;
    padding: 0 7px;
    border: 1px solid var(--line);
    border-radius: 5px;
    background: var(--input);
    color: var(--fg-secondary);
    font-size: 11px;
  }
  .custom-date.show { display: block; }

  .memo-section {
    padding: 0 17px;
  }
  .section-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 28px;
    color: var(--fg-muted);
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .section-heading button {
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--fg-faint);
    cursor: pointer;
    font-size: 10px;
  }
  .section-heading button:hover { color: var(--fg-secondary); }
  .memo-row {
    display: flex;
    align-items: flex-start;
    gap: 9px;
    padding: 11px 0;
    border-top: 1px solid var(--line);
  }
  .memo-row.done { opacity: 0.45; }
  .check {
    width: 17px;
    height: 17px;
    margin-top: 1px;
    padding: 0;
    border: 1px solid var(--fg-muted);
    border-radius: 50%;
    background: transparent;
    color: var(--accent-ink);
    cursor: pointer;
    flex-shrink: 0;
    font-size: 10px;
    line-height: 15px;
  }
  .check:hover { border-color: var(--accent); }
  .check.checked {
    border-color: var(--accent);
    background: var(--accent);
  }
  .memo-copy { min-width: 0; flex: 1; }
  .memo-title {
    color: var(--fg);
    font-size: 13px;
    font-weight: 600;
    line-height: 1.35;
    overflow-wrap: anywhere;
  }
  .memo-row.done .memo-title { text-decoration: line-through; color: var(--fg-muted); }
  .memo-detail {
    margin-top: 3px;
    color: var(--fg-muted);
    font-size: 11px;
    line-height: 1.4;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .memo-meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 6px;
  }
  .due {
    color: var(--fg-secondary);
    font-size: 10.5px;
    font-variant-numeric: tabular-nums;
  }
  .due::before {
    content: "";
    display: inline-block;
    width: 5px;
    height: 5px;
    margin: 0 5px 1px 0;
    border-radius: 50%;
    background: var(--accent);
  }
  .due.overdue { color: var(--warning); }
  .due.overdue::before { background: var(--warning); }
  .memo-actions {
    display: flex;
    gap: 1px;
    opacity: 0;
    transition: opacity 140ms ease;
  }
  .memo-row:hover .memo-actions, .memo-actions:focus-within { opacity: 1; }
  .row-action {
    width: 24px;
    height: 24px;
    padding: 0;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--fg-faint);
    cursor: pointer;
    font-size: 12px;
  }
  .row-action:hover { background: var(--surface-hover); color: var(--fg-secondary); }
  .row-action.danger:hover { color: var(--danger); background: var(--danger-soft); }
  .reminder-row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 0;
    border-top: 1px solid var(--line);
  }
  .reminder-mark {
    width: 17px;
    height: 17px;
    display: grid;
    place-items: center;
    border: 1px solid var(--line-strong);
    border-radius: 5px;
    color: var(--accent);
    font-size: 10px;
    flex-shrink: 0;
  }
  .reminder-copy { min-width: 0; flex: 1; }
  .reminder-title {
    color: var(--fg-secondary);
    font-size: 12px;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .reminder-time {
    margin-top: 2px;
    color: var(--fg-muted);
    font-size: 10px;
    font-variant-numeric: tabular-nums;
  }
  .empty {
    padding: 36px 14px;
    color: var(--fg-muted);
    font-size: 12px;
    line-height: 1.7;
    text-align: center;
  }
  .empty strong {
    display: block;
    margin-bottom: 4px;
    color: var(--fg-secondary);
    font-size: 13px;
    font-weight: 600;
  }

  .assistant-list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 17px;
    scrollbar-width: thin;
    scrollbar-color: var(--line-strong) transparent;
  }
  .assistant-list::-webkit-scrollbar { width: 6px; }
  .assistant-list::-webkit-scrollbar-thumb { background: var(--line-strong); border-radius: 999px; }
  .assistant-empty {
    padding: 42px 8px 26px;
  }
  .assistant-empty strong {
    font-size: 20px;
    letter-spacing: -0.04em;
  }
  .assistant-empty span { display: block; color: var(--fg-muted); }
  .suggestions {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
    margin-top: 22px;
  }
  .suggestion {
    padding: 0 0 3px;
    border: 0;
    border-bottom: 1px solid var(--line);
    background: transparent;
    color: var(--fg-secondary);
    cursor: pointer;
    font-size: 11.5px;
    text-align: left;
  }
  .suggestion:hover { color: var(--accent); border-color: var(--accent); }
  .message {
    max-width: 88%;
    margin-bottom: 18px;
    color: var(--fg-secondary);
    font-size: 12.5px;
    line-height: 1.62;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .message.user {
    margin-left: auto;
    padding: 8px 10px;
    border-left: 2px solid var(--accent);
    color: var(--fg);
  }
  .message.assistant { padding-left: 11px; border-left: 1px solid var(--line-strong); }
  .message.system {
    max-width: 100%;
    padding: 7px 10px;
    border: 1px solid var(--line);
    color: var(--fg-muted);
    font-size: 11px;
  }
  .message-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    margin-top: 6px;
  }
  .message-action {
    padding: 2px 6px;
    border: 1px solid var(--line);
    border-radius: 4px;
    color: var(--fg-muted);
    font-size: 10px;
  }
  .assistant-compose {
    padding: 10px 17px 14px;
    border-top: 1px solid var(--line);
    flex-shrink: 0;
  }
  .assistant-input-wrap {
    display: flex;
    align-items: flex-end;
    gap: 8px;
    padding: 8px 8px 8px 11px;
    border: 1px solid var(--line-strong);
    border-radius: 8px;
    background: var(--input);
  }
  .assistant-input-wrap:focus-within { border-color: var(--accent); }
  .assistant-input {
    min-width: 0;
    flex: 1;
    min-height: 20px;
    max-height: 100px;
    padding: 0;
    resize: none;
    border: 0;
    background: transparent;
    color: var(--fg);
    font-size: 12px;
    line-height: 1.5;
  }
  .assistant-input:focus { outline: none; }
  .assistant-input::placeholder { color: var(--fg-faint); }
  .send {
    height: 26px;
    padding: 0 9px;
    border: 0;
    border-radius: 5px;
    background: var(--accent);
    color: var(--accent-ink);
    cursor: pointer;
    font-size: 11px;
    font-weight: 700;
    flex-shrink: 0;
  }
  .send:hover { filter: brightness(1.08); }
  .send.busy { background: var(--warning); }
  .assistant-hint {
    margin-top: 6px;
    color: var(--fg-faint);
    font-size: 9.5px;
  }

  .timer-pane {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 20px 17px 17px;
  }
  .timer-overline {
    color: var(--accent);
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.11em;
    text-transform: uppercase;
  }
  .timer-display {
    margin-top: 26px;
    color: var(--fg);
    font-family: "Avenir Next", "SF Pro Display", sans-serif;
    font-size: 64px;
    font-weight: 500;
    letter-spacing: -0.08em;
    line-height: 0.9;
    font-variant-numeric: tabular-nums;
  }
  .timer-label {
    min-height: 18px;
    margin-top: 12px;
    color: var(--fg-muted);
    font-size: 12px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .timer-track {
    height: 3px;
    margin-top: 20px;
    overflow: hidden;
    border-radius: 999px;
    background: var(--line);
  }
  .timer-progress {
    width: 0;
    height: 100%;
    background: var(--accent);
    transition: width 500ms linear;
  }
  .timer-status {
    margin-top: 8px;
    color: var(--fg-faint);
    font-size: 10px;
  }
  .timer-divider {
    height: 1px;
    margin: 26px 0 17px;
    background: var(--line);
  }
  .timer-caption {
    color: var(--fg-muted);
    font-size: 11px;
  }
  .timer-presets {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 6px;
    margin-top: 10px;
  }
  .timer-preset {
    height: 34px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: transparent;
    color: var(--fg-secondary);
    cursor: pointer;
    font-size: 11px;
    font-variant-numeric: tabular-nums;
  }
  .timer-preset:hover { border-color: var(--accent); color: var(--accent); }
  .timer-form {
    display: grid;
    grid-template-columns: 88px 1fr auto;
    gap: 6px;
    margin-top: 8px;
  }
  .timer-field {
    width: 100%;
    height: 34px;
    padding: 0 9px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--input);
    color: var(--fg-secondary);
    font-size: 11px;
  }
  .timer-field:focus { border-color: var(--accent); outline: none; }
  .timer-start, .timer-cancel {
    height: 34px;
    padding: 0 10px;
    border: 1px solid var(--line-strong);
    border-radius: 6px;
    background: transparent;
    color: var(--fg-secondary);
    cursor: pointer;
    font-size: 11px;
    font-weight: 650;
    white-space: nowrap;
  }
  .timer-start:hover { border-color: var(--accent); color: var(--accent); }
  .timer-cancel:hover { border-color: var(--danger); color: var(--danger); }
  .timer-footer {
    margin-top: 24px;
    color: var(--fg-faint);
    font-size: 10px;
    line-height: 1.5;
  }

  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after {
      scroll-behavior: auto !important;
      transition-duration: 0.01ms !important;
      animation-duration: 0.01ms !important;
    }
  }
</style>
</head>
<body>
  <div class="shell">
    <header class="topbar">
      <div class="identity">
        <div class="identity-mark">Y</div>
        <div class="identity-copy">
          <div class="identity-overline">YyX</div>
          <div class="identity-title">个人工作台</div>
        </div>
      </div>
      <div class="top-actions">
        <button class="top-action" id="btnPin" title="固定到桌面">固定</button>
        <button class="top-action" id="btnTop" title="保持窗口置顶" style="display:none;">置顶</button>
        <button class="top-action" id="btnMain" title="打开主窗口的个人助手">主窗口</button>
        <button class="top-action close" id="btnClose" title="收起面板">收起</button>
      </div>
    </header>

    <nav class="tabs" aria-label="个人工作台">
      <button class="tab active" data-tab="memos" id="tabMemos">便签 <span class="tab-count" id="memoCount">0</span></button>
      <button class="tab" data-tab="assistant" id="tabAssistant">助手</button>
      <button class="tab" data-tab="timer" id="tabTimer">计时</button>
    </nav>

    <main class="body">
      <section class="pane active" id="paneMemos">
        <div class="pane-intro">
          <div>
            <div class="pane-kicker">YyX / Today</div>
            <div class="pane-title">便签</div>
          </div>
          <div class="pane-note">只显示你的个人提醒</div>
        </div>

        <div class="memo-compose">
          <div class="compose-mark">＋</div>
          <input class="memo-input" id="memoTitleInput" placeholder="写下要记住的事" autocomplete="off" />
          <button class="memo-add" id="btnAddMemo">保存</button>
        </div>
        <div class="memo-options">
          <span class="option-label">提醒</span>
          <button class="option active" data-remind="none">不提醒</button>
          <button class="option" data-remind="15m">15 分钟</button>
          <button class="option" data-remind="1h">1 小时</button>
          <button class="option" data-remind="tonight">今晚 20:00</button>
          <button class="option" data-remind="tomorrow">明早 09:00</button>
          <button class="option" data-remind="custom">自定义</button>
          <input class="custom-date" type="datetime-local" id="customDtInput" aria-label="自定义提醒时间" />
        </div>

        <div class="scroll" id="memoList"></div>
      </section>

      <section class="pane" id="paneAssistant">
        <div class="assistant-list" id="chatList"></div>
        <div class="assistant-compose">
          <div class="assistant-input-wrap">
            <textarea class="assistant-input" id="chatInput" rows="1" placeholder="告诉 YyX 助手你要做什么" aria-label="给个人助手发消息"></textarea>
            <button class="send" id="btnSendChat">发送</button>
          </div>
          <div class="assistant-hint">Enter 发送 · Shift + Enter 换行</div>
        </div>
      </section>

      <section class="pane" id="paneTimer">
        <div class="timer-pane">
          <div class="timer-overline">YyX / Focus</div>
          <div class="timer-display" id="timerTime">00:00</div>
          <div class="timer-label" id="timerLabel">还没有正在运行的计时</div>
          <div class="timer-track"><div class="timer-progress" id="timerProgress"></div></div>
          <div class="timer-status" id="timerStatus">完成后桌宠会提醒你</div>

          <div class="timer-divider"></div>
          <div class="timer-caption">快速开始</div>
          <div class="timer-presets">
            <button class="timer-preset" data-min="15">15 分钟</button>
            <button class="timer-preset" data-min="25">25 分钟</button>
            <button class="timer-preset" data-min="45">45 分钟</button>
            <button class="timer-preset" data-min="60">60 分钟</button>
          </div>
          <div class="timer-form">
            <input class="timer-field" type="number" min="1" max="240" value="25" id="customMinInput" aria-label="分钟数" />
            <input class="timer-field" type="text" id="customTimerLabel" placeholder="计时名称（可选）" aria-label="计时名称" />
            <button class="timer-start" id="btnStartCustomTimer">开始</button>
          </div>
          <button class="timer-cancel" id="btnCancelTimer" style="display:none; margin-top:8px;">结束当前计时</button>
          <div class="timer-footer">这是 YyX 的专注计时。时长可以随时自定义，最长 240 分钟。</div>
        </div>
      </section>
    </main>
  </div>

  <script>
    const bridge = window.petBoardBridge;
    let payload = null;
    let selectedRemind = "none";
    let showDoneMemos = false;
    let tickTimer = null;
    const $ = (id) => document.getElementById(id);

    function escapeHtml(value) {
      return String(value || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    }

    function fmtDue(ts) {
      if (!ts) return "";
      const d = new Date(ts);
      const now = new Date();
      const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
      const hh = String(d.getHours()).padStart(2, "0");
      const mm = String(d.getMinutes()).padStart(2, "0");
      if (sameDay) return "今天 " + hh + ":" + mm;
      return String(d.getMonth() + 1).padStart(2, "0") + "/" + String(d.getDate()).padStart(2, "0") + " " + hh + ":" + mm;
    }

    function fmtRemain(endAt) {
      const seconds = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
      const minutes = Math.floor(seconds / 60);
      const rest = seconds % 60;
      return String(minutes).padStart(2, "0") + ":" + String(rest).padStart(2, "0");
    }

    function switchTabUI(tab) {
      document.querySelectorAll(".tab").forEach((button) => {
        button.classList.toggle("active", button.dataset.tab === tab);
      });
      $("paneMemos").classList.toggle("active", tab === "memos");
      $("paneAssistant").classList.toggle("active", tab === "assistant");
      $("paneTimer").classList.toggle("active", tab === "timer");
      if (tab === "assistant") {
        requestAnimationFrame(() => {
          const list = $("chatList");
          list.scrollTop = list.scrollHeight;
        });
      }
    }

    function renderTimer() {
      const timer = payload && payload.focusTimer;
      const active = Boolean(timer && timer.active && timer.endAt && timer.endAt > Date.now());
      const time = $("timerTime");
      const label = $("timerLabel");
      const progress = $("timerProgress");
      const status = $("timerStatus");
      const cancel = $("btnCancelTimer");
      if (!active) {
        time.textContent = "00:00";
        label.textContent = "还没有正在运行的计时";
        progress.style.width = "0%";
        status.textContent = "完成后桌宠会提醒你";
        cancel.style.display = "none";
        return;
      }
      const total = Math.max(60_000, Number(timer.durationMinutes || 25) * 60_000);
      const remain = Math.max(0, timer.endAt - Date.now());
      time.textContent = fmtRemain(timer.endAt);
      label.textContent = timer.label || "专注计时";
      progress.style.width = Math.round(Math.min(1, Math.max(0, 1 - remain / total)) * 100) + "%";
      status.textContent = "进行中";
      cancel.style.display = "block";
    }

    function renderMemos() {
      const list = $("memoList");
      const memos = (payload && payload.memos) || [];
      const tasks = ((payload && payload.scheduledTasks) || []).filter((task) => task.enabled && task.status === "active" && task.targetThreadId === "__assistant__");
      const pending = memos.filter((memo) => !memo.done);
      const done = memos.filter((memo) => memo.done);
      $("memoCount").textContent = String(pending.length);

      let html = "";
      if (pending.length === 0 && tasks.length === 0) {
        html += '<div class="empty"><strong>今天很干净</strong><span>写下一条要记住的事，提醒只会发给 YyX。</span></div>';
      }
      if (pending.length > 0) {
        html += '<div class="memo-section"><div class="section-heading"><span>待处理</span><span>' + pending.length + '</span></div>';
        for (const memo of pending) {
          const overdue = Boolean(memo.remindAt && memo.remindAt <= Date.now());
          html += '<div class="memo-row">' +
            '<button class="check" data-toggle="' + escapeHtml(memo.id) + '" title="标记完成" aria-label="标记完成"></button>' +
            '<div class="memo-copy">' +
              '<div class="memo-title">' + escapeHtml(memo.title) + '</div>' +
              (memo.content ? '<div class="memo-detail">' + escapeHtml(memo.content) + '</div>' : '') +
              (memo.remindAt ? '<div class="memo-meta"><span class="due ' + (overdue ? 'overdue' : '') + '">' + escapeHtml(fmtDue(memo.remindAt)) + (overdue ? ' · 到点' : '') + '</span>' + (overdue ? '<button class="option" data-snooze="' + escapeHtml(memo.id) + '">推迟 10 分钟</button>' : '') + '</div>' : '') +
            '</div>' +
            '<div class="memo-actions"><button class="row-action" data-pin="' + escapeHtml(memo.id) + '" title="' + (memo.pinned ? '取消置顶' : '置顶') + '">' + (memo.pinned ? '置顶' : '·') + '</button><button class="row-action danger" data-del="' + escapeHtml(memo.id) + '" title="删除">×</button></div>' +
          '</div>';
        }
        html += '</div>';
      }
      if (tasks.length > 0) {
        html += '<div class="memo-section"><div class="section-heading"><span>个人提醒</span><span>' + tasks.length + '</span></div>';
        for (const task of tasks.slice(0, 6)) {
          html += '<div class="reminder-row"><div class="reminder-mark">·</div><div class="reminder-copy"><div class="reminder-title">' + escapeHtml(task.title) + '</div><div class="reminder-time">' + (task.nextRunAt ? escapeHtml(fmtDue(task.nextRunAt)) : '等待下一次运行') + '</div></div></div>';
        }
        html += '</div>';
      }
      if (done.length > 0) {
        html += '<div class="memo-section"><div class="section-heading"><button id="toggleDoneRow">已完成 · ' + done.length + ' · ' + (showDoneMemos ? '收起' : '展开') + '</button></div>';
        if (showDoneMemos) {
          for (const memo of done.slice(0, 20)) {
            html += '<div class="memo-row done"><button class="check checked" data-toggle="' + escapeHtml(memo.id) + '" title="恢复" aria-label="恢复">✓</button><div class="memo-copy"><div class="memo-title">' + escapeHtml(memo.title) + '</div></div><div class="memo-actions"><button class="row-action danger" data-del="' + escapeHtml(memo.id) + '" title="删除">×</button></div></div>';
          }
        }
        html += '</div>';
      }
      list.innerHTML = html;

      const toggleDone = $("toggleDoneRow");
      if (toggleDone) toggleDone.onclick = () => { showDoneMemos = !showDoneMemos; renderMemos(); };
      list.querySelectorAll("[data-toggle]").forEach((button) => {
        button.onclick = () => bridge.toggleMemoDone(button.dataset.toggle);
      });
      list.querySelectorAll("[data-del]").forEach((button) => {
        button.onclick = () => bridge.deleteMemo(button.dataset.del);
      });
      list.querySelectorAll("[data-snooze]").forEach((button) => {
        button.onclick = () => bridge.snoozeMemo(button.dataset.snooze, 10);
      });
      list.querySelectorAll("[data-pin]").forEach((button) => {
        button.onclick = () => {
          const memo = memos.find((item) => item.id === button.dataset.pin);
          if (memo) bridge.upsertMemo({ id: memo.id, title: memo.title, pinned: !memo.pinned });
        };
      });
    }

    function renderAssistant() {
      const list = $("chatList");
      const messages = ((payload && payload.assistantMessages) || []).slice(-40);
      const busy = Boolean(payload && payload.assistantBusy);
      const send = $("btnSendChat");
      send.textContent = busy ? "停止" : "发送";
      send.classList.toggle("busy", busy);

      if (messages.length === 0 && !busy) {
        list.innerHTML = '<div class="empty assistant-empty"><strong>早上好，YyX。</strong><span>要记便签、安排提醒或做点什么，直接说。</span><div class="suggestions"><button class="suggestion" data-q="帮我记一条便签：">记一条便签</button><button class="suggestion" data-q="帮我开一个 25 分钟的专注计时">开始 25 分钟专注</button><button class="suggestion" data-q="帮我看看今天要处理什么">看看今天的安排</button></div></div>';
      } else {
        let html = "";
        for (const message of messages) {
          const actions = (message.actions || []).map((action) => '<span class="message-action">' + escapeHtml(action.label) + '</span>').join("");
          html += '<div class="message ' + escapeHtml(message.role) + '">' + escapeHtml(message.text) + (actions ? '<div class="message-actions">' + actions + '</div>' : '') + '</div>';
        }
        if (busy) html += '<div class="message assistant">正在处理…</div>';
        list.innerHTML = html;
      }
      list.querySelectorAll(".suggestion").forEach((button) => {
        button.onclick = () => void submitChat(button.dataset.q);
      });
      list.scrollTop = list.scrollHeight;
    }

    function renderAll(next) {
      payload = next;
      if (!payload) return;
      document.body.setAttribute("data-light", payload.isLight ? "true" : "false");
      const state = payload.state || {};
      $("btnPin").classList.toggle("active", Boolean(state.pinned));
      $("btnPin").textContent = state.pinned ? "已固定" : "固定";
      $("btnTop").style.display = state.pinned ? "inline-block" : "none";
      $("btnTop").classList.toggle("active", Boolean(state.alwaysOnTop));
      switchTabUI(state.activeTab || "memos");
      renderMemos();
      renderAssistant();
      renderTimer();
    }

    function computeRemindAt() {
      const now = new Date();
      if (selectedRemind === "none") return null;
      if (selectedRemind === "15m") return Date.now() + 15 * 60_000;
      if (selectedRemind === "1h") return Date.now() + 60 * 60_000;
      if (selectedRemind === "tonight") {
        const d = new Date(now);
        d.setHours(20, 0, 0, 0);
        if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
        return d.getTime();
      }
      if (selectedRemind === "tomorrow") {
        const d = new Date(now);
        d.setDate(d.getDate() + 1);
        d.setHours(9, 0, 0, 0);
        return d.getTime();
      }
      if (selectedRemind === "custom") {
        const value = $("customDtInput").value;
        if (!value) return null;
        const ms = Date.parse(value);
        return Number.isFinite(ms) ? ms : null;
      }
      return null;
    }

    async function submitMemo() {
      const title = $("memoTitleInput").value.trim();
      if (!title) return;
      const remindAt = computeRemindAt();
      $("memoTitleInput").value = "";
      await bridge.upsertMemo({ title, remindAt, source: "pet", color: "default" });
    }

    async function submitChat(overrideText) {
      if (payload && payload.assistantBusy && !overrideText) {
        await bridge.abortAssistant();
        return;
      }
      const text = (overrideText || $("chatInput").value || "").trim();
      if (!text) return;
      if (!overrideText) $("chatInput").value = "";
      await bridge.sendAssistant(text);
    }

    document.querySelectorAll(".tab").forEach((button) => {
      button.onclick = () => bridge.setOptions({ tab: button.dataset.tab });
    });
    $("btnPin").onclick = () => bridge.setOptions({ pinned: !(payload && payload.state && payload.state.pinned) });
    $("btnTop").onclick = () => bridge.setOptions({ alwaysOnTop: !(payload && payload.state && payload.state.alwaysOnTop) });
    $("btnMain").onclick = () => bridge.openMainAssistant();
    $("btnClose").onclick = () => bridge.hideBoard();
    $("btnAddMemo").onclick = () => void submitMemo();
    $("memoTitleInput").addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.isComposing) {
        event.preventDefault();
        void submitMemo();
      }
    });
    document.querySelectorAll("[data-remind]").forEach((button) => {
      button.onclick = () => {
        selectedRemind = button.dataset.remind;
        document.querySelectorAll("[data-remind]").forEach((item) => item.classList.toggle("active", item === button));
        $("customDtInput").classList.toggle("show", selectedRemind === "custom");
      };
    });
    $("btnSendChat").onclick = () => void submitChat();
    $("chatInput").addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        void submitChat();
      }
    });
    document.querySelectorAll(".timer-preset").forEach((button) => {
      button.onclick = () => bridge.setFocusTimer(Number(button.dataset.min), button.dataset.min + " 分钟专注");
    });
    $("btnStartCustomTimer").onclick = () => {
      const mins = Math.max(1, Math.min(240, Math.round(Number($("customMinInput").value) || 25)));
      const label = $("customTimerLabel").value.trim() || mins + " 分钟专注";
      bridge.setFocusTimer(mins, label);
    };
    $("btnCancelTimer").onclick = () => bridge.setFocusTimer(0);
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && payload && payload.state && !payload.state.pinned) bridge.hideBoard();
    });

    bridge.onSync((data) => renderAll(data));
    bridge.getInitialState().then((data) => renderAll(data));
    tickTimer = setInterval(renderTimer, 1000);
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
      activeTab:
        this.savedLayout.activeTab === "assistant" || this.savedLayout.activeTab === "timer"
          ? this.savedLayout.activeTab
          : "memos",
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

  private makeFullPayload(): PetBoardSyncPayload {
    const isLight = this.uiSkin === "mist" || this.uiSkin === "latte";
    return {
      ...this.buildSyncPayload(),
      state: this.getState(),
      isLight,
    };
  }

  private persistLayoutFromWindow(): void {
    if (this.win && !this.win.isDestroyed()) {
      const b = this.win.getBounds();
      this.savedLayout = {
        ...this.savedLayout,
        x: b.x,
        y: b.y,
        width: b.width,
        height: b.height,
        pinned: this.state.pinned,
        alwaysOnTop: this.state.alwaysOnTop,
        activeTab: this.state.activeTab,
      };
    } else {
      this.savedLayout = {
        ...this.savedLayout,
        pinned: this.state.pinned,
        alwaysOnTop: this.state.alwaysOnTop,
        activeTab: this.state.activeTab,
      };
    }
    this.saveLayout(this.savedLayout);
  }

  private computeInitialBounds(): { x: number; y: number; width: number; height: number } {
    const width = Math.max(320, Math.min(640, this.savedLayout.width || 372));
    const height = Math.max(420, Math.min(860, this.savedLayout.height || 536));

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
      minHeight: 420,
      maxWidth: 640,
      maxHeight: 860,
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
      hasShadow: true,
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

    if (opts?.tab) this.state.activeTab = opts.tab;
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

  async setOptions(patch: {
    pinned?: boolean;
    alwaysOnTop?: boolean;
    visible?: boolean;
    tab?: PetBoardTab;
  }): Promise<PetBoardState> {
    if (typeof patch.pinned === "boolean") this.state.pinned = patch.pinned;
    if (typeof patch.alwaysOnTop === "boolean") this.state.alwaysOnTop = patch.alwaysOnTop;
    if (patch.tab) this.state.activeTab = patch.tab;

    if (patch.visible === false) {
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
