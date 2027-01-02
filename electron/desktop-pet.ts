import path from "node:path";
import { fileURLToPath } from "node:url";
import { BrowserWindow, ipcMain, Menu, screen } from "electron";
import {
  ASSISTANT_THREAD_ID,
  type CliMonitorSession,
  type DesktopPetCharacterId,
  type DesktopPetConfig,
  type DesktopPetFocusTimerSnapshot,
  type DesktopPetSize,
  type IncomingNotificationPayload,
  type MemoNote,
  type PetBoardTab,
  type UiSkinId,
} from "../shared/types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PET_PRELOAD_PATH = path.resolve(__dirname, "./pet-preload.cjs");

const SIZE_DIMS: Record<DesktopPetSize, { width: number; height: number; stagePx: number }> = {
  sm: { width: 266, height: 332, stagePx: 88 },
  md: { width: 282, height: 350, stagePx: 106 },
  lg: { width: 304, height: 372, stagePx: 126 },
};

export interface DesktopPetPosition {
  x: number;
  y: number;
}

export interface DesktopPetFocusTimer {
  label: string;
  endAt: number;
  durationMinutes: number;
  paused?: boolean;
  remainingMs?: number;
  totalSeconds?: number;
}

export interface DesktopPetReminderPayload {
  title: string;
  content: string;
  threadId?: string | null;
  targetLabel?: string | null;
  mode?: "remind" | "subagent";
}

export interface DesktopPetRuntimeStatus {
  inFlightCount: number;
  subagentCount: number;
  latestStep?: string | null;
  sleeping?: boolean;
  online?: boolean;
}

const PET_HTML = `<!doctype html>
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
    user-select: none;
  }

  :root {
    --pet-stage: 106px;
    --pet-opacity: 1;
    --card-bg: rgba(20, 21, 28, 0.94);
    --card-border: rgba(255, 255, 255, 0.16);
    --card-fg: #f4f4f6;
    --card-sub: #a9abb8;
    --accent: #818cf8;
    --accent-glow: rgba(129, 140, 248, 0.42);
    --gold: #fbbf24;
    --emerald: #34d399;
  }

  body[data-light="true"] {
    --card-bg: rgba(255, 255, 255, 0.95);
    --card-border: rgba(17, 24, 39, 0.13);
    --card-fg: #18181b;
    --card-sub: #52525b;
    --accent: #4f46e5;
  }

  .canvas {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-end;
    padding: 8px 10px 8px;
    opacity: var(--pet-opacity);
    transition: opacity 0.2s ease;
    pointer-events: none;
  }

  /* Speech / Alert Bubble above mascot */
  .bubble-slot {
    width: 100%;
    display: flex;
    justify-content: center;
    margin-bottom: 6px;
    pointer-events: none;
  }

  .bubble {
    pointer-events: auto;
    max-width: min(246px, calc(100vw - 24px));
    width: max-content;
    min-width: 136px;
    padding: 9px 11px;
    border-radius: 15px;
    background: var(--card-bg);
    border: 1px solid var(--card-border);
    color: var(--card-fg);
    box-shadow: 0 10px 26px rgba(0, 0, 0, 0.34), 0 2px 6px rgba(0, 0, 0, 0.18);
    -webkit-backdrop-filter: blur(18px) saturate(160%);
    backdrop-filter: blur(18px) saturate(160%);
    opacity: 0;
    transform: translateY(8px) scale(0.94);
    transition: opacity 0.2s cubic-bezier(0.22, 1, 0.36, 1),
                transform 0.24s cubic-bezier(0.22, 1, 0.36, 1),
                border-color 0.18s ease;
    position: relative;
  }

  .bubble.visible {
    opacity: 1;
    transform: translateY(0) scale(1);
    pointer-events: auto;
  }

  .bubble:not(.visible) {
    pointer-events: none;
  }

  .bubble.hidden {
    display: none;
  }

  .bubble.clickable {
    cursor: pointer;
  }
  .bubble.clickable:hover {
    border-color: var(--accent);
  }

  .bubble.kind-reminder {
    border-color: rgba(251, 191, 36, 0.55);
    box-shadow: 0 10px 28px rgba(245, 158, 11, 0.26), 0 4px 12px rgba(0, 0, 0, 0.32);
  }

  .bubble.kind-message {
    border-color: rgba(52, 211, 153, 0.48);
  }

  .bubble-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    margin-bottom: 3px;
  }

  .bubble-tag {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 10.5px;
    font-weight: 700;
    padding: 1px 6px;
    border-radius: 999px;
    letter-spacing: 0.01em;
  }
  .tag-reminder {
    background: rgba(251, 191, 36, 0.18);
    color: #f59e0b;
  }
  body:not([data-light="true"]) .tag-reminder {
    color: #fcd34d;
  }
  .tag-message {
    background: rgba(52, 211, 153, 0.18);
    color: #059669;
  }
  body:not([data-light="true"]) .tag-message {
    color: #6ee7b7;
  }
  .tag-pat {
    background: rgba(129, 140, 248, 0.18);
    color: var(--accent);
  }

  .bubble-close {
    border: none;
    background: transparent;
    color: var(--card-sub);
    font-size: 13px;
    line-height: 1;
    cursor: pointer;
    padding: 1px 3px;
    border-radius: 5px;
  }
  .bubble-close:hover {
    color: var(--card-fg);
    background: rgba(128, 128, 128, 0.15);
  }

  .bubble-title {
    font-size: 12px;
    font-weight: 600;
    line-height: 1.3;
    margin-bottom: 2px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 222px;
  }

  .bubble-body {
    font-size: 11.5px;
    line-height: 1.4;
    color: var(--card-sub);
    display: -webkit-box;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
    word-break: break-word;
  }

  .bubble-actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 6px;
    margin-top: 7px;
  }

  .btn-mini {
    border: 1px solid var(--card-border);
    background: rgba(128, 128, 128, 0.12);
    color: var(--card-fg);
    font-size: 11px;
    font-weight: 600;
    padding: 3px 8px;
    border-radius: 7px;
    cursor: pointer;
    transition: filter 0.14s ease, border-color 0.14s ease;
  }
  .btn-mini:hover {
    filter: brightness(1.12);
    border-color: var(--accent);
  }
  .btn-mini.primary {
    background: rgba(245, 158, 11, 0.22);
    border-color: rgba(251, 191, 36, 0.48);
    color: #d97706;
  }
  body:not([data-light="true"]) .btn-mini.primary {
    color: #fde68a;
  }

  /* Mascot Interactive Hit Stage */
  .pet-wrap {
    position: relative;
    width: var(--pet-stage);
    height: var(--pet-stage);
    display: flex;
    align-items: center;
    justify-content: center;
    pointer-events: auto;
    cursor: grab;
  }
  .pet-wrap.locked {
    cursor: pointer;
  }
  .pet-wrap:active:not(.locked) {
    cursor: grabbing;
  }

  .mascot-svg {
    width: 100%;
    height: 100%;
    overflow: visible;
    filter: drop-shadow(0 8px 16px rgba(0, 0, 0, 0.34));
    transform-origin: 50% 84%;
    animation: idle-breathe 3.4s ease-in-out infinite;
  }
  .custom-pet-img {
    width: 96%;
    height: 96%;
    object-fit: contain;
    border-radius: 18px;
    pointer-events: none;
    user-select: none;
    -webkit-user-drag: none;
  }

  /* State animations */
  .state-sleeping .mascot-svg {
    animation: sleep-breathe 4.8s ease-in-out infinite;
  }
  .state-working .mascot-svg {
    animation: work-float 2.1s ease-in-out infinite;
  }
  .state-message .mascot-svg {
    animation: excited-hop 0.62s cubic-bezier(0.28, 0.84, 0.42, 1) 2;
  }
  .state-reminder .mascot-svg {
    animation: reminder-dance 0.68s ease-in-out infinite;
  }
  .state-happy .mascot-svg {
    animation: happy-squish 0.55s cubic-bezier(0.34, 1.56, 0.64, 1) 1;
  }

  @keyframes happy-squish {
    0%, 100% { transform: translateY(0) scale(1, 1); }
    35% { transform: translateY(-10px) scale(1.06, 0.94); }
    65% { transform: translateY(-4px) scale(0.96, 1.05); }
  }

  @keyframes idle-breathe {
    0%, 100% { transform: translateY(0) scale(1, 1); }
    50% { transform: translateY(-3px) scale(1.015, 0.988); }
  }

  @keyframes sleep-breathe {
    0%, 100% { transform: translateY(1px) scale(1.02, 0.97); }
    50% { transform: translateY(-1px) scale(0.99, 1.01); }
  }

  @keyframes work-float {
    0%, 100% { transform: translateY(-1px); }
    50% { transform: translateY(-6px); }
  }

  @keyframes excited-hop {
    0%, 100% { transform: translateY(0) scale(1, 1); }
    30% { transform: translateY(-14px) scale(0.96, 1.06); }
    65% { transform: translateY(1px) scale(1.05, 0.94); }
  }

  @keyframes reminder-dance {
    0%, 100% { transform: translateY(0) rotate(0deg); }
    25% { transform: translateY(-8px) rotate(-5deg); }
    75% { transform: translateY(-8px) rotate(5deg); }
  }

  /* Tail & Ear micro-animations */
  .pet-tail {
    transform-origin: 76px 82px;
    animation: tail-sway 2.8s ease-in-out infinite;
  }
  .state-happy .pet-tail,
  .state-message .pet-tail,
  .state-reminder .pet-tail {
    animation-duration: 0.55s;
  }
  @keyframes tail-sway {
    0%, 100% { transform: rotate(-7deg); }
    50% { transform: rotate(11deg); }
  }

  .ear-twitch {
    transform-origin: 32px 34px;
    animation: ear-flick 6.5s ease-in-out infinite;
  }
  @keyframes ear-flick {
    0%, 90%, 100% { transform: rotate(0deg); }
    93% { transform: rotate(-8deg); }
    96% { transform: rotate(4deg); }
  }

  /* Blinking eyes */
  .eyes-normal {
    transform-origin: 50px 54px;
    animation: eye-blink 5.2s infinite;
  }
  @keyframes eye-blink {
    0%, 46%, 50%, 96%, 100% { transform: scaleY(1); }
    48%, 98% { transform: scaleY(0.1); }
  }

  .eyes-happy, .eyes-sleep { display: none; }
  .state-happy .eyes-normal { display: none; }
  .state-happy .eyes-happy { display: inline; }
  .state-sleeping .eyes-normal { display: none; }
  .state-sleeping .eyes-sleep { display: inline; }

  /* Working aura ring */
  .work-aura {
    position: absolute;
    inset: 4px;
    border-radius: 999px;
    border: 2px dashed var(--accent);
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.25s ease;
  }
  .state-working .work-aura {
    opacity: 0.65;
    animation: spin-slow 7s linear infinite;
  }
  @keyframes spin-slow {
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
  }

  /* Golden Reminder Bell above mascot */
  .bell-badge {
    position: absolute;
    top: -10px;
    right: -4px;
    width: 32px;
    height: 32px;
    display: none;
    pointer-events: none;
    filter: drop-shadow(0 4px 10px rgba(245, 158, 11, 0.55));
  }
  .state-reminder .bell-badge {
    display: block;
    animation: bell-ring 0.5s ease-in-out infinite;
    transform-origin: 50% 15%;
  }
  @keyframes bell-ring {
    0%, 100% { transform: rotate(0deg) scale(1); }
    20% { transform: rotate(18deg) scale(1.08); }
    40% { transform: rotate(-16deg) scale(1.08); }
    60% { transform: rotate(12deg); }
    80% { transform: rotate(-10deg); }
  }

  /* Floating hearts & Zzz particles */
  .particles {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .heart-pop {
    position: absolute;
    font-size: 14px;
    animation: float-up 0.95s ease-out forwards;
  }
  @keyframes float-up {
    0% { opacity: 1; transform: translateY(0) scale(0.7); }
    100% { opacity: 0; transform: translateY(-34px) scale(1.2); }
  }

  .zzz-badge {
    position: absolute;
    top: 2px;
    right: 2px;
    font-size: 12px;
    font-weight: 700;
    color: #a5b4fc;
    opacity: 0;
    pointer-events: none;
  }
  .state-sleeping .zzz-badge {
    opacity: 0.9;
    animation: zzz-drift 2.8s ease-in-out infinite;
  }
  @keyframes zzz-drift {
    0%, 100% { transform: translate(0, 0) scale(0.92); opacity: 0.55; }
    50% { transform: translate(5px, -8px) scale(1.08); opacity: 1; }
  }

  /* Fixed-height footer keeps mascot anchored when status pill toggles */
  .pet-footer {
    width: 100%;
    height: 60px;
    margin-top: 4px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-start;
    gap: 5px;
    pointer-events: none;
    flex-shrink: 0;
  }

  /* Compact bottom status pill */
  .status-pill {
    pointer-events: auto;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 22px;
    padding: 0 9px;
    border-radius: 999px;
    background: var(--card-bg);
    border: 1px solid var(--card-border);
    color: var(--card-fg);
    font-size: 10.5px;
    font-weight: 600;
    line-height: 1;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.25);
    max-width: 210px;
    transition: border-color 0.16s ease, transform 0.16s ease;
    flex-shrink: 0;
  }
  .status-pill:hover {
    border-color: var(--accent);
    transform: translateY(-1px);
  }
  .status-pill.hidden {
    display: none;
  }
  .status-dot {
    width: 6px;
    height: 6px;
    border-radius: 999px;
    background: var(--emerald);
    flex-shrink: 0;
  }
  .status-dot.busy {
    background: #38bdf8;
    box-shadow: 0 0 8px #38bdf8;
  }
  .status-dot.paused {
    background: var(--gold);
    box-shadow: none;
  }
  .status-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* Corner Pending/Overdue Memo Badge on Pet Stage */
  .memo-corner {
    position: absolute;
    top: 2px;
    left: 2px;
    min-width: 20px;
    height: 20px;
    padding: 0 5px;
    border-radius: 999px;
    background: linear-gradient(135deg, #f59e0b, #fbbf24);
    color: #18181b;
    font-size: 10.5px;
    font-weight: 800;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 3px 10px rgba(245, 158, 11, 0.45);
    cursor: pointer;
    pointer-events: auto;
    transition: transform 0.16s ease;
  }
  .memo-corner:hover { transform: scale(1.1); }
  .memo-corner.overdue {
    background: linear-gradient(135deg, #e11d48, #fb7185);
    color: #fff;
    box-shadow: 0 3px 12px rgba(225, 29, 72, 0.55);
  }
  .memo-corner.hidden { display: none; }

  /* Frosted Hover Mini-Dock beneath Mascot */
  .mini-dock {
    padding: 3px 4px;
    height: 30px;
    border-radius: 999px;
    background: var(--card-bg);
    border: 1px solid var(--card-border);
    box-shadow: 0 8px 22px rgba(0, 0, 0, 0.32);
    -webkit-backdrop-filter: blur(18px) saturate(165%);
    backdrop-filter: blur(18px) saturate(165%);
    display: inline-flex;
    align-items: center;
    gap: 2px;
    opacity: 0;
    transform: translateY(-4px) scale(0.96);
    pointer-events: none;
    transition: opacity 0.16s ease, transform 0.16s ease;
    flex-shrink: 0;
  }
  .mini-dock.visible {
    opacity: 1;
    transform: translateY(0) scale(1);
    pointer-events: auto;
  }
  .dock-btn {
    border: none;
    background: transparent;
    color: var(--card-fg);
    font-size: 11px;
    font-weight: 600;
    line-height: 1;
    height: 22px;
    padding: 0 8px;
    border-radius: 999px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    transition: background 0.14s ease, color 0.14s ease;
    white-space: nowrap;
  }
  .dock-icon {
    width: 12.5px;
    height: 12.5px;
    flex-shrink: 0;
    opacity: 0.85;
    transition: opacity 0.14s ease;
  }
  .dock-btn:hover {
    background: rgba(129, 140, 248, 0.18);
    color: var(--accent);
  }
  .dock-btn:hover .dock-icon {
    opacity: 1;
  }
  .dock-badge {
    font-size: 9.5px;
    font-weight: 700;
    line-height: 1.3;
    padding: 0 4.5px;
    border-radius: 999px;
    background: rgba(251, 191, 36, 0.22);
    color: #f59e0b;
  }

  /* Terminal CLI Star Monitor Bar above Mascot */
  .cli-stars-slot {
    width: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-end;
    margin-bottom: 4px;
    pointer-events: none;
    position: relative;
    z-index: 6;
  }
  .cli-star-tip {
    pointer-events: none;
    margin-bottom: 4px;
    padding: 3px 8px;
    border-radius: 999px;
    background: var(--card-bg);
    border: 1px solid var(--card-border);
    color: var(--card-fg);
    font-size: 10.5px;
    font-weight: 600;
    line-height: 1.25;
    max-width: 240px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    box-shadow: 0 6px 16px rgba(0, 0, 0, 0.28);
    -webkit-backdrop-filter: blur(14px);
    backdrop-filter: blur(14px);
    opacity: 0;
    transform: translateY(3px);
    transition: opacity 0.14s ease, transform 0.14s ease;
  }
  .cli-star-tip.visible {
    opacity: 1;
    transform: translateY(0);
  }
  .cli-star-tip.hidden {
    display: none;
  }
  .cli-stars {
    pointer-events: auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    padding: 4px 9px;
    border-radius: 999px;
    background: var(--card-bg);
    border: 1px solid var(--card-border);
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.28);
    -webkit-backdrop-filter: blur(16px) saturate(160%);
    backdrop-filter: blur(16px) saturate(160%);
    max-width: calc(100vw - 24px);
    transition: border-color 0.16s ease, box-shadow 0.16s ease;
  }
  .cli-stars.has-ready {
    border-color: rgba(52, 211, 153, 0.55);
    box-shadow: 0 6px 20px rgba(16, 185, 129, 0.28), 0 2px 8px rgba(0, 0, 0, 0.26);
  }
  .cli-stars.hidden {
    display: none;
  }
  .cli-star {
    position: relative;
    border: none;
    background: transparent;
    padding: 0;
    width: 19px;
    height: 19px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    border-radius: 999px;
    transition: transform 0.15s cubic-bezier(0.22, 1, 0.36, 1);
  }
  .cli-star:hover {
    transform: scale(1.22);
  }
  .cli-star svg {
    width: 16px;
    height: 16px;
    overflow: visible;
    display: block;
  }
  .cli-star.state-running svg {
    filter: drop-shadow(0 0 6px rgba(251, 191, 36, 0.8));
    animation: star-twinkle 1.7s ease-in-out infinite;
  }
  .cli-star.state-ready svg {
    filter: drop-shadow(0 0 7px rgba(52, 211, 153, 0.9));
    animation: star-ready-pop 0.42s cubic-bezier(0.34, 1.56, 0.64, 1) 1;
  }
  .cli-star.state-waiting svg {
    filter: drop-shadow(0 0 8px rgba(16, 185, 129, 0.95));
    animation: star-waiting-bounce 1.25s ease-in-out infinite;
  }
  .cli-star.state-waiting::after {
    content: "";
    position: absolute;
    inset: -2px;
    border-radius: 999px;
    border: 1.5px solid rgba(52, 211, 153, 0.85);
    animation: star-ring 1.5s ease-out infinite;
    pointer-events: none;
  }
  .cli-star-more {
    font-size: 10px;
    font-weight: 700;
    color: var(--card-sub);
    padding: 0 2px;
    line-height: 1;
  }
  @keyframes star-twinkle {
    0%, 100% { transform: scale(0.92); opacity: 0.78; }
    50% { transform: scale(1.09); opacity: 1; }
  }
  @keyframes star-ready-pop {
    0% { transform: scale(0.55) rotate(-18deg); }
    65% { transform: scale(1.24) rotate(8deg); }
    100% { transform: scale(1) rotate(0deg); }
  }
  @keyframes star-waiting-bounce {
    0%, 100% { transform: scale(0.96); }
    50% { transform: scale(1.16); }
  }
  @keyframes star-ring {
    0% { transform: scale(0.85); opacity: 0.9; }
    100% { transform: scale(1.65); opacity: 0; }
  }
</style>
</head>
<body>
  <div class="canvas" id="canvas">
    <div class="bubble-slot">
      <div class="bubble hidden" id="bubble">
        <div class="bubble-head">
          <span class="bubble-tag tag-pat" id="bubbleTag">灵宠</span>
          <button class="bubble-close" id="bubbleClose" title="关闭">×</button>
        </div>
        <div class="bubble-title" id="bubbleTitle"></div>
        <div class="bubble-body" id="bubbleBody"></div>
        <div class="bubble-actions" id="bubbleActions" style="display:none;">
          <button class="btn-mini" id="btnAck">知道了</button>
          <button class="btn-mini" id="btnSnooze" style="display:none;">+10m</button>
          <button class="btn-mini primary" id="btnOpen">查看会话</button>
        </div>
      </div>
    </div>

    <div class="cli-stars-slot">
      <div class="cli-star-tip hidden" id="cliStarTip"></div>
      <div class="cli-stars hidden" id="cliStars"></div>
    </div>

    <div class="pet-wrap" id="petWrap">
      <div class="work-aura"></div>
      <div id="svgMount" style="width:100%;height:100%;"></div>

      <div class="memo-corner hidden" id="memoCorner" title="点击展开便签与提醒">0</div>

      <svg class="bell-badge" viewBox="0 0 36 36" fill="none">
        <path d="M5 14C5 8.5 9 4.5 14 3.5" stroke="#FBBF24" stroke-width="2.2" stroke-linecap="round"/>
        <path d="M31 14C31 8.5 27 4.5 22 3.5" stroke="#FBBF24" stroke-width="2.2" stroke-linecap="round"/>
        <path d="M18 6C12.5 6 9 10.2 9 16V22L6.5 25.5C6.1 26.1 6.5 27 7.3 27H28.7C29.5 27 29.9 26.1 29.5 25.5L27 22V16C27 10.2 23.5 6 18 6Z" fill="#F59E0B" stroke="#FEF3C7" stroke-width="1.6"/>
        <circle cx="18" cy="29.5" r="3" fill="#FBBF24"/>
      </svg>

      <div class="zzz-badge">Zzz</div>
      <div class="particles" id="particles"></div>
    </div>

    <div class="pet-footer">
      <div class="status-pill hidden" id="statusPill" title="点击查看状态或倒计时">
        <span class="status-dot busy" id="statusDot"></span>
        <span class="status-text" id="statusText">思考中…</span>
      </div>

      <div class="mini-dock" id="miniDock">
        <button class="dock-btn" id="dockMemos" title="打开便签与提醒">
          <svg class="dock-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <path d="M10.5 2.5H4a1.5 1.5 0 0 0-1.5 1.5v8A1.5 1.5 0 0 0 4 13.5h8a1.5 1.5 0 0 0 1.5-1.5V5.5L10.5 2.5Z"/>
            <path d="M10 2.5V6h3.5"/>
            <path d="M5.5 8.5h5M5.5 11h3"/>
          </svg>
          <span>便签</span>
          <span class="dock-badge" id="dockMemoCount" style="display:none;">0</span>
        </button>
        <button class="dock-btn" id="dockTimer" title="专注计时">
          <svg class="dock-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="8" cy="9" r="5"/>
            <path d="M8 6.5V9l1.8 1.2"/>
            <path d="M6.5 2.2h3"/>
          </svg>
          <span>计时</span>
        </button>
        <button class="dock-btn" id="dockAssistant" title="返回主工作台个人助手">
          <svg class="dock-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <path d="M13.5 8a5.5 5.5 0 0 1-5.5 5.5c-.9 0-1.75-.22-2.5-.6L2.5 13.5l.7-2.6A5.48 5.48 0 0 1 2.5 8a5.5 5.5 0 0 1 11 0Z"/>
          </svg>
          <span>对话</span>
        </button>
      </div>
    </div>
  </div>

  <script>
    const CHARACTER_SVGS = {
      "cyber-cat": \`
        <svg class="mascot-svg" viewBox="0 0 110 110" fill="none">
          <!-- Tail -->
          <path class="pet-tail" d="M77 83C91 81 98 70 94 59C91 52 84 55 86 62C88 68 83 74 75 76" stroke="#272736" stroke-width="8" stroke-linecap="round"/>
          <path class="pet-tail" d="M94 59C92 54 86 55 87 60" stroke="#818CF8" stroke-width="4.5" stroke-linecap="round"/>
          <!-- Shadow -->
          <ellipse cx="53" cy="96" rx="28" ry="5.5" fill="rgba(0,0,0,0.22)"/>
          <!-- Body -->
          <rect x="30" y="58" width="46" height="35" rx="19" fill="#1E1E2A" stroke="#34344A" stroke-width="2"/>
          <ellipse cx="53" cy="76" rx="13" ry="11" fill="#2A2A3C"/>
          <!-- Collar & Bell -->
          <path d="M36 64C44 68 62 68 70 64" stroke="#6366F1" stroke-width="3.5" stroke-linecap="round"/>
          <circle cx="53" cy="68" r="4" fill="#FBBF24"/>
          <!-- Left & Right Ears -->
          <g class="ear-twitch">
            <path d="M25 42L19 16L42 27Z" fill="#1E1E2A" stroke="#34344A" stroke-width="2" stroke-linejoin="round"/>
            <path d="M26 37L23 21L37 28Z" fill="#818CF8" opacity="0.85"/>
          </g>
          <path d="M81 42L87 16L64 27Z" fill="#1E1E2A" stroke="#34344A" stroke-width="2" stroke-linejoin="round"/>
          <path d="M80 37L83 21L69 28Z" fill="#38BDF8" opacity="0.85"/>
          <!-- Head -->
          <rect x="21" y="25" width="64" height="46" rx="23" fill="#222230" stroke="#3A3A52" stroke-width="2"/>
          <!-- Blush -->
          <ellipse cx="32" cy="56" rx="5" ry="2.8" fill="#F472B6" opacity="0.48"/>
          <ellipse cx="74" cy="56" rx="5" ry="2.8" fill="#F472B6" opacity="0.48"/>
          <!-- Normal Eyes -->
          <g class="eyes-normal">
            <ellipse cx="39" cy="48" rx="5.5" ry="6.2" fill="#38BDF8"/>
            <ellipse cx="39" cy="48" rx="2.6" ry="3.8" fill="#0F172A"/>
            <circle cx="37" cy="45.5" r="1.7" fill="#FFFFFF"/>
            <ellipse cx="67" cy="48" rx="5.5" ry="6.2" fill="#818CF8"/>
            <ellipse cx="67" cy="48" rx="2.6" ry="3.8" fill="#0F172A"/>
            <circle cx="65" cy="45.5" r="1.7" fill="#FFFFFF"/>
          </g>
          <!-- Happy Eyes -->
          <g class="eyes-happy">
            <path d="M33 49C35.5 44.5 42.5 44.5 45 49" stroke="#38BDF8" stroke-width="3" stroke-linecap="round"/>
            <path d="M61 49C63.5 44.5 70.5 44.5 73 49" stroke="#A5B4FC" stroke-width="3" stroke-linecap="round"/>
          </g>
          <!-- Sleeping Eyes -->
          <g class="eyes-sleep">
            <path d="M34 49C36.5 52 41.5 52 44 49" stroke="#94A3B8" stroke-width="2.6" stroke-linecap="round"/>
            <path d="M62 49C64.5 52 69.5 52 72 49" stroke="#94A3B8" stroke-width="2.6" stroke-linecap="round"/>
          </g>
          <!-- Nose & Mouth -->
          <path d="M49 55C50.5 57.5 53 57.5 53 55C53 57.5 55.5 57.5 57 55" stroke="#E2E8F0" stroke-width="2" stroke-linecap="round"/>
          <!-- Paws -->
          <ellipse cx="41" cy="91" rx="7" ry="4.5" fill="#2A2A3C" stroke="#3A3A52" stroke-width="1.5"/>
          <ellipse cx="65" cy="91" rx="7" ry="4.5" fill="#2A2A3C" stroke="#3A3A52" stroke-width="1.5"/>
        </svg>
      \`,
      "mochi-spirit": \`
        <svg class="mascot-svg" viewBox="0 0 110 110" fill="none">
          <ellipse cx="55" cy="95" rx="29" ry="5.5" fill="rgba(0,0,0,0.18)"/>
          <!-- Sprout on head -->
          <g class="ear-twitch" style="transform-origin:55px 26px;">
            <path d="M55 27C55 18 59 12 66 11C66 18 61 23 55 25" fill="#34D399"/>
            <path d="M55 27C54 20 49 15 43 15C44 21 49 25 55 26" fill="#6EE7B7"/>
            <path d="M55 29V22" stroke="#059669" stroke-width="2.2" stroke-linecap="round"/>
          </g>
          <!-- Soft Mochi Body -->
          <path d="M22 65C22 40 35 26 55 26C75 26 88 40 88 65C88 83 76 92 55 92C34 92 22 83 22 65Z" fill="#FFFDF9" stroke="#E5DEC9" stroke-width="2.2"/>
          <!-- Rosy Cheeks -->
          <ellipse cx="34" cy="61" rx="6.5" ry="3.8" fill="#FDA4AF" opacity="0.72"/>
          <ellipse cx="76" cy="61" rx="6.5" ry="3.8" fill="#FDA4AF" opacity="0.72"/>
          <!-- Normal Eyes -->
          <g class="eyes-normal">
            <circle cx="42" cy="53" r="4.8" fill="#27272A"/>
            <circle cx="40.4" cy="51.2" r="1.7" fill="#FFFFFF"/>
            <circle cx="68" cy="53" r="4.8" fill="#27272A"/>
            <circle cx="66.4" cy="51.2" r="1.7" fill="#FFFFFF"/>
          </g>
          <!-- Happy Eyes -->
          <g class="eyes-happy">
            <path d="M37 54C39.5 49.5 44.5 49.5 47 54" stroke="#27272A" stroke-width="2.8" stroke-linecap="round"/>
            <path d="M63 54C65.5 49.5 70.5 49.5 73 54" stroke="#27272A" stroke-width="2.8" stroke-linecap="round"/>
          </g>
          <!-- Sleep Eyes -->
          <g class="eyes-sleep">
            <path d="M37 54C39.5 57 44.5 57 47 54" stroke="#71717A" stroke-width="2.4" stroke-linecap="round"/>
            <path d="M63 54C65.5 57 70.5 57 73 54" stroke="#71717A" stroke-width="2.4" stroke-linecap="round"/>
          </g>
          <!-- Smile -->
          <path d="M51 59C53 62 57 62 59 59" stroke="#52525B" stroke-width="2.2" stroke-linecap="round"/>
          <!-- Little Nubby Arms -->
          <ellipse cx="23" cy="67" rx="5.5" ry="4" fill="#FFFDF9" stroke="#E5DEC9" stroke-width="2"/>
          <ellipse cx="87" cy="67" rx="5.5" ry="4" fill="#FFFDF9" stroke="#E5DEC9" stroke-width="2"/>
        </svg>
      \`,
      "aurora-fox": \`
        <svg class="mascot-svg" viewBox="0 0 110 110" fill="none">
          <!-- Fluffy Tail -->
          <g class="pet-tail">
            <path d="M73 84C92 84 102 68 95 53C90 44 79 51 77 63C75 72 72 78 69 81Z" fill="#FB7185"/>
            <path d="M95 53C91 46 83 49 80 57C85 59 91 58 95 53Z" fill="#FFF1F2"/>
          </g>
          <ellipse cx="52" cy="96" rx="27" ry="5.5" fill="rgba(0,0,0,0.2)"/>
          <!-- Body -->
          <rect x="32" y="59" width="40" height="33" rx="17" fill="#F43F5E"/>
          <path d="M43 62C43 62 52 79 61 62Z" fill="#FFF1F2"/>
          <!-- Big Fox Ears -->
          <g class="ear-twitch">
            <path d="M23 41L15 12L42 25Z" fill="#F43F5E" stroke="#E11D48" stroke-width="1.8" stroke-linejoin="round"/>
            <path d="M25 36L20 18L37 26Z" fill="#FDE047" opacity="0.85"/>
          </g>
          <path d="M81 41L89 12L62 25Z" fill="#A855F7" stroke="#9333EA" stroke-width="1.8" stroke-linejoin="round"/>
          <path d="M79 36L84 18L67 26Z" fill="#C084FC" opacity="0.9"/>
          <!-- Head -->
          <path d="M19 49C19 32 33 24 52 24C71 24 85 32 85 49C85 63 72 70 52 70C32 70 19 63 19 49Z" fill="url(#foxGrad)"/>
          <path d="M21 53C30 53 40 62 52 69C64 62 74 53 83 53C81 64 68 70 52 70C36 70 23 64 21 53Z" fill="#FFF1F2"/>
          <!-- Normal Eyes -->
          <g class="eyes-normal">
            <ellipse cx="38" cy="48" rx="4.8" ry="5.5" fill="#1E1B4B"/>
            <circle cx="36.5" cy="46" r="1.6" fill="#FFFFFF"/>
            <ellipse cx="66" cy="48" rx="4.8" ry="5.5" fill="#1E1B4B"/>
            <circle cx="64.5" cy="46" r="1.6" fill="#FFFFFF"/>
          </g>
          <g class="eyes-happy">
            <path d="M33 49C35.5 44.5 41 44.5 43.5 49" stroke="#1E1B4B" stroke-width="2.8" stroke-linecap="round"/>
            <path d="M61 49C63.5 44.5 69 44.5 71.5 49" stroke="#1E1B4B" stroke-width="2.8" stroke-linecap="round"/>
          </g>
          <g class="eyes-sleep">
            <path d="M33 49C35.5 52 41 52 43.5 49" stroke="#4C1D95" stroke-width="2.4" stroke-linecap="round"/>
            <path d="M61 49C63.5 52 69 52 71.5 49" stroke="#4C1D95" stroke-width="2.4" stroke-linecap="round"/>
          </g>
          <circle cx="52" cy="56" r="2.6" fill="#1E1B4B"/>
          <defs>
            <linearGradient id="foxGrad" x1="19" y1="24" x2="85" y2="70" gradientUnits="userSpaceOnUse">
              <stop stop-color="#FB7185"/>
              <stop offset="1" stop-color="#A855F7"/>
            </linearGradient>
          </defs>
        </svg>
      \`
    };

    const PAT_LINES = [
      "随时待命～有消息第一时间喊你",
      "摸摸头！今天也要顺顺利利 ✨",
      "双击我可以打开主工作台哦",
      "右键点我能开便签、定时和换形象～",
      "微信守护在线中，放心忙你的吧"
    ];

    const canvas = document.getElementById("canvas");
    const petWrap = document.getElementById("petWrap");
    const svgMount = document.getElementById("svgMount");
    const particles = document.getElementById("particles");
    const bubble = document.getElementById("bubble");
    const bubbleTag = document.getElementById("bubbleTag");
    const bubbleClose = document.getElementById("bubbleClose");
    const bubbleTitle = document.getElementById("bubbleTitle");
    const bubbleBody = document.getElementById("bubbleBody");
    const bubbleActions = document.getElementById("bubbleActions");
    const btnAck = document.getElementById("btnAck");
    const btnSnooze = document.getElementById("btnSnooze");
    const btnOpen = document.getElementById("btnOpen");
    const statusPill = document.getElementById("statusPill");
    const statusDot = document.getElementById("statusDot");
    const statusText = document.getElementById("statusText");
    const memoCorner = document.getElementById("memoCorner");
    const miniDock = document.getElementById("miniDock");
    const dockAssistant = document.getElementById("dockAssistant");
    const dockMemos = document.getElementById("dockMemos");
    const dockMemoCount = document.getElementById("dockMemoCount");
    const dockTimer = document.getElementById("dockTimer");
    const cliStarsEl = document.getElementById("cliStars");
    const cliStarTipEl = document.getElementById("cliStarTip");

    let currentChar = "";
    let customPetState = null;
    let locked = false;
    let showTaskStatus = true;
    let runtime = { inFlightCount: 0, subagentCount: 0, latestStep: "", sleeping: false };
    let cliSessions = [];
    let hoveredStarId = "";
    let focusTimer = null;
    let focusTickInterval = null;
    let tempState = "";
    let tempStateTimer = null;
    let bubbleTimer = null;
    let dockHideTimer = null;
    let currentThreadId = "";
    let currentMemoId = "";
    let overPet = false;
    let overBubble = false;
    let overPill = false;
    let overDock = false;
    let overStars = false;
    let dragging = false;
    let dragMoved = false;
    let firstClickDragged = false;
    let downX = 0;
    let downY = 0;
    let lastHit = null;

    function syncHitTest(force) {
      const hit = Boolean(dragging || overPet || overBubble || overPill || overDock || overStars);
      if (!force && hit === lastHit) return;
      lastHit = hit;
      window.petBridge && window.petBridge.setHit(hit);
    }

    const CLI_DISPLAY_NAMES = { agy: "AGY", codex: "Codex", claude: "Claude" };

    function formatCliStarTooltip(sess) {
      const isCodexDesktop =
        sess.cli === "codex" &&
        ((sess.appBundleId || "").toLowerCase() === "com.openai.codex" ||
          (!sess.cmuxSurfaceId && !sess.tty && !sess.termProgram));
      const cliName = isCodexDesktop
        ? "Codex App"
        : CLI_DISPLAY_NAMES[sess.cli] || String(sess.cli || "CLI").toUpperCase();
      const label = sess.label ? " · " + sess.label : "";
      if (sess.state === "waiting") return cliName + label + " · 等待决策（点击切回）";
      if (sess.state === "ready") return cliName + label + " · 已完成（点击切回）";
      return cliName + label + " · 运行中（点击切回）";
    }

    let lastCliStarsRenderKey = "";

    function renderCliStars() {
      const list = Array.isArray(cliSessions) ? cliSessions : [];
      if (list.length === 0) {
        lastCliStarsRenderKey = "";
        cliStarsEl.classList.add("hidden");
        cliStarsEl.classList.remove("has-ready");
        cliStarsEl.innerHTML = "";
        cliStarTipEl.classList.add("hidden");
        cliStarTipEl.classList.remove("visible");
        hoveredStarId = "";
        if (overStars) {
          overStars = false;
          syncHitTest();
        }
        return;
      }

      cliStarsEl.classList.remove("hidden");
      const hasGreen = list.some((s) => s.state === "ready" || s.state === "waiting");
      cliStarsEl.classList.toggle("has-ready", hasGreen);

      const maxShown = 8;
      const shown = list.slice(0, maxShown);
      const renderKey =
        list.length +
        "::" +
        shown
          .map((s) => [s.id, s.cli, s.state, s.label || "", s.appBundleId || ""].join("|"))
          .join(";;");

      if (renderKey === lastCliStarsRenderKey) {
        if (hoveredStarId) {
          const still = shown.find((s) => s.id === hoveredStarId);
          if (still) {
            cliStarTipEl.textContent = formatCliStarTooltip(still);
          }
        }
        return;
      }
      lastCliStarsRenderKey = renderKey;
      cliStarsEl.innerHTML = "";

      for (const sess of shown) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "cli-star state-" + (sess.state || "running");
        btn.dataset.sid = sess.id;
        const fill = sess.state === "running" ? "#FBBF24" : "#34D399";
        const stroke = sess.state === "running" ? "#FEF3C7" : "#D1FAE5";
        btn.innerHTML =
          '<svg viewBox="0 0 24 24" fill="none">' +
          '<path d="M12 2.4L14.85 8.2L21.25 9.12L16.62 13.63L17.72 20L12 16.98L6.28 20L7.38 13.63L2.75 9.12L9.15 8.2L12 2.4Z" ' +
          'fill="' + fill + '" stroke="' + stroke + '" stroke-width="1.35" stroke-linejoin="round"/>' +
          '</svg>';
        btn.addEventListener("pointerdown", (e) => {
          e.stopPropagation();
        });
        btn.addEventListener("mouseenter", () => {
          hoveredStarId = sess.id;
          cliStarTipEl.textContent = formatCliStarTooltip(sess);
          cliStarTipEl.classList.remove("hidden");
          requestAnimationFrame(() => cliStarTipEl.classList.add("visible"));
        });
        btn.addEventListener("mouseleave", () => {
          if (hoveredStarId === sess.id) {
            hoveredStarId = "";
            cliStarTipEl.classList.remove("visible");
            setTimeout(() => {
              if (!hoveredStarId) cliStarTipEl.classList.add("hidden");
            }, 140);
          }
        });
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          hoveredStarId = "";
          cliStarTipEl.classList.remove("visible");
          cliStarTipEl.classList.add("hidden");
          window.petBridge && window.petBridge.action("focusCliSession", { id: sess.id });
        });
        btn.addEventListener("contextmenu", (e) => {
          e.preventDefault();
          e.stopPropagation();
          window.petBridge && window.petBridge.action("dismissCliSession", { id: sess.id });
        });
        cliStarsEl.appendChild(btn);
      }

      if (list.length > maxShown) {
        const more = document.createElement("span");
        more.className = "cli-star-more";
        more.textContent = "+" + (list.length - maxShown);
        cliStarsEl.appendChild(more);
      }

      if (hoveredStarId) {
        const still = shown.find((s) => s.id === hoveredStarId);
        if (still) {
          cliStarTipEl.textContent = formatCliStarTooltip(still);
        } else {
          hoveredStarId = "";
          cliStarTipEl.classList.remove("visible");
          cliStarTipEl.classList.add("hidden");
        }
      }
    }

    function showDock() {
      if (dockHideTimer) { clearTimeout(dockHideTimer); dockHideTimer = null; }
      miniDock.classList.add("visible");
    }
    function hideDockImmediately() {
      if (dockHideTimer) { clearTimeout(dockHideTimer); dockHideTimer = null; }
      miniDock.classList.remove("visible");
      overDock = false;
      syncHitTest();
    }
    function scheduleDockHide() {
      if (dockHideTimer) clearTimeout(dockHideTimer);
      dockHideTimer = setTimeout(() => {
        if (!overPet && !overDock && !overPill) {
          miniDock.classList.remove("visible");
          overDock = false;
          syncHitTest();
        }
      }, 360);
    }

    function formatRemainMs(ms) {
      const remSec = Math.max(0, Math.ceil(ms / 1000));
      const m = Math.floor(remSec / 60);
      const s = remSec % 60;
      return String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
    }

    function getFocusRemainingMs() {
      if (!focusTimer) return 0;
      if (focusTimer.paused) return Math.max(0, Number(focusTimer.remainingMs || 0));
      return Math.max(0, Number(focusTimer.endAt || 0) - Date.now());
    }

    function isFocusActive() {
      if (!focusTimer) return false;
      return focusTimer.paused
        ? Number(focusTimer.remainingMs || 0) > 0
        : Number(focusTimer.endAt || 0) > Date.now();
    }

    function applyVisualState() {
      canvas.classList.remove(
        "state-sleeping",
        "state-working",
        "state-message",
        "state-reminder",
        "state-happy"
      );
      if (tempState) {
        canvas.classList.add("state-" + tempState);
      } else if (showTaskStatus && (runtime.inFlightCount > 0 || runtime.subagentCount > 0)) {
        canvas.classList.add("state-working");
      } else if (runtime.sleeping) {
        canvas.classList.add("state-sleeping");
      }

      // Sync custom image pet alternate state frames (happy / reminder / message / sleep)
      if (customPetState) {
        const imgEl = svgMount.querySelector(".custom-pet-img");
        if (imgEl) {
          let desiredSrc = customPetState.idleDataUrl;
          if (
            (tempState === "happy" || tempState === "message" || tempState === "reminder") &&
            customPetState.happyDataUrl
          ) {
            desiredSrc = customPetState.happyDataUrl;
          } else if (
            !tempState &&
            runtime.sleeping &&
            !(showTaskStatus && (runtime.inFlightCount > 0 || runtime.subagentCount > 0)) &&
            customPetState.sleepDataUrl
          ) {
            desiredSrc = customPetState.sleepDataUrl;
          }
          if (imgEl.getAttribute("src") !== desiredSrc) {
            imgEl.setAttribute("src", desiredSrc);
          }
        }
      }

      const totalBusy = (runtime.inFlightCount || 0) + (runtime.subagentCount || 0);
      const hasFocus = isFocusActive();
      const focusPaused = Boolean(hasFocus && focusTimer && focusTimer.paused);
      const focusTimeStr = hasFocus ? formatRemainMs(getFocusRemainingMs()) : "";
      if (showTaskStatus && totalBusy > 0) {
        statusPill.classList.remove("hidden");
        statusDot.classList.add("busy");
        statusDot.classList.remove("paused");
        const focusSuffix = hasFocus
          ? (focusPaused ? " · ⏸ " : " · ⏱ ") + focusTimeStr
          : "";
        if (runtime.subagentCount > 0) {
          statusText.textContent =
            (runtime.latestStep
              ? "⚡ " + runtime.subagentCount + " 任务 · " + runtime.latestStep
              : "⚡ " + runtime.subagentCount + " 项后台任务") + focusSuffix;
        } else {
          statusText.textContent = "思考回复中…" + focusSuffix;
        }
      } else if (hasFocus) {
        statusPill.classList.remove("hidden");
        statusDot.classList.toggle("busy", !focusPaused);
        statusDot.classList.toggle("paused", focusPaused);
        statusText.textContent =
          (focusPaused ? "⏸ " : "⏱ ") +
          focusTimeStr +
          " · " +
          (focusTimer.label || "专注中");
      } else {
        statusPill.classList.add("hidden");
        overPill = false;
        syncHitTest();
      }
    }

    function setTempState(st, ms) {
      if (tempStateTimer) clearTimeout(tempStateTimer);
      tempState = st;
      applyVisualState();
      if (ms > 0) {
        tempStateTimer = setTimeout(() => {
          tempState = "";
          applyVisualState();
        }, ms);
      }
    }

    function spawnHearts(symbol) {
      for (let i = 0; i < 3; i++) {
        const span = document.createElement("span");
        span.className = "heart-pop";
        span.textContent = symbol || "✨";
        span.style.left = (24 + Math.random() * 52) + "%";
        span.style.top = (16 + Math.random() * 24) + "%";
        span.style.animationDelay = (i * 0.11) + "s";
        particles.appendChild(span);
        setTimeout(() => span.remove(), 1100);
      }
    }

    function hideBubble() {
      if (bubbleTimer) {
        clearTimeout(bubbleTimer);
        bubbleTimer = null;
      }
      bubble.classList.remove("visible");
      overBubble = false;
      syncHitTest();
      if (tempState === "reminder" || tempState === "message") {
        tempState = "";
        applyVisualState();
      }
      setTimeout(() => {
        if (!bubble.classList.contains("visible")) {
          bubble.classList.add("hidden");
          if (overBubble) {
            overBubble = false;
            syncHitTest();
          }
        }
      }, 200);
    }

    function scheduleBubbleAutoHide(delayMs) {
      if (bubbleTimer) clearTimeout(bubbleTimer);
      bubbleTimer = setTimeout(() => {
        if (overBubble && bubble.classList.contains("visible")) {
          scheduleBubbleAutoHide(1500);
          return;
        }
        hideBubble();
      }, delayMs);
    }

    function showBubble(opts) {
      if (bubbleTimer) clearTimeout(bubbleTimer);
      currentThreadId = opts.threadId || "";
      currentMemoId = opts.memoId || "";
      bubble.className = "bubble kind-" + (opts.kind || "pat") + (currentThreadId || currentMemoId ? " clickable" : "");
      bubbleTag.className = "bubble-tag tag-" + (opts.kind || "pat");
      bubbleTag.textContent = opts.tag || "灵宠";
      bubbleTitle.textContent = opts.title || "";
      bubbleTitle.style.display = opts.title ? "block" : "none";
      bubbleBody.textContent = opts.body || "";
      bubbleActions.style.display = opts.showActions ? "flex" : "none";
      btnAck.textContent = currentMemoId ? "✓ 完成" : "知道了";
      btnSnooze.style.display = currentMemoId ? "inline-block" : "none";
      if (currentMemoId) {
        btnOpen.style.display = "inline-block";
        btnOpen.textContent = "便签板";
      } else if (currentThreadId === "__assistant__") {
        btnOpen.style.display = "inline-block";
        btnOpen.textContent = "打开助手";
      } else if (currentThreadId) {
        btnOpen.style.display = "inline-block";
        btnOpen.textContent = "查看会话";
      } else {
        btnOpen.style.display = opts.openBoardTab ? "inline-block" : "none";
        btnOpen.textContent = "展开面板";
      }

      void bubble.offsetWidth;
      bubble.classList.add("visible");

      if (opts.durationMs > 0) {
        scheduleBubbleAutoHide(opts.durationMs);
      }
    }

    // Hover tracking for click-through outside interactive regions
    petWrap.addEventListener("mouseenter", () => { overPet = true; showDock(); syncHitTest(); });
    petWrap.addEventListener("mouseleave", () => { overPet = false; scheduleDockHide(); syncHitTest(); });
    bubble.addEventListener("mouseenter", () => { overBubble = true; syncHitTest(); });
    bubble.addEventListener("mouseleave", () => { overBubble = false; syncHitTest(); });
    statusPill.addEventListener("mouseenter", () => { overPill = true; showDock(); syncHitTest(); });
    statusPill.addEventListener("mouseleave", () => { overPill = false; scheduleDockHide(); syncHitTest(); });
    miniDock.addEventListener("mouseenter", () => { overDock = true; showDock(); syncHitTest(); });
    miniDock.addEventListener("mouseleave", () => { overDock = false; scheduleDockHide(); syncHitTest(); });
    cliStarsEl.addEventListener("mouseenter", () => { overStars = true; syncHitTest(); });
    cliStarsEl.addEventListener("mouseleave", () => { overStars = false; syncHitTest(); });

    // Dragging & Click / Double-Click / Right-Click (Pointer Events with capture so rapid drags never stick)
    let activePointerId = null;
    petWrap.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || memoCorner.contains(e.target)) return;
      downX = e.screenX;
      downY = e.screenY;
      dragMoved = false;
      dragging = true;
      activePointerId = e.pointerId;
      try {
        petWrap.setPointerCapture(e.pointerId);
      } catch {}
      if (!locked) window.petBridge?.dragStart(downX, downY);
    });

    const finishDrag = (pointerId) => {
      if (!dragging) return;
      dragging = false;
      if (pointerId != null) {
        try {
          if (petWrap.hasPointerCapture && petWrap.hasPointerCapture(pointerId)) {
            petWrap.releasePointerCapture(pointerId);
          }
        } catch {}
      }
      activePointerId = null;
      if (!locked) window.petBridge?.dragEnd();
      syncHitTest();
    };

    window.addEventListener("pointermove", (e) => {
      if (!dragging) {
        const el = document.elementFromPoint(e.clientX, e.clientY);
        const nowOverPet = Boolean(el && el.closest("#petWrap"));
        const nowOverBubble = Boolean(el && el.closest("#bubble.visible"));
        const nowOverPill = Boolean(el && el.closest("#statusPill:not(.hidden)"));
        const nowOverDock = Boolean(el && el.closest("#miniDock.visible"));
        const nowOverStars = Boolean(el && el.closest("#cliStars:not(.hidden)"));
        if (nowOverPet !== overPet || nowOverBubble !== overBubble || nowOverPill !== overPill || nowOverDock !== overDock || nowOverStars !== overStars) {
          overPet = nowOverPet;
          overBubble = nowOverBubble;
          overPill = nowOverPill;
          overDock = nowOverDock;
          overStars = nowOverStars;
          if (overPet || overDock || overPill) showDock();
          else scheduleDockHide();
          syncHitTest();
        }
        return;
      }
      if ((e.buttons & 1) === 0) {
        finishDrag(activePointerId);
        return;
      }
      if (Math.abs(e.screenX - downX) > 4 || Math.abs(e.screenY - downY) > 4) {
        dragMoved = true;
      }
      if (dragMoved && !locked) window.petBridge?.dragMove(e.screenX, e.screenY);
    });

    window.addEventListener("pointerup", (e) => finishDrag(e.pointerId));
    window.addEventListener("pointercancel", (e) => finishDrag(e.pointerId));

    window.addEventListener("blur", () => {
      finishDrag(activePointerId);
      overPet = false;
      overBubble = false;
      overPill = false;
      overDock = false;
      overStars = false;
      miniDock.classList.remove("visible");
      syncHitTest();
    });

    window.__petResetHover = () => {
      if (!dragging) {
        overPet = false;
        overBubble = false;
        overPill = false;
        overDock = false;
        overStars = false;
        miniDock.classList.remove("visible");
        syncHitTest(true);
      }
    };

    window.__petRecheckPoint = (clientX, clientY) => {
      if (dragging) return;
      const el = document.elementFromPoint(clientX, clientY);
      overPet = Boolean(el && el.closest("#petWrap"));
      overBubble = Boolean(el && el.closest("#bubble.visible"));
      overPill = Boolean(el && el.closest("#statusPill:not(.hidden)"));
      overDock = Boolean(el && el.closest("#miniDock.visible"));
      overStars = Boolean(el && el.closest("#cliStars:not(.hidden)"));
      syncHitTest(true);
    };

    petWrap.addEventListener("click", (e) => {
      if (e.detail === 1) firstClickDragged = dragMoved;
      if (dragMoved || e.detail > 1) return;
      e.stopPropagation();
      spawnHearts("💛");
      setTempState("happy", 1400);
      if (bubble.classList.contains("hidden")) {
        const pool =
          customPetState && Array.isArray(customPetState.patLines) && customPetState.patLines.length > 0
            ? customPetState.patLines
            : PAT_LINES;
        const line = pool[Math.floor(Math.random() * pool.length)];
        showBubble({
          kind: "pat",
          tag: (customPetState && customPetState.name) || "灵宠互动",
          title: "",
          body: line,
          durationMs: 3600,
          showActions: false
        });
      }
    });

    petWrap.addEventListener("dblclick", (e) => {
      if (e.button !== 0 || dragMoved || firstClickDragged || memoCorner.contains(e.target)) return;
      e.stopPropagation();
      window.petBridge?.action("openMain");
    });

    memoCorner.addEventListener("click", (e) => {
      e.stopPropagation();
      window.petBridge && window.petBridge.action("openBoard", { tab: "memos" });
    });

    dockAssistant.addEventListener("click", (e) => {
      e.stopPropagation();
      window.petBridge && window.petBridge.action("openAssistant");
    });
    dockMemos.addEventListener("click", (e) => {
      e.stopPropagation();
      window.petBridge && window.petBridge.action("openBoard", { tab: "memos" });
    });
    dockTimer.addEventListener("click", (e) => {
      e.stopPropagation();
      window.petBridge && window.petBridge.action("openBoard", { tab: "timer" });
    });

    function openContextMenu(e) {
      e.preventDefault();
      e.stopPropagation();
      hideDockImmediately();
      window.petBridge && window.petBridge.action("contextMenu");
    }

    petWrap.addEventListener("contextmenu", openContextMenu);
    statusPill.addEventListener("contextmenu", openContextMenu);

    bubbleClose.addEventListener("click", (e) => {
      e.stopPropagation();
      hideBubble();
    });

    btnAck.addEventListener("click", (e) => {
      e.stopPropagation();
      const mid = currentMemoId;
      spawnHearts("✨");
      hideBubble();
      setTempState("happy", 1100);
      if (mid) {
        window.petBridge && window.petBridge.action("completeMemo", { id: mid });
      }
    });

    btnSnooze.addEventListener("click", (e) => {
      e.stopPropagation();
      const mid = currentMemoId;
      hideBubble();
      if (mid) {
        window.petBridge && window.petBridge.action("snoozeMemo", { id: mid, minutes: 10 });
      }
    });

    btnOpen.addEventListener("click", (e) => {
      e.stopPropagation();
      const tid = currentThreadId;
      const mid = currentMemoId;
      hideBubble();
      if (mid) {
        window.petBridge && window.petBridge.action("openBoard", { tab: "memos" });
      } else if (tid === "__assistant__") {
        window.petBridge && window.petBridge.action("openAssistant");
      } else if (tid) {
        window.petBridge && window.petBridge.action("openThread", { threadId: tid });
      } else {
        window.petBridge && window.petBridge.action("openBoard", { tab: "schedule" });
      }
    });

    bubble.addEventListener("click", () => {
      if (currentMemoId) {
        hideBubble();
        window.petBridge && window.petBridge.action("openBoard", { tab: "memos" });
        return;
      }
      if (!currentThreadId) return;
      const tid = currentThreadId;
      hideBubble();
      if (tid === "__assistant__") {
        window.petBridge && window.petBridge.action("openAssistant");
      } else {
        window.petBridge && window.petBridge.action("openThread", { threadId: tid });
      }
    });

    statusPill.addEventListener("click", (e) => {
      e.stopPropagation();
      const totalBusy = (runtime.inFlightCount || 0) + (runtime.subagentCount || 0);
      if (totalBusy > 0) {
        window.petBridge && window.petBridge.action("openSubagents");
      } else if (isFocusActive()) {
        window.petBridge && window.petBridge.action("openBoard", { tab: "timer" });
      } else {
        window.petBridge && window.petBridge.action("openBoard", { tab: "schedule" });
      }
    });

    // External API called from Electron main process
    window.__petApplyConfig = (cfg) => {
      if (cfg.customPetRender && cfg.customPetRender.idleDataUrl) {
        const renderKey =
          "custom:" +
          cfg.customPetRender.id +
          ":" +
          (cfg.customPetRender.imageKey || cfg.customPetRender.idleDataUrl.length);
        customPetState = cfg.customPetRender;
        if (renderKey !== currentChar) {
          currentChar = renderKey;
          svgMount.innerHTML = "";
          const img = document.createElement("img");
          img.className = "mascot-svg custom-pet-img";
          img.alt = cfg.customPetRender.name || "自定义灵宠";
          img.src = cfg.customPetRender.idleDataUrl;
          svgMount.appendChild(img);
        }
      } else {
        customPetState = null;
        const charId = Object.prototype.hasOwnProperty.call(CHARACTER_SVGS, cfg.character)
          ? cfg.character
          : "cyber-cat";
        if (charId !== currentChar) {
          currentChar = charId;
          svgMount.innerHTML = CHARACTER_SVGS[charId];
        }
      }
      document.documentElement.style.setProperty("--pet-stage", (cfg.stagePx || 106) + "px");
      document.documentElement.style.setProperty("--pet-opacity", String(cfg.opacity ?? 1));
      document.body.setAttribute("data-light", cfg.isLight ? "true" : "false");
      locked = Boolean(cfg.locked);
      showTaskStatus = cfg.showTaskStatus !== false;
      petWrap.classList.toggle("locked", locked);
      applyVisualState();
    };

    window.__petSyncRuntime = (nextRuntime) => {
      runtime = { ...runtime, ...nextRuntime };
      applyVisualState();
    };

    window.__petSyncCliSessions = (nextSessions) => {
      cliSessions = Array.isArray(nextSessions) ? nextSessions : [];
      renderCliStars();
    };

    window.__petSyncFocusTimer = (nextTimer) => {
      if (
        nextTimer &&
        (nextTimer.paused
          ? Number(nextTimer.remainingMs || 0) > 0
          : Number(nextTimer.endAt || 0) > Date.now())
      ) {
        focusTimer = nextTimer;
      } else {
        focusTimer = null;
      }
      if (focusTickInterval) {
        clearInterval(focusTickInterval);
        focusTickInterval = null;
      }
      if (focusTimer && !focusTimer.paused) {
        focusTickInterval = setInterval(() => {
          if (!focusTimer || (!focusTimer.paused && focusTimer.endAt <= Date.now())) {
            focusTimer = null;
            clearInterval(focusTickInterval);
            focusTickInterval = null;
          }
          applyVisualState();
        }, 1000);
      }
      applyVisualState();
    };

    window.__petSyncMemoBadge = (info) => {
      const pending = Number((info && info.pendingCount) || 0);
      if (pending > 0) {
        dockMemoCount.textContent = String(pending > 99 ? "99+" : pending);
        dockMemoCount.style.display = "inline-block";
      } else {
        dockMemoCount.style.display = "none";
      }
      // Keep the mascot uncluttered: never show the persistent numeric corner badge on the pet
      memoCorner.classList.add("hidden");
      memoCorner.classList.remove("overdue");
    };

    window.__petTriggerEffect = (payload) => {
      if (!payload) return;
      if (payload.type === "memo") {
        spawnHearts("🔔");
        setTempState("reminder", 18000);
        showBubble({
          kind: "reminder",
          tag: "📝 便签到点提醒",
          title: payload.title || "便签提醒",
          body: payload.content || "到点啦，记得处理这条便签哦～",
          memoId: payload.memoId || "",
          showActions: true,
          durationMs: 22000
        });
      } else if (payload.type === "reminder") {
        spawnHearts("🔔");
        setTempState("reminder", 15000);
        showBubble({
          kind: "reminder",
          tag: payload.mode === "subagent" ? "⏰ 定时任务完成" : "⏰ 到点提醒",
          title: payload.title || "日程提醒",
          body: payload.content || "",
          threadId: payload.threadId || "",
          openBoardTab: !payload.threadId,
          showActions: true,
          durationMs: 16000
        });
      } else if (payload.type === "message") {
        spawnHearts("💬");
        setTempState("message", 2400);
        showBubble({
          kind: "message",
          tag: payload.isGroup ? "微信群消息" : "微信新消息",
          title: payload.peerLabel || "微信联系人",
          body: payload.preview || "[新消息]",
          threadId: payload.threadId || "",
          showActions: false,
          durationMs: 7500
        });
      } else if (payload.type === "focusStarted") {
        spawnHearts("⏱");
        setTempState("happy", 1800);
        showBubble({
          kind: "pat",
          tag: "⏱ 专注开启",
          title: payload.title || "专注倒计时",
          body: payload.content || "到点我会摇响小金铃提醒你休息～",
          durationMs: 4600,
          showActions: false
        });
      } else if (payload.type === "cliReady") {
        spawnHearts("⭐");
        if (!tempState) {
          setTempState("happy", 1200);
        }
      } else if (payload.type === "happy") {
        spawnHearts("💛");
        setTempState("happy", 1600);
      } else if (payload.type === "working") {
        setTempState("working", 4000);
      }
    };
  </script>
</body>
</html>`;

export class DesktopPetManager {
  private win: BrowserWindow | null = null;
  private readyPromise: Promise<boolean> | null = null;
  private destroyed = false;
  private config: DesktopPetConfig;
  private uiSkin: UiSkinId = "obsidian";
  private runtime: DesktopPetRuntimeStatus = {
    inFlightCount: 0,
    subagentCount: 0,
    latestStep: "",
    sleeping: false,
    online: false,
  };
  private dragAnchor: { startScreenX: number; startScreenY: number; winX: number; winY: number } | null = null;
  private focusTimer: DesktopPetFocusTimer | null = null;
  private focusTimeout: NodeJS.Timeout | null = null;
  private memoBadge: { pendingCount: number; overdueCount: number } = {
    pendingCount: 0,
    overdueCount: 0,
  };
  private cliSessions: CliMonitorSession[] = [];

  private readonly loadPosition: () => DesktopPetPosition | null;
  private readonly savePosition: (pos: DesktopPetPosition) => void;
  private readonly loadFocusTimer?: () => DesktopPetFocusTimer | null;
  private readonly saveFocusTimer?: (timer: DesktopPetFocusTimer | null) => void;
  private readonly resolveAssetDataUrl?: (filename: string) => string | null;
  private readonly onFocusTimerCompleted?: (info: { label: string; durationMinutes: number }) => void;
  private readonly onFocusTimerChanged?: (snap: DesktopPetFocusTimerSnapshot) => void;
  private readonly onOpenMain: () => void;
  private readonly onOpenAssistant?: () => void;
  private readonly onOpenPetPersona?: () => void;
  private readonly onOpenBoard?: (opts?: { tab?: PetBoardTab; pinned?: boolean; toggle?: boolean }) => void;
  private readonly onOpenSettings?: (section: string) => void;
  private readonly getPetBoardPinned?: () => boolean;
  private readonly onCompleteMemo?: (id: string) => void;
  private readonly onSnoozeMemo?: (id: string, minutes: number) => void;
  private readonly onOpenThread: (threadId: string) => void;
  private readonly onOpenSubagents: () => void;
  private readonly onPatchConfig: (patch: Partial<DesktopPetConfig>) => void;
  private readonly onFocusCliSession?: (id: string) => void;
  private readonly onDismissCliSession?: (id: string) => void;
  private readonly onDismissAllReadyCli?: () => void;

  private readonly handleSetHit = (event: Electron.IpcMainEvent, interactive: boolean) => {
    if (!this.win || this.win.isDestroyed() || event.sender !== this.win.webContents) return;
    try {
      if (interactive) {
        this.win.setIgnoreMouseEvents(false);
      } else {
        this.win.setIgnoreMouseEvents(true, { forward: true });
      }
    } catch {
      // ignore destroyed race
    }
  };

  private readonly handleDragStart = (event: Electron.IpcMainEvent, sx: number, sy: number) => {
    if (!this.win || this.win.isDestroyed() || event.sender !== this.win.webContents) return;
    if (this.config.locked) return;
    const [winX, winY] = this.win.getPosition();
    let startScreenX = sx;
    let startScreenY = sy;
    try {
      const pt = screen.getCursorScreenPoint();
      startScreenX = pt.x;
      startScreenY = pt.y;
    } catch {
      // fallback to renderer screenX/Y
    }
    this.dragAnchor = { startScreenX, startScreenY, winX, winY };
  };

  private readonly handleDragMove = (event: Electron.IpcMainEvent, sx: number, sy: number) => {
    if (!this.win || this.win.isDestroyed() || event.sender !== this.win.webContents) return;
    if (!this.dragAnchor || this.config.locked) return;
    let curX = sx;
    let curY = sy;
    try {
      const pt = screen.getCursorScreenPoint();
      curX = pt.x;
      curY = pt.y;
    } catch {
      // fallback to renderer screenX/Y
    }
    const nextX = Math.round(this.dragAnchor.winX + (curX - this.dragAnchor.startScreenX));
    const nextY = Math.round(this.dragAnchor.winY + (curY - this.dragAnchor.startScreenY));
    const clamped = this.clampToVisibleDisplay(nextX, nextY, this.getWindowDims());
    this.win.setPosition(clamped.x, clamped.y, false);
  };

  private readonly handleDragEnd = (event: Electron.IpcMainEvent) => {
    if (!this.win || this.win.isDestroyed() || event.sender !== this.win.webContents) return;
    if (!this.dragAnchor) return;
    const { winX, winY } = this.dragAnchor;
    this.dragAnchor = null;
    const [x, y] = this.win.getPosition();
    if (x !== winX || y !== winY) this.savePosition({ x, y });
  };

  private readonly handleAction = (
    event: Electron.IpcMainEvent,
    kind: string,
    payload?: unknown
  ) => {
    if (!this.win || this.win.isDestroyed() || event.sender !== this.win.webContents) return;
    if (kind === "openMain") {
      this.onOpenMain();
    } else if (kind === "openAssistant") {
      if (this.onOpenAssistant) this.onOpenAssistant();
      else this.onOpenMain();
    } else if (kind === "openBoard") {
      const obj = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
      if (obj.tab === "assistant") {
        if (this.onOpenAssistant) this.onOpenAssistant();
        else this.onOpenMain();
        return;
      }
      const tab: PetBoardTab | undefined =
        obj.tab === "schedule" || obj.tab === "memos" || obj.tab === "timer"
          ? obj.tab
          : undefined;
      this.onOpenBoard?.({
        ...(tab ? { tab } : {}),
        ...(typeof obj.pinned === "boolean" ? { pinned: obj.pinned } : {}),
        ...(typeof obj.toggle === "boolean" ? { toggle: obj.toggle } : {}),
      });
    } else if (kind === "pinBoard") {
      this.onOpenBoard?.({ tab: "memos", pinned: true });
    } else if (kind === "completeMemo") {
      const id =
        payload && typeof payload === "object" && "id" in payload
          ? String((payload as { id?: unknown }).id || "").trim()
          : "";
      if (id) this.onCompleteMemo?.(id);
    } else if (kind === "snoozeMemo") {
      const obj = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
      const id = String(obj.id || "").trim();
      const mins = Number(obj.minutes) || 10;
      if (id) this.onSnoozeMemo?.(id, mins);
    } else if (kind === "openSubagents") {
      this.onOpenSubagents();
    } else if (kind === "openThread") {
      const tid =
        payload && typeof payload === "object" && "threadId" in payload
          ? String((payload as { threadId?: unknown }).threadId || "").trim()
          : "";
      if (tid === ASSISTANT_THREAD_ID) {
        if (this.onOpenAssistant) this.onOpenAssistant();
        else this.onOpenMain();
      } else if (tid) {
        this.onOpenThread(tid);
      } else {
        this.onOpenMain();
      }
    } else if (kind === "focusCliSession") {
      const id =
        payload && typeof payload === "object" && "id" in payload
          ? String((payload as { id?: unknown }).id || "").trim()
          : "";
      if (id) this.onFocusCliSession?.(id);
    } else if (kind === "dismissCliSession") {
      const id =
        payload && typeof payload === "object" && "id" in payload
          ? String((payload as { id?: unknown }).id || "").trim()
          : "";
      if (id) this.onDismissCliSession?.(id);
    } else if (kind === "contextMenu") {
      this.popupContextMenu();
    }
  };

  constructor(opts: {
    initialConfig: DesktopPetConfig;
    initialSkin?: UiSkinId;
    loadPosition: () => DesktopPetPosition | null;
    savePosition: (pos: DesktopPetPosition) => void;
    loadFocusTimer?: () => DesktopPetFocusTimer | null;
    saveFocusTimer?: (timer: DesktopPetFocusTimer | null) => void;
    resolveAssetDataUrl?: (filename: string) => string | null;
    onFocusTimerCompleted?: (info: { label: string; durationMinutes: number }) => void;
    onFocusTimerChanged?: (snap: DesktopPetFocusTimerSnapshot) => void;
    onOpenMain: () => void;
    onOpenAssistant?: () => void;
    onOpenPetPersona?: () => void;
    onOpenBoard?: (opts?: { tab?: PetBoardTab; pinned?: boolean; toggle?: boolean }) => void;
    onOpenSettings?: (section: string) => void;
    getPetBoardPinned?: () => boolean;
    onCompleteMemo?: (id: string) => void;
    onSnoozeMemo?: (id: string, minutes: number) => void;
    onOpenThread: (threadId: string) => void;
    onOpenSubagents: () => void;
    onPatchConfig: (patch: Partial<DesktopPetConfig>) => void;
    onFocusCliSession?: (id: string) => void;
    onDismissCliSession?: (id: string) => void;
    onDismissAllReadyCli?: () => void;
  }) {
    this.config = { ...opts.initialConfig };
    this.uiSkin = opts.initialSkin || "obsidian";
    this.loadPosition = opts.loadPosition;
    this.savePosition = opts.savePosition;
    this.loadFocusTimer = opts.loadFocusTimer;
    this.saveFocusTimer = opts.saveFocusTimer;
    this.resolveAssetDataUrl = opts.resolveAssetDataUrl;
    this.onFocusTimerCompleted = opts.onFocusTimerCompleted;
    this.onFocusTimerChanged = opts.onFocusTimerChanged;
    this.onOpenMain = opts.onOpenMain;
    this.onOpenAssistant = opts.onOpenAssistant;
    this.onOpenPetPersona = opts.onOpenPetPersona;
    this.onOpenBoard = opts.onOpenBoard;
    this.onOpenSettings = opts.onOpenSettings;
    this.getPetBoardPinned = opts.getPetBoardPinned;
    this.onCompleteMemo = opts.onCompleteMemo;
    this.onSnoozeMemo = opts.onSnoozeMemo;
    this.onOpenThread = opts.onOpenThread;
    this.onOpenSubagents = opts.onOpenSubagents;
    this.onPatchConfig = opts.onPatchConfig;
    this.onFocusCliSession = opts.onFocusCliSession;
    this.onDismissCliSession = opts.onDismissCliSession;
    this.onDismissAllReadyCli = opts.onDismissAllReadyCli;

    const persistedTimer = this.loadFocusTimer?.() ?? null;
    if (
      persistedTimer &&
      persistedTimer.paused &&
      typeof persistedTimer.remainingMs === "number" &&
      persistedTimer.remainingMs >= 1000
    ) {
      this.focusTimer = {
        ...persistedTimer,
        paused: true,
        remainingMs: Math.max(1000, Math.round(persistedTimer.remainingMs)),
      };
    } else if (persistedTimer && !persistedTimer.paused && persistedTimer.endAt > Date.now() + 1000) {
      this.focusTimer = persistedTimer;
      this.armFocusTimeout();
    } else if (persistedTimer) {
      this.saveFocusTimer?.(null);
    }

    ipcMain.on("studio-pet:setHit", this.handleSetHit);
    ipcMain.on("studio-pet:dragStart", this.handleDragStart);
    ipcMain.on("studio-pet:dragMove", this.handleDragMove);
    ipcMain.on("studio-pet:dragEnd", this.handleDragEnd);
    ipcMain.on("studio-pet:action", this.handleAction);
  }

  getBounds(): { x: number; y: number; width: number; height: number } | null {
    if (!this.win || this.win.isDestroyed()) return null;
    return this.win.getBounds();
  }

  async captureOwnWindow(): Promise<Buffer | null> {
    if (!this.win || this.win.isDestroyed()) return null;
    try {
      return (await this.win.webContents.capturePage()).toPNG();
    } catch {
      return null;
    }
  }

  getFocusTimerSnapshot(): DesktopPetFocusTimerSnapshot {
    if (!this.focusTimer) return { active: false };
    if (this.focusTimer.paused) {
      const remainingMs = Math.max(0, Math.round(this.focusTimer.remainingMs ?? 0));
      if (remainingMs > 0) {
        return {
          active: true,
          paused: true,
          label: this.focusTimer.label,
          endAt: this.focusTimer.endAt,
          remainingMs,
          durationMinutes: this.focusTimer.durationMinutes,
        };
      }
      return { active: false };
    }
    const remainingMs = Math.max(0, this.focusTimer.endAt - Date.now());
    if (remainingMs > 0) {
      return {
        active: true,
        paused: false,
        label: this.focusTimer.label,
        endAt: this.focusTimer.endAt,
        remainingMs,
        durationMinutes: this.focusTimer.durationMinutes,
      };
    }
    return { active: false };
  }

  getDisplayName(): string {
    const custom = (this.config.customPets || []).find((p) => p.id === this.config.character);
    if (custom?.name) return custom.name;
    if (this.config.character === "mochi-spirit") return "糯米团子";
    if (this.config.character === "aurora-fox") return "极光小狐";
    return "赛博黑猫";
  }

  async syncMemoBadge(info: { pendingCount: number; overdueCount: number }): Promise<void> {
    this.memoBadge = {
      pendingCount: Math.max(0, Math.floor(info.pendingCount || 0)),
      overdueCount: Math.max(0, Math.floor(info.overdueCount || 0)),
    };
    if (this.destroyed || !this.win || this.win.isDestroyed()) return;
    try {
      await this.win.webContents.executeJavaScript(
        `window.__petSyncMemoBadge && window.__petSyncMemoBadge(${JSON.stringify(this.memoBadge)});`,
        true
      );
    } catch {
      // ignore
    }
  }

  async notifyMemoDue(memo: MemoNote): Promise<void> {
    if (this.destroyed || !this.config.enabled) return;
    const ok = await this.ensureWindow();
    if (!ok || this.destroyed || !this.config.enabled || !this.win || this.win.isDestroyed()) return;
    try {
      const data = {
        type: "memo",
        memoId: memo.id,
        title: (memo.title || "便签提醒").slice(0, 60),
        content: (memo.content || "到点啦，记得处理这条待办哦～").slice(0, 160),
      };
      await this.win.webContents.executeJavaScript(
        `window.__petTriggerEffect && window.__petTriggerEffect(${JSON.stringify(data)});`,
        true
      );
      if (!this.win.isVisible()) {
        this.win.showInactive();
        if (process.platform === "darwin") {
          this.win.setAlwaysOnTop(true, "pop-up-menu", 1);
        }
      }
    } catch {
      // ignore
    }
  }

  private getWindowDims(): { width: number; height: number; stagePx: number } {
    return SIZE_DIMS[this.config.size] || SIZE_DIMS.md;
  }

  private getDefaultPosition(dims: { width: number; height: number }): DesktopPetPosition {
    const area = screen.getPrimaryDisplay().workArea;
    return {
      x: Math.round(area.x + area.width - dims.width - 18),
      y: Math.round(area.y + area.height - dims.height - 18),
    };
  }

  private clampToVisibleDisplay(
    x: number,
    y: number,
    dims: { width: number; height: number }
  ): DesktopPetPosition {
    try {
      const display =
        screen.getDisplayMatching({
          x: Math.round(x),
          y: Math.round(y),
          width: dims.width,
          height: dims.height,
        }) || screen.getPrimaryDisplay();
      const area = display.workArea;
      const minX = area.x - Math.round(dims.width * 0.25);
      const maxX = area.x + area.width - Math.round(dims.width * 0.75);
      const minY = area.y;
      const maxY = area.y + area.height - dims.height + 6;
      return {
        x: Math.max(minX, Math.min(maxX, Math.round(x))),
        y: Math.max(minY, Math.min(maxY, Math.round(y))),
      };
    } catch {
      return this.getDefaultPosition(dims);
    }
  }

  clampPositionOnDisplayChange(): void {
    if (!this.win || this.win.isDestroyed()) return;
    const dims = this.getWindowDims();
    const [x, y] = this.win.getPosition();
    const clamped = this.clampToVisibleDisplay(x, y, dims);
    if (clamped.x !== x || clamped.y !== y) {
      this.win.setPosition(clamped.x, clamped.y, false);
      this.savePosition(clamped);
    }
  }

  async resetPosition(): Promise<void> {
    const dims = this.getWindowDims();
    let area = screen.getPrimaryDisplay().workArea;
    try {
      const cursor = screen.getCursorScreenPoint();
      area = (screen.getDisplayNearestPoint(cursor) || screen.getPrimaryDisplay()).workArea;
    } catch {
      // fallback primary
    }
    const pos: DesktopPetPosition = {
      x: Math.round(area.x + area.width - dims.width - 18),
      y: Math.round(area.y + area.height - dims.height - 18),
    };
    this.savePosition(pos);
    if (this.win && !this.win.isDestroyed()) {
      this.win.setPosition(pos.x, pos.y, true);
    }
  }

  private ensureWindow(): Promise<boolean> {
    if (this.destroyed) return Promise.resolve(false);
    if (this.win && !this.win.isDestroyed() && this.readyPromise) {
      return this.readyPromise;
    }

    const dims = this.getWindowDims();
    const saved = this.loadPosition();
    const initialPos = saved
      ? this.clampToVisibleDisplay(saved.x, saved.y, dims)
      : this.getDefaultPosition(dims);

    const win = new BrowserWindow({
      x: initialPos.x,
      y: initialPos.y,
      width: dims.width,
      height: dims.height,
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
      acceptFirstMouse: true,
      type: process.platform === "darwin" ? "panel" : undefined,
      webPreferences: {
        preload: PET_PRELOAD_PATH,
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

    // Default to click-through until cursor enters pet or speech bubble
    win.setIgnoreMouseEvents(true, { forward: true });
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (e) => e.preventDefault());

    win.on("closed", () => {
      if (this.win === win) {
        this.win = null;
        this.readyPromise = null;
      }
    });

    this.win = win;
    const dataUrl = `data:text/html;charset=utf-8,${encodeURIComponent(PET_HTML)}`;
    this.readyPromise = win
      .loadURL(dataUrl)
      .then(async () => {
        if (!this.destroyed && this.win === win && !win.isDestroyed()) {
          await this.pushFullRendererState(win);
        }
        return true;
      })
      .catch(() => {
        if (this.win === win) {
          this.readyPromise = null;
        }
        return false;
      });
    return this.readyPromise;
  }

  private async pushFullRendererState(targetWin: BrowserWindow): Promise<void> {
    if (targetWin.isDestroyed()) return;
    const dims = this.getWindowDims();
    const isLight = this.uiSkin === "mist" || this.uiSkin === "latte";
    let customPetRender: {
      id: string;
      name: string;
      imageKey: string;
      idleDataUrl: string;
      happyDataUrl?: string | null;
      sleepDataUrl?: string | null;
      patLines?: string[];
    } | null = null;
    const matchedCustom = (this.config.customPets || []).find(
      (p) => p.id === this.config.character
    );
    if (matchedCustom && this.resolveAssetDataUrl) {
      const idleDataUrl = this.resolveAssetDataUrl(matchedCustom.idleImageFile);
      if (idleDataUrl) {
        customPetRender = {
          id: matchedCustom.id,
          name: matchedCustom.name,
          imageKey: `${matchedCustom.idleImageFile}|${matchedCustom.happyImageFile || ""}|${matchedCustom.sleepImageFile || ""}`,
          idleDataUrl,
          happyDataUrl: matchedCustom.happyImageFile
            ? this.resolveAssetDataUrl(matchedCustom.happyImageFile)
            : null,
          sleepDataUrl: matchedCustom.sleepImageFile
            ? this.resolveAssetDataUrl(matchedCustom.sleepImageFile)
            : null,
          patLines: matchedCustom.patLines,
        };
      }
    }
    const renderCfg = {
      character: this.config.character,
      customPetRender,
      stagePx: dims.stagePx,
      opacity: this.config.opacity,
      locked: this.config.locked,
      showTaskStatus: this.config.showTaskStatus,
      isLight,
    };
    await targetWin.webContents
      .executeJavaScript(
        `window.__petApplyConfig && window.__petApplyConfig(${JSON.stringify(renderCfg)});` +
          `window.__petSyncRuntime && window.__petSyncRuntime(${JSON.stringify(this.runtime)});` +
          `window.__petSyncFocusTimer && window.__petSyncFocusTimer(${JSON.stringify(this.focusTimer)});` +
          `window.__petSyncMemoBadge && window.__petSyncMemoBadge(${JSON.stringify(this.memoBadge)});` +
          `window.__petSyncCliSessions && window.__petSyncCliSessions(${JSON.stringify(this.cliSessions)});`,
        true
      )
      .catch(() => {});
  }

  private async syncFocusTimerToRenderer(): Promise<void> {
    if (this.destroyed || !this.win || this.win.isDestroyed()) return;
    await this.win.webContents
      .executeJavaScript(
        `window.__petSyncFocusTimer && window.__petSyncFocusTimer(${JSON.stringify(this.focusTimer)});`,
        true
      )
      .catch(() => {});
  }

  private completeFocusTimer(snapshot: DesktopPetFocusTimer): void {
    if (this.focusTimeout) {
      clearTimeout(this.focusTimeout);
      this.focusTimeout = null;
    }
    this.focusTimer = null;
    this.saveFocusTimer?.(null);
    this.onFocusTimerChanged?.({ active: false });
    void this.syncFocusTimerToRenderer();
    this.onFocusTimerCompleted?.({
      label: snapshot.label,
      durationMinutes: snapshot.durationMinutes,
    });
    void this.notifyReminder(
      {
        title: `⏱ ${snapshot.label} 到点啦`,
        content: "专注时间圆满结束！起来喝口水、活动一下肩膀和眼睛吧～",
        mode: "remind",
      },
      { force: true }
    );
  }

  private armFocusTimeout(): void {
    if (this.focusTimeout) {
      clearTimeout(this.focusTimeout);
      this.focusTimeout = null;
    }
    if (!this.focusTimer || this.focusTimer.paused) return;
    const delayMs = Math.max(250, this.focusTimer.endAt - Date.now());
    const snapshot = { ...this.focusTimer };
    this.focusTimeout = setTimeout(() => {
      this.completeFocusTimer(snapshot);
    }, delayMs);
    this.focusTimeout.unref?.();
  }

  handleSystemWake(): void {
    if (this.destroyed || !this.focusTimer) return;
    if (this.focusTimer.paused) {
      void this.syncFocusTimerToRenderer();
      return;
    }
    const now = Date.now();
    if (now >= this.focusTimer.endAt) {
      // Trigger immediately if expired within 30-minute sleep grace; drop silently if stale overnight
      if (now - this.focusTimer.endAt <= 30 * 60_000) {
        this.completeFocusTimer({ ...this.focusTimer });
      } else {
        if (this.focusTimeout) {
          clearTimeout(this.focusTimeout);
          this.focusTimeout = null;
        }
        this.focusTimer = null;
        this.saveFocusTimer?.(null);
        this.onFocusTimerChanged?.({ active: false });
        void this.syncFocusTimerToRenderer();
      }
      return;
    }
    this.armFocusTimeout();
    void this.syncFocusTimerToRenderer();
  }

  async togglePauseFocusTimer(): Promise<DesktopPetFocusTimerSnapshot> {
    if (this.destroyed || !this.focusTimer) return { active: false };
    if (this.focusTimer.paused) {
      const rem = Math.max(
        1000,
        Math.round(this.focusTimer.remainingMs ?? this.focusTimer.durationMinutes * 60_000)
      );
      this.focusTimer = {
        ...this.focusTimer,
        paused: false,
        endAt: Date.now() + rem,
        remainingMs: rem,
      };
      this.armFocusTimeout();
    } else {
      if (this.focusTimer.endAt <= Date.now()) {
        if (this.focusTimeout) {
          clearTimeout(this.focusTimeout);
          this.focusTimeout = null;
        }
        this.focusTimer = null;
        this.saveFocusTimer?.(null);
        await this.syncFocusTimerToRenderer();
        this.onFocusTimerChanged?.({ active: false });
        return { active: false };
      }
      const remainingMs = Math.max(1000, this.focusTimer.endAt - Date.now());
      if (this.focusTimeout) {
        clearTimeout(this.focusTimeout);
        this.focusTimeout = null;
      }
      this.focusTimer = {
        ...this.focusTimer,
        paused: true,
        remainingMs,
      };
    }
    this.saveFocusTimer?.(this.focusTimer);
    await this.syncFocusTimerToRenderer();
    const snap = this.getFocusTimerSnapshot();
    this.onFocusTimerChanged?.(snap);
    return snap;
  }

  async extendFocusTimer(deltaMinutes: number): Promise<DesktopPetFocusTimerSnapshot> {
    if (this.destroyed || !this.focusTimer || !Number.isFinite(deltaMinutes)) {
      return this.getFocusTimerSnapshot();
    }
    const deltaMs = Math.round(deltaMinutes * 60_000);
    if (deltaMs === 0) return this.getFocusTimerSnapshot();
    if (!this.focusTimer.paused && this.focusTimer.endAt <= Date.now()) {
      return { active: false };
    }
    const nextDuration = Math.max(1, Math.round(this.focusTimer.durationMinutes + deltaMinutes));
    const prevTotalSec = this.focusTimer.totalSeconds ?? this.focusTimer.durationMinutes * 60;
    const nextTotalSec = Math.max(60, prevTotalSec + Math.round(deltaMinutes * 60));
    if (this.focusTimer.paused) {
      const nextRem = Math.max(1000, Math.round((this.focusTimer.remainingMs ?? 0) + deltaMs));
      this.focusTimer = {
        ...this.focusTimer,
        remainingMs: nextRem,
        endAt: Date.now() + nextRem,
        durationMinutes: nextDuration,
        totalSeconds: nextTotalSec,
      };
    } else {
      const nextEndAt = Math.max(Date.now() + 1000, this.focusTimer.endAt + deltaMs);
      this.focusTimer = {
        ...this.focusTimer,
        endAt: nextEndAt,
        remainingMs: Math.max(1000, nextEndAt - Date.now()),
        durationMinutes: nextDuration,
        totalSeconds: nextTotalSec,
      };
      this.armFocusTimeout();
    }
    this.saveFocusTimer?.(this.focusTimer);
    await this.syncFocusTimerToRenderer();
    const snap = this.getFocusTimerSnapshot();
    this.onFocusTimerChanged?.(snap);
    return snap;
  }

  async setFocusTimer(
    minutes: number,
    label?: string
  ): Promise<{ ok: boolean; active: boolean; endAt?: number; label?: string }> {
    if (this.destroyed) return { ok: false, active: false };
    if (!Number.isFinite(minutes) || minutes <= 0) {
      if (this.focusTimeout) {
        clearTimeout(this.focusTimeout);
        this.focusTimeout = null;
      }
      this.focusTimer = null;
      this.saveFocusTimer?.(null);
      this.onFocusTimerChanged?.({ active: false });
      await this.syncFocusTimerToRenderer();
      return { ok: true, active: false };
    }

    const clampedMin = Math.max(1, Math.min(240, Math.round(minutes)));
    const cleanLabel = (label || "").trim() || `${clampedMin} 分钟专注`;
    const durationMs = clampedMin * 60_000;
    const timer: DesktopPetFocusTimer = {
      label: cleanLabel,
      endAt: Date.now() + durationMs,
      durationMinutes: clampedMin,
      paused: false,
      remainingMs: durationMs,
      totalSeconds: clampedMin * 60,
    };
    this.focusTimer = timer;
    this.saveFocusTimer?.(timer);
    this.armFocusTimeout();
    this.onFocusTimerChanged?.(this.getFocusTimerSnapshot());

    if (!this.config.enabled) {
      this.config.enabled = true;
      this.onPatchConfig({ enabled: true });
    }
    await this.syncConfig(this.config, this.uiSkin);
    if (this.win && !this.win.isDestroyed()) {
      await this.win.webContents
        .executeJavaScript(
          `window.__petSyncFocusTimer && window.__petSyncFocusTimer(${JSON.stringify(timer)});` +
            `window.__petTriggerEffect && window.__petTriggerEffect(${JSON.stringify({
              type: "focusStarted",
              title: cleanLabel,
              content: `已开启 ${clampedMin} 分钟倒计时，到点我会摇响小金铃提醒你！`,
            })});`,
          true
        )
        .catch(() => {});
    }
    return { ok: true, active: true, endAt: timer.endAt, label: cleanLabel };
  }

  private popupContextMenu(): void {
    if (!this.win || this.win.isDestroyed()) return;
    const setChar = (character: DesktopPetCharacterId) => this.onPatchConfig({ character });
    const setSize = (size: DesktopPetSize) => this.onPatchConfig({ size });
    const openPetSettings = () =>
      this.onOpenSettings ? this.onOpenSettings("pet") : this.onOpenMain();
    const pinned = Boolean(this.getPetBoardPinned?.());
    const timerSnap = this.getFocusTimerSnapshot();
    const formatRemain = (ms: number): string => {
      const remSec = Math.max(0, Math.ceil(ms / 1000));
      const m = Math.floor(remSec / 60);
      const s = remSec % 60;
      return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    };

    const timerSubmenu: Electron.MenuItemConstructorOptions[] = [
      ...(timerSnap.active
        ? [
            {
              label: timerSnap.paused
                ? `继续计时 (剩余 ${formatRemain(timerSnap.remainingMs ?? 0)})`
                : `暂停计时 (剩余 ${formatRemain(timerSnap.remainingMs ?? 0)})`,
              click: () => void this.togglePauseFocusTimer(),
            },
            {
              label: "延长 5 分钟",
              click: () => void this.extendFocusTimer(5),
            },
            {
              label: "结束计时",
              click: () => void this.setFocusTimer(0),
            },
            { type: "separator" as const },
          ]
        : []),
      ...[5, 15, 25, 45, 60].map((m) => ({
        label: `${m} 分钟`,
        click: () => void this.setFocusTimer(m, `${m} 分钟专注`),
      })),
      { type: "separator" },
      {
        label: "自定义计时…",
        click: () => this.onOpenBoard?.({ tab: "timer" }),
      },
    ];

    const customPets = this.config.customPets || [];
    const petSubmenu: Electron.MenuItemConstructorOptions[] = [
      {
        label: "赛博黑猫",
        type: "radio",
        checked: this.config.character === "cyber-cat",
        click: () => setChar("cyber-cat"),
      },
      {
        label: "糯米团子",
        type: "radio",
        checked: this.config.character === "mochi-spirit",
        click: () => setChar("mochi-spirit"),
      },
      {
        label: "极光小狐",
        type: "radio",
        checked: this.config.character === "aurora-fox",
        click: () => setChar("aurora-fox"),
      },
      ...(customPets.length > 0
        ? [
            { type: "separator" as const },
            ...customPets.map((cp) => ({
              label: cp.name,
              type: "radio" as const,
              checked: this.config.character === cp.id,
              click: () => setChar(cp.id),
            })),
          ]
        : []),
      { type: "separator" },
      {
        label: "管理与添加灵宠…",
        click: openPetSettings,
      },
    ];

    const subagentCount = this.runtime.subagentCount || 0;
    const menu = Menu.buildFromTemplate([
      {
        label: "打开便签",
        click: () => this.onOpenBoard?.({ tab: "memos" }),
      },
      {
        label: "固定便签",
        type: "checkbox",
        checked: pinned,
        click: () => this.onOpenBoard?.({ tab: "memos", pinned: !pinned }),
      },
      {
        label: "专注计时",
        submenu: timerSubmenu,
      },
      { type: "separator" },
      {
        label: "返回主工作台",
        click: () => (this.onOpenAssistant ? this.onOpenAssistant() : this.onOpenMain()),
      },
      {
        label: "灵宠人设与记忆…",
        click: () => (this.onOpenPetPersona ? this.onOpenPetPersona() : openPetSettings()),
      },
      ...(subagentCount > 0
        ? [
            {
              label: `后台任务 (${subagentCount})`,
              click: () => this.onOpenSubagents(),
            },
          ]
        : []),
      { type: "separator" },
      {
        label: "切换灵宠",
        submenu: petSubmenu,
      },
      {
        label: "大小",
        submenu: [
          {
            label: "小",
            type: "radio",
            checked: this.config.size === "sm",
            click: () => setSize("sm"),
          },
          {
            label: "中",
            type: "radio",
            checked: this.config.size === "md",
            click: () => setSize("md"),
          },
          {
            label: "大",
            type: "radio",
            checked: this.config.size === "lg",
            click: () => setSize("lg"),
          },
        ],
      },
      {
        label: "位置",
        submenu: [
          {
            label: "锁定位置",
            type: "checkbox",
            checked: Boolean(this.config.locked),
            click: () => this.onPatchConfig({ locked: !this.config.locked }),
          },
          {
            label: "归位到右下角",
            click: () => void this.resetPosition(),
          },
        ],
      },
      {
        label: "灵宠设置…",
        click: openPetSettings,
      },
      ...(this.cliSessions.some((s) => s.state === "ready" || s.state === "waiting")
        ? [
            {
              label: "清除已完成终端绿星",
              click: () => this.onDismissAllReadyCli?.(),
            },
          ]
        : []),
      { type: "separator" },
      {
        label: "隐藏灵宠",
        click: () => this.onPatchConfig({ enabled: false }),
      },
    ]);

    menu.once("menu-will-close", () => {
      if (!this.win || this.win.isDestroyed()) return;
      try {
        const pt = screen.getCursorScreenPoint();
        const b = this.win.getBounds();
        const inside =
          pt.x >= b.x && pt.x < b.x + b.width && pt.y >= b.y && pt.y < b.y + b.height;
        if (inside) {
          const relX = pt.x - b.x;
          const relY = pt.y - b.y;
          void this.win.webContents
            .executeJavaScript(
              `window.__petRecheckPoint && window.__petRecheckPoint(${relX}, ${relY});`,
              true
            )
            .catch(() => {});
          return;
        }
      } catch {
        // fallback to click-through reset
      }
      this.win.setIgnoreMouseEvents(true, { forward: true });
      void this.win.webContents
        .executeJavaScript(`window.__petResetHover && window.__petResetHover();`, true)
        .catch(() => {});
    });
    menu.popup({ window: this.win });
  }

  async syncConfig(nextConfig: DesktopPetConfig, skin?: UiSkinId): Promise<void> {
    if (this.destroyed) return;
    this.config = { ...nextConfig };
    if (this.config.locked) {
      this.dragAnchor = null;
    }
    if (skin) this.uiSkin = skin;

    if (!this.config.enabled) {
      if (this.win && !this.win.isDestroyed() && this.win.isVisible()) {
        this.win.hide();
      }
      return;
    }

    const ok = await this.ensureWindow();
    if (!ok || this.destroyed || !this.config.enabled || !this.win || this.win.isDestroyed()) {
      if (!this.config.enabled && this.win && !this.win.isDestroyed() && this.win.isVisible()) {
        this.win.hide();
      }
      return;
    }

    const dims = this.getWindowDims();
    const curBounds = this.win.getBounds();
    if (curBounds.width !== dims.width || curBounds.height !== dims.height) {
      // Anchor bottom-center when resizing (including if size changed while pet was hidden)
      const anchoredX = curBounds.x + Math.round((curBounds.width - dims.width) / 2);
      const anchoredY = curBounds.y + (curBounds.height - dims.height);
      const clamped = this.clampToVisibleDisplay(anchoredX, anchoredY, dims);
      this.win.setBounds(
        { x: clamped.x, y: clamped.y, width: dims.width, height: dims.height },
        false
      );
      this.savePosition(clamped);
    }

    try {
      await this.pushFullRendererState(this.win);
      if (this.destroyed || !this.config.enabled || !this.win || this.win.isDestroyed()) {
        return;
      }
      if (!this.win.isVisible()) {
        this.win.showInactive();
        if (process.platform === "darwin") {
          this.win.setAlwaysOnTop(true, "pop-up-menu", 1);
        }
      }
    } catch {
      // ignore transient webContents race
    }
  }

  async syncRuntime(status: Partial<DesktopPetRuntimeStatus>): Promise<void> {
    this.runtime = { ...this.runtime, ...status };
    if (this.destroyed || !this.config.enabled || !this.win || this.win.isDestroyed()) return;
    try {
      await this.win.webContents.executeJavaScript(
        `window.__petSyncRuntime && window.__petSyncRuntime(${JSON.stringify(this.runtime)});`,
        true
      );
    } catch {
      // ignore
    }
  }

  async syncCliSessions(sessions: CliMonitorSession[]): Promise<void> {
    this.cliSessions = Array.isArray(sessions) ? sessions : [];
    if (this.destroyed || !this.config.enabled || !this.win || this.win.isDestroyed()) return;
    try {
      await this.win.webContents.executeJavaScript(
        `window.__petSyncCliSessions && window.__petSyncCliSessions(${JSON.stringify(this.cliSessions)});`,
        true
      );
    } catch {
      // ignore
    }
  }

  async notifyCliSessionAlert(): Promise<void> {
    if (this.destroyed || !this.config.enabled || this.config.monitorCliAgents === false) return;
    if (!this.win || this.win.isDestroyed()) return;
    try {
      await this.win.webContents.executeJavaScript(
        `window.__petTriggerEffect && window.__petTriggerEffect(${JSON.stringify({ type: "cliReady" })});`,
        true
      );
    } catch {
      // ignore
    }
  }

  async notifyIncomingMessage(payload: IncomingNotificationPayload): Promise<void> {
    if (this.destroyed || !this.config.enabled || this.config.notifyIncoming === false) return;
    const ok = await this.ensureWindow();
    if (!ok || this.destroyed || !this.config.enabled || !this.win || this.win.isDestroyed()) return;
    try {
      const data = {
        type: "message",
        threadId: payload.threadId,
        peerLabel: payload.peerLabel || "微信新消息",
        preview: (payload.preview || "[新消息]").slice(0, 120),
        isGroup: Boolean(payload.isGroup),
      };
      await this.win.webContents.executeJavaScript(
        `window.__petTriggerEffect && window.__petTriggerEffect(${JSON.stringify(data)});`,
        true
      );
      if (this.destroyed || !this.config.enabled || !this.win || this.win.isDestroyed()) {
        return;
      }
      if (!this.win.isVisible()) {
        this.win.showInactive();
        if (process.platform === "darwin") {
          this.win.setAlwaysOnTop(true, "pop-up-menu", 1);
        }
      }
    } catch {
      // ignore
    }
  }

  async notifyReminder(
    payload: DesktopPetReminderPayload,
    opts?: { force?: boolean }
  ): Promise<void> {
    if (
      this.destroyed ||
      !this.config.enabled ||
      (!opts?.force && this.config.notifyReminders === false)
    ) {
      return;
    }
    const ok = await this.ensureWindow();
    if (!ok || this.destroyed || !this.config.enabled || !this.win || this.win.isDestroyed()) return;
    try {
      const data = {
        type: "reminder",
        title: (payload.title || "日程提醒").slice(0, 60),
        content: (payload.content || "").slice(0, 160),
        threadId: payload.threadId || "",
        targetLabel: payload.targetLabel || "",
        mode: payload.mode || "remind",
      };
      await this.win.webContents.executeJavaScript(
        `window.__petTriggerEffect && window.__petTriggerEffect(${JSON.stringify(data)});`,
        true
      );
      if (this.destroyed || !this.config.enabled || !this.win || this.win.isDestroyed()) {
        return;
      }
      if (!this.win.isVisible()) {
        this.win.showInactive();
        if (process.platform === "darwin") {
          this.win.setAlwaysOnTop(true, "pop-up-menu", 1);
        }
      }
    } catch {
      // ignore
    }
  }

  async triggerTestEffect(
    effect: "reminder" | "message" | "happy" | "working" = "reminder"
  ): Promise<void> {
    if (this.destroyed) return;
    if (!this.config.enabled) {
      this.config.enabled = true;
      this.onPatchConfig({ enabled: true });
    }
    await this.syncConfig(this.config, this.uiSkin);
    if (!this.win || this.win.isDestroyed()) return;

    if (effect === "reminder") {
      await this.win.webContents.executeJavaScript(
        `window.__petTriggerEffect && window.__petTriggerEffect(${JSON.stringify({
          type: "reminder",
          title: "提醒摇铃动效预览",
          content: "到点提醒与贴心日程触发时，灵宠会在桌面摇响金铃并弹出快捷跳转卡片～",
          mode: "remind",
        })});`,
        true
      );
    } else if (effect === "message") {
      await this.win.webContents.executeJavaScript(
        `window.__petTriggerEffect && window.__petTriggerEffect(${JSON.stringify({
          type: "message",
          peerLabel: "微信好友",
          preview: "收到新消息时我会弹跳冒气泡，点击直达聊天窗口！",
          isGroup: false,
        })});`,
        true
      );
    } else {
      await this.win.webContents.executeJavaScript(
        `window.__petTriggerEffect && window.__petTriggerEffect(${JSON.stringify({
          type: effect,
        })});`,
        true
      );
    }
  }

  destroy(): void {
    this.destroyed = true;
    if (this.focusTimeout) {
      clearTimeout(this.focusTimeout);
      this.focusTimeout = null;
    }
    ipcMain.removeListener("studio-pet:setHit", this.handleSetHit);
    ipcMain.removeListener("studio-pet:dragStart", this.handleDragStart);
    ipcMain.removeListener("studio-pet:dragMove", this.handleDragMove);
    ipcMain.removeListener("studio-pet:dragEnd", this.handleDragEnd);
    ipcMain.removeListener("studio-pet:action", this.handleAction);
    if (this.win && !this.win.isDestroyed()) {
      this.win.destroy();
    }
    this.win = null;
    this.readyPromise = null;
  }
}
