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
