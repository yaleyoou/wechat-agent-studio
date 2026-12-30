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
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: transparent;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", sans-serif;
    -webkit-font-smoothing: antialiased;
    color: var(--fg);
  }
  :root {
    --bg: rgba(20, 21, 29, 0.94);
    --bg-card: rgba(31, 33, 45, 0.82);
    --bg-hover: rgba(255, 255, 255, 0.06);
    --bg-input: rgba(13, 14, 20, 0.72);
    --border: rgba(255, 255, 255, 0.12);
    --border-strong: rgba(255, 255, 255, 0.2);
    --fg: #f4f4f7;
    --fg-sec: #c9ccd8;
    --fg-muted: #8b8f9f;
    --accent: #818cf8;
    --accent-soft: rgba(129, 140, 248, 0.16);
    --amber: #fbbf24;
    --amber-soft: rgba(251, 191, 36, 0.16);
    --emerald: #34d399;
    --emerald-soft: rgba(52, 211, 153, 0.16);
    --rose: #fb7185;
    --rose-soft: rgba(251, 113, 133, 0.16);
    --sky: #38bdf8;
    --violet: #a78bfa;
  }
  body[data-light="true"] {
    --bg: rgba(250, 250, 252, 0.96);
    --bg-card: rgba(255, 255, 255, 0.92);
    --bg-hover: rgba(15, 23, 42, 0.05);
    --bg-input: rgba(241, 243, 249, 0.9);
    --border: rgba(15, 23, 42, 0.1);
    --border-strong: rgba(15, 23, 42, 0.18);
    --fg: #18181b;
    --fg-sec: #3f3f46;
    --fg-muted: #71717a;
    --accent: #4f46e5;
    --accent-soft: rgba(79, 70, 229, 0.11);
    --amber: #d97706;
    --amber-soft: rgba(217, 119, 6, 0.12);
    --emerald: #059669;
    --emerald-soft: rgba(5, 150, 105, 0.12);
    --rose: #e11d48;
    --rose-soft: rgba(225, 29, 72, 0.11);
    --sky: #0284c7;
    --violet: #7c3aed;
  }

  .shell {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    background: var(--bg);
    border: 1px solid var(--border-strong);
    border-radius: 18px;
    overflow: hidden;
    -webkit-backdrop-filter: blur(22px) saturate(165%);
    backdrop-filter: blur(22px) saturate(165%);
  }

  .header {
    height: 44px;
    padding: 0 12px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    border-bottom: 1px solid var(--border);
    -webkit-app-region: drag;
    flex-shrink: 0;
  }
  .header-left {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .dot-live {
    width: 8px;
    height: 8px;
    border-radius: 999px;
    background: var(--emerald);
    flex-shrink: 0;
  }
  .dot-live.busy {
    background: var(--sky);
    box-shadow: 0 0 8px var(--sky);
    animation: pulse 1.2s ease-in-out infinite;
  }
  @keyframes pulse {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: 0.45; transform: scale(0.85); }
  }
  .title {
    font-size: 13px;
    font-weight: 650;
    color: var(--fg);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .pin-tag {
    font-size: 10.5px;
    font-weight: 600;
    padding: 1.5px 6px;
    border-radius: 999px;
    background: var(--amber-soft);
    color: var(--amber);
    flex-shrink: 0;
  }
  .header-actions {
    display: flex;
    align-items: center;
    gap: 4px;
    -webkit-app-region: no-drag;
    flex-shrink: 0;
  }
  .icon-btn {
    border: 1px solid transparent;
    background: transparent;
    color: var(--fg-muted);
    height: 28px;
    min-width: 28px;
    padding: 0 7px;
    border-radius: 8px;
    font-size: 11.5px;
    font-weight: 600;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    cursor: pointer;
    transition: all 0.14s ease;
  }
  .icon-btn:hover {
    background: var(--bg-hover);
    color: var(--fg);
  }
  .icon-btn.active {
    background: var(--amber-soft);
    border-color: rgba(251, 191, 36, 0.35);
    color: var(--amber);
  }
  .icon-btn.accent-active {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .tabs {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 4px;
    padding: 8px 12px 6px;
    flex-shrink: 0;
  }
  .tab-btn {
    border: 1px solid transparent;
    background: var(--bg-card);
    color: var(--fg-muted);
    font-size: 12px;
    font-weight: 600;
    padding: 6px 8px;
    border-radius: 10px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    transition: all 0.14s ease;
  }
  .tab-btn:hover { color: var(--fg); }
  .tab-btn.active {
    background: var(--accent-soft);
    border-color: rgba(129, 140, 248, 0.32);
    color: var(--accent);
  }
  .tab-count {
    font-size: 10.5px;
    padding: 0 5px;
    border-radius: 999px;
    background: rgba(128, 128, 128, 0.18);
  }

  .body {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .pane {
    display: none;
    flex: 1;
    min-height: 0;
    flex-direction: column;
    overflow: hidden;
  }
  .pane.active {
    display: flex;
  }

  /* Scrollbars */
  .scroll {
    flex: 1;
    overflow-y: auto;
    padding: 6px 12px 12px;
  }
  .scroll::-webkit-scrollbar { width: 5px; }
  .scroll::-webkit-scrollbar-thumb {
    background: rgba(128, 128, 128, 0.25);
    border-radius: 999px;
  }

  /* Running Timer Banner inside Memos tab */
  .timer-banner {
    margin: 2px 12px 6px;
    padding: 7px 10px;
    border-radius: 11px;
    background: var(--accent-soft);
    border: 1px solid rgba(129, 140, 248, 0.3);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 12px;
    flex-shrink: 0;
  }
  .timer-banner.hidden { display: none; }
  .timer-banner-left {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }
  .timer-mono {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-weight: 700;
    color: var(--accent);
  }

  /* Quick Add Memo Box */
  .memo-add {
    margin: 2px 12px 8px;
    padding: 9px 10px;
    border-radius: 13px;
    background: var(--bg-card);
    border: 1px solid var(--border);
    display: flex;
    flex-direction: column;
    gap: 7px;
    flex-shrink: 0;
  }
  .memo-add-row {
    display: flex;
    gap: 6px;
    align-items: center;
  }
  .input {
    flex: 1;
    min-width: 0;
    background: var(--bg-input);
    border: 1px solid var(--border);
    border-radius: 9px;
    color: var(--fg);
    font-size: 12.5px;
    padding: 6px 9px;
    outline: none;
    font-family: inherit;
  }
  .input:focus { border-color: var(--accent); }
  .btn-primary {
    border: none;
    background: var(--accent);
    color: #fff;
    font-size: 12px;
    font-weight: 600;
    padding: 6px 11px;
    border-radius: 9px;
    cursor: pointer;
    flex-shrink: 0;
    transition: filter 0.14s ease;
  }
  .btn-primary:hover { filter: brightness(1.08); }
  .btn-primary:disabled { opacity: 0.45; cursor: not-allowed; }
  .btn-ghost {
    border: 1px solid var(--border);
    background: transparent;
    color: var(--fg-sec);
    font-size: 11px;
    font-weight: 600;
    padding: 3px 8px;
    border-radius: 8px;
    cursor: pointer;
  }
  .btn-ghost:hover { border-color: var(--accent); color: var(--fg); }

  .memo-tools {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    flex-wrap: wrap;
  }
  .preset-group {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-wrap: wrap;
  }
  .chip {
    border: 1px solid var(--border);
    background: transparent;
    color: var(--fg-muted);
    font-size: 10.5px;
    font-weight: 600;
    padding: 2.5px 6.5px;
    border-radius: 7px;
    cursor: pointer;
  }
  .chip:hover { color: var(--fg); border-color: var(--border-strong); }
  .chip.active {
    background: var(--amber-soft);
    border-color: rgba(251, 191, 36, 0.4);
    color: var(--amber);
  }
  .color-dots {
    display: flex;
    align-items: center;
    gap: 5px;
  }
  .cdot {
    width: 12px;
    height: 12px;
    border-radius: 999px;
    cursor: pointer;
    border: 2px solid transparent;
    transition: transform 0.12s ease;
  }
  .cdot:hover { transform: scale(1.15); }
  .cdot.active { border-color: var(--fg); transform: scale(1.15); }

  .custom-dt-row {
    display: none;
    align-items: center;
    gap: 6px;
  }
  .custom-dt-row.show { display: flex; }

  /* Memo Cards (Apple Reminders style) */
  .section-label {
    font-size: 11px;
    font-weight: 650;
    color: var(--fg-muted);
    margin: 6px 2px 6px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .memo-card {
    position: relative;
    background: var(--bg-card);
    border: 1px solid var(--border);
    border-left-width: 3px;
    border-radius: 12px;
    padding: 9px 10px;
    margin-bottom: 7px;
    display: flex;
    align-items: flex-start;
    gap: 9px;
    transition: border-color 0.14s ease, opacity 0.14s ease;
  }
  .memo-card:hover { border-color: var(--border-strong); }
  .memo-card.done { opacity: 0.56; }
  .memo-card.c-default { border-left-color: var(--accent); }
  .memo-card.c-amber { border-left-color: var(--amber); }
  .memo-card.c-sky { border-left-color: var(--sky); }
  .memo-card.c-emerald { border-left-color: var(--emerald); }
  .memo-card.c-rose { border-left-color: var(--rose); }
  .memo-card.c-violet { border-left-color: var(--violet); }

  .check-circle {
    width: 18px;
    height: 18px;
    margin-top: 1px;
    border-radius: 999px;
    border: 1.8px solid var(--fg-muted);
    background: transparent;
    cursor: pointer;
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: #fff;
    font-size: 11px;
    transition: all 0.14s ease;
  }
  .check-circle:hover { border-color: var(--emerald); }
  .check-circle.checked {
    background: var(--emerald);
    border-color: var(--emerald);
  }
  .memo-main {
    flex: 1;
    min-width: 0;
  }
  .memo-title {
    font-size: 12.5px;
    font-weight: 600;
    line-height: 1.38;
    color: var(--fg);
    word-break: break-word;
  }
  .memo-card.done .memo-title {
    text-decoration: line-through;
    color: var(--fg-muted);
  }
  .memo-desc {
    font-size: 11.5px;
    color: var(--fg-muted);
    margin-top: 2px;
    line-height: 1.4;
    white-space: pre-wrap;
    word-break: break-word;
  }
  .memo-meta {
    display: flex;
    align-items: center;
    gap: 5px;
    flex-wrap: wrap;
    margin-top: 5px;
  }
  .due-pill {
    font-size: 10.5px;
    font-weight: 600;
    padding: 1.5px 6px;
    border-radius: 6px;
    background: var(--amber-soft);
    color: var(--amber);
  }
  .due-pill.overdue {
    background: var(--rose-soft);
    color: var(--rose);
  }
  .memo-ops {
    display: flex;
    align-items: center;
    gap: 2px;
    flex-shrink: 0;
  }
  .mini-op {
    border: none;
    background: transparent;
    color: var(--fg-muted);
    font-size: 11.5px;
    padding: 3px 5px;
    border-radius: 6px;
    cursor: pointer;
  }
  .mini-op:hover { background: var(--bg-hover); color: var(--fg); }
  .mini-op.del:hover { color: var(--rose); }
  .mini-op.pin-on { color: var(--amber); }

  .empty {
    text-align: center;
    padding: 26px 14px;
    color: var(--fg-muted);
    font-size: 12px;
    line-height: 1.6;
  }

  /* Quick Assistant Chat Pane */
  .chat-list {
    flex: 1;
    overflow-y: auto;
    padding: 8px 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .msg {
    max-width: 88%;
    padding: 8px 11px;
    border-radius: 13px;
    font-size: 12.5px;
    line-height: 1.55;
    white-space: pre-wrap;
    word-break: break-word;
  }
  .msg.user {
    align-self: flex-end;
    background: var(--accent);
    color: #fff;
    border-bottom-right-radius: 4px;
  }
  .msg.assistant {
    align-self: flex-start;
    background: var(--bg-card);
    border: 1px solid var(--border);
    color: var(--fg);
    border-bottom-left-radius: 4px;
  }
  .msg.system {
    align-self: center;
    background: var(--amber-soft);
    color: var(--amber);
    font-size: 11.5px;
    border-radius: 10px;
    padding: 5px 10px;
  }
  .msg-badges {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-top: 6px;
  }
  .msg-badge {
    font-size: 10.5px;
    font-weight: 600;
    padding: 2px 6px;
    border-radius: 6px;
    background: var(--accent-soft);
    color: var(--accent);
  }
  .chat-compose {
    padding: 8px 12px 10px;
    border-top: 1px solid var(--border);
    display: flex;
    flex-direction: column;
    gap: 6px;
    flex-shrink: 0;
  }
  .chat-input-row {
    display: flex;
    gap: 6px;
    align-items: flex-end;
  }
  .chat-textarea {
    flex: 1;
    resize: none;
    min-height: 36px;
    max-height: 88px;
    background: var(--bg-input);
    border: 1px solid var(--border);
    border-radius: 10px;
    color: var(--fg);
    font-size: 12.5px;
    padding: 7px 10px;
    outline: none;
    font-family: inherit;
    line-height: 1.45;
  }
  .chat-textarea:focus { border-color: var(--accent); }

  /* Arbitrary Focus Timer Pane */
  .timer-pane-inner {
    flex: 1;
    overflow-y: auto;
    padding: 12px 16px 16px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 14px;
  }
  .ring-wrap {
    position: relative;
    width: 156px;
    height: 156px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .ring-center {
    position: absolute;
    text-align: center;
  }
  .ring-time {
    font-size: 28px;
    font-weight: 700;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    letter-spacing: -0.02em;
  }
  .ring-label {
    font-size: 11.5px;
    color: var(--fg-muted);
    margin-top: 2px;
    max-width: 116px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .timer-card {
    width: 100%;
    background: var(--bg-card);
    border: 1px solid var(--border);
    border-radius: 14px;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .preset-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 6px;
  }
  .preset-btn {
    border: 1px solid var(--border);
    background: var(--bg-input);
    color: var(--fg-sec);
    font-size: 12px;
    font-weight: 600;
    padding: 7px 6px;
    border-radius: 9px;
    cursor: pointer;
    transition: all 0.14s ease;
  }
  .preset-btn:hover {
    border-color: var(--accent);
    color: var(--accent);
  }
  .form-row {
    display: flex;
    gap: 6px;
    align-items: center;
  }
</style>
</head>
<body>
  <div class="shell">
    <div class="header">
      <div class="header-left">
        <span class="dot-live" id="liveDot"></span>
        <span class="title" id="boardTitle">灵宠随身板</span>
        <span class="pin-tag" id="pinTag" style="display:none;">已钉在桌面</span>
      </div>
      <div class="header-actions">
        <button class="icon-btn" id="btnPin" title="钉出固定为桌面独立便签提醒框">📌 固定</button>
        <button class="icon-btn" id="btnTop" title="保持悬浮在所有窗口最前" style="display:none;">置顶</button>
        <button class="icon-btn" id="btnMain" title="在主应用打开全屏个人助手">↗</button>
        <button class="icon-btn" id="btnClose" title="收起面板">×</button>
      </div>
    </div>

    <div class="tabs">
      <button class="tab-btn active" data-tab="memos" id="tabMemos">📝 便签 <span class="tab-count" id="memoCount">0</span></button>
      <button class="tab-btn" data-tab="assistant" id="tabAssistant">💬 快问助手</button>
      <button class="tab-btn" data-tab="timer" id="tabTimer">⏱ 任意计时</button>
    </div>

    <div class="body">
      <!-- TAB 1: MEMOS & REMINDERS -->
      <div class="pane active" id="paneMemos">
        <div class="timer-banner hidden" id="memoTimerBanner">
          <div class="timer-banner-left">
            <span class="timer-mono" id="memoTimerText">25:00</span>
            <span id="memoTimerLabel" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">专注中</span>
          </div>
          <button class="btn-ghost" id="btnMemoTimerStop">取消</button>
        </div>

        <div class="memo-add">
          <div class="memo-add-row">
            <input class="input" id="memoTitleInput" placeholder="记一条便签或待办提醒，回车保存…" />
            <button class="btn-primary" id="btnAddMemo">添加</button>
          </div>
          <div class="memo-tools">
            <div class="preset-group">
              <button class="chip active" data-remind="none">无提醒</button>
              <button class="chip" data-remind="15m">+15m</button>
              <button class="chip" data-remind="1h">+1h</button>
              <button class="chip" data-remind="tonight">今晚20点</button>
              <button class="chip" data-remind="tomorrow">明早9点</button>
              <button class="chip" data-remind="custom">自定义</button>
            </div>
            <div class="color-dots" id="colorDots">
              <span class="cdot active" data-color="default" style="background:#818cf8" title="默认"></span>
              <span class="cdot" data-color="amber" style="background:#fbbf24" title="琥珀"></span>
              <span class="cdot" data-color="sky" style="background:#38bdf8" title="天空"></span>
              <span class="cdot" data-color="emerald" style="background:#34d399" title="翡翠"></span>
              <span class="cdot" data-color="rose" style="background:#fb7185" title="玫瑰"></span>
              <span class="cdot" data-color="violet" style="background:#a78bfa" title="紫罗兰"></span>
            </div>
          </div>
          <div class="custom-dt-row" id="customDtRow">
            <input type="datetime-local" class="input" id="customDtInput" />
          </div>
        </div>

        <div class="scroll" id="memoList"></div>
      </div>

      <!-- TAB 2: QUICK PERSONAL ASSISTANT -->
      <div class="pane" id="paneAssistant">
        <div class="chat-list" id="chatList"></div>
        <div class="chat-compose">
          <div class="preset-group">
            <button class="chip quick-prompt" data-q="帮我开一个 25 分钟番茄钟专注工作">⏱ 25m 专注</button>
            <button class="chip quick-prompt" data-q="帮我记一条便签：晚上9点提醒我看书">📝 记提醒便签</button>
            <button class="chip quick-prompt" data-q="帮我检查一下当前电脑的磁盘和内存占用">💻 系统状态</button>
          </div>
          <div class="chat-input-row">
            <textarea class="chat-textarea" id="chatInput" rows="1" placeholder="直接吩咐全权助手（设任意提醒、写便签、查资料、跑命令）…"></textarea>
            <button class="btn-primary" id="btnSendChat">发送</button>
          </div>
        </div>
      </div>

      <!-- TAB 3: ARBITRARY FOCUS TIMER -->
      <div class="pane" id="paneTimer">
        <div class="timer-pane-inner">
          <div class="ring-wrap">
            <svg width="156" height="156" viewBox="0 0 156 156">
              <circle cx="78" cy="78" r="68" fill="none" stroke="rgba(128,128,128,0.18)" stroke-width="9" />
              <circle id="ringProgress" cx="78" cy="78" r="68" fill="none" stroke="#818cf8" stroke-width="9"
                stroke-linecap="round" stroke-dasharray="427.25" stroke-dashoffset="0"
                transform="rotate(-90 78 78)" style="transition:stroke-dashoffset 0.4s ease;" />
            </svg>
            <div class="ring-center">
              <div class="ring-time" id="ringTime">00:00</div>
              <div class="ring-label" id="ringLabel">未开启倒计时</div>
            </div>
          </div>

          <div class="timer-card">
            <div class="section-label" style="margin:0;">快捷倒计时</div>
            <div class="preset-grid">
              <button class="preset-btn" data-min="5">5 分钟</button>
              <button class="preset-btn" data-min="15">15 分钟</button>
              <button class="preset-btn" data-min="25">25 分钟</button>
              <button class="preset-btn" data-min="45">45 分钟</button>
              <button class="preset-btn" data-min="60">60 分钟</button>
              <button class="preset-btn" data-min="90">90 分钟</button>
            </div>
          </div>

          <div class="timer-card">
            <div class="section-label" style="margin:0;">自定义任意时长（1～240 分钟）</div>
            <div class="form-row">
              <input type="number" min="1" max="240" value="20" class="input" id="customMinInput" style="width:76px;flex:none;text-align:center;" />
              <input type="text" class="input" id="customTimerLabel" placeholder="到点提醒标题（如：关火 / 拿外卖）" />
            </div>
            <div class="form-row" style="justify-content:flex-end;">
              <button class="btn-ghost" id="btnCancelTimer" style="display:none;">取消当前倒计时</button>
              <button class="btn-primary" id="btnStartCustomTimer">开启倒计时</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>

  <script>
    const bridge = window.petBoardBridge;
    let payload = null;
    let selectedRemind = "none";
    let selectedColor = "default";
    let showDoneMemos = false;
    let tickTimer = null;

    const $ = (id) => document.getElementById(id);

    function escapeHtml(s) {
      return String(s || "")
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

    function fmtRemainSec(endAt) {
      const sec = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
      const m = Math.floor(sec / 60);
      const s = sec % 60;
      return String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
    }

    function switchTabUI(tab) {
      document.querySelectorAll(".tab-btn").forEach((b) => {
        b.classList.toggle("active", b.dataset.tab === tab);
      });
      $("paneMemos").classList.toggle("active", tab === "memos");
      $("paneAssistant").classList.toggle("active", tab === "assistant");
      $("paneTimer").classList.toggle("active", tab === "timer");
      if (tab === "assistant") {
        const list = $("chatList");
        requestAnimationFrame(() => { list.scrollTop = list.scrollHeight; });
      }
    }

    function renderTimerUI() {
      const ft = payload && payload.focusTimer;
      const active = Boolean(ft && ft.active && ft.endAt && ft.endAt > Date.now());
      const banner = $("memoTimerBanner");
      const ring = $("ringProgress");
      const circ = 427.25;
      if (active) {
        const str = fmtRemainSec(ft.endAt);
        banner.classList.remove("hidden");
        $("memoTimerText").textContent = "⏱ " + str;
        $("memoTimerLabel").textContent = ft.label || "专注倒计时";
        $("ringTime").textContent = str;
        $("ringLabel").textContent = ft.label || "专注倒计时";
        const totalMs = Math.max(60_000, (ft.durationMinutes || 25) * 60_000);
        const remMs = Math.max(0, ft.endAt - Date.now());
        const frac = Math.min(1, Math.max(0, remMs / totalMs));
        ring.setAttribute("stroke-dashoffset", String(circ * (1 - frac)));
        $("btnCancelTimer").style.display = "inline-block";
      } else {
        banner.classList.add("hidden");
        $("ringTime").textContent = "00:00";
        $("ringLabel").textContent = "未开启倒计时";
        ring.setAttribute("stroke-dashoffset", String(circ));
        $("btnCancelTimer").style.display = "none";
      }
    }

    function renderMemos() {
      const listEl = $("memoList");
      const memos = (payload && payload.memos) || [];
      const tasks = ((payload && payload.scheduledTasks) || []).filter((t) => t.enabled && t.status === "active").slice(0, 3);
      const pending = memos.filter((m) => !m.done);
      const done = memos.filter((m) => m.done);
      $("memoCount").textContent = String(pending.length);

      let html = "";
      if (pending.length === 0) {
        html += '<div class="empty">还没有待办便签 ✨<br/>在上方随手记一条，或在「快问助手」说一声就能记下来并到点提醒。</div>';
      } else {
        const now = Date.now();
        for (const m of pending) {
          const overdue = Boolean(m.remindAt && m.remindAt <= now);
          html +=
            '<div class="memo-card c-' + escapeHtml(m.color || "default") + '">' +
              '<button class="check-circle" data-toggle="' + escapeHtml(m.id) + '" title="标记完成"></button>' +
              '<div class="memo-main">' +
                '<div class="memo-title">' + escapeHtml(m.title) + '</div>' +
                (m.content ? '<div class="memo-desc">' + escapeHtml(m.content) + '</div>' : '') +
                (m.remindAt
                  ? '<div class="memo-meta">' +
                      '<span class="due-pill ' + (overdue ? 'overdue' : '') + '">⏰ ' + escapeHtml(fmtDue(m.remindAt)) + (overdue ? ' · 已到点' : '') + '</span>' +
                      (overdue ? '<button class="chip" data-snooze="' + escapeHtml(m.id) + '">+10m 稍后</button>' : '') +
                    '</div>'
                  : '') +
              '</div>' +
              '<div class="memo-ops">' +
                '<button class="mini-op ' + (m.pinned ? 'pin-on' : '') + '" data-pin="' + escapeHtml(m.id) + '" data-pinned="' + (m.pinned ? '1' : '0') + '" title="' + (m.pinned ? '取消置顶' : '置顶') + '">★</button>' +
                '<button class="mini-op del" data-del="' + escapeHtml(m.id) + '" title="删除">×</button>' +
              '</div>' +
            '</div>';
        }
      }

      if (tasks.length > 0) {
        html += '<div class="section-label"><span>即将触发的定时提醒</span><span>' + tasks.length + '</span></div>';
        for (const t of tasks) {
          html +=
            '<div class="memo-card c-sky" style="padding:7px 10px;">' +
              '<div class="memo-main">' +
                '<div class="memo-title" style="font-size:12px;">⏰ ' + escapeHtml(t.title) + '</div>' +
                '<div class="memo-desc">' + escapeHtml(t.targetLabel || t.targetThreadId) + (t.nextRunAt ? ' · ' + escapeHtml(fmtDue(t.nextRunAt)) : '') + '</div>' +
              '</div>' +
            '</div>';
        }
      }

      if (done.length > 0) {
        html +=
          '<div class="section-label" style="cursor:pointer;" id="toggleDoneRow">' +
            '<span>已完成 (' + done.length + ')</span>' +
            '<span>' + (showDoneMemos ? '收起' : '展开') + '</span>' +
          '</div>';
        if (showDoneMemos) {
          for (const m of done.slice(0, 15)) {
            html +=
              '<div class="memo-card done c-' + escapeHtml(m.color || "default") + '">' +
                '<button class="check-circle checked" data-toggle="' + escapeHtml(m.id) + '" title="恢复未完成">✓</button>' +
                '<div class="memo-main"><div class="memo-title">' + escapeHtml(m.title) + '</div></div>' +
                '<div class="memo-ops"><button class="mini-op del" data-del="' + escapeHtml(m.id) + '">×</button></div>' +
              '</div>';
          }
        }
      }
      listEl.innerHTML = html;

      const toggleRow = $("toggleDoneRow");
      if (toggleRow) {
        toggleRow.onclick = () => { showDoneMemos = !showDoneMemos; renderMemos(); };
      }
      listEl.querySelectorAll("[data-toggle]").forEach((btn) => {
        btn.onclick = () => bridge.toggleMemoDone(btn.dataset.toggle);
      });
      listEl.querySelectorAll("[data-del]").forEach((btn) => {
        btn.onclick = () => bridge.deleteMemo(btn.dataset.del);
      });
      listEl.querySelectorAll("[data-snooze]").forEach((btn) => {
        btn.onclick = () => bridge.snoozeMemo(btn.dataset.snooze, 10);
      });
      listEl.querySelectorAll("[data-pin]").forEach((btn) => {
        btn.onclick = () => {
          const id = btn.dataset.pin;
          const m = memos.find((x) => x.id === id);
          if (m) bridge.upsertMemo({ id: m.id, title: m.title, pinned: !m.pinned });
        };
      });
    }

    function renderAssistant() {
      const el = $("chatList");
      const msgs = ((payload && payload.assistantMessages) || []).slice(-40);
      const busy = Boolean(payload && payload.assistantBusy);
      $("liveDot").classList.toggle("busy", busy);
      $("btnSendChat").textContent = busy ? "中止" : "发送";

      if (msgs.length === 0 && !busy) {
        el.innerHTML = '<div class="empty">我是你的全权桌面个人助手 ✨<br/>独立于微信，可直接设任意提醒、记便签、查资料或执行本机 CLI 任务。</div>';
        return;
      }
      let html = "";
      for (const m of msgs) {
        const badges = (m.actions || []).map((a) => '<span class="msg-badge">' + escapeHtml(a.label) + '</span>').join("");
        html +=
          '<div class="msg ' + escapeHtml(m.role) + '">' +
            escapeHtml(m.text) +
            (badges ? '<div class="msg-badges">' + badges + '</div>' : '') +
          '</div>';
      }
      if (busy) {
        html += '<div class="msg assistant" style="opacity:0.75;">正在思考与执行…</div>';
      }
      el.innerHTML = html;
      el.scrollTop = el.scrollHeight;
    }

    function renderAll(next) {
      payload = next;
      if (!payload) return;
      document.body.setAttribute("data-light", payload.isLight ? "true" : "false");
      $("boardTitle").textContent = (payload.petName || "灵宠") + " · 随身板";
      const pinned = Boolean(payload.state && payload.state.pinned);
      const top = Boolean(payload.state && payload.state.alwaysOnTop);
      $("pinTag").style.display = pinned ? "inline-block" : "none";
      $("btnPin").classList.toggle("active", pinned);
      $("btnPin").textContent = pinned ? "📌 已固定" : "📌 固定";
      $("btnTop").style.display = pinned ? "inline-flex" : "none";
      $("btnTop").classList.toggle("accent-active", top);
      switchTabUI((payload.state && payload.state.activeTab) || "memos");
      renderMemos();
      renderAssistant();
      renderTimerUI();
    }

    function computeSelectedRemindAt() {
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
        const val = $("customDtInput").value;
        if (!val) return null;
        const ms = Date.parse(val);
        return Number.isFinite(ms) ? ms : null;
      }
      return null;
    }

    async function submitMemo() {
      const title = $("memoTitleInput").value.trim();
      if (!title) return;
      const remindAt = computeSelectedRemindAt();
      $("memoTitleInput").value = "";
      await bridge.upsertMemo({ title, remindAt, color: selectedColor, source: "pet" });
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

    // Wire interactions
    document.querySelectorAll(".tab-btn").forEach((b) => {
      b.onclick = () => bridge.setOptions({ tab: b.dataset.tab });
    });
    $("btnPin").onclick = () => {
      const pinned = Boolean(payload && payload.state && payload.state.pinned);
      bridge.setOptions({ pinned: !pinned });
    };
    $("btnTop").onclick = () => {
      const top = Boolean(payload && payload.state && payload.state.alwaysOnTop);
      bridge.setOptions({ alwaysOnTop: !top });
    };
    $("btnMain").onclick = () => bridge.openMainAssistant();
    $("btnClose").onclick = () => bridge.hideBoard();

    $("btnAddMemo").onclick = () => void submitMemo();
    $("memoTitleInput").addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.isComposing) {
        e.preventDefault();
        void submitMemo();
      }
    });
    document.querySelectorAll("[data-remind]").forEach((btn) => {
      btn.onclick = () => {
        selectedRemind = btn.dataset.remind;
        document.querySelectorAll("[data-remind]").forEach((x) => x.classList.toggle("active", x === btn));
        $("customDtRow").classList.toggle("show", selectedRemind === "custom");
      };
    });
    document.querySelectorAll("[data-color]").forEach((dot) => {
      dot.onclick = () => {
        selectedColor = dot.dataset.color;
        document.querySelectorAll("[data-color]").forEach((x) => x.classList.toggle("active", x === dot));
      };
    });

    $("btnSendChat").onclick = () => void submitChat();
    $("chatInput").addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        void submitChat();
      }
    });
    document.querySelectorAll(".quick-prompt").forEach((btn) => {
      btn.onclick = () => void submitChat(btn.dataset.q);
    });

    document.querySelectorAll(".preset-btn").forEach((btn) => {
      btn.onclick = () => {
        const mins = Number(btn.dataset.min);
        bridge.setFocusTimer(mins, mins + " 分钟专注");
      };
    });
    $("btnStartCustomTimer").onclick = () => {
      const mins = Math.max(1, Math.min(240, Math.round(Number($("customMinInput").value) || 20)));
      const label = $("customTimerLabel").value.trim() || (mins + " 分钟专注倒计时");
      bridge.setFocusTimer(mins, label);
    };
    $("btnCancelTimer").onclick = () => bridge.setFocusTimer(0);
    $("btnMemoTimerStop").onclick = () => bridge.setFocusTimer(0);

    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && payload && payload.state && !payload.state.pinned) {
        bridge.hideBoard();
      }
    });

    bridge.onSync((data) => renderAll(data));
    bridge.getInitialState().then((data) => renderAll(data));
    tickTimer = setInterval(() => renderTimerUI(), 1000);
  </script>
</body>
</html>`;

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
