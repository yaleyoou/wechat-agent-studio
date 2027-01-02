import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BrowserWindow, dialog, ipcMain, Menu, screen } from "electron";
import {
  ASSISTANT_THREAD_ID,
  type CliMonitorSession,
  type DesktopPetActionId,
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

const WOLF_LAMB_POSES = ["idle", "happy", "starry", "fierce", "grin", "pout", "sleepy"] as const;
type WolfLambPose = (typeof WOLF_LAMB_POSES)[number];
let cachedWolfLambSprites: Record<WolfLambPose, string> | null = null;

function resolveBuiltinPetDir(petId: string): string | null {
  const candidates: string[] = [];
  const resPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  if (typeof resPath === "string" && resPath) {
    candidates.push(path.join(resPath, "pets", petId));
  }
  candidates.push(path.resolve(__dirname, "../../resources/pets", petId));
  candidates.push(path.resolve(__dirname, "../resources/pets", petId));
  candidates.push(path.resolve(process.cwd(), "resources/pets", petId));
  for (const dir of candidates) {
    try {
      if (fs.existsSync(path.join(dir, "idle.png"))) return dir;
    } catch {
      // continue
    }
  }
  return null;
}

function loadWolfLambSpritePack(): Record<WolfLambPose, string> | null {
  if (cachedWolfLambSprites) return cachedWolfLambSprites;
  const dir = resolveBuiltinPetDir("wolf-lamb");
  if (!dir) return null;
  const pack: Partial<Record<WolfLambPose, string>> = {};
  for (const pose of WOLF_LAMB_POSES) {
    const filePath = path.join(dir, `${pose}.png`);
    try {
      if (fs.existsSync(filePath)) {
        pack[pose] = `data:image/png;base64,${fs.readFileSync(filePath).toString("base64")}`;
      }
    } catch {
      // ignore missing individual pose
    }
  }
  if (!pack.idle) return null;
  const fallback = pack.idle;
  const fullPack: Record<WolfLambPose, string> = {
    idle: pack.idle,
    happy: pack.happy || fallback,
    starry: pack.starry || fallback,
    fierce: pack.fierce || fallback,
    grin: pack.grin || fallback,
    pout: pack.pout || fallback,
    sleepy: pack.sleepy || fallback,
  };
  cachedWolfLambSprites = fullPack;
  return fullPack;
}

const DESKTOP_PET_ACTION_IDS: DesktopPetActionId[] = [
  "action-tug",
  "action-hop",
  "action-starry",
  "action-howl",
  "action-grin",
  "action-pout",
  "action-yawn",
  "action-taichi",
  "action-cake",
  "action-hammock",
  "action-nap",
];

const DESKTOP_PET_ACTION_LABELS: Record<DesktopPetActionId, string> = {
  "action-tug": "抓狼皮帽",
  "action-hop": "开心跳跳",
  "action-starry": "星星眼",
  "action-howl": "嗷呜",
  "action-grin": "坏笑",
  "action-pout": "哼唧",
  "action-yawn": "打哈欠",
  "action-taichi": "打一套太极",
  "action-cake": "吃青草蛋糕",
  "action-hammock": "跳上吊床睡觉",
  "action-nap": "持续打盹",
};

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
  completed?: boolean;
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
  #svgMount {
    position: relative;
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
  .state-action-tug .mascot-svg {
    animation: wl-tug-body 1.55s ease-in-out 1;
  }
  .state-action-hop .mascot-svg {
    animation: wl-double-hop 0.72s cubic-bezier(0.28, 0.84, 0.42, 1) 2;
  }
  .state-action-starry .mascot-svg {
    animation: wl-starry-bounce 1.65s cubic-bezier(0.22, 1, 0.36, 1) 1;
  }
  .state-action-howl .mascot-svg {
    animation: wl-howl-body 1.75s cubic-bezier(0.22, 1, 0.36, 1) 1;
  }
  .state-action-grin .mascot-svg {
    animation: wl-grin-shimmy 1.55s ease-in-out 1;
  }
  .state-action-pout .mascot-svg {
    animation: wl-pout-huff 1.65s ease-in-out 1;
  }
  .state-action-yawn .mascot-svg {
    animation: wl-yawn-sway 2.1s ease-in-out 1;
  }
  .state-action-taichi .mascot-svg {
    animation: wl-taichi-flow 8.6s ease-in-out 1;
  }
  .state-action-cake .mascot-svg {
    animation: wl-cake-nibble 7.4s ease-in-out 1;
  }
  .state-action-hammock .mascot-svg {
    animation: wl-hammock-swing 12s ease-in-out 1;
    transform-origin: 50% 70%;
  }
  .state-action-nap .mascot-svg {
    animation: none !important;
  }

  @keyframes wl-taichi-flow {
    0%, 100% { transform: translateY(0) rotate(0deg) scale(1); }
    16% { transform: translateY(2px) rotate(-3deg) scale(1.02, 0.98); }
    34% { transform: translateY(-4px) rotate(3deg) scale(0.99, 1.02); }
    52% { transform: translateY(1px) rotate(-2deg) scale(1.02, 0.98); }
    70% { transform: translateY(-3px) rotate(2deg) scale(0.99, 1.02); }
    86% { transform: translateY(1px) rotate(-1deg) scale(1.01, 0.99); }
  }
  @keyframes wl-cake-nibble {
    0%, 100% { transform: translateY(0) rotate(0deg) scale(1); }
    18% { transform: translateY(-3px) rotate(-2deg) scale(1.02, 0.98); }
    34% { transform: translateY(1px) rotate(2deg) scale(0.99, 1.01); }
    50% { transform: translateY(-4px) rotate(-2deg) scale(1.02, 0.98); }
    68% { transform: translateY(1px) rotate(2deg) scale(0.99, 1.01); }
    84% { transform: translateY(-2px) rotate(0deg) scale(1.01, 0.99); }
  }
  @keyframes wl-hammock-swing {
    0% { transform: translateY(0) rotate(0deg) scale(1); }
    12% { transform: translateY(-9px) rotate(-2deg) scale(0.98, 1.02); }
    25% { transform: translateY(5px) rotate(2deg) scale(1.01, 0.99); }
    42% { transform: translateX(-3px) rotate(-3deg) scale(0.99, 1.01); }
    62% { transform: translateX(3px) rotate(3deg) scale(1.01, 0.99); }
    82% { transform: translateX(-2px) rotate(-2deg) scale(0.99, 1.01); }
    100% { transform: translateY(0) rotate(0deg) scale(1); }
  }

  @keyframes happy-squish {
    0%, 100% { transform: translateY(0) scale(1, 1); }
    35% { transform: translateY(-10px) scale(1.06, 0.94); }
    65% { transform: translateY(-4px) scale(0.96, 1.05); }
  }
  @keyframes wl-tug-body {
    0%, 100% { transform: translateY(0) rotate(0deg) scale(1, 1); }
    20% { transform: translateY(-3px) rotate(6deg) scale(1.02, 0.98); }
    45% { transform: translateY(-1px) rotate(-4deg) scale(0.99, 1.01); }
    72% { transform: translateY(-4px) rotate(5deg) scale(1.03, 0.97); }
  }
  @keyframes wl-double-hop {
    0%, 100% { transform: translateY(0) scale(1, 1); }
    18% { transform: translateY(3px) scale(1.09, 0.9); }
    46% { transform: translateY(-16px) scale(0.93, 1.08); }
    78% { transform: translateY(2px) scale(1.06, 0.94); }
  }
  @keyframes wl-starry-bounce {
    0%, 100% { transform: translateY(0) scale(1, 1); }
    16% { transform: translateY(2px) scale(1.07, 0.93); }
    38% { transform: translateY(-11px) scale(0.96, 1.06); }
    58% { transform: translateY(-7px) rotate(-3deg) scale(1.03, 0.99); }
    78% { transform: translateY(-9px) rotate(3deg) scale(1.02, 1.0); }
  }
  @keyframes wl-howl-body {
    0%, 100% { transform: translateY(0) rotate(0deg) scale(1, 1); }
    15% { transform: translateY(3px) scale(1.08, 0.91); }
    32% { transform: translateY(-10px) rotate(-5deg) scale(1.07, 1.07); }
    44% { transform: translateY(-11px) rotate(4deg) scale(1.09, 1.08); }
    56% { transform: translateY(-10px) rotate(-4deg) scale(1.08, 1.07); }
    68% { transform: translateY(-8px) rotate(3deg) scale(1.05, 1.05); }
    86% { transform: translateY(1px) rotate(0deg) scale(1.02, 0.98); }
  }
  @keyframes wl-grin-shimmy {
    0%, 100% { transform: translateY(0) rotate(0deg) scale(1, 1); }
    18% { transform: translateY(-3px) rotate(-6deg) scale(1.04, 0.97); }
    40% { transform: translateY(-4px) rotate(6deg) scale(1.04, 0.97); }
    62% { transform: translateY(-3px) rotate(-5deg) scale(1.03, 0.98); }
    82% { transform: translateY(-1px) rotate(3deg) scale(1.01, 0.99); }
  }
  @keyframes wl-pout-huff {
    0%, 100% { transform: translateY(0) rotate(0deg) scale(1, 1); }
    18% { transform: translateY(4px) scale(1.08, 0.91); }
    36% { transform: translateY(-5px) rotate(-4deg) scale(1.02, 1.02); }
    56% { transform: translateY(3px) rotate(4deg) scale(1.06, 0.94); }
    76% { transform: translateY(-2px) rotate(-2deg) scale(1.02, 0.99); }
  }
  @keyframes wl-yawn-sway {
    0%, 100% { transform: translateY(0) rotate(0deg) scale(1, 1); }
    30% { transform: translateY(2px) rotate(-4deg) scale(1.02, 0.97); }
    65% { transform: translateY(-2px) rotate(3deg) scale(0.98, 1.03); }
  }

  /* 3D Multi-Pose Sprite Rig for Wolf-Hood Lazy Goat (zero-flicker preloaded frame stack + floating VFX overlays) */
  .wl-sprite-stage {
    position: relative;
    z-index: 1;
    width: 100%;
    height: 100%;
    transform-origin: 50% 88%;
  }
  .wl-sprite-stage.wl-sequence-stage {
    animation: none !important;
  }
  .wl-vfx-back-layer {
    position: absolute;
    z-index: 0;
    inset: -6%;
    width: 112%;
    height: 112%;
    overflow: visible;
    pointer-events: none;
  }
  .wl-pose-img {
    position: absolute;
    inset: -3%;
    width: 106%;
    height: 106%;
    object-fit: contain;
    pointer-events: none;
    user-select: none;
    -webkit-user-drag: none;
    opacity: 0;
    transition: opacity 0.08s ease;
  }
  .wl-pose-img.active {
    opacity: 1;
  }
  .wl-vfx-layer {
    position: absolute;
    inset: -6%;
    width: 112%;
    height: 112%;
    pointer-events: none;
    overflow: visible;
  }
  .wl-vfx-howl,
  .wl-vfx-starry,
  .wl-vfx-tug,
  .wl-vfx-pout,
  .wl-vfx-sleep,
  .wl-vfx-night {
    opacity: 0;
    transition: opacity 0.16s ease;
  }
  .state-action-howl .wl-vfx-howl {
    opacity: 1;
    transform-origin: 60px 18px;
    animation: wl-howl-pulse 0.55s ease-out 3;
  }
  .state-action-starry .wl-vfx-starry,
  .state-working .wl-vfx-starry {
    opacity: 1;
    transform-origin: 60px 38px;
    animation: wl-starry-twinkle 1.4s ease-in-out infinite;
  }
  .state-sleeping .wl-vfx-night,
  .state-action-yawn .wl-vfx-night,
  .state-action-nap .wl-vfx-night,
  .state-action-hammock .wl-vfx-night {
    opacity: 1;
    transform-origin: 60px 36px;
    animation: wl-night-drift 4.6s ease-in-out infinite;
  }
  .state-action-tug .wl-vfx-tug {
    opacity: 1;
    animation: wl-tug-flash 0.45s ease-in-out 3;
  }
  .state-action-pout .wl-vfx-pout {
    opacity: 1;
    transform-origin: 101px 16px;
    animation: wl-pout-pop 0.52s ease-in-out 3;
  }
  .state-sleeping .wl-vfx-sleep,
  .state-action-yawn .wl-vfx-sleep {
    opacity: 0.94;
    transform-origin: 54.5px 58.5px;
    animation: wl-bubble-breathe 3.8s ease-in-out infinite;
  }
  .wl-vfx-taichi,
  .wl-vfx-cake,
  .wl-vfx-hammock {
    opacity: 0;
    transition: opacity 0.2s ease;
  }
  .state-action-taichi .wl-vfx-taichi {
    opacity: 0.9;
    transform-origin: 60px 64px;
    animation: wl-taichi-orbit 3.2s ease-in-out infinite;
  }
  .state-action-cake .wl-vfx-cake {
    opacity: 1;
    transform-origin: 90px 92px;
    animation: wl-cake-bob 1.55s ease-in-out infinite;
  }
  .state-action-hammock .wl-vfx-hammock {
    opacity: 0.95;
    transform-origin: 60px 86px;
    animation: wl-hammock-lines 3.2s ease-in-out infinite;
  }
  .state-action-nap .wl-vfx-sleep {
    opacity: 0.95;
    animation: wl-bubble-breathe 2.4s ease-in-out infinite;
  }
  @keyframes wl-taichi-orbit {
    0%, 100% { transform: rotate(-7deg) scale(0.96); }
    50% { transform: rotate(7deg) scale(1.04); }
  }
  @keyframes wl-cake-bob {
    0%, 100% { transform: translate(0, 0) rotate(-3deg); }
    50% { transform: translate(-4px, -6px) rotate(4deg); }
  }
  @keyframes wl-hammock-lines {
    0%, 100% { transform: rotate(-2deg); }
    50% { transform: rotate(2deg); }
  }
  @keyframes wl-night-drift {
    0%, 100% { transform: translate(0, 1px) rotate(-2deg); opacity: 0.72; }
    50% { transform: translate(2px, -5px) rotate(3deg); opacity: 1; }
  }
  @keyframes wl-howl-pulse {
    0% { opacity: 0.25; transform: scale(0.84); }
    55% { opacity: 1; transform: scale(1.12); }
    100% { opacity: 0; transform: scale(1.26); }
  }
  @keyframes wl-starry-twinkle {
    0%, 100% { opacity: 0.72; transform: scale(0.94) rotate(-3deg); }
    50% { opacity: 1; transform: scale(1.08) rotate(3deg); }
  }
  @keyframes wl-tug-flash {
    0%, 100% { opacity: 0.25; transform: translateX(0); }
    50% { opacity: 1; transform: translateX(-3px); }
  }
  @keyframes wl-pout-pop {
    0%, 100% { transform: scale(0.85) rotate(-6deg); opacity: 0.75; }
    50% { transform: scale(1.16) rotate(4deg); opacity: 1; }
  }
  @keyframes wl-bubble-breathe {
    0%, 100% { transform: scale(0.72); opacity: 0.76; }
    50% { transform: scale(1.2); opacity: 0.96; }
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
    top: -4px;
    right: -2px;
    font-size: 12.5px;
    font-weight: 800;
    letter-spacing: 0.02em;
    color: #818cf8;
    text-shadow: 0 1px 4px rgba(15, 23, 42, 0.55), 0 0 2px rgba(255, 255, 255, 0.65);
    opacity: 0;
    pointer-events: none;
  }
  body[data-light="true"] .zzz-badge {
    color: #4f46e5;
    text-shadow: 0 1px 3px rgba(255, 255, 255, 0.95);
  }
  .state-sleeping .zzz-badge,
  .state-action-yawn .zzz-badge,
  .state-action-nap .zzz-badge,
  .state-action-hammock .zzz-badge {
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
  .cli-stars.has-error {
    border-color: rgba(248, 113, 113, 0.68);
    box-shadow: 0 6px 22px rgba(239, 68, 68, 0.34), 0 2px 8px rgba(0, 0, 0, 0.28);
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
  .cli-star.state-error svg {
    filter: drop-shadow(0 0 8px rgba(248, 113, 113, 0.95));
    animation: star-waiting-bounce 1.1s ease-in-out infinite;
  }
  .cli-star.state-error::after {
    content: "";
    position: absolute;
    inset: -2px;
    border-radius: 999px;
    border: 1.6px solid rgba(248, 113, 113, 0.9);
    animation: star-ring 1.35s ease-out infinite;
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
      "wolf-lamb": \`
        <svg class="mascot-svg" viewBox="0 0 120 120" fill="none">
          <defs>
            <radialGradient id="wlHoodGrad" cx="36%" cy="22%" r="74%">
              <stop offset="0%" stop-color="#A6ACB8"/>
              <stop offset="48%" stop-color="#7D8390"/>
              <stop offset="100%" stop-color="#585E6B"/>
            </radialGradient>
            <radialGradient id="wlHoodRim" cx="50%" cy="8%" r="60%">
              <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.32"/>
              <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
            </radialGradient>
            <radialGradient id="wlBodyGrad" cx="40%" cy="24%" r="76%">
              <stop offset="0%" stop-color="#9298A5"/>
              <stop offset="60%" stop-color="#727885"/>
              <stop offset="100%" stop-color="#525864"/>
            </radialGradient>
            <radialGradient id="wlFaceGrad" cx="44%" cy="34%" r="70%">
              <stop offset="0%" stop-color="#FFF4EA"/>
              <stop offset="66%" stop-color="#FFE1C9"/>
              <stop offset="100%" stop-color="#F0BE9E"/>
            </radialGradient>
            <radialGradient id="wlWoolGrad" cx="42%" cy="30%" r="74%">
              <stop offset="0%" stop-color="#FFFFFF"/>
              <stop offset="72%" stop-color="#F5F3F0"/>
              <stop offset="100%" stop-color="#DFDBD6"/>
            </radialGradient>
            <radialGradient id="wlWolfNoseGrad" cx="34%" cy="26%" r="70%">
              <stop offset="0%" stop-color="#8A5754"/>
              <stop offset="52%" stop-color="#4D2C2D"/>
              <stop offset="100%" stop-color="#271415"/>
            </radialGradient>
            <radialGradient id="wlSkinLimbGrad" cx="38%" cy="30%" r="72%">
              <stop offset="0%" stop-color="#FFF2E6"/>
              <stop offset="70%" stop-color="#FFDEC5"/>
              <stop offset="100%" stop-color="#EEBD9D"/>
            </radialGradient>
          </defs>

          <!-- Ground soft 3D shadow -->
          <ellipse cx="60" cy="110.5" rx="28" ry="5.2" fill="rgba(0,0,0,0.26)"/>

          <!-- Fluffy wagging grey wolf tail -->
          <g class="pet-tail" style="transform-origin: 82px 92px;">
            <path d="M81 94C96 94 108 82 104 69C101 61 91 65 91 74C91 81 86 86 79 87Z" fill="url(#wlBodyGrad)" stroke="#2E2628" stroke-width="2.3" stroke-linejoin="round"/>
            <path d="M104 69C101 63 94 65 92 71C96 73 101 72 104 69Z" fill="#D5D9E1" opacity="0.9"/>
          </g>

          <!-- Plump 3D grey wolf onesie torso -->
          <path d="M38 77C35 88 37 101 44 106C51 109.5 69 109.5 76 106C83 101 85 88 82 77Z" fill="url(#wlBodyGrad)" stroke="#2E2628" stroke-width="2.4" stroke-linejoin="round"/>
          <!-- Soft plush belly patch & neck shadow -->
          <ellipse cx="60" cy="95.5" rx="14.5" ry="10.2" fill="#9AA0AC" opacity="0.52"/>
          <path d="M44 82C51 87 69 87 76 82" stroke="#3F444F" stroke-width="3" stroke-linecap="round" opacity="0.35"/>

          <!-- Tiny cream stubby feet -->
          <ellipse cx="47.5" cy="107.2" rx="6.4" ry="3.8" fill="url(#wlSkinLimbGrad)" stroke="#2E2628" stroke-width="2.1"/>
          <ellipse cx="72.5" cy="107.2" rx="6.4" ry="3.8" fill="url(#wlSkinLimbGrad)" stroke="#2E2628" stroke-width="2.1"/>

          <!-- Articulated Head & Plush Wolf Hood Group -->
          <g class="wl-head-group">
            <!-- Howl sound-wave arcs (revealed during wolf-howl action!) -->
            <g class="wl-howl-waves">
              <path d="M46 11C52 6.5 68 6.5 74 11" stroke="#FBBF24" stroke-width="2.4" stroke-linecap="round"/>
              <path d="M51 5.5C56 2.5 64 2.5 69 5.5" stroke="#F59E0B" stroke-width="2.1" stroke-linecap="round"/>
              <path d="M36 16L31 12M84 16L89 12" stroke="#FBBF24" stroke-width="2.2" stroke-linecap="round"/>
            </g>

            <!-- Left Wolf Ear -->
            <g class="wl-ear-l">
              <path d="M26 42L19 14L46 24.5Z" fill="url(#wlHoodGrad)" stroke="#2E2628" stroke-width="2.4" stroke-linejoin="round"/>
              <path d="M27.5 36.5L23.5 20.5L39.5 26.5Z" fill="#D8DCE4" stroke="#5E636E" stroke-width="0.9" stroke-linejoin="round"/>
            </g>

            <!-- Right Wolf Ear -->
            <g class="wl-ear-r">
              <path d="M94 42L101 14L74 24.5Z" fill="url(#wlHoodGrad)" stroke="#2E2628" stroke-width="2.4" stroke-linejoin="round"/>
              <path d="M92.5 36.5L96.5 20.5L80.5 26.5Z" fill="#D8DCE4" stroke="#5E636E" stroke-width="0.9" stroke-linejoin="round"/>
            </g>

            <!-- Plush 3D Grey Wolf Hood with signature right-side cheek fur tuft -->
            <path d="M19.5 55C18.5 31 36 17 60 17C84 17 101.5 31 100.5 55C100.5 61 105 66 102.5 72C100.5 76.5 95 76.5 91.5 75C84.5 84 73.5 88.5 60 88.5C40 88.5 20.5 77.5 19.5 55Z" fill="url(#wlHoodGrad)" stroke="#2E2628" stroke-width="2.5" stroke-linejoin="round"/>
            <!-- Soft plush 3D top crown highlight & rim bounce light -->
            <ellipse cx="53" cy="26.5" rx="23" ry="8" fill="url(#wlHoodRim)"/>
            <path d="M28 73C38 83 50 86 60 86C72 86 83 82 90 73" stroke="#FFFFFF" stroke-width="1.6" stroke-linecap="round" opacity="0.16"/>

            <!-- Wolf Hood cute dot eyes & rosy cheeks -->
            <ellipse cx="41.5" cy="31" rx="2.9" ry="3.3" fill="#221C1E"/>
            <circle cx="40.6" cy="29.9" r="0.95" fill="#FFFFFF" opacity="0.85"/>
            <ellipse cx="78.5" cy="31" rx="2.9" ry="3.3" fill="#221C1E"/>
            <circle cx="77.6" cy="29.9" r="0.95" fill="#FFFFFF" opacity="0.85"/>
            <ellipse cx="31.2" cy="41.8" rx="6.6" ry="3.9" fill="#F596A5" opacity="0.92"/>
            <ellipse cx="88.8" cy="41.8" rx="6.6" ry="3.9" fill="#F596A5" opacity="0.92"/>

            <!-- Inner fluffy white sheep wool circle + prominent scalloped cloud puffs! -->
            <circle cx="60" cy="61.5" r="25.5" fill="url(#wlWoolGrad)" stroke="#2E2628" stroke-width="2.3"/>
            <!-- Soft peach face framed by clear puffy white wool scallops on left & right -->
            <path d="M43 45.5C47.5 40.5 53.5 39 60 39C66.5 39 72.5 40.5 77 45.5C75.5 48.2 76.8 51.8 79.4 53.4C77.2 56.5 77.2 61.5 79.4 64.8C76.6 67 75.6 71.2 76.8 74.5C72.5 80 66.5 83.2 60 83.2C53.5 83.2 47.5 80 43.2 74.5C44.4 71.2 43.4 67 40.6 64.8C42.8 61.5 42.8 56.5 40.6 53.4C43.2 51.8 44.5 48.2 43 45.5Z" fill="url(#wlFaceGrad)" stroke="#E3B99E" stroke-width="1.2"/>
            <!-- Crisp wool cloud contour lines hugging left & right cheeks (just like reference!) -->
            <path d="M42.6 46.5C39.2 48.5 39.2 53.2 41.2 55C38.4 57.5 38.4 62.5 41.2 65.2C39.2 68 40.2 72.8 43.2 74.6" stroke="#3D312E" stroke-width="1.35" stroke-linecap="round" fill="none"/>
            <path d="M77.4 46.5C80.8 48.5 80.8 53.2 78.8 55C81.6 57.5 81.6 62.5 78.8 65.2C80.8 68 79.8 72.8 76.8 74.6" stroke="#3D312E" stroke-width="1.35" stroke-linecap="round" fill="none"/>

            <!-- Cute little wolf teeth peeking on the inner hood rim -->
            <path d="M45.5 39.8L48.8 45L52.2 40.8Z" fill="#FFFFFF" stroke="#2E2628" stroke-width="1.35" stroke-linejoin="round"/>
            <path d="M67.8 40.8L71.2 45L74.5 39.8Z" fill="#FFFFFF" stroke="#2E2628" stroke-width="1.35" stroke-linejoin="round"/>
            <!-- Wolf Hood smooth upper lip overlapping forehead -->
            <path d="M44.5 36.2C48.8 43.4 55.8 44.6 60 43C64.2 44.6 71.2 43.4 75.5 36.2" fill="url(#wlHoodGrad)" stroke="#2E2628" stroke-width="2.1" stroke-linecap="round"/>

            <!-- Signature glossy 3D burgundy-brown wolf nose -->
            <ellipse cx="60" cy="37" rx="7.6" ry="4.7" fill="url(#wlWolfNoseGrad)" stroke="#2E2628" stroke-width="1.9"/>
            <ellipse cx="57.2" cy="35.3" rx="2.7" ry="1.25" fill="#FFFFFF" opacity="0.88" transform="rotate(-12 57.2 35.3)"/>

            <!-- Lamb soft rosy cheeks (+ extra shy blush layer) -->
            <ellipse cx="45.5" cy="66.5" rx="3.7" ry="1.9" fill="#F49BA7" opacity="0.82"/>
            <ellipse cx="74.5" cy="66.5" rx="3.7" ry="1.9" fill="#F49BA7" opacity="0.82"/>
            <ellipse class="wl-blush-extra" cx="45.5" cy="66.5" rx="5.5" ry="3.1" fill="#FB7185"/>
            <ellipse class="wl-blush-extra" cx="74.5" cy="66.5" rx="5.5" ry="3.1" fill="#FB7185"/>

            <!-- Expression 1: Idle Curious Round Eyes (blinking + pupil glance!) -->
            <g class="wl-eyes-idle eyes-normal" style="transform-origin: 60px 58px;">
              <path d="M47 49.5C49.5 47 53.2 47 55.2 49.2" stroke="#3B2E2B" stroke-width="1.6" stroke-linecap="round"/>
              <path d="M64.8 49.2C66.8 47 70.5 47 73 49.5" stroke="#3B2E2B" stroke-width="1.6" stroke-linecap="round"/>
              <circle cx="51.2" cy="58" r="6.3" fill="#FFFFFF" stroke="#2E2628" stroke-width="1.75"/>
              <circle cx="68.8" cy="58" r="6.3" fill="#FFFFFF" stroke="#2E2628" stroke-width="1.75"/>
              <g class="wl-pupils">
                <circle cx="52.8" cy="57.2" r="2.9" fill="#231D1F"/>
                <circle cx="51.6" cy="55.8" r="1.15" fill="#FFFFFF"/>
                <circle cx="53.9" cy="58.4" r="0.55" fill="#FFFFFF" opacity="0.75"/>
                <circle cx="67.2" cy="57.2" r="2.9" fill="#231D1F"/>
                <circle cx="66.0" cy="55.8" r="1.15" fill="#FFFFFF"/>
                <circle cx="68.3" cy="58.4" r="0.55" fill="#FFFFFF" opacity="0.75"/>
              </g>
            </g>

            <!-- Expression 2: Happy Crescent Eyes (^ ^) -->
            <g class="wl-eyes-happy">
              <path d="M45.8 58.5C48.2 53 54 53 56.4 58.5" stroke="#2E2628" stroke-width="2.6" stroke-linecap="round"/>
              <path d="M63.6 58.5C66 53 71.8 53 74.2 58.5" stroke="#2E2628" stroke-width="2.6" stroke-linecap="round"/>
            </g>

            <!-- Expression 3: Adorable Fierce Wolf Eyes -->
            <g class="wl-eyes-fierce">
              <path d="M45.5 48L55.5 51.2" stroke="#2E2628" stroke-width="2.1" stroke-linecap="round"/>
              <path d="M74.5 48L64.5 51.2" stroke="#2E2628" stroke-width="2.1" stroke-linecap="round"/>
              <circle cx="51.2" cy="58" r="6" fill="#FFFFFF" stroke="#2E2628" stroke-width="1.8"/>
              <circle cx="68.8" cy="58" r="6" fill="#FFFFFF" stroke="#2E2628" stroke-width="1.8"/>
              <circle cx="51.6" cy="57.6" r="2.7" fill="#231D1F"/>
              <circle cx="50.6" cy="56.3" r="1.1" fill="#FFFFFF"/>
              <circle cx="68.4" cy="57.6" r="2.7" fill="#231D1F"/>
              <circle cx="67.4" cy="56.3" r="1.1" fill="#FFFFFF"/>
            </g>

            <!-- Expression 4: Shy Bashful Eyes (> <) -->
            <g class="wl-eyes-shy">
              <path d="M46.5 54.5L54.8 58L46.5 61.5" stroke="#2E2628" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
              <path d="M73.5 54.5L65.2 58L73.5 61.5" stroke="#2E2628" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
            </g>

            <!-- Expression 5: Sparkling Star Eyes (★ ★) -->
            <g class="wl-eyes-star">
              <path d="M51.2 51.5L53 56.2L57.7 58L53 59.8L51.2 64.5L49.4 59.8L44.7 58L49.4 56.2Z" fill="#FBBF24" stroke="#B45309" stroke-width="1.2" stroke-linejoin="round"/>
              <path d="M68.8 51.5L70.6 56.2L75.3 58L70.6 59.8L68.8 64.5L67 59.8L62.3 58L67 56.2Z" fill="#FBBF24" stroke="#B45309" stroke-width="1.2" stroke-linejoin="round"/>
            </g>

            <!-- Expression 6: Sleeping Cozy Eyes (- -) -->
            <g class="wl-eyes-sleep">
              <path d="M45.8 58.5C48.6 61.8 53.4 61.8 56.2 58.5" stroke="#4B3E3A" stroke-width="2.3" stroke-linecap="round"/>
              <path d="M63.8 58.5C66.6 61.8 71.4 61.8 74.2 58.5" stroke="#4B3E3A" stroke-width="2.3" stroke-linecap="round"/>
            </g>

            <!-- Cute glossy lamb nose -->
            <ellipse cx="60" cy="65.8" rx="4.1" ry="2.6" fill="#231D1F"/>
            <ellipse cx="58.6" cy="64.9" rx="1.25" ry="0.65" fill="#FFFFFF" opacity="0.88"/>

            <!-- Mouth variants -->
            <path class="wl-mouth-idle" d="M57 74.2L60 71L63 74.2" stroke="#2E2628" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>
            <g class="wl-mouth-happy">
              <path d="M55.2 71.5C57.2 76.8 62.8 76.8 64.8 71.5Z" fill="#FB7185" stroke="#2E2628" stroke-width="1.7" stroke-linejoin="round"/>
            </g>
            <g class="wl-mouth-howl">
              <ellipse cx="60" cy="74" rx="3.8" ry="4.4" fill="#F43F5E" stroke="#2E2628" stroke-width="1.8"/>
              <ellipse cx="60" cy="75.5" rx="2.1" ry="1.4" fill="#FDA4AF"/>
            </g>
            <g class="wl-mouth-munch">
              <path d="M55.5 72.5C57.5 75.5 60 75 60 72.5C60 75 62.5 75.5 64.5 72.5" stroke="#2E2628" stroke-width="1.9" stroke-linecap="round"/>
            </g>
            <path class="wl-mouth-shy" d="M56.5 73.2C57.8 71.8 59.2 74.4 60.5 73.2C61.8 72 62.8 73.8 63.8 72.8" stroke="#2E2628" stroke-width="1.8" stroke-linecap="round"/>

          </g>

          <!-- Foreground Right Cream Arm (cleanly above hood cheek for waving & holding snack!) -->
          <g class="wl-arm-r">
            <path d="M78.5 83.5C86 85.5 91.5 91.5 87.8 97C84.8 101 79.2 98 77.2 92.2" fill="url(#wlSkinLimbGrad)" stroke="#2E2628" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
          </g>

          <!-- Foreground 3D Grass-Cake Snack Prop (clearly visible in right paw during snack-munch!) -->
          <g class="wl-snack">
            <path d="M72 80L94 74.5L97.5 87.5L75.5 93Z" fill="#86EFAC" stroke="#2E2628" stroke-width="2" stroke-linejoin="round"/>
            <path d="M73.8 86.2L95.6 80.8" stroke="#FFFBEB" stroke-width="3" stroke-linecap="round"/>
            <path d="M72 80C76.5 73.5 88 72 94 74.5C90 78.2 78 81 72 80Z" fill="#FEF9C3" stroke="#2E2628" stroke-width="1.7" stroke-linejoin="round"/>
            <circle cx="83.5" cy="73.5" r="4" fill="#FB7185" stroke="#2E2628" stroke-width="1.6"/>
            <circle cx="82.2" cy="72.2" r="1.25" fill="#FFFFFF"/>
            <path d="M86.5 70.5C89.5 68.2 91.8 69.8 90 72" stroke="#22C55E" stroke-width="1.8" stroke-linecap="round"/>
          </g>

          <!-- Signature Lifted Left Cream Arm tugging the wolf hood cheek (with cartoon motion lines!) -->
          <g class="wl-arm-l">
            <path d="M38.5 83.5C25.5 79.5 16.5 69.5 17.5 56.5C18 51.8 22.2 50.8 24.4 53.6C25.6 55.2 25.5 58 24.8 60.6C24.5 66.5 29 72.5 39.5 75.5" fill="url(#wlSkinLimbGrad)" stroke="#2E2628" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>
            <!-- Cute little rounded fingers gripping the wolf hood edge -->
            <path d="M21.2 53.8C22.8 54.4 23.4 55.8 22.5 57.1" stroke="#2E2628" stroke-width="1.5" stroke-linecap="round"/>
            <path d="M22.2 57.2C23.8 57.8 24.1 59.2 23.1 60.3" stroke="#2E2628" stroke-width="1.5" stroke-linecap="round"/>
            <g class="wl-tug-lines">
              <path d="M13 56C11.5 52.5 12 49 14.5 47" stroke="#2E2628" stroke-width="1.8" stroke-linecap="round"/>
              <path d="M9.5 57.5C8 53.5 8.8 49.5 11.2 47" stroke="#2E2628" stroke-width="1.5" stroke-linecap="round" opacity="0.75"/>
            </g>
          </g>
        </svg>
      \`,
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

    const INTERACTIVE_ACTIONS = [
      {
        state: "action-tug",
        durationMs: 1750,
        particles: ["✨", "❓", "💫"],
        wolfLine: "哎呀，狼皮帽子压到我的卷卷羊毛啦～别乱扯嘛！",
        genericLine: "歪头卖个萌！有什么需要我帮忙的吗～",
      },
      {
        state: "action-hop",
        durationMs: 1650,
        particles: ["💛", "✨", "💖"],
        wolfLine: "耶！主人点我啦～今天干活一定顺顺利利！",
        genericLine: "摸摸头！今天也要顺顺利利 ✨",
      },
      {
        state: "action-starry",
        durationMs: 1850,
        particles: ["⭐", "✨", "💫"],
        wolfLine: "哇——主人好厉害！快夸夸懒羊羊，奖励青草蛋糕！",
        genericLine: "眼睛亮晶晶！随时准备好协助你～",
      },
      {
        state: "action-howl",
        durationMs: 1950,
        particles: ["🐺", "💨", "⚡"],
        wolfLine: "嗷呜——！我可是凶猛的灰太狼…才不是懒羊羊呢！",
        genericLine: "元气满满！随时待命帮你冲锋陷阵～",
      },
      {
        state: "action-grin",
        durationMs: 1750,
        particles: ["😏", "🍰", "✨"],
        wolfLine: "嘿嘿嘿～偷偷藏了块青草蛋糕，分主人一半好不好？",
        genericLine: "补充一下能量，工作学习都要加油哦～",
      },
      {
        state: "action-pout",
        durationMs: 1850,
        particles: ["💢", "🌸", "💨"],
        wolfLine: "哼！老是戳我干嘛，再戳我就要罢工去睡午觉啦！",
        genericLine: "别一直戳人家嘛，耳朵都要红啦～",
      },
      {
        state: "action-yawn",
        durationMs: 2100,
        particles: ["💤", "🌙", "☁️"],
        wolfLine: "哈啊——好困呀…主人忙完记得也歇五分钟哦～",
        genericLine: "伸个大懒腰～记得起来喝口水活动下哦！",
      },
      {
        state: "action-taichi",
        durationMs: 8600,
        particles: ["☯️", "🌿", "✨"],
        wolfLine: "懒羊羊太极小课堂开课啦，慢慢来，吸气——呼气——",
        genericLine: "跟着节奏慢慢动一动～",
        sequence: [
          { pose: "idle", holdMs: 1000, frame: { x: 0, y: 0, rotate: 0, scaleX: 1, scaleY: 1 } },
          { pose: "happy", holdMs: 1100, frame: { x: -4, y: 2, rotate: -4, scaleX: 1.02, scaleY: 0.98 } },
          { pose: "fierce", holdMs: 1200, frame: { x: 5, y: -2, rotate: 4, scaleX: 0.98, scaleY: 1.02 } },
          { pose: "starry", holdMs: 1100, frame: { x: 7, y: -5, rotate: 5, scaleX: 1.03, scaleY: 0.98 } },
          { pose: "happy", holdMs: 1200, frame: { x: 1, y: 1, rotate: -2, scaleX: 0.98, scaleY: 1.02 } },
          { pose: "fierce", holdMs: 1100, frame: { x: -6, y: -3, rotate: -5, scaleX: 1.02, scaleY: 0.98 } },
          { pose: "starry", holdMs: 1000, frame: { x: -3, y: -5, rotate: -2, scaleX: 1.01, scaleY: 0.99 } },
          { pose: "idle", holdMs: 900, frame: { x: 0, y: 0, rotate: 0, scaleX: 1, scaleY: 1 } },
        ],
      },
      {
        state: "action-cake",
        durationMs: 7400,
        particles: ["🍰", "🍓", "✨"],
        wolfLine: "青草蛋糕时间！先给主人看一眼，再偷偷咬一小口～",
        genericLine: "补充一点甜甜能量～",
        sequence: [
          { pose: "grin", holdMs: 1100, frame: { x: 0, y: 0, rotate: 0, scaleX: 1, scaleY: 1 } },
          { pose: "happy", holdMs: 1150, frame: { x: 3, y: -2, rotate: 3, scaleX: 1.02, scaleY: 0.98 } },
          { pose: "grin", holdMs: 1100, frame: { x: 6, y: 1, rotate: 5, scaleX: 0.99, scaleY: 1.01 } },
          { pose: "starry", holdMs: 1050, frame: { x: 4, y: -3, rotate: 2, scaleX: 1.03, scaleY: 0.98 } },
          { pose: "happy", holdMs: 1150, frame: { x: -2, y: 0, rotate: -3, scaleX: 0.98, scaleY: 1.02 } },
          { pose: "grin", holdMs: 1050, frame: { x: -4, y: 2, rotate: -4, scaleX: 1.02, scaleY: 0.98 } },
          { pose: "happy", holdMs: 800, frame: { x: 0, y: 0, rotate: 0, scaleX: 1, scaleY: 1 } },
        ],
      },
      {
        state: "action-hammock",
        durationMs: 12000,
        particles: ["💤", "🌙", "☁️"],
        wolfLine: "跳上吊床啦……晃一会儿再睡，主人忙完也休息～",
        genericLine: "先跳进吊床，再慢慢摇着睡一觉～",
        sequence: [
          { pose: "idle", holdMs: 600, frame: { x: 0, y: 0, rotate: 0, scaleX: 1, scaleY: 1 } },
          { pose: "idle", holdMs: 600, frame: { x: 0, y: 4, rotate: 0, scaleX: 1.04, scaleY: 0.96 } },
          { pose: "happy", holdMs: 600, frame: { x: -2, y: 0, rotate: -2, scaleX: 0.98, scaleY: 1.02 } },
          { pose: "happy", holdMs: 600, frame: { x: -4, y: -10, rotate: -4, scaleX: 0.96, scaleY: 1.04 } },
          { pose: "starry", holdMs: 600, frame: { x: -7, y: -20, rotate: -5, scaleX: 0.94, scaleY: 1.06 } },
          { pose: "starry", holdMs: 600, frame: { x: -8, y: -26, rotate: -3, scaleX: 0.97, scaleY: 1.03 } },
          { pose: "happy", holdMs: 600, frame: { x: -7, y: -20, rotate: -1, scaleX: 1.01, scaleY: 0.99 } },
          { pose: "happy", holdMs: 600, frame: { x: -3, y: -10, rotate: 2, scaleX: 1.02, scaleY: 0.98 } },
          { pose: "sleepy", holdMs: 600, frame: { x: 1, y: -2, rotate: 4, scaleX: 1.02, scaleY: 0.98 } },
          { pose: "sleepy", holdMs: 600, frame: { x: 3, y: 1, rotate: 4, scaleX: 1.01, scaleY: 0.99 } },
          { pose: "sleepy", holdMs: 600, frame: { x: 4, y: 3, rotate: 3, scaleX: 1, scaleY: 1 } },
          { pose: "sleepy", holdMs: 600, frame: { x: 2, y: 4, rotate: 1, scaleX: 0.99, scaleY: 1.01 } },
          { pose: "sleepy", holdMs: 600, frame: { x: 0, y: 3, rotate: -1, scaleX: 1, scaleY: 1 } },
          { pose: "sleepy", holdMs: 600, frame: { x: -3, y: 1, rotate: -3, scaleX: 1.01, scaleY: 0.99 } },
          { pose: "sleepy", holdMs: 600, frame: { x: -4, y: -1, rotate: -4, scaleX: 1.02, scaleY: 0.98 } },
          { pose: "sleepy", holdMs: 600, frame: { x: -2, y: -2, rotate: -2, scaleX: 1, scaleY: 1 } },
          { pose: "sleepy", holdMs: 600, frame: { x: 1, y: 0, rotate: 1, scaleX: 0.99, scaleY: 1.01 } },
          { pose: "sleepy", holdMs: 600, frame: { x: 3, y: 2, rotate: 3, scaleX: 1.01, scaleY: 0.99 } },
          { pose: "sleepy", holdMs: 600, frame: { x: 2, y: 3, rotate: 2, scaleX: 1.02, scaleY: 0.98 } },
          { pose: "sleepy", holdMs: 600, frame: { x: 0, y: 2, rotate: 0, scaleX: 1, scaleY: 1 } },
        ],
      },
      {
        state: "action-nap",
        durationMs: 0,
        loop: true,
        particles: ["💤", "☁️"],
        wolfLine: "呼……再睡五分钟……",
        genericLine: "打个盹，马上就好～",
        sequence: [
          { pose: "sleepy", holdMs: 700, frame: { x: 0, y: 1, rotate: 0, scaleX: 1, scaleY: 1 } },
          { pose: "sleepy", holdMs: 700, frame: { x: 0, y: -1, rotate: -1, scaleX: 0.99, scaleY: 1.01 } },
          { pose: "sleepy", holdMs: 700, frame: { x: 1, y: -2, rotate: -2, scaleX: 0.98, scaleY: 1.02 } },
          { pose: "sleepy", holdMs: 700, frame: { x: 2, y: -1, rotate: -1, scaleX: 1, scaleY: 1 } },
          { pose: "sleepy", holdMs: 700, frame: { x: 1, y: 1, rotate: 1, scaleX: 1.01, scaleY: 0.99 } },
          { pose: "sleepy", holdMs: 700, frame: { x: 0, y: 2, rotate: 2, scaleX: 1.02, scaleY: 0.98 } },
          { pose: "sleepy", holdMs: 700, frame: { x: -1, y: 1, rotate: 1, scaleX: 1.01, scaleY: 0.99 } },
          { pose: "sleepy", holdMs: 700, frame: { x: -2, y: -1, rotate: -1, scaleX: 0.99, scaleY: 1.01 } },
          { pose: "sleepy", holdMs: 700, frame: { x: -1, y: -2, rotate: -2, scaleX: 0.98, scaleY: 1.02 } },
          { pose: "idle", holdMs: 700, frame: { x: 0, y: -1, rotate: 0, scaleX: 1, scaleY: 1 } },
          { pose: "sleepy", holdMs: 700, frame: { x: 1, y: 1, rotate: 1, scaleX: 1.01, scaleY: 0.99 } },
          { pose: "sleepy", holdMs: 700, frame: { x: 0, y: 2, rotate: 0, scaleX: 1.02, scaleY: 0.98 } },
        ],
      },
    ];
    let actionDeck = [];
    let lastActionState = "";
    let idleAutoTimer = null;

    const CLICK_ACTION_STATES = new Set([
      "action-tug",
      "action-hop",
      "action-starry",
      "action-howl",
      "action-grin",
      "action-pout",
      "action-yawn",
    ]);

    function pickNextInteractiveAction() {
      const source = INTERACTIVE_ACTIONS.filter(
        (action) => CLICK_ACTION_STATES.has(action.state) && !deletedActions.includes(action.state)
      );
      if (source.length === 0) return null;
      if (actionDeck.length === 0 || actionDeck.some((action) => !source.includes(action))) {
        actionDeck = source.slice();
        for (let i = actionDeck.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          const tmp = actionDeck[i];
          actionDeck[i] = actionDeck[j];
          actionDeck[j] = tmp;
        }
        if (actionDeck.length > 1 && actionDeck[0].state === lastActionState) {
          const first = actionDeck.shift();
          actionDeck.push(first);
        }
      }
      const next = actionDeck.shift();
      lastActionState = next.state;
      return next;
    }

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
    let petDisplayName = "";
    let customPetState = null;
    let wolfLambSpritePack = null;
    let wolfLambPoseEls = null;
    let locked = false;
    let showTaskStatus = true;
    let disabledActions = [];
    let deletedActions = [];
    let runtime = { inFlightCount: 0, subagentCount: 0, latestStep: "", sleeping: false };
    let cliSessions = [];
    let hoveredStarId = "";
    let focusTimer = null;
    let focusTickInterval = null;
    let tempState = "";
    let tempStateTimer = null;
    let wolfLambPoseOverride = "";
    let wolfLambFrameOverride = null;
    let actionSequenceRaf = null;
    let actionSequenceEndTimer = null;
    let lastPetInteractionAt = Date.now();
    let napActive = false;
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
      if (sess.state === "error") {
        const why = sess.reason ? "：" + sess.reason : "";
        return cliName + label + " · 异常停止" + why + "（点击切回）";
      }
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
        cliStarsEl.classList.remove("has-ready", "has-error");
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
      const hasError = list.some((s) => s.state === "error");
      const hasGreen = !hasError && list.some((s) => s.state === "ready" || s.state === "waiting");
      cliStarsEl.classList.toggle("has-error", hasError);
      cliStarsEl.classList.toggle("has-ready", hasGreen);

      const maxShown = 8;
      const shown = list.slice(0, maxShown);
      const renderKey =
        list.length +
        "::" +
        shown
          .map((s) => [s.id, s.cli, s.state, s.reason || "", s.label || "", s.appBundleId || ""].join("|"))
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
        const fill =
          sess.state === "error"
            ? "#F87171"
            : sess.state === "running"
              ? "#FBBF24"
              : "#34D399";
        const stroke =
          sess.state === "error"
            ? "#FEE2E2"
            : sess.state === "running"
              ? "#FEF3C7"
              : "#D1FAE5";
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

    function resolveWolfLambPoseName() {
      if (wolfLambPoseOverride) return wolfLambPoseOverride;
      if (tempState === "action-hop" || tempState === "happy" || tempState === "reminder") return "happy";
      if (tempState === "action-starry" || tempState === "message") return "starry";
      if (tempState === "action-howl") return "fierce";
      if (tempState === "action-grin") return "grin";
      if (tempState === "action-pout") return "pout";
      if (tempState === "action-yawn" || tempState === "action-nap" || tempState === "action-hammock") return "sleepy";
      if (tempState === "action-tug") return "idle";
      if (showTaskStatus && (runtime.inFlightCount > 0 || runtime.subagentCount > 0)) return "starry";
      if (runtime.sleeping) return "sleepy";
      return "idle";
    }

    function mountWolfLambStage(pack) {
      svgMount.innerHTML = "";
      const stage = document.createElement("div");
      stage.className = "mascot-svg wl-sprite-stage";
      const poseEls = {};
      const poses = ["idle", "happy", "starry", "fierce", "grin", "pout", "sleepy"];
      for (const pose of poses) {
        const img = document.createElement("img");
        img.className = "wl-pose-img" + (pose === "idle" ? " active" : "");
        img.alt = "披狼皮懒羊羊";
        img.draggable = false;
        img.dataset.pose = pose;
        img.src = pack[pose] || pack.idle;
        stage.appendChild(img);
        poseEls[pose] = img;
      }
      // The hammock stays behind the sprite so the pet can jump into it instead of drawing a line across its body.
      const backVfx = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      backVfx.setAttribute("class", "wl-vfx-back-layer");
      backVfx.setAttribute("viewBox", "0 0 120 120");
      backVfx.setAttribute("fill", "none");
      backVfx.innerHTML =
        '<g class="wl-vfx-hammock">' +
          '<path d="M7 91C27 108 93 108 113 91" stroke="#93C5FD" stroke-width="2.8" stroke-linecap="round" opacity="0.92"/>' +
          '<path d="M7 91L3 57M113 91L117 57" stroke="#CBD5E1" stroke-width="1.6" stroke-linecap="round" opacity="0.82"/>' +
          '<path d="M14 91C34 103 86 103 106 91" stroke="#E0F2FE" stroke-width="1.2" stroke-linecap="round" opacity="0.9"/>' +
          '<path d="M22 96C42 105 78 105 98 96" stroke="#60A5FA" stroke-width="1" stroke-linecap="round" stroke-dasharray="3 3" opacity="0.52"/>' +
        '</g>';
      svgMount.appendChild(backVfx);

      // Subtle floating comic VFX overlays synced with CSS states
      const vfx = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      vfx.setAttribute("class", "wl-vfx-layer");
      vfx.setAttribute("viewBox", "0 0 120 120");
      vfx.setAttribute("fill", "none");
      vfx.innerHTML =
        '<defs>' +
        '</defs>' +
        '<g class="wl-vfx-howl">' +
          '<path d="M22 14L14 7M26 24L16 22M98 14L106 7M94 24L104 22" stroke="#F59E0B" stroke-width="2.5" stroke-linecap="round"/>' +
          '<path d="M40 4C49 -2 71 -2 80 4" stroke="#FBBF24" stroke-width="2.5" stroke-linecap="round"/>' +
          '<path d="M47 -3C54 -7 66 -7 73 -3" stroke="#F59E0B" stroke-width="2.1" stroke-linecap="round"/>' +
        '</g>' +
        '<g class="wl-vfx-starry">' +
          '<path d="M12 18L14.2 23.2L19.5 25.4L14.2 27.6L12 32.8L9.8 27.6L4.5 25.4L9.8 23.2Z" fill="#FDE047" stroke="#D97706" stroke-width="1"/>' +
          '<path d="M107 14L108.8 18.2L113 20L108.8 21.8L107 26L105.2 21.8L101 20L105.2 18.2Z" fill="#FEF08A" stroke="#D97706" stroke-width="0.95"/>' +
          '<circle cx="111" cy="36" r="2.3" fill="#FDE047" stroke="#D97706" stroke-width="0.7"/>' +
        '</g>' +
        '<g class="wl-vfx-night">' +
          '<path d="M96 10C87 12 84 22 89 29C94 36 104 34 108 26C101 28 95 24 95 18C95 15 96 12 99 10Z" fill="#FDE68A" stroke="#B7791F" stroke-width="0.9"/>' +
          '<path d="M18 39L19.7 43.2L24 45L19.7 46.8L18 51L16.3 46.8L12 45L16.3 43.2Z" fill="#FEF3C7" stroke="#D97706" stroke-width="0.8"/>' +
          '<circle cx="106" cy="48" r="1.8" fill="#FDE68A"/>' +
          '<circle cx="28" cy="16" r="1.6" fill="#FEF08A"/>' +
        '</g>' +
        '<g class="wl-vfx-tug">' +
          '<path d="M11 54C9 49.5 9.8 45.5 12.5 43" stroke="#52525B" stroke-width="2.1" stroke-linecap="round"/>' +
          '<path d="M6.5 56C4.6 51 5.6 46.2 8.4 43.2" stroke="#71717A" stroke-width="1.7" stroke-linecap="round" opacity="0.82"/>' +
        '</g>' +
        '<g class="wl-vfx-pout">' +
          '<path d="M97.2 11.2Q99.4 14.2 95.8 14.8" stroke="#F43F5E" stroke-width="2.2" stroke-linecap="round"/>' +
          '<path d="M104.8 11.2Q102.6 14.2 106.2 14.8" stroke="#F43F5E" stroke-width="2.2" stroke-linecap="round"/>' +
          '<path d="M97.2 20.8Q99.4 17.8 95.8 17.2" stroke="#F43F5E" stroke-width="2.2" stroke-linecap="round"/>' +
          '<path d="M104.8 20.8Q102.6 17.8 106.2 17.2" stroke="#F43F5E" stroke-width="2.2" stroke-linecap="round"/>' +
        '</g>' +
        '<g class="wl-vfx-taichi">' +
          '<path d="M15 45C4 55 4 70 15 81" stroke="#BAE6FD" stroke-width="1.6" stroke-linecap="round" opacity="0.72"/>' +
          '<path d="M105 45C116 55 116 70 105 81" stroke="#A7F3D0" stroke-width="1.6" stroke-linecap="round" opacity="0.72"/>' +
          '<path d="M26 96C44 106 76 106 94 96" stroke="#BAE6FD" stroke-width="1.3" stroke-linecap="round" stroke-dasharray="4 4" opacity="0.65"/>' +
          '<circle cx="18" cy="40" r="2.2" fill="#BAE6FD"/><circle cx="102" cy="40" r="2.2" fill="#A7F3D0"/>' +
        '</g>' +
        '<g class="wl-vfx-cake">' +
          '<ellipse cx="92" cy="103" rx="17" ry="3.3" fill="#000000" opacity="0.18"/>' +
          '<path d="M78 88H104L101 100H81Z" fill="#F5C58B" stroke="#9A5B35" stroke-width="1.2"/>' +
          '<path d="M79 88C83 84 87 90 91 86C95 82 98 89 103 85L104 91H78Z" fill="#FFF3D6" stroke="#C47B49" stroke-width="1.1"/>' +
          '<circle cx="87" cy="86" r="1.7" fill="#F87171"/><circle cx="96" cy="86" r="1.7" fill="#60A5FA"/>' +
          '<path d="M91 82V77" stroke="#FBBF24" stroke-width="1.2" stroke-linecap="round"/><path d="M89.5 78.5L91 76L92.5 78.5" stroke="#FBBF24" stroke-width="1" fill="none"/>' +
        '</g>' +
        '';
      stage.appendChild(vfx);
      svgMount.appendChild(stage);
      wolfLambPoseEls = poseEls;
    }

    function applyVisualState() {
      canvas.classList.remove(
        "state-sleeping",
        "state-working",
        "state-message",
        "state-reminder",
        "state-happy",
        "state-action-tug",
        "state-action-hop",
        "state-action-starry",
        "state-action-howl",
        "state-action-grin",
        "state-action-pout",
        "state-action-yawn",
        "state-action-taichi",
        "state-action-cake",
        "state-action-hammock",
        "state-action-nap"
      );
      if (tempState) {
        canvas.classList.add("state-" + tempState);
      } else if (showTaskStatus && (runtime.inFlightCount > 0 || runtime.subagentCount > 0)) {
        canvas.classList.add("state-working");
      } else if (runtime.sleeping) {
        canvas.classList.add("state-sleeping");
      }

      // Instant zero-flicker 3D pose switch for built-in Wolf-Hood Lazy Goat
      if (currentChar === "wolf-lamb" && wolfLambPoseEls) {
        const activePose = resolveWolfLambPoseName();
        for (const poseKey in wolfLambPoseEls) {
          wolfLambPoseEls[poseKey].classList.toggle("active", poseKey === activePose);
        }
      }
      applyWolfLambFrame();

      // Sync custom image pet alternate state frames (happy / reminder / message / sleep)
      if (customPetState) {
        const imgEl = svgMount.querySelector(".custom-pet-img");
        if (imgEl) {
          let desiredSrc = customPetState.idleDataUrl;
          if (
            (tempState === "happy" ||
              tempState === "message" ||
              tempState === "reminder" ||
              (tempState && tempState.startsWith("action-"))) &&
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

    function normalizeWolfLambFrame(frame) {
      const source = frame || {};
      const scale = Number.isFinite(Number(source.scale)) ? Number(source.scale) : 1;
      return {
        x: Number(source.x || 0),
        y: Number(source.y || 0),
        rotate: Number(source.rotate || 0),
        scaleX: Number.isFinite(Number(source.scaleX)) ? Number(source.scaleX) : scale,
        scaleY: Number.isFinite(Number(source.scaleY)) ? Number(source.scaleY) : scale,
      };
    }

    function interpolateWolfLambFrame(from, to, progress) {
      return {
        x: from.x + (to.x - from.x) * progress,
        y: from.y + (to.y - from.y) * progress,
        rotate: from.rotate + (to.rotate - from.rotate) * progress,
        scaleX: from.scaleX + (to.scaleX - from.scaleX) * progress,
        scaleY: from.scaleY + (to.scaleY - from.scaleY) * progress,
      };
    }

    function applyWolfLambFrame() {
      const stage = svgMount.querySelector(".wl-sprite-stage");
      if (!stage) return;
      if (!wolfLambFrameOverride) {
        stage.classList.remove("wl-sequence-stage");
        stage.style.transform = "";
        return;
      }
      const frame = wolfLambFrameOverride;
      stage.classList.add("wl-sequence-stage");
      stage.style.transform =
        "translate3d(" + frame.x.toFixed(2) + "px, " + frame.y.toFixed(2) + "px, 0) " +
        "rotate(" + frame.rotate.toFixed(2) + "deg) " +
        "scale(" + frame.scaleX.toFixed(4) + ", " + frame.scaleY.toFixed(4) + ")";
    }

    function clearActionSequence() {
      if (actionSequenceRaf !== null) {
        cancelAnimationFrame(actionSequenceRaf);
        actionSequenceRaf = null;
      }
      if (actionSequenceEndTimer) {
        clearTimeout(actionSequenceEndTimer);
        actionSequenceEndTimer = null;
      }
      wolfLambPoseOverride = "";
      wolfLambFrameOverride = null;
      applyWolfLambFrame();
    }

    function setTempState(st, ms) {
      clearActionSequence();
      if (tempStateTimer) clearTimeout(tempStateTimer);
      tempState = st;
      applyVisualState();
      if (ms > 0) {
        tempStateTimer = setTimeout(() => {
          tempState = "";
          tempStateTimer = null;
          applyVisualState();
        }, ms);
      }
    }

    function playWolfLambSequence(st, steps, durationMs, loop) {
      clearActionSequence();
      if (tempStateTimer) {
        clearTimeout(tempStateTimer);
        tempStateTimer = null;
      }
      if (!Array.isArray(steps) || steps.length === 0) return;
      const frames = steps.map((step) => normalizeWolfLambFrame(step.frame));
      tempState = st;
      let index = 0;
      let stepStartedAt = performance.now();
      const applyStep = () => {
        wolfLambPoseOverride = steps[index]?.pose || "idle";
        wolfLambFrameOverride = frames[index];
        applyVisualState();
      };
      applyStep();
      const tick = (now) => {
        const current = frames[index];
        const hasNext = loop || index < frames.length - 1;
        const nextIndex = hasNext ? (index + 1) % frames.length : index;
        const next = frames[nextIndex];
        const holdMs = Math.max(120, Number(steps[index]?.holdMs || 600));
        const progress = Math.min(1, Math.max(0, (now - stepStartedAt) / holdMs));
        const eased = progress * progress * (3 - 2 * progress);
        wolfLambFrameOverride = interpolateWolfLambFrame(current, next, eased);
        applyWolfLambFrame();
        if (progress >= 1 && hasNext) {
          index = nextIndex;
          stepStartedAt = now;
          applyStep();
        }
        if (actionSequenceRaf !== null) {
          actionSequenceRaf = requestAnimationFrame(tick);
        }
      };
      actionSequenceRaf = requestAnimationFrame(tick);
      if (durationMs > 0) {
        actionSequenceEndTimer = setTimeout(() => {
          clearActionSequence();
          tempState = "";
          applyVisualState();
        }, durationMs);
      }
    }

    function stopNap() {
      if (!napActive && tempState !== "action-nap") return;
      napActive = false;
      clearActionSequence();
      tempState = "";
      applyVisualState();
    }

    function startNap() {
      if (napActive || disabledActions.includes("action-nap") || deletedActions.includes("action-nap")) return;
      if (currentChar !== "wolf-lamb" || dragging || runtime.sleeping || runtime.inFlightCount > 0 || runtime.subagentCount > 0) return;
      const act = INTERACTIVE_ACTIONS.find((item) => item.state === "action-nap");
      if (!act || !Array.isArray(act.sequence)) return;
      napActive = true;
      playWolfLambSequence(act.state, act.sequence, 0, true);
    }

    function markPetInteraction() {
      lastPetInteractionAt = Date.now();
      stopNap();
    }

    function startPetAction(act) {
      if (napActive) stopNap();
      napActive = false;
      if (act.state !== "action-nap") spawnHearts(act.particles);
      tempState = "";
      applyVisualState();
      void petWrap.offsetWidth;
      if (currentChar === "wolf-lamb" && Array.isArray(act.sequence) && act.sequence.length > 0) {
        playWolfLambSequence(act.state, act.sequence, act.durationMs, Boolean(act.loop));
      } else {
        setTempState(act.state, act.durationMs);
      }
    }

    function triggerHappyCompletion() {
      const act = INTERACTIVE_ACTIONS.find((item) => item.state === "action-hop");
      if (act) startPetAction(act);
      else setTempState("happy", 1600);
    }

    function spawnHearts(symbol) {
      const list = Array.isArray(symbol) && symbol.length > 0 ? symbol : [symbol || "✨"];
      const count = Math.max(3, list.length);
      // Place particles cleanly outside the head/face silhouette (outer upper-left, top crown, outer upper-right)
      const slots = [
        { left: 2 + Math.random() * 8, top: 6 + Math.random() * 14 },
        { left: 86 + Math.random() * 9, top: 4 + Math.random() * 14 },
        { left: 32 + Math.random() * 34, top: -10 + Math.random() * 6 },
        { left: -2 + Math.random() * 8, top: 24 + Math.random() * 12 },
        { left: 90 + Math.random() * 8, top: 22 + Math.random() * 12 },
      ];
      for (let i = 0; i < count; i++) {
        const span = document.createElement("span");
        span.className = "heart-pop";
        span.textContent = list[i % list.length];
        const slot = slots[i % slots.length];
        span.style.left = slot.left + "%";
        span.style.top = slot.top + "%";
        span.style.animationDelay = (i * 0.1) + "s";
        particles.appendChild(span);
        setTimeout(() => span.remove(), 1150);
      }
    }

    function scheduleIdleAutonomousPlay() {
      if (idleAutoTimer) clearTimeout(idleAutoTimer);
      const waitMs = 15000 + Math.floor(Math.random() * 11000);
      idleAutoTimer = setTimeout(() => {
        const blocked =
          dragging ||
          runtime.sleeping ||
          runtime.inFlightCount > 0 ||
          runtime.subagentCount > 0 ||
          currentChar !== "wolf-lamb";
        if (blocked) {
          if (napActive) stopNap();
        } else if (!napActive && Date.now() - lastPetInteractionAt >= 60000) {
          startNap();
        } else if (!napActive && !tempState) {
          const subtlePool = ["action-tug", "action-starry", "action-grin", "action-yawn", "action-taichi", "action-cake", "action-hammock"]
            .filter((id) => !disabledActions.includes(id) && !deletedActions.includes(id));
          if (subtlePool.length > 0) {
            const pick = subtlePool[Math.floor(Math.random() * subtlePool.length)];
            const act = INTERACTIVE_ACTIONS.find((item) => item.state === pick);
            if (act) startPetAction(act);
          }
        }
        scheduleIdleAutonomousPlay();
      }, waitMs);
    }
    scheduleIdleAutonomousPlay();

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
      markPetInteraction();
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

    document.documentElement.addEventListener("mouseleave", () => {
      if (dragging) return;
      overPet = false;
      overBubble = false;
      overPill = false;
      overDock = false;
      overStars = false;
      scheduleDockHide();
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
      markPetInteraction();
      if (e.detail === 1) firstClickDragged = dragMoved;
      if (dragMoved || e.detail > 1) return;
      e.stopPropagation();
      const act = pickNextInteractiveAction();
      if (!act) return;
      // Force the complete pose sequence to replay cleanly even on rapid consecutive clicks.
      startPetAction(act);
      const isAlertBubbleOpen =
        !bubble.classList.contains("hidden") &&
        (bubble.classList.contains("kind-reminder") || bubble.classList.contains("kind-message"));
      if (!isAlertBubbleOpen) {
        const customPool =
          customPetState && Array.isArray(customPetState.patLines) && customPetState.patLines.length > 0
            ? customPetState.patLines
            : null;
        const line = customPool
          ? customPool[Math.floor(Math.random() * customPool.length)]
          : currentChar === "wolf-lamb"
            ? act.wolfLine
            : act.genericLine;
        const defaultTag =
          currentChar === "wolf-lamb"
            ? "披狼皮懒羊羊"
            : currentChar === "mochi-spirit"
              ? "糯米团子"
              : currentChar === "aurora-fox"
                ? "极光小狐"
                : "赛博黑猫";
        showBubble({
          kind: "pat",
          tag: petDisplayName || (customPetState && customPetState.name) || defaultTag,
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
      markPetInteraction();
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
      triggerHappyCompletion();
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

    window.__petSetWolfLambSprites = (pack) => {
      if (pack && pack.idle) {
        wolfLambSpritePack = pack;
        if (currentChar === "wolf-lamb") {
          mountWolfLambStage(pack);
          applyVisualState();
        }
      }
    };

    // External API called from Electron main process
    window.__petApplyConfig = (cfg) => {
      petDisplayName = (cfg.displayName || "").trim();
      if (cfg.customPetRender && cfg.customPetRender.idleDataUrl) {
        const renderKey =
          "custom:" +
          cfg.customPetRender.id +
          ":" +
          (cfg.customPetRender.imageKey || cfg.customPetRender.idleDataUrl.length);
        customPetState = cfg.customPetRender;
        wolfLambPoseEls = null;
        if (renderKey !== currentChar) {
          clearActionSequence();
          if (tempStateTimer) {
            clearTimeout(tempStateTimer);
            tempStateTimer = null;
          }
          tempState = "";
          napActive = false;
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
          clearActionSequence();
          if (tempStateTimer) {
            clearTimeout(tempStateTimer);
            tempStateTimer = null;
          }
          tempState = "";
          napActive = false;
          currentChar = charId;
          if (charId === "wolf-lamb" && wolfLambSpritePack && wolfLambSpritePack.idle) {
            mountWolfLambStage(wolfLambSpritePack);
          } else {
            wolfLambPoseEls = null;
            svgMount.innerHTML = CHARACTER_SVGS[charId];
          }
        } else if (charId === "wolf-lamb" && wolfLambSpritePack && wolfLambSpritePack.idle && !wolfLambPoseEls) {
          mountWolfLambStage(wolfLambSpritePack);
        }
      }
      document.documentElement.style.setProperty("--pet-stage", (cfg.stagePx || 106) + "px");
      document.documentElement.style.setProperty("--pet-opacity", String(cfg.opacity ?? 1));
      document.body.setAttribute("data-light", cfg.isLight ? "true" : "false");
      locked = Boolean(cfg.locked);
      disabledActions = Array.isArray(cfg.disabledActions) ? cfg.disabledActions : [];
      deletedActions = Array.isArray(cfg.deletedActions) ? cfg.deletedActions : [];
      if (napActive && (disabledActions.includes("action-nap") || deletedActions.includes("action-nap"))) stopNap();
      showTaskStatus = cfg.showTaskStatus !== false;
      petWrap.classList.toggle("locked", locked);
      applyVisualState();
    };

    window.__petSyncRuntime = (nextRuntime) => {
      if (
        napActive &&
        nextRuntime &&
        (Number(nextRuntime.inFlightCount || 0) > 0 || Number(nextRuntime.subagentCount || 0) > 0 || nextRuntime.sleeping)
      ) {
        stopNap();
      }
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
      if (payload.type === "action") {
        const action = INTERACTIVE_ACTIONS.find((item) => item.state === payload.action);
        if (action && !deletedActions.includes(action.state)) {
          const previewAction = payload.preview && action.state === "action-nap"
            ? { ...action, loop: false, durationMs: 10000 }
            : action;
          startPetAction(previewAction);
        }
        return;
      }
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
        if (payload.completed) {
          triggerHappyCompletion();
        } else {
          setTempState("reminder", 15000);
        }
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
      } else if (payload.type === "cliError") {
        spawnHearts(["⚠️", "💢"]);
        if (!tempState || napActive) {
          setTempState("action-pout", 1800);
        }
      } else if (payload.type === "cliReady") {
        if (!tempState || napActive) {
          triggerHappyCompletion();
        }
      } else if (payload.type === "happy") {
        triggerHappyCompletion();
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
  private wolfLambSpritesInjectedForWin: BrowserWindow | null = null;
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
  private hitWatchdogTimer: NodeJS.Timeout | null = null;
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
  private readonly onDismissAllRunningCli?: () => void;

  private stopHitWatchdog(): void {
    if (this.hitWatchdogTimer) {
      clearInterval(this.hitWatchdogTimer);
      this.hitWatchdogTimer = null;
    }
  }

  private startHitWatchdog(): void {
    if (this.hitWatchdogTimer || this.destroyed) return;
    this.hitWatchdogTimer = setInterval(() => {
      if (this.destroyed || !this.win || this.win.isDestroyed()) {
        this.stopHitWatchdog();
        return;
      }
      if (this.dragAnchor) return;
      try {
        const pt = screen.getCursorScreenPoint();
        const b = this.win.getBounds();
        const inside =
          pt.x >= b.x && pt.x < b.x + b.width && pt.y >= b.y && pt.y < b.y + b.height;
        if (!inside) {
          this.win.setIgnoreMouseEvents(true, { forward: true });
          this.stopHitWatchdog();
          void this.win.webContents
            .executeJavaScript(`window.__petResetHover && window.__petResetHover();`, true)
            .catch(() => {});
        } else {
          const relX = pt.x - b.x;
          const relY = pt.y - b.y;
          void this.win.webContents
            .executeJavaScript(
              `window.__petRecheckPoint && window.__petRecheckPoint(${relX}, ${relY});`,
              true
            )
            .catch(() => {});
        }
      } catch {
        this.stopHitWatchdog();
      }
    }, 120);
    this.hitWatchdogTimer.unref?.();
  }

  private readonly handleSetHit = (event: Electron.IpcMainEvent, interactive: boolean) => {
    if (!this.win || this.win.isDestroyed() || event.sender !== this.win.webContents) return;
    try {
      if (interactive) {
        this.win.setIgnoreMouseEvents(false);
        this.startHitWatchdog();
      } else {
        this.stopHitWatchdog();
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
    onDismissAllRunningCli?: () => void;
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
    this.onDismissAllRunningCli = opts.onDismissAllRunningCli;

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

  private customPetName = "";

  /** User-chosen pet name (petPersona.name); empty = follow built-in / custom species name */
  setPetName(name?: string | null): void {
    this.customPetName = (name || "").trim();
  }

  getDisplayName(): string {
    if (this.customPetName) return this.customPetName;
    const custom = (this.config.customPets || []).find((p) => p.id === this.config.character);
    if (custom?.name) return custom.name;
    if (this.config.character === "wolf-lamb") return "披狼皮懒羊羊";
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
      if (this.wolfLambSpritesInjectedForWin === win) {
        this.wolfLambSpritesInjectedForWin = null;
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
      displayName: this.getDisplayName(),
      character: this.config.character,
      customPetRender,
      stagePx: dims.stagePx,
      opacity: this.config.opacity,
      locked: this.config.locked,
      showTaskStatus: this.config.showTaskStatus,
      disabledActions: this.config.disabledActions || [],
      deletedActions: this.config.deletedActions || [],
      isLight,
    };
    if (
      this.config.character === "wolf-lamb" &&
      !customPetRender &&
      this.wolfLambSpritesInjectedForWin !== targetWin
    ) {
      const spritePack = loadWolfLambSpritePack();
      if (spritePack) {
        this.wolfLambSpritesInjectedForWin = targetWin;
        await targetWin.webContents
          .executeJavaScript(
            `window.__petSetWolfLambSprites && window.__petSetWolfLambSprites(${JSON.stringify(spritePack)});`,
            true
          )
          .catch(() => {
            if (this.wolfLambSpritesInjectedForWin === targetWin) {
              this.wolfLambSpritesInjectedForWin = null;
            }
          });
      }
    }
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

  private async confirmDeletePetAction(action: DesktopPetActionId): Promise<void> {
    if (!this.win || this.win.isDestroyed()) return;
    const label = DESKTOP_PET_ACTION_LABELS[action] || action;
    const result = await dialog.showMessageBox(this.win, {
      type: "warning",
      title: "删除小动作",
      message: `要删除“${label}”吗？`,
      detail: "删除后它不会再出现在桌面灵宠的小动作里。你可以从“恢复已删动作”里找回。",
      buttons: ["取消", "删除"],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    });
    if (result.response !== 1) return;
    const deletedActions = Array.from(new Set([...(this.config.deletedActions || []), action]));
    const disabledActions = (this.config.disabledActions || []).filter((id) => id !== action);
    this.onPatchConfig({ deletedActions, disabledActions });
  }

  private restorePetAction(action: DesktopPetActionId): void {
    const deletedActions = (this.config.deletedActions || []).filter((id) => id !== action);
    this.onPatchConfig({ deletedActions });
  }

  private popupContextMenu(): void {
    if (!this.win || this.win.isDestroyed()) return;
    const setChar = (character: DesktopPetCharacterId) => this.onPatchConfig({ character });
    const setSize = (size: DesktopPetSize) => this.onPatchConfig({ size });
    const openPetSettings = () =>
      this.onOpenSettings ? this.onOpenSettings("pet") : this.onOpenMain();
    const deletedActions = new Set(this.config.deletedActions || []);
    const availableActionIds = DESKTOP_PET_ACTION_IDS.filter((id) => !deletedActions.has(id));
    const deletedActionIds = DESKTOP_PET_ACTION_IDS.filter((id) => deletedActions.has(id));
    const actionDeleteSubmenu: Electron.MenuItemConstructorOptions[] =
      availableActionIds.length > 0
        ? availableActionIds.map((id) => ({
            label: DESKTOP_PET_ACTION_LABELS[id],
            click: () => void this.confirmDeletePetAction(id),
          }))
        : [{ label: "没有可删除的小动作", enabled: false }];
    const actionRestoreSubmenu: Electron.MenuItemConstructorOptions[] = deletedActionIds.map((id) => ({
      label: DESKTOP_PET_ACTION_LABELS[id],
      click: () => this.restorePetAction(id),
    }));
    const actionMenu: Electron.MenuItemConstructorOptions[] = [
      { label: "管理小动作…", click: openPetSettings },
      { type: "separator" },
      { label: "删除小动作…", submenu: actionDeleteSubmenu },
      ...(actionRestoreSubmenu.length > 0
        ? [{ type: "separator" as const }, { label: "恢复已删动作", submenu: actionRestoreSubmenu }]
        : []),
    ];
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
        label: "披狼皮懒羊羊",
        type: "radio",
        checked: this.config.character === "wolf-lamb",
        click: () => setChar("wolf-lamb"),
      },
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
      {
        label: "小动作",
        submenu: actionMenu,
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
      ...(this.cliSessions.some(
        (s) => s.state === "ready" || s.state === "waiting" || s.state === "error"
      )
        ? [
            {
              label: this.cliSessions.some((s) => s.state === "error")
                ? "清除已完成/异常终端星星"
                : "清除已完成终端绿星",
              click: () => this.onDismissAllReadyCli?.(),
            },
          ]
        : []),
      ...(this.cliSessions.some((s) => s.state === "running")
        ? [
            {
              label: "清除运行中黄星",
              click: () => this.onDismissAllRunningCli?.(),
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

  async notifyCliSessionAlert(state?: CliMonitorSession["state"]): Promise<void> {
    if (this.destroyed || !this.config.enabled || this.config.monitorCliAgents === false) return;
    if (!this.win || this.win.isDestroyed()) return;
    const effectType = state === "error" ? "cliError" : "cliReady";
    try {
      await this.win.webContents.executeJavaScript(
        `window.__petTriggerEffect && window.__petTriggerEffect(${JSON.stringify({ type: effectType })});`,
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
        completed: Boolean(payload.completed),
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
    effect:
      | "reminder"
      | "message"
      | "happy"
      | "working"
      | "action-tug"
      | "action-hop"
      | "action-starry"
      | "action-howl"
      | "action-grin"
      | "action-pout"
      | "action-yawn"
      | "action-taichi"
      | "action-cake"
      | "action-hammock"
      | "action-nap" = "reminder"
  ): Promise<void> {
    if (this.destroyed) return;
    if (!this.config.enabled) {
      this.config.enabled = true;
      this.onPatchConfig({ enabled: true });
    }
    await this.syncConfig(this.config, this.uiSkin);
    if (!this.win || this.win.isDestroyed()) return;

    if (effect.startsWith("action-")) {
      await this.win.webContents.executeJavaScript(
        `window.__petTriggerEffect && window.__petTriggerEffect(${JSON.stringify({ type: "action", action: effect, preview: true })});`,
        true
      );
    } else if (effect === "reminder") {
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
    this.stopHitWatchdog();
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
