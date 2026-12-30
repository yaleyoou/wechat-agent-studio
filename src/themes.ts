import type { UiSkinId } from "@shared/types";

export type { UiSkinId };

export interface UiSkinMeta {
  id: UiSkinId;
  name: string;
  subtitle: string;
  isDark: boolean;
  /** Preview swatches: [canvas, surface, accent, bubbleOut] */
  swatches: [string, string, string, string];
}

export const UI_SKINS: UiSkinMeta[] = [
  {
    id: "obsidian",
    name: "曜石黑",
    subtitle: "高对比深邃炭黑",
    isDark: true,
    swatches: ["#0d0d10", "#18181d", "#818cf8", "#222146"],
  },
  {
    id: "mist",
    name: "云雾白",
    subtitle: "清爽通透浅色",
    isDark: false,
    swatches: ["#f5f5f7", "#ffffff", "#4f46e5", "#eef2ff"],
  },
  {
    id: "jade",
    name: "翠微青",
    subtitle: "温润东方微信青绿",
    isDark: true,
    swatches: ["#0c1311", "#141f1c", "#34d399", "#14382c"],
  },
  {
    id: "latte",
    name: "暖砂拿铁",
    subtitle: "护眼纸感暖调",
    isDark: false,
    swatches: ["#f6f2eb", "#fdfbf7", "#c25e2e", "#f7e7dc"],
  },
  {
    id: "nord",
    name: "极夜冰蓝",
    subtitle: "冷静北欧极地蓝",
    isDark: true,
    swatches: ["#0e141b", "#16202a", "#38bdf8", "#163047"],
  },
  {
    id: "aurora",
    name: "星云极光",
    subtitle: "柔和暮光紫罗兰",
    isDark: true,
    swatches: ["#110e18", "#1b1626", "#c084fc", "#2b1d42"],
  },
];

export const UI_SKIN_MAP: Record<UiSkinId, UiSkinMeta> = Object.fromEntries(
  UI_SKINS.map((s) => [s.id, s]),
) as Record<UiSkinId, UiSkinMeta>;

export function resolveUiSkin(raw?: string | null): UiSkinId {
  if (raw && raw in UI_SKIN_MAP) {
    return raw as UiSkinId;
  }
  if (raw === "light") return "mist";
  if (raw === "dark") return "obsidian";
  return "obsidian";
}

function parseHexRgb(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function mixRgb(
  rgb: [number, number, number],
  target: [number, number, number],
  weight: number,
): string {
  const r = Math.round(rgb[0] * (1 - weight) + target[0] * weight);
  const g = Math.round(rgb[1] * (1 - weight) + target[1] * weight);
  const b = Math.round(rgb[2] * (1 - weight) + target[2] * weight);
  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const ch = [r, g, b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

const CUSTOM_ACCENT_VARS = [
  "--accent",
  "--accent-fg",
  "--accent-text",
  "--accent-soft",
  "--accent-border",
  "--bubble-out-bg",
  "--bubble-out-border",
] as const;

export const ACCENT_PRESETS: Array<{ name: string; hex: string }> = [
  { name: "靛蓝", hex: "#6366f1" },
  { name: "微信翠", hex: "#07c160" },
  { name: "冰川蓝", hex: "#0ea5e9" },
  { name: "暮光紫", hex: "#a855f7" },
  { name: "樱花粉", hex: "#ec4899" },
  { name: "琥珀橙", hex: "#f59e0b" },
  { name: "珊瑚红", hex: "#f43f5e" },
  { name: "焦糖棕", hex: "#c26233" },
];

/**
 * Applies an optional custom hex accent color onto `<html>`, computing WCAG AA+
 * contrast foreground & readable `--accent-text` for both dark and light skins.
 */
export function applyCustomAccentCssVars(
  accentHex: string | null | undefined,
  isDark: boolean,
): void {
  const root = document.documentElement;
  const rgb = accentHex ? parseHexRgb(accentHex) : null;
  if (!rgb) {
    for (const v of CUSTOM_ACCENT_VARS) {
      root.style.removeProperty(v);
    }
    return;
  }
  const [r, g, b] = rgb;
  const lum = relativeLuminance(rgb);
  const fg = lum > 0.36 ? "#09090b" : "#ffffff";
  const textHex = isDark
    ? lum < 0.22
      ? mixRgb(rgb, [255, 255, 255], 0.38)
      : mixRgb(rgb, [255, 255, 255], 0.16)
    : lum > 0.3
      ? mixRgb(rgb, [15, 23, 42], 0.34)
      : mixRgb(rgb, [15, 23, 42], 0.14);

  root.style.setProperty("--accent", `#${accentHex!.trim().replace(/^#/, "").toLowerCase()}`);
  root.style.setProperty("--accent-fg", fg);
  root.style.setProperty("--accent-text", textHex);
  root.style.setProperty("--accent-soft", `rgba(${r}, ${g}, ${b}, ${isDark ? 0.17 : 0.12})`);
  root.style.setProperty("--accent-border", `rgba(${r}, ${g}, ${b}, ${isDark ? 0.36 : 0.28})`);
  root.style.setProperty("--bubble-out-bg", `rgba(${r}, ${g}, ${b}, ${isDark ? 0.22 : 0.13})`);
  root.style.setProperty("--bubble-out-border", `rgba(${r}, ${g}, ${b}, ${isDark ? 0.28 : 0.2})`);
}
