import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Bell,
  BookOpenText,
  Cat,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  FolderOpen,
  Image as ImageIcon,
  Keyboard,
  Loader2,
  MessageSquare,
  Moon,
  MoreHorizontal,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Shield,
  Sliders,
  Sparkles,
  Timer,
  Trash2,
  Upload,
  Volume2,
  Wand2,
  Wifi,
  X,
} from "lucide-react";
import type {
  AgentConfig,
  CliHookInstallStatus,
  CliMonitorSession,
  CustomAppearanceConfig,
  CustomDesktopPetItem,
  DesktopPetConfig,
  DesktopPetSize,
  HubConfig,
  HubStatus,
  MacPermissionsStatus,
  MemoryAutomationConfig,
  StickerDnsDiagnosticResult,
  SubagentLimitsConfig,
  UiSkinId,
} from "@shared/types";
import { ACCENT_PRESETS, UI_SKINS, UI_SKIN_MAP } from "../themes";
import { NumericInput } from "./NumericInput";

export type SettingsSectionId =
  | "general"
  | "appearance"
  | "pet"
  | "notifications"
  | "shortcuts"
  | "reply"
  | "memory"
  | "image"
  | "system";

interface SettingsCenterProps {
  initialSection?: SettingsSectionId;
  sectionSeq?: number;
  isModalOpenOnTop?: boolean;
  agentConfig: AgentConfig;
  hubConfig: HubConfig;
  hubStatus: HubStatus;
  skin: UiSkinId;
  wallpaperDataUrl: string | null;
  onBack: () => void;
  onSelectSkin: (skin: UiSkinId) => void;
  onUpdateAgentConfig: (patch: Partial<AgentConfig>) => Promise<boolean | void>;
  onOpenAuthModal: () => void;
  onJumpToHarness: (subTab?: "providers" | "routing" | "imagegen") => void;
  onRefreshWallpaper: (file: string | null) => void;
  onNotify: (level: "info" | "success" | "warn" | "error", text: string) => void;
}

const BUILTIN_PETS = [
  {
    id: "wolf-lamb" as const,
    name: "披狼皮懒羊羊",
    enName: "Wolf-Hood Lamb",
    desc: "立体毛绒狼帽 · 抓帽/嗷呜/偷吃青草蛋糕 6 种互动特效",
    emoji: "🐑",
  },
  {
    id: "cyber-cat" as const,
    name: "赛博黑猫",
    enName: "Cyber Cat",
    desc: "异色霓虹瞳 · 灵动摇尾与贴心金铃",
    emoji: "🐱",
  },
  {
    id: "mochi-spirit" as const,
    name: "糯米团子",
    enName: "Mochi Spirit",
    desc: "头顶嫩芽 · 软萌治愈系桌宠",
    emoji: "🍡",
  },
  {
    id: "aurora-fox" as const,
    name: "极光小狐",
    enName: "Aurora Fox",
    desc: "粉紫渐变双耳 · 蓬松星云大尾巴",
    emoji: "🦊",
  },
];

const BUILTIN_PET_SVG: Record<
  "wolf-lamb" | "cyber-cat" | "mochi-spirit" | "aurora-fox",
  React.ReactNode
> = {
  "wolf-lamb": (
    <svg viewBox="0 0 120 120" fill="none" className="w-full h-full">
      <defs>
        <radialGradient id="wlPrevHood" cx="38%" cy="24%" r="72%">
          <stop offset="0%" stopColor="#9DA3AF" />
          <stop offset="56%" stopColor="#7A808D" />
          <stop offset="100%" stopColor="#5C626E" />
        </radialGradient>
        <radialGradient id="wlPrevBody" cx="42%" cy="28%" r="74%">
          <stop offset="0%" stopColor="#8E94A0" />
          <stop offset="65%" stopColor="#717784" />
          <stop offset="100%" stopColor="#575D69" />
        </radialGradient>
        <radialGradient id="wlPrevFace" cx="44%" cy="35%" r="68%">
          <stop offset="0%" stopColor="#FFF1E5" />
          <stop offset="68%" stopColor="#FFE0C8" />
          <stop offset="100%" stopColor="#F2C3A5" />
        </radialGradient>
        <radialGradient id="wlPrevNose" cx="36%" cy="28%" r="68%">
          <stop offset="0%" stopColor="#825250" />
          <stop offset="58%" stopColor="#4A2B2B" />
          <stop offset="100%" stopColor="#2A1617" />
        </radialGradient>
      </defs>
      <ellipse cx="61" cy="109" rx="28" ry="5" fill="rgba(0,0,0,0.22)" />
      {/* Tail */}
      <path d="M84 95C97 94 106 84 103 73C100 66 92 70 92 77C91 83 87 87 81 88Z" fill="url(#wlPrevBody)" stroke="#2E2628" strokeWidth="2.2" strokeLinejoin="round" />
      {/* Body */}
      <path d="M39 77C36 86 37 101 44 105C51 108 69 108 76 105C83 101 84 86 81 77Z" fill="url(#wlPrevBody)" stroke="#2E2628" strokeWidth="2.3" strokeLinejoin="round" />
      <ellipse cx="60" cy="94" rx="14" ry="10.5" fill="#9298A4" opacity="0.55" />
      {/* Little stubby feet */}
      <ellipse cx="48" cy="105.5" rx="6" ry="3.8" fill="#FFE0C8" stroke="#2E2628" strokeWidth="2" />
      <ellipse cx="72" cy="105.5" rx="6" ry="3.8" fill="#FFE0C8" stroke="#2E2628" strokeWidth="2" />
      {/* Right cream arm */}
      <path d="M78 82C84 85 87 92 84 96C81 99 77 96 76 91" fill="#FFE0C8" stroke="#2E2628" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
      {/* Wolf Ears */}
      <path d="M27 42L21 15L46 25Z" fill="url(#wlPrevHood)" stroke="#2E2628" strokeWidth="2.3" strokeLinejoin="round" />
      <path d="M28 37L25 21L40 27Z" fill="#D5D9E1" />
      <path d="M93 42L99 15L74 25Z" fill="url(#wlPrevHood)" stroke="#2E2628" strokeWidth="2.3" strokeLinejoin="round" />
      <path d="M92 37L95 21L80 27Z" fill="#D5D9E1" />
      {/* Main 3D Plush Wolf Hood */}
      <path d="M21 54C20 31 37 18 60 18C83 18 100 31 99 54C99 60 103 65 101 70C99 75 94 75 91 74C84 83 73 87 60 87C41 87 22 76 21 54Z" fill="url(#wlPrevHood)" stroke="#2E2628" strokeWidth="2.4" strokeLinejoin="round" />
      {/* Soft top sheen */}
      <ellipse cx="52" cy="27" rx="18" ry="6" fill="#FFFFFF" opacity="0.16" />
      {/* Wolf hood eyes & rosy cheeks */}
      <ellipse cx="42" cy="31.5" rx="2.7" ry="3.1" fill="#231D1F" />
      <circle cx="41.2" cy="30.5" r="0.9" fill="#FFFFFF" opacity="0.85" />
      <ellipse cx="78" cy="31.5" rx="2.7" ry="3.1" fill="#231D1F" />
      <circle cx="77.2" cy="30.5" r="0.9" fill="#FFFFFF" opacity="0.85" />
      <ellipse cx="32.5" cy="41.5" rx="6.2" ry="3.8" fill="#F495A4" opacity="0.9" />
      <ellipse cx="87.5" cy="41.5" rx="6.2" ry="3.8" fill="#F495A4" opacity="0.9" />
      {/* Inner fluffy white wool frame */}
      <circle cx="60" cy="61" r="25.5" fill="#FFFFFF" stroke="#2E2628" strokeWidth="2.2" />
      {/* Scalloped wool + cute lamb face */}
      <path d="M43 45.5C47.5 40.5 53.5 39 60 39C66.5 39 72.5 40.5 77 45.5C75.5 48.2 76.8 51.8 79.4 53.4C77.2 56.5 77.2 61.5 79.4 64.8C76.6 67 75.6 71.2 76.8 74.5C72.5 80 66.5 83.2 60 83.2C53.5 83.2 47.5 80 43.2 74.5C44.4 71.2 43.4 67 40.6 64.8C42.8 61.5 42.8 56.5 40.6 53.4C43.2 51.8 44.5 48.2 43 45.5Z" fill="url(#wlPrevFace)" stroke="#E3B99E" strokeWidth="1.2" />
      <path d="M42.6 46.5C39.2 48.5 39.2 53.2 41.2 55C38.4 57.5 38.4 62.5 41.2 65.2C39.2 68 40.2 72.8 43.2 74.6" stroke="#3D312E" strokeWidth="1.35" strokeLinecap="round" fill="none" />
      <path d="M77.4 46.5C80.8 48.5 80.8 53.2 78.8 55C81.6 57.5 81.6 62.5 78.8 65.2C80.8 68 79.8 72.8 76.8 74.6" stroke="#3D312E" strokeWidth="1.35" strokeLinecap="round" fill="none" />
      {/* Hood mouth rim overlapping forehead + wolf fangs */}
      <path d="M46 39L49 44L52 40Z" fill="#FFFFFF" stroke="#2E2628" strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M68 40L71 44L74 39Z" fill="#FFFFFF" stroke="#2E2628" strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M45 36C49 43 56 44 60 42.5C64 44 71 43 75 36" fill="url(#wlPrevHood)" stroke="#2E2628" strokeWidth="2.1" strokeLinecap="round" />
      {/* Glossy 3D wolf nose */}
      <ellipse cx="60" cy="37" rx="7.2" ry="4.5" fill="url(#wlPrevNose)" stroke="#2E2628" strokeWidth="1.9" />
      <ellipse cx="57.4" cy="35.4" rx="2.6" ry="1.2" fill="#FFFFFF" opacity="0.82" transform="rotate(-12 57.4 35.4)" />
      {/* Cute lamb eyebrows, big round eyes, nose, blush, mouth */}
      <path d="M47 49.5C49.5 47.2 53.2 47.2 55 49.2" stroke="#3B2E2B" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M65 49.2C66.8 47.2 70.5 47.2 73 49.5" stroke="#3B2E2B" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="51.5" cy="57.5" r="6.3" fill="#FFFFFF" stroke="#2E2628" strokeWidth="1.7" />
      <circle cx="53.2" cy="56.8" r="2.6" fill="#231D1F" />
      <circle cx="52.2" cy="55.6" r="1.05" fill="#FFFFFF" />
      <circle cx="68.5" cy="57.5" r="6.3" fill="#FFFFFF" stroke="#2E2628" strokeWidth="1.7" />
      <circle cx="66.8" cy="56.8" r="2.6" fill="#231D1F" />
      <circle cx="65.8" cy="55.6" r="1.05" fill="#FFFFFF" />
      <ellipse cx="44.5" cy="65.5" rx="3.4" ry="1.7" fill="#F49BA7" opacity="0.8" />
      <ellipse cx="75.5" cy="65.5" rx="3.4" ry="1.7" fill="#F49BA7" opacity="0.8" />
      <ellipse cx="60" cy="65.2" rx="3.9" ry="2.5" fill="#231D1F" />
      <ellipse cx="58.7" cy="64.3" rx="1.2" ry="0.65" fill="#FFFFFF" opacity="0.85" />
      <path d="M57.2 73.2L60 70.2L62.8 73.2" stroke="#2E2628" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      {/* Signature lifted left arm tugging the wolf hood cheek! */}
      <path d="M38 82C26 78 18 68 19 56C19.6 51.5 23.5 50.5 25.6 53.5C26.7 55.2 26.5 58 25.8 60.5C25.5 66 29.5 72 39 74.5" fill="#FFE0C8" stroke="#2E2628" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  "cyber-cat": (
    <svg viewBox="0 0 110 110" fill="none" className="w-full h-full">
      <path d="M77 83C91 81 98 70 94 59C91 52 84 55 86 62C88 68 83 74 75 76" stroke="#272736" strokeWidth="8" strokeLinecap="round" />
      <path d="M94 59C92 54 86 55 87 60" stroke="#818CF8" strokeWidth="4.5" strokeLinecap="round" />
      <ellipse cx="53" cy="96" rx="28" ry="5.5" fill="rgba(0,0,0,0.22)" />
      <rect x="30" y="58" width="46" height="35" rx="19" fill="#1E1E2A" stroke="#34344A" strokeWidth="2" />
      <ellipse cx="53" cy="76" rx="13" ry="11" fill="#2A2A3C" />
      <path d="M36 64C44 68 62 68 70 64" stroke="#6366F1" strokeWidth="3.5" strokeLinecap="round" />
      <circle cx="53" cy="68" r="4" fill="#FBBF24" />
      <path d="M25 42L19 16L42 27Z" fill="#1E1E2A" stroke="#34344A" strokeWidth="2" strokeLinejoin="round" />
      <path d="M26 37L23 21L37 28Z" fill="#818CF8" opacity="0.85" />
      <path d="M81 42L87 16L64 27Z" fill="#1E1E2A" stroke="#34344A" strokeWidth="2" strokeLinejoin="round" />
      <path d="M80 37L83 21L69 28Z" fill="#38BDF8" opacity="0.85" />
      <rect x="21" y="25" width="64" height="46" rx="23" fill="#222230" stroke="#3A3A52" strokeWidth="2" />
      <ellipse cx="32" cy="56" rx="5" ry="2.8" fill="#F472B6" opacity="0.48" />
      <ellipse cx="74" cy="56" rx="5" ry="2.8" fill="#F472B6" opacity="0.48" />
      <ellipse cx="39" cy="48" rx="5.5" ry="6.2" fill="#38BDF8" />
      <ellipse cx="39" cy="48" rx="2.6" ry="3.8" fill="#0F172A" />
      <circle cx="37" cy="45.5" r="1.7" fill="#FFFFFF" />
      <ellipse cx="67" cy="48" rx="5.5" ry="6.2" fill="#818CF8" />
      <ellipse cx="67" cy="48" rx="2.6" ry="3.8" fill="#0F172A" />
      <circle cx="65" cy="45.5" r="1.7" fill="#FFFFFF" />
      <path d="M49 55C50.5 57.5 53 57.5 53 55C53 57.5 55.5 57.5 57 55" stroke="#E2E8F0" strokeWidth="2" strokeLinecap="round" />
      <ellipse cx="41" cy="91" rx="7" ry="4.5" fill="#2A2A3C" stroke="#3A3A52" strokeWidth="1.5" />
      <ellipse cx="65" cy="91" rx="7" ry="4.5" fill="#2A2A3C" stroke="#3A3A52" strokeWidth="1.5" />
    </svg>
  ),
  "mochi-spirit": (
    <svg viewBox="0 0 110 110" fill="none" className="w-full h-full">
      <ellipse cx="55" cy="95" rx="29" ry="5.5" fill="rgba(0,0,0,0.18)" />
      <path d="M55 27C55 18 59 12 66 11C66 18 61 23 55 25" fill="#34D399" />
      <path d="M55 27C54 20 49 15 43 15C44 21 49 25 55 26" fill="#6EE7B7" />
      <path d="M55 29V22" stroke="#059669" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M22 65C22 40 35 26 55 26C75 26 88 40 88 65C88 83 76 92 55 92C34 92 22 83 22 65Z" fill="#FFFDF9" stroke="#E5DEC9" strokeWidth="2.2" />
      <ellipse cx="34" cy="61" rx="6.5" ry="3.8" fill="#FDA4AF" opacity="0.72" />
      <ellipse cx="76" cy="61" rx="6.5" ry="3.8" fill="#FDA4AF" opacity="0.72" />
      <circle cx="42" cy="53" r="4.8" fill="#27272A" />
      <circle cx="40.4" cy="51.2" r="1.7" fill="#FFFFFF" />
      <circle cx="68" cy="53" r="4.8" fill="#27272A" />
      <circle cx="66.4" cy="51.2" r="1.7" fill="#FFFFFF" />
      <path d="M51 59C53 62 57 62 59 59" stroke="#52525B" strokeWidth="2.2" strokeLinecap="round" />
      <ellipse cx="23" cy="67" rx="5.5" ry="4" fill="#FFFDF9" stroke="#E5DEC9" strokeWidth="2" />
      <ellipse cx="87" cy="67" rx="5.5" ry="4" fill="#FFFDF9" stroke="#E5DEC9" strokeWidth="2" />
    </svg>
  ),
  "aurora-fox": (
    <svg viewBox="0 0 110 110" fill="none" className="w-full h-full">
      <path d="M73 84C92 84 102 68 95 53C90 44 79 51 77 63C75 72 72 78 69 81Z" fill="#FB7185" />
      <path d="M95 53C91 46 83 49 80 57C85 59 91 58 95 53Z" fill="#FFF1F2" />
      <ellipse cx="52" cy="96" rx="27" ry="5.5" fill="rgba(0,0,0,0.2)" />
      <rect x="32" y="59" width="40" height="33" rx="17" fill="#F43F5E" />
      <path d="M43 62C43 62 52 79 61 62Z" fill="#FFF1F2" />
      <path d="M23 41L15 12L42 25Z" fill="#F43F5E" stroke="#E11D48" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M25 36L20 18L37 26Z" fill="#FDE047" opacity="0.85" />
      <path d="M81 41L89 12L62 25Z" fill="#A855F7" stroke="#9333EA" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M79 36L84 18L67 26Z" fill="#C084FC" opacity="0.9" />
      <path d="M19 49C19 32 33 24 52 24C71 24 85 32 85 49C85 63 72 70 52 70C32 70 19 63 19 49Z" fill="url(#foxGradPreview)" />
      <path d="M21 53C30 53 40 62 52 69C64 62 74 53 83 53C81 64 68 70 52 70C36 70 23 64 21 53Z" fill="#FFF1F2" />
      <ellipse cx="38" cy="48" rx="4.8" ry="5.5" fill="#1E1B4B" />
      <circle cx="36.5" cy="46" r="1.6" fill="#FFFFFF" />
      <ellipse cx="66" cy="48" rx="4.8" ry="5.5" fill="#1E1B4B" />
      <circle cx="64.5" cy="46" r="1.6" fill="#FFFFFF" />
      <circle cx="52" cy="56" r="2.6" fill="#1E1B4B" />
      <defs>
        <linearGradient id="foxGradPreview" x1="19" y1="24" x2="85" y2="70" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FB7185" />
          <stop offset="1" stopColor="#A855F7" />
        </linearGradient>
      </defs>
    </svg>
  ),
};

const NAV_GROUPS: Array<{
  title: string;
  items: Array<{
    id: SettingsSectionId;
    label: string;
    keywords: string;
    icon: React.ReactNode;
  }>;
}> = [
  {
    title: "应用",
    items: [
      { id: "general", label: "常规", keywords: "常规 演练 开机自启 微信 连接 版本", icon: <Settings className="w-4 h-4" /> },
      { id: "appearance", label: "外观与皮肤", keywords: "皮肤 主题 壁纸 背景 强调色 模糊 遮罩 json 导入 导出", icon: <Palette className="w-4 h-4" /> },
      { id: "pet", label: "桌面灵宠", keywords: "桌宠 宠物 灵宠 自定义 上传 ai 生成 番茄钟 倒计时 伙伴", icon: <Cat className="w-4 h-4" /> },
      { id: "notifications", label: "通知与声音", keywords: "通知 弹窗 声音 铃声 角标 提示音", icon: <Bell className="w-4 h-4" /> },
      { id: "shortcuts", label: "键盘快捷键", keywords: "快捷键 键盘 cmd", icon: <Keyboard className="w-4 h-4" /> },
    ],
  },
  {
    title: "智能体与能力",
    items: [
      { id: "reply", label: "回复与拟人", keywords: "回复 气泡 防抖 图灵测试 humanizer 打字 睡眠 作息 subagent 并发 配额", icon: <MessageSquare className="w-4 h-4" /> },
      { id: "memory", label: "记忆轮换策略", keywords: "记忆 1m token 水位 轮换 摘要 提炼", icon: <BookOpenText className="w-4 h-4" /> },
      { id: "image", label: "生图与视觉", keywords: "生图 p图 gpt image 朋友圈 图片 视觉", icon: <ImageIcon className="w-4 h-4" /> },
    ],
  },
  {
    title: "数据与系统",
    items: [
      { id: "system", label: "权限与诊断", keywords: "权限 录屏 辅助功能 诊断 日志 数据目录 clash fake-ip dns 表情", icon: <Shield className="w-4 h-4" /> },
    ],
  },
];

const ToggleRow: React.FC<{
  title: string;
  desc?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}> = ({ title, desc, checked, disabled, onChange }) => (
  <div className="py-3.5 flex items-center justify-between gap-4 border-b border-hairline last:border-b-0">
    <div className="min-w-0">
      <div className="text-[13.5px] font-medium text-primary">{title}</div>
      {desc && <div className="text-[12px] text-muted mt-0.5 leading-relaxed">{desc}</div>}
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`w-10 h-5.5 rounded-full p-0.5 transition-colors shrink-0 flex items-center disabled:opacity-50 ${
        checked ? "bg-[var(--accent)]" : "bg-surface-3"
      }`}
    >
      <span
        className={`w-4 h-4 rounded-full bg-white shadow-sm transform transition-transform ${
          checked ? "translate-x-[18px]" : "translate-x-0"
        }`}
      />
    </button>
  </div>
);

interface PetCreatorDraft {
  id?: string;
  mode: "upload" | "ai";
  name: string;
  description: string;
  idleImageFile: string;
  idleDataUrl: string;
  happyImageFile: string;
  happyDataUrl: string;
  sleepImageFile: string;
  sleepDataUrl: string;
  patLinesText: string;
  aiPrompt: string;
}

export const SettingsCenter: React.FC<SettingsCenterProps> = ({
  initialSection = "general",
  sectionSeq = 0,
  isModalOpenOnTop = false,
  agentConfig,
  hubConfig,
  hubStatus,
  skin,
  wallpaperDataUrl,
  onBack,
  onSelectSkin,
  onUpdateAgentConfig,
  onOpenAuthModal,
  onJumpToHarness,
  onRefreshWallpaper,
  onNotify,
}) => {
  const [section, setSection] = useState<SettingsSectionId>(initialSection);
  const [searchQuery, setSearchQuery] = useState("");

  // Sync if caller jumps directly to a specific settings section (even re-targeting the same section)
  useEffect(() => {
    setSection(initialSection);
  }, [initialSection, sectionSeq]);

  // Asset dataUrl cache for custom pets
  const [assetUrls, setAssetUrls] = useState<Record<string, string>>({});
  const loadAssetUrl = useCallback(async (filename: string | null | undefined) => {
    if (!filename || !window.studio?.getCustomAssetDataUrl) return;
    const res = await window.studio.getCustomAssetDataUrl(filename).catch(() => null);
    if (res?.ok && res.dataUrl) {
      setAssetUrls((prev) => (prev[filename] === res.dataUrl ? prev : { ...prev, [filename]: res.dataUrl! }));
    }
  }, []);

  const customPets = agentConfig.desktopPet?.customPets || [];
  useEffect(() => {
    for (const cp of customPets) {
      if (cp.idleImageFile && !assetUrls[cp.idleImageFile]) {
        void loadAssetUrl(cp.idleImageFile);
      }
      if (cp.happyImageFile && !assetUrls[cp.happyImageFile]) {
        void loadAssetUrl(cp.happyImageFile);
      }
      if (cp.sleepImageFile && !assetUrls[cp.sleepImageFile]) {
        void loadAssetUrl(cp.sleepImageFile);
      }
    }
  }, [customPets, assetUrls, loadAssetUrl]);

  // Custom pet creator / editor modal
  const [petModalOpen, setPetModalOpen] = useState(false);
  const [cliMonitorStatus, setCliMonitorStatus] = useState<{
    hooks: CliHookInstallStatus;
    sessions: CliMonitorSession[];
  } | null>(null);
  const [cliHookBusy, setCliHookBusy] = useState(false);

  const refreshCliMonitorStatus = useCallback(async () => {
    if (!window.studio?.getCliMonitorStatus) return;
    try {
      const res = await window.studio.getCliMonitorStatus();
      if (res) setCliMonitorStatus(res);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (section === "pet") {
      void refreshCliMonitorStatus();
    }
  }, [section, refreshCliMonitorStatus]);
  const [petDraft, setPetDraft] = useState<PetCreatorDraft | null>(null);
  const [generatingPet, setGeneratingPet] = useState(false);
  const [savingPet, setSavingPet] = useState(false);
  const [petContextMenu, setPetContextMenu] = useState<{
    petId: string;
    name: string;
    kind: "builtin" | "custom";
    customPet?: CustomDesktopPetItem;
    top: number;
    left: number;
    confirmDelete?: boolean;
  } | null>(null);

  const openPetContextMenu = useCallback(
    (
      target: {
        petId: string;
        name: string;
        kind: "builtin" | "custom";
        customPet?: CustomDesktopPetItem;
      },
      anchor: { clientX: number; clientY: number },
    ) => {
      const menuW = 192;
      const menuH = target.kind === "custom" ? 216 : 132;
      const left = Math.max(8, Math.min(anchor.clientX, window.innerWidth - menuW - 8));
      const top = Math.max(8, Math.min(anchor.clientY, window.innerHeight - menuH - 8));
      setPetContextMenu({ ...target, top, left, confirmDelete: false });
    },
    [],
  );

  useEffect(() => {
    if (!petContextMenu) return;
    const close = () => setPetContextMenu(null);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [petContextMenu]);

  // Escape to close pet context menu, pet creator modal, or return to app (yield during IME composition or when a global modal is on top)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing || e.keyCode === 229 || isModalOpenOnTop) return;
      if (petContextMenu) {
        setPetContextMenu(null);
        return;
      }
      if (petModalOpen) {
        if (!generatingPet && !savingPet) {
          setPetModalOpen(false);
        }
        return;
      }
      onBack();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isModalOpenOnTop, petContextMenu, petModalOpen, generatingPet, savingPet, onBack]);

  // Permissions & DNS diagnostics
  const [perms, setPerms] = useState<MacPermissionsStatus | null>(null);
  const [checkingPerms, setCheckingPerms] = useState(false);
  const [dnsDiag, setDnsDiag] = useState<StickerDnsDiagnosticResult | null>(null);
  const [checkingDns, setCheckingDns] = useState(false);
  const [pickingWallpaper, setPickingWallpaper] = useState(false);
  const [openAtLoginBusy, setOpenAtLoginBusy] = useState(false);
  const [exportingDiag, setExportingDiag] = useState(false);
  const themeImportRef = useRef<HTMLInputElement | null>(null);

  const runPermissionCheck = useCallback(async () => {
    if (!window.studio?.checkMacPermissions) return;
    setCheckingPerms(true);
    try {
      const res = await window.studio.checkMacPermissions();
      setPerms(res);
    } catch (err) {
      onNotify("error", `检查系统权限失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setCheckingPerms(false);
    }
  }, [onNotify]);

  const runDnsCheck = useCallback(async () => {
    if (!window.studio?.checkStickerDns) return;
    setCheckingDns(true);
    try {
      const res = await window.studio.checkStickerDns();
      setDnsDiag(res);
    } catch (err) {
      onNotify("error", `检测表情 CDN 解析失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setCheckingDns(false);
    }
  }, [onNotify]);

  useEffect(() => {
    if (section === "system") {
      void runPermissionCheck();
      void runDnsCheck();
    }
  }, [section, runPermissionCheck, runDnsCheck]);

  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return NAV_GROUPS;
    return NAV_GROUPS.map((g) => ({
      ...g,
      items: g.items.filter(
        (it) =>
          it.label.toLowerCase().includes(q) || it.keywords.toLowerCase().includes(q),
      ),
    })).filter((g) => g.items.length > 0);
  }, [searchQuery]);

  // Auto-select first matching section when search hides current section
  useEffect(() => {
    if (!searchQuery.trim()) return;
    const flat = filteredGroups.flatMap((g) => g.items);
    if (flat.length > 0 && !flat.some((it) => it.id === section)) {
      setSection(flat[0].id);
    }
  }, [filteredGroups, searchQuery, section]);

  const curApp: CustomAppearanceConfig = {
    wallpaperFile: null,
    wallpaperScope: "chat",
    wallpaperBlur: 4,
    wallpaperOverlayOpacity: 0.62,
    accentColor: null,
    ...(agentConfig.customAppearance || {}),
  };

  const curPet: DesktopPetConfig = {
    enabled: true,
    character: "cyber-cat",
    size: "md",
    opacity: 1,
    locked: false,
    notifyIncoming: true,
    notifyReminders: true,
    showTaskStatus: true,
    customPets: [],
    ...(agentConfig.desktopPet || {}),
  };

  // Debounced live drafts for continuous sliders, color picker, and imageGen text inputs (avoids 30Hz IPC disk writes)
  const [accentDraft, setAccentDraft] = useState<string>(
    curApp.accentColor || UI_SKIN_MAP[skin].swatches[2],
  );
  const [blurDraft, setBlurDraft] = useState<number>(curApp.wallpaperBlur ?? 4);
  const [overlayDraft, setOverlayDraft] = useState<number>(curApp.wallpaperOverlayOpacity ?? 0.62);
  const [petOpacityDraft, setPetOpacityDraft] = useState<number>(curPet.opacity ?? 1);
  const [imgModelDraft, setImgModelDraft] = useState<string>(agentConfig.imageGen?.model || "");
  const [imgBaseUrlDraft, setImgBaseUrlDraft] = useState<string>(agentConfig.imageGen?.baseUrl || "");
  const [imgApiKeyDraft, setImgApiKeyDraft] = useState<string>(agentConfig.imageGen?.apiKey || "");
  const curAppRef = useRef<CustomAppearanceConfig>(curApp);
  curAppRef.current = curApp;
  const curPetRef = useRef<DesktopPetConfig>(curPet);
  curPetRef.current = curPet;
  const pendingCommitsRef = useRef<Map<string, { timer: number; fn: () => void }>>(new Map());

  useEffect(() => {
    setAccentDraft(curApp.accentColor || UI_SKIN_MAP[skin].swatches[2]);
  }, [curApp.accentColor, skin]);
  useEffect(() => {
    setBlurDraft(curApp.wallpaperBlur ?? 4);
  }, [curApp.wallpaperBlur]);
  useEffect(() => {
    setOverlayDraft(curApp.wallpaperOverlayOpacity ?? 0.62);
  }, [curApp.wallpaperOverlayOpacity]);
  useEffect(() => {
    setPetOpacityDraft(curPet.opacity ?? 1);
  }, [curPet.opacity]);
  useEffect(() => {
    setImgModelDraft(agentConfig.imageGen?.model || "");
    setImgBaseUrlDraft(agentConfig.imageGen?.baseUrl || "");
    setImgApiKeyDraft(agentConfig.imageGen?.apiKey || "");
  }, [agentConfig.imageGen?.model, agentConfig.imageGen?.baseUrl, agentConfig.imageGen?.apiKey]);

  useEffect(() => {
    const map = pendingCommitsRef.current;
    return () => {
      for (const entry of map.values()) {
        window.clearTimeout(entry.timer);
        entry.fn();
      }
      map.clear();
    };
  }, []);

  const scheduleCommit = (key: string, fn: () => void, delayMs = 180) => {
    const existing = pendingCommitsRef.current.get(key);
    if (existing) {
      window.clearTimeout(existing.timer);
    }
    const timer = window.setTimeout(() => {
      pendingCommitsRef.current.delete(key);
      fn();
    }, delayMs);
    pendingCommitsRef.current.set(key, { timer, fn });
  };

  const patchAppearance = async (patch: Partial<CustomAppearanceConfig>) => {
    const next = { ...curAppRef.current, ...patch };
    curAppRef.current = next;
    await onUpdateAgentConfig({
      customAppearance: next,
    });
  };

  const patchPet = async (patch: Partial<DesktopPetConfig>) => {
    const next = { ...curPetRef.current, ...patch };
    curPetRef.current = next;
    await onUpdateAgentConfig({
      desktopPet: next,
    });
  };

  const patchHuman = async (patch: Partial<NonNullable<AgentConfig["humanRealism"]>>) => {
    await onUpdateAgentConfig({
      humanRealism: {
        typingDelayEnabled: true,
        charsPerSecond: 4.5,
        sleepWindowEnabled: true,
        sleepHoursBeijing: [1.5, 8.5],
        sleepMode: "groggy",
        dynamicStateEnabled: true,
        antiTuringTestGuard: true,
        humanizerZhEnabled: true,
        ...(agentConfig.humanRealism || {}),
        ...patch,
      },
    });
  };

  const patchLimits = async (patch: Partial<SubagentLimitsConfig>) => {
    await onUpdateAgentConfig({
      subagentLimits: {
        ownerMaxPerThread: 6,
        friendMaxPerThread: 2,
        friendMaxTotal: 3,
        globalMaxTotal: 12,
        friendTimeoutMinutes: 10,
        friendDailyLimit: 10,
        ...(agentConfig.subagentLimits || {}),
        ...patch,
      },
    });
  };

  const patchMemAuto = async (patch: Partial<MemoryAutomationConfig>) => {
    await onUpdateAgentConfig({
      memoryAutomation: {
        enabled: true,
        autoExtract: true,
        contextTokenBudget: 160000,
        maxSessionTurns: 500,
        rotateIdleHours: 336,
        maxEpisodes: 5,
        maxFacts: 25,
        ...(agentConfig.memoryAutomation || {}),
        ...patch,
      },
    });
  };

  const handlePickWallpaper = async (filePath?: string) => {
    if (!window.studio?.pickWallpaperImage) {
      onNotify("warn", "浏览器预览模式无法选择本地壁纸");
      return;
    }
    setPickingWallpaper(true);
    try {
      const res = await window.studio.pickWallpaperImage(filePath);
      if (res.canceled) return;
      if (!res.ok || !res.file) {
        onNotify("error", res.error || "设置壁纸失败");
        return;
      }
      onRefreshWallpaper(res.file);
      onNotify("success", "已应用自定义背景壁纸");
    } catch (err) {
      onNotify("error", `设置壁纸失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setPickingWallpaper(false);
    }
  };

  const handleClearWallpaper = async () => {
    if (!window.studio?.clearWallpaperImage) return;
    try {
      await window.studio.clearWallpaperImage();
      onRefreshWallpaper(null);
      onNotify("info", "已清除自定义壁纸");
    } catch (err) {
      onNotify("error", `清除壁纸失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleExportThemeJson = () => {
    const payload = {
      schema: "wechat-agent-studio-theme-v1",
      baseSkin: skin,
      accentColor: curApp.accentColor || null,
      wallpaperScope: curApp.wallpaperScope || "chat",
      wallpaperBlur: curApp.wallpaperBlur ?? 4,
      wallpaperOverlayOpacity: curApp.wallpaperOverlayOpacity ?? 0.62,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `wechat-agent-skin-${skin}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify("success", "已导出皮肤配色 JSON 文件");
  };

  const handleImportThemeFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const nextSkin =
        typeof parsed.baseSkin === "string" && parsed.baseSkin in UI_SKIN_MAP
          ? (parsed.baseSkin as UiSkinId)
          : skin;
      const nextAppearance: CustomAppearanceConfig = {
        ...curAppRef.current,
        accentColor:
          typeof parsed.accentColor === "string" && /^#[0-9a-fA-F]{6}$/.test(parsed.accentColor)
            ? parsed.accentColor
            : null,
        wallpaperScope: parsed.wallpaperScope === "window" ? "window" : "chat",
        wallpaperBlur:
          typeof parsed.wallpaperBlur === "number" ? parsed.wallpaperBlur : curAppRef.current.wallpaperBlur,
        wallpaperOverlayOpacity:
          typeof parsed.wallpaperOverlayOpacity === "number"
            ? parsed.wallpaperOverlayOpacity
            : curAppRef.current.wallpaperOverlayOpacity,
      };
      curAppRef.current = nextAppearance;
      await onUpdateAgentConfig({
        uiSkin: nextSkin,
        customAppearance: nextAppearance,
      });
      onNotify("success", `已导入并应用皮肤方案（基色：${UI_SKIN_MAP[nextSkin].name}）`);
    } catch {
      onNotify("error", "皮肤 JSON 格式无效，请检查文件内容");
    }
  };

  const openCreatePetModal = (mode: "upload" | "ai" = "upload") => {
    setPetDraft({
      mode,
      name: "",
      description: "",
      idleImageFile: "",
      idleDataUrl: "",
      happyImageFile: "",
      happyDataUrl: "",
      sleepImageFile: "",
      sleepDataUrl: "",
      patLinesText: "",
      aiPrompt: "",
    });
    setPetModalOpen(true);
  };

  const openEditPetModal = (pet: CustomDesktopPetItem) => {
    setPetDraft({
      id: pet.id,
      mode: "upload",
      name: pet.name,
      description: pet.description || "",
      idleImageFile: pet.idleImageFile,
      idleDataUrl: assetUrls[pet.idleImageFile] || "",
      happyImageFile: pet.happyImageFile || "",
      happyDataUrl: (pet.happyImageFile && assetUrls[pet.happyImageFile]) || "",
      sleepImageFile: pet.sleepImageFile || "",
      sleepDataUrl: (pet.sleepImageFile && assetUrls[pet.sleepImageFile]) || "",
      patLinesText: (pet.patLines || []).join("\n"),
      aiPrompt: "",
    });
    setPetModalOpen(true);
  };

  const handlePickPetSlot = async (slot: "idle" | "happy" | "sleep", filePath?: string) => {
    if (!window.studio?.pickCustomPetImage) {
      onNotify("warn", "浏览器预览模式无法上传图片");
      return;
    }
    try {
      const res = await window.studio.pickCustomPetImage(filePath);
      if (res.canceled) return;
      if (!res.ok || !res.file || !res.dataUrl) {
        onNotify("error", res.error || "导入灵宠图片失败");
        return;
      }
      setAssetUrls((prev) => ({ ...prev, [res.file!]: res.dataUrl! }));
      setPetDraft((prev) => {
        if (!prev) return prev;
        if (slot === "idle") {
          return { ...prev, idleImageFile: res.file!, idleDataUrl: res.dataUrl! };
        }
        if (slot === "happy") {
          return { ...prev, happyImageFile: res.file!, happyDataUrl: res.dataUrl! };
        }
        return { ...prev, sleepImageFile: res.file!, sleepDataUrl: res.dataUrl! };
      });
    } catch (err) {
      onNotify("error", `导入灵宠图片失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleAiGeneratePet = async () => {
    if (!petDraft?.aiPrompt.trim() || generatingPet) return;
    if (!window.studio?.generateCustomPetImage) {
      onNotify("warn", "预览模式无法调用 AI 生成");
      return;
    }
    setGeneratingPet(true);
    try {
      const res = await window.studio.generateCustomPetImage(petDraft.aiPrompt.trim());
      if (!res.ok || !res.file || !res.dataUrl) {
        onNotify("error", res.error || "生成灵宠失败");
        return;
      }
      setAssetUrls((prev) => ({ ...prev, [res.file!]: res.dataUrl! }));
      setPetDraft((prev) =>
        prev
          ? {
              ...prev,
              idleImageFile: res.file!,
              idleDataUrl: res.dataUrl!,
              name: prev.name.trim() || prev.aiPrompt.trim().slice(0, 12),
              description: prev.description.trim() || "AI 定制桌宠形象",
            }
          : prev,
      );
      onNotify("success", "已生成并自动去背！满意的话点击下方保存即可召唤");
    } catch (err) {
      onNotify("error", `AI 生成灵宠失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setGeneratingPet(false);
    }
  };

  const handleSaveCustomPet = async () => {
    if (!petDraft || savingPet) return;
    if (!petDraft.name.trim()) {
      onNotify("warn", "请先给灵宠起个名字");
      return;
    }
    if (!petDraft.idleImageFile) {
      onNotify("warn", "请先上传或生成灵宠主形象图片");
      return;
    }
    if (!window.studio?.saveCustomDesktopPet) return;
    setSavingPet(true);
    try {
      const patLines = petDraft.patLinesText
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await window.studio.saveCustomDesktopPet({
        ...(petDraft.id ? { id: petDraft.id } : {}),
        name: petDraft.name.trim(),
        description: petDraft.description.trim() || undefined,
        idleImageFile: petDraft.idleImageFile,
        happyImageFile: petDraft.happyImageFile || null,
        sleepImageFile: petDraft.sleepImageFile || null,
        patLines: patLines.length > 0 ? patLines : undefined,
        selectAfterSave: true,
      });
      if (!res.ok) {
        onNotify("error", res.error || "保存自定义灵宠失败");
        return;
      }
      setPetModalOpen(false);
      setPetDraft(null);
      onNotify("success", `已保存并切换桌面灵宠为「${res.pet?.name || petDraft.name}」`);
    } catch (err) {
      onNotify("error", `保存自定义灵宠失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSavingPet(false);
    }
  };

  const handleDeleteCustomPet = async (petId: string) => {
    if (!window.studio?.deleteCustomDesktopPet) return;
    setPetContextMenu(null);
    try {
      const res = await window.studio.deleteCustomDesktopPet(petId);
      if (!res.ok) {
        onNotify("error", res.error || "删除灵宠失败");
      } else {
        onNotify("info", "已删除自定义灵宠");
      }
    } catch (err) {
      onNotify("error", `删除灵宠失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const activeCustomPet = customPets.find((p) => p.id === curPet.character) || null;
  const activeBuiltinPet =
    BUILTIN_PETS.find((p) => p.id === curPet.character) || BUILTIN_PETS[0];

  const renderActivePetPreview = (sizeClass = "w-24 h-24") => {
    if (activeCustomPet && assetUrls[activeCustomPet.idleImageFile]) {
      return (
        <img
          src={assetUrls[activeCustomPet.idleImageFile]}
          alt={activeCustomPet.name}
          className={`${sizeClass} object-contain rounded-2xl drop-shadow-lg animate-bounce`}
          style={{ animationDuration: "3.2s" }}
        />
      );
    }
    const key: "wolf-lamb" | "cyber-cat" | "mochi-spirit" | "aurora-fox" =
      curPet.character === "wolf-lamb"
        ? "wolf-lamb"
        : curPet.character === "mochi-spirit"
          ? "mochi-spirit"
          : curPet.character === "aurora-fox"
            ? "aurora-fox"
            : "cyber-cat";
    return (
      <div className={`${sizeClass} drop-shadow-lg`}>{BUILTIN_PET_SVG[key]}</div>
    );
  };

  return (
    <div className="flex-1 flex min-h-0 h-full bg-canvas text-primary overflow-hidden">
      {/* Codex-Style Left Settings Sidebar */}
      <aside className="w-[236px] shrink-0 h-full bg-sidebar border-r border-hairline flex flex-col select-none">
        <div className="page-header pl-[78px] pr-3 border-b border-hairline flex items-center titlebar-drag">
          <button
            type="button"
            onClick={onBack}
            className="no-drag inline-flex items-center gap-1.5 text-[13px] font-medium text-secondary hover:text-primary transition-colors"
            title="返回主工作台 (Esc / ⌘,)"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>返回应用</span>
          </button>
        </div>

        {/* Instant Settings Search */}
        <div className="px-3 pt-3 pb-2 shrink-0">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-faint absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索设置…"
              className="studio-input w-full h-8 pl-8 pr-7 text-[12.5px]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted hover:text-primary"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Grouped Navigation */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-2 space-y-4">
          {filteredGroups.map((group) => (
            <div key={group.title} className="space-y-0.5">
              <div className="px-2.5 pb-1 text-[11px] font-semibold text-faint tracking-wide">
                {group.title}
              </div>
              {group.items.map((item) => {
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSection(item.id)}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[10px] text-[13px] transition-colors ${
                      active
                        ? "bg-[var(--bg-active)] text-primary font-medium"
                        : "text-secondary hover:text-primary hover:bg-[var(--bg-hover)]"
                    }`}
                  >
                    <span className={active ? "text-accent" : "text-muted"}>{item.icon}</span>
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          ))}

          <div className="pt-2 border-t border-hairline">
            <button
              type="button"
              onClick={() => onJumpToHarness()}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[10px] text-[13px] text-secondary hover:text-primary hover:bg-[var(--bg-hover)] transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <Cpu className="w-4 h-4 text-muted" />
                <span>模型与 Harness</span>
              </span>
              <ExternalLink className="w-3.5 h-3.5 text-faint" />
            </button>
          </div>
        </nav>
      </aside>

      {/* Right Settings Content Stage */}
      <main className="flex-1 min-w-0 h-full overflow-y-auto">
        <div className="page-header px-8 border-b border-hairline flex items-center justify-between titlebar-drag sticky top-0 z-20 bg-canvas/90 backdrop-blur-md">
          <span className="text-[13.5px] font-medium text-muted no-drag">
            设置 /{" "}
            <span className="text-primary font-semibold">
              {NAV_GROUPS.flatMap((g) => g.items).find((i) => i.id === section)?.label}
            </span>
          </span>
          <span className="text-[11.5px] text-faint no-drag">修改即时保存生效 · 按 Esc 返回</span>
        </div>

        <div className="max-w-[780px] mx-auto px-8 py-7 space-y-6 pb-16">
          {/* 1. GENERAL */}
          {section === "general" && (
            <>
              <div>
                <h1 className="text-[20px] font-semibold text-primary">常规</h1>
                <p className="text-[13px] text-muted mt-1">
                  应用运行方式、启动项与微信协议网关状态
                </p>
              </div>

              <div className="studio-card px-5 py-1">
                <ToggleRow
                  title="登录 macOS 时自动启动"
                  desc="开机自动拉起后台微信守护进程与定时提醒调度器"
                  checked={Boolean(agentConfig.openAtLogin)}
                  disabled={openAtLoginBusy}
                  onChange={async (next) => {
                    if (!window.studio?.setOpenAtLogin) {
                      await onUpdateAgentConfig({ openAtLogin: next });
                      return;
                    }
                    setOpenAtLoginBusy(true);
                    try {
                      await window.studio.setOpenAtLogin(next);
                      onNotify("success", next ? "已开启开机自启" : "已关闭开机自启");
                    } catch (err) {
                      onNotify("error", `修改开机自启失败：${err instanceof Error ? err.message : String(err)}`);
                    } finally {
                      setOpenAtLoginBusy(false);
                    }
                  }}
                />
                <ToggleRow
                  title="演练模式（Dry Run）"
                  desc="仅在日志中生成回复草稿，不会向真实微信联系人发送任何消息"
                  checked={Boolean(agentConfig.dryRun)}
                  onChange={(next) => void onUpdateAgentConfig({ dryRun: next })}
                />
                <ToggleRow
                  title="回复后自动标为已读"
                  desc="AI 自动回复后同步将微信对应会话的未读红点清零"
                  checked={Boolean(agentConfig.markChatRead)}
                  onChange={(next) => void onUpdateAgentConfig({ markChatRead: next })}
                />
                <ToggleRow
                  title="Owner 全权模式"
                  desc="允许主人通过微信直接调用本机完整命令行、文件操作与屏幕截屏自检"
                  checked={agentConfig.ownerFullAccess !== false}
                  onChange={(next) => void onUpdateAgentConfig({ ownerFullAccess: next })}
                />
              </div>

              <div className="studio-card p-5 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-[14px] font-semibold text-primary">微信连接引擎（wx Hub）</div>
                  <div className="text-[12.5px] text-muted mt-0.5">
                    当前模式：{hubConfig.mode === "embedded" ? "内置独立引擎" : "外部 Hub"} ·{" "}
                    {hubStatus.healthy ? `运行正常 (${hubStatus.url})` : "未连接"}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onOpenAuthModal}
                  className="studio-btn studio-btn-secondary h-8 px-3.5 text-[12.5px] shrink-0"
                >
                  管理微信账号与扫码
                </button>
              </div>
            </>
          )}

          {/* 2. APPEARANCE & CUSTOM SKIN / WALLPAPER */}
          {section === "appearance" && (
            <>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h1 className="text-[20px] font-semibold text-primary">外观与皮肤</h1>
                  <p className="text-[13px] text-muted mt-1">
                    内置 6 套设计师配色，并支持自定义上传背景壁纸、强调色与皮肤 JSON 导入导出
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <input
                    ref={themeImportRef}
                    type="file"
                    accept=".json,application/json"
                    className="hidden"
                    onChange={(e) => void handleImportThemeFile(e)}
                  />
                  <button
                    type="button"
                    onClick={() => themeImportRef.current?.click()}
                    className="studio-btn studio-btn-secondary h-8 px-3 text-[12px]"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>导入皮肤</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportThemeJson}
                    className="studio-btn studio-btn-secondary h-8 px-3 text-[12px]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>导出皮肤</span>
                  </button>
                </div>
              </div>

              {/* Built-in 6-Skin Grid */}
              <div className="studio-card p-5 space-y-3.5">
                <div className="text-[14px] font-semibold text-primary">基础配色主题</div>
                <div className="grid grid-cols-3 gap-2.5">
                  {UI_SKINS.map((item) => {
                    const selected = item.id === skin;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onSelectSkin(item.id)}
                        className={`text-left p-3 rounded-xl border transition-all ${
                          selected
                            ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                            : "border-hairline bg-surface-2/45 hover:bg-[var(--bg-hover)] hover:border-strong"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <div className="flex items-center -space-x-1">
                            {item.swatches.map((hex, i) => (
                              <span
                                key={i}
                                className="w-4 h-4 rounded-full ring-1 ring-black/20"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                          {selected && <Check className="w-4 h-4 text-accent shrink-0" />}
                        </div>
                        <div className="text-[13px] font-semibold text-primary">{item.name}</div>
                        <div className="text-[11.5px] text-muted mt-0.5">{item.subtitle}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Custom Accent Color */}
              <div className="studio-card p-5 space-y-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-[14px] font-semibold text-primary">自定义强调色（Accent）</div>
                    <div className="text-[12px] text-muted mt-0.5">
                      自动计算高对比度按钮文字与聊天气泡配色，覆盖当前皮肤主色调
                    </div>
                  </div>
                  {curApp.accentColor && (
                    <button
                      type="button"
                      onClick={() => void patchAppearance({ accentColor: null })}
                      className="studio-btn studio-btn-ghost h-7 px-2.5 text-[12px]"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>恢复默认</span>
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {ACCENT_PRESETS.map((p) => {
                    const active = curApp.accentColor?.toLowerCase() === p.hex.toLowerCase();
                    return (
                      <button
                        key={p.hex}
                        type="button"
                        onClick={() => void patchAppearance({ accentColor: p.hex })}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border text-[12px] transition-all ${
                          active
                            ? "border-[var(--accent)] bg-[var(--accent-soft)] text-primary font-medium"
                            : "border-hairline bg-surface-2/50 text-secondary hover:border-strong"
                        }`}
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-full ring-1 ring-black/15"
                          style={{ backgroundColor: p.hex }}
                        />
                        <span>{p.name}</span>
                      </button>
                    );
                  })}

                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border border-hairline bg-surface-2/50 hover:border-strong text-[12px] text-secondary cursor-pointer">
                    <input
                      type="color"
                      value={accentDraft}
                      onChange={(e) => {
                        const val = e.target.value;
                        setAccentDraft(val);
                        scheduleCommit("accent", () => void patchAppearance({ accentColor: val }), 160);
                      }}
                      className="w-4 h-4 rounded-full bg-transparent border-0 p-0 cursor-pointer"
                    />
                    <span>自由取色</span>
                  </label>
                </div>
              </div>

              {/* Custom Background Wallpaper + Live Chat Preview */}
              <div className="studio-card p-5 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-[14px] font-semibold text-primary">自定义背景壁纸</div>
                    <div className="text-[12px] text-muted mt-0.5">
                      支持上传 PNG / JPG / WebP / GIF（≤ 15MB），通过模糊与遮罩确保消息文字永远清晰
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {curApp.wallpaperFile && (
                      <button
                        type="button"
                        onClick={() => void handleClearWallpaper()}
                        className="studio-btn studio-btn-ghost h-8 px-2.5 text-[12px] text-rose-tone"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>移除壁纸</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={pickingWallpaper}
                      onClick={() => void handlePickWallpaper()}
                      className="studio-btn studio-btn-primary h-8 px-3.5 text-[12.5px]"
                    >
                      {pickingWallpaper ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      <span>{curApp.wallpaperFile ? "更换壁纸" : "上传壁纸"}</span>
                    </button>
                  </div>
                </div>

                {/* Drag-and-drop & Live Chat Bubble Preview */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const file = e.dataTransfer.files?.[0];
                    if (!file) return;
                    const localPath =
                      window.studio?.getPathForFile?.(file) ||
                      (file as File & { path?: string }).path ||
                      "";
                    if (localPath) {
                      void handlePickWallpaper(localPath);
                    }
                  }}
                  className="relative rounded-2xl border border-hairline overflow-hidden h-[178px] flex flex-col justify-center px-5 py-4 bg-canvas"
                >
                  {wallpaperDataUrl && (
                    <>
                      <div
                        className="pointer-events-none absolute inset-0 bg-cover bg-center scale-105"
                        style={{
                          backgroundImage: `url(${wallpaperDataUrl})`,
                          filter: `blur(${blurDraft}px)`,
                        }}
                      />
                      <div
                        className="pointer-events-none absolute inset-0"
                        style={{
                          backgroundColor: "var(--bg-canvas)",
                          opacity: overlayDraft,
                        }}
                      />
                    </>
                  )}

                  <div className="relative z-10 space-y-2.5 max-w-[460px]">
                    <div className="flex justify-start">
                      <div className="px-3.5 py-2 rounded-2xl rounded-tl-md bg-[var(--bubble-in-bg)] border border-[var(--bubble-in-border)] text-[13px] text-primary shadow-sm">
                        这个自定义皮肤壁纸效果好清楚呀，看着真舒服！
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <div className="px-3.5 py-2 rounded-2xl rounded-tr-md bg-[var(--bubble-out-bg)] border border-[var(--bubble-out-border)] text-[13px] text-primary shadow-sm">
                        嘿嘿，拖张图片进来调下模糊度和遮罩就能实时生效 ✨
                      </div>
                    </div>
                  </div>

                  {!wallpaperDataUrl && (
                    <div className="relative z-10 mt-3 text-[11.5px] text-faint">
                      提示：也可直接把电脑里的图片拖拽到此预览框内作为壁纸
                    </div>
                  )}
                </div>

                {/* Wallpaper Scope + Blur + Overlay Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
                  <div className="space-y-1.5">
                    <div className="text-[12px] font-medium text-secondary">生效范围</div>
                    <div className="studio-segment grid grid-cols-2">
                      {(
                        [
                          { id: "chat", label: "仅聊天区" },
                          { id: "window", label: "全局毛玻璃" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          data-active={(curApp.wallpaperScope || "chat") === opt.id}
                          onClick={() => void patchAppearance({ wallpaperScope: opt.id })}
                          className="studio-segment-item !py-1 text-[12px]"
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="font-medium text-secondary">背景模糊度</span>
                      <span className="font-mono text-muted">{blurDraft}px</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={20}
                      step={1}
                      value={blurDraft}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setBlurDraft(v);
                        scheduleCommit("blur", () => void patchAppearance({ wallpaperBlur: v }), 160);
                      }}
                      className="w-full accent-[var(--accent)]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="font-medium text-secondary">文字清晰遮罩</span>
                      <span className="font-mono text-muted">
                        {Math.round(overlayDraft * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.15}
                      max={0.92}
                      step={0.03}
                      value={overlayDraft}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setOverlayDraft(v);
                        scheduleCommit("overlay", () => void patchAppearance({ wallpaperOverlayOpacity: v }), 160);
                      }}
                      className="w-full accent-[var(--accent)]"
                    />
                  </div>
                </div>
              </div>
            </>
          )}

          {/* 3. DESKTOP PET (Codex Companion Stage Style!) */}
          {section === "pet" && (
            <>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h1 className="text-[20px] font-semibold text-primary">桌面灵宠</h1>
                  <p className="text-[13px] text-muted mt-1">
                    常驻桌面的动效小助手，支持微信消息冒泡、定时提醒摇金铃、番茄钟与自定义形象
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void patchPet({ enabled: !curPet.enabled })}
                  className={`studio-btn h-8 px-3.5 text-[12.5px] shrink-0 ${
                    curPet.enabled ? "studio-btn-secondary" : "studio-btn-primary"
                  }`}
                >
                  <Cat className="w-3.5 h-3.5" />
                  <span>{curPet.enabled ? "隐藏桌面灵宠" : "召唤桌面灵宠"}</span>
                </button>
              </div>

              {/* Hero Live Companion Stage */}
              <div className="studio-card p-6 flex flex-col items-center text-center space-y-4 relative overflow-hidden">
                <div className="w-36 h-36 rounded-3xl bg-surface-2/60 border border-hairline flex items-center justify-center p-3">
                  {renderActivePetPreview("w-28 h-28")}
                </div>
                <div>
                  <div className="text-[15px] font-semibold text-primary">
                    {activeCustomPet ? activeCustomPet.name : activeBuiltinPet.name}
                  </div>
                  <div className="text-[12.5px] text-muted mt-0.5">
                    {activeCustomPet
                      ? activeCustomPet.description || "自定义桌面灵宠形象"
                      : activeBuiltinPet.desc}
                  </div>
                </div>

                {/* Quick Stage Controls */}
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await window.studio?.testDesktopPetEffect?.("happy");
                      } catch (err) {
                        onNotify("error", `触发桌宠互动失败：${err instanceof Error ? err.message : String(err)}`);
                      }
                    }}
                    className="studio-btn studio-btn-secondary h-8 px-3 text-[12px]"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-tone" />
                    <span>摸头互动测试</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await window.studio?.testDesktopPetEffect?.("reminder");
                      } catch (err) {
                        onNotify("error", `触发摇铃预览失败：${err instanceof Error ? err.message : String(err)}`);
                      }
                    }}
                    className="studio-btn studio-btn-secondary h-8 px-3 text-[12px]"
                  >
                    <Bell className="w-3.5 h-3.5 text-accent" />
                    <span>摇铃提醒预览</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await window.studio?.resetDesktopPetPosition?.();
                      } catch (err) {
                        onNotify("error", `重置桌宠位置失败：${err instanceof Error ? err.message : String(err)}`);
                      }
                    }}
                    className="studio-btn studio-btn-ghost h-8 px-3 text-[12px]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>归位右下角</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openCreatePetModal("upload")}
                    className="studio-btn studio-btn-primary h-8 px-3.5 text-[12px]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>自定义形象</span>
                  </button>
                </div>
              </div>

              {/* My Companions Grid (Built-in + User Custom Pets) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-[14px] font-semibold text-primary">
                    我的灵宠（{BUILTIN_PETS.length + customPets.length}）
                  </h2>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openCreatePetModal("ai")}
                      className="studio-btn studio-btn-secondary h-7 px-2.5 text-[12px]"
                    >
                      <Wand2 className="w-3.5 h-3.5 text-accent" />
                      <span>AI 生成灵宠</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openCreatePetModal("upload")}
                      className="studio-btn studio-btn-secondary h-7 px-2.5 text-[12px]"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>上传图片/GIF</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  {BUILTIN_PETS.map((pet) => {
                    const selected = curPet.character === pet.id;
                    const menuOpenForCard = petContextMenu?.petId === pet.id;
                    return (
                      <div
                        key={pet.id}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          openPetContextMenu(
                            { petId: pet.id, name: pet.name, kind: "builtin" },
                            { clientX: e.clientX, clientY: e.clientY },
                          );
                        }}
                        className={`group relative rounded-2xl border transition-all ${
                          selected
                            ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                            : "border-hairline bg-surface hover:bg-[var(--bg-hover)] hover:border-strong"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const rect = e.currentTarget.getBoundingClientRect();
                            openPetContextMenu(
                              { petId: pet.id, name: pet.name, kind: "builtin" },
                              { clientX: rect.right - 192, clientY: rect.bottom + 6 },
                            );
                          }}
                          className={`absolute top-2 right-2 p-1 rounded-lg text-muted hover:text-primary hover:bg-surface-2 transition-opacity ${
                            menuOpenForCard
                              ? "opacity-100 bg-surface-2 text-primary"
                              : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                          }`}
                          title="更多操作"
                          aria-label={`${pet.name} 更多操作`}
                        >
                          <MoreHorizontal className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => void patchPet({ character: pet.id })}
                          className="p-4 w-full text-center flex flex-col items-center gap-2.5"
                        >
                          <div className="w-16 h-16 flex items-center justify-center">
                            {BUILTIN_PET_SVG[pet.id]}
                          </div>
                          <div>
                            <div className="text-[13.5px] font-semibold text-primary flex items-center justify-center gap-1">
                              <span>{pet.name}</span>
                              {selected && <Check className="w-3.5 h-3.5 text-accent" />}
                            </div>
                            <div className="text-[11.5px] text-muted mt-0.5 line-clamp-2">
                              {pet.desc}
                            </div>
                          </div>
                        </button>
                      </div>
                    );
                  })}

                  {customPets.map((cp) => {
                    const selected = curPet.character === cp.id;
                    const imgSrc = assetUrls[cp.idleImageFile];
                    const menuOpenForCard = petContextMenu?.petId === cp.id;
                    return (
                      <div
                        key={cp.id}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          openPetContextMenu(
                            { petId: cp.id, name: cp.name, kind: "custom", customPet: cp },
                            { clientX: e.clientX, clientY: e.clientY },
                          );
                        }}
                        className={`group relative rounded-2xl border transition-all ${
                          selected
                            ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                            : "border-hairline bg-surface hover:bg-[var(--bg-hover)] hover:border-strong"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const rect = e.currentTarget.getBoundingClientRect();
                            openPetContextMenu(
                              { petId: cp.id, name: cp.name, kind: "custom", customPet: cp },
                              { clientX: rect.right - 192, clientY: rect.bottom + 6 },
                            );
                          }}
                          className={`absolute top-2 right-2 p-1 rounded-lg text-muted hover:text-primary hover:bg-surface-2 transition-opacity ${
                            menuOpenForCard
                              ? "opacity-100 bg-surface-2 text-primary"
                              : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                          }`}
                          title="更多操作"
                          aria-label={`${cp.name} 更多操作`}
                        >
                          <MoreHorizontal className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => void patchPet({ character: cp.id })}
                          className="p-4 w-full text-center flex flex-col items-center gap-2.5"
                        >
                          <div className="w-16 h-16 rounded-xl bg-surface-2/60 flex items-center justify-center overflow-hidden p-1">
                            {imgSrc ? (
                              <img
                                src={imgSrc}
                                alt={cp.name}
                                className="w-full h-full object-contain"
                              />
                            ) : (
                              <Cat className="w-7 h-7 text-muted" />
                            )}
                          </div>
                          <div>
                            <div className="text-[13.5px] font-semibold text-primary flex items-center justify-center gap-1">
                              <span className="truncate max-w-[120px]">{cp.name}</span>
                              {selected && <Check className="w-3.5 h-3.5 text-accent shrink-0" />}
                            </div>
                            <div className="text-[11.5px] text-muted mt-0.5 line-clamp-2">
                              {cp.description || "自定义上传形象"}
                            </div>
                          </div>
                        </button>
                      </div>
                    );
                  })}

                  {/* Add Custom Pet Tile */}
                  <button
                    type="button"
                    onClick={() => openCreatePetModal("upload")}
                    className="p-4 rounded-2xl border border-dashed border-strong bg-surface-2/30 hover:bg-[var(--bg-hover)] text-center flex flex-col items-center justify-center gap-2 transition-colors min-h-[154px]"
                  >
                    <div className="w-10 h-10 rounded-full bg-surface-2 flex items-center justify-center text-accent">
                      <Plus className="w-5 h-5" />
                    </div>
                    <div className="text-[13px] font-medium text-primary">添加自定义灵宠</div>
                    <div className="text-[11px] text-muted">上传 PNG/GIF 或 AI 生成</div>
                  </button>
                </div>
              </div>

              {/* Pet Size, Opacity, Behavior & Pomodoro */}
              <div className="studio-card px-5 py-4 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <div className="text-[12.5px] font-medium text-secondary">体型尺寸</div>
                    <div className="studio-segment grid grid-cols-3">
                      {(
                        [
                          { id: "sm", label: "小巧" },
                          { id: "md", label: "标准" },
                          { id: "lg", label: "醒目" },
                        ] as Array<{ id: DesktopPetSize; label: string }>
                      ).map((sz) => (
                        <button
                          key={sz.id}
                          type="button"
                          data-active={curPet.size === sz.id}
                          onClick={() => void patchPet({ size: sz.id })}
                          className="studio-segment-item !py-1 text-[12px]"
                        >
                          {sz.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[12.5px]">
                      <span className="font-medium text-secondary">灵宠不透明度</span>
                      <span className="font-mono text-muted">
                        {Math.round(petOpacityDraft * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={1}
                      step={0.05}
                      value={petOpacityDraft}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setPetOpacityDraft(v);
                        scheduleCommit("petOpacity", () => void patchPet({ opacity: v }), 160);
                      }}
                      className="w-full accent-[var(--accent)]"
                    />
                  </div>
                </div>

                <div className="border-t border-hairline pt-1">
                  <ToggleRow
                    title="锁定当前位置"
                    desc="防止误拖，点击灵宠只触发摸头互动"
                    checked={Boolean(curPet.locked)}
                    onChange={(next) => void patchPet({ locked: next })}
                  />
                  <ToggleRow
                    title="微信新消息弹跳提醒"
                    desc="后台收到好友消息时，灵宠在桌面跳起并冒出预览气泡"
                    checked={curPet.notifyIncoming !== false}
                    onChange={(next) => void patchPet({ notifyIncoming: next })}
                  />
                  <ToggleRow
                    title="定时日程摇金铃提醒"
                    desc="定时任务或贴心提醒到点时摇铃并展示操作卡片"
                    checked={curPet.notifyReminders !== false}
                    onChange={(next) => void patchPet({ notifyReminders: next })}
                  />
                  <ToggleRow
                    title="展示 AI 思考 / 后台任务胶囊"
                    desc="有回复生成或 Subagent 在跑时显示实时进度胶囊与旋转光环"
                    checked={curPet.showTaskStatus !== false}
                    onChange={(next) => void patchPet({ showTaskStatus: next })}
                  />
                  <ToggleRow
                    title="监控终端 CLI 状态星星（AGY / Codex / Claude）"
                    desc="有终端 AI 在跑时亮黄色星星，完成或待你决策变绿星；聚焦对应终端或点星跳转即自动消失"
                    checked={curPet.monitorCliAgents !== false}
                    onChange={(next) => void patchPet({ monitorCliAgents: next })}
                  />
                  {curPet.monitorCliAgents !== false && (
                    <>
                      <ToggleRow
                        title="终端 AI 完成 / 待决策提示音"
                        desc="与微信消息（Glass）使用完全不同音效：完成默认 Hero，待决策 Submarine"
                        checked={curPet.cliMonitorSound !== false}
                        onChange={(next) => void patchPet({ cliMonitorSound: next })}
                      />
                      {curPet.cliMonitorSound !== false && (
                        <div className="flex flex-wrap items-center justify-between gap-2 pl-1 pt-0.5">
                          <span className="text-[12px] text-secondary">完成提示音效</span>
                          <div className="flex items-center gap-1.5">
                            <select
                              value={curPet.cliMonitorSoundPreset ?? "hero"}
                              onChange={(e) => {
                                const preset = e.target.value as NonNullable<
                                  typeof curPet.cliMonitorSoundPreset
                                >;
                                void patchPet({ cliMonitorSoundPreset: preset });
                                void window.studio?.previewCliMonitorSound?.(preset, "ready");
                              }}
                              className="h-7 px-2 rounded-md bg-surface-2 border border-hairline text-[12px] text-primary focus:outline-none focus:border-accent"
                            >
                              <option value="hero">Hero · 欢快和弦（默认）</option>
                              <option value="purr">Purr · 轻柔猫呼噜</option>
                              <option value="pop">Pop · 轻快气泡</option>
                              <option value="tink">Tink · 清脆叮声</option>
                              <option value="submarine">Submarine · 深沉声呐</option>
                              <option value="funk">Funk · 节奏律动</option>
                              <option value="morse">Morse · 短促摩斯</option>
                              <option value="blow">Blow · 柔和风铃</option>
                            </select>
                            <button
                              type="button"
                              onClick={() =>
                                void window.studio?.previewCliMonitorSound?.(
                                  curPet.cliMonitorSoundPreset ?? "hero",
                                  "ready"
                                )
                              }
                              className="studio-btn studio-btn-secondary h-7 px-2 text-[11.5px]"
                            >
                              试听完成
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void window.studio?.previewCliMonitorSound?.(
                                  curPet.cliMonitorSoundPreset ?? "hero",
                                  "waiting"
                                )
                              }
                              className="studio-btn studio-btn-secondary h-7 px-2 text-[11.5px]"
                            >
                              试听决策
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>

                {curPet.monitorCliAgents !== false && (
                  <div className="pt-2.5 border-t border-hairline space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[12.5px] font-medium text-secondary">
                        <Sparkles className="w-4 h-4 text-amber-400" />
                        <span>终端 CLI Hook 接入状态</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(["agy", "codex", "claude"] as const).map((tool) => {
                          const info = cliMonitorStatus?.hooks?.[tool];
                          const installed = Boolean(info?.installed);
                          const label =
                            tool === "agy" ? "AGY" : tool === "codex" ? "Codex" : "Claude";
                          return (
                            <span
                              key={tool}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                                installed
                                  ? "bg-emerald-500/12 text-emerald-tone border-emerald-500/30"
                                  : "bg-surface-2 text-muted border-hairline"
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  installed ? "bg-emerald-400" : "bg-zinc-500"
                                }`}
                              />
                              {label} {installed ? "已接入" : "未接入"}
                            </span>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={cliHookBusy}
                        onClick={async () => {
                          if (!window.studio?.installCliMonitorHooks) return;
                          setCliHookBusy(true);
                          try {
                            const res = await window.studio.installCliMonitorHooks();
                            if (res?.ok) {
                              await refreshCliMonitorStatus();
                              onNotify("success", "已安全写入 AGY / Codex / Claude 全局监控 Hook（保留现有 cmux 配置）");
                            }
                          } catch (err) {
                            onNotify("error", `安装 Hook 失败：${err instanceof Error ? err.message : String(err)}`);
                          } finally {
                            setCliHookBusy(false);
                          }
                        }}
                        className="studio-btn studio-btn-secondary h-7 px-2.5 text-[12px]"
                      >
                        一键安装 / 刷新 Hook
                      </button>
                      <button
                        type="button"
                        disabled={cliHookBusy}
                        onClick={async () => {
                          try {
                            await window.studio?.testCliMonitorStars?.();
                            onNotify("info", "已在桌宠上方演示：黄星运行 → 绿星完成 + 提示音");
                          } catch (err) {
                            onNotify("error", `触发预览失败：${err instanceof Error ? err.message : String(err)}`);
                          }
                        }}
                        className="studio-btn studio-btn-secondary h-7 px-2.5 text-[12px]"
                      >
                        预览黄绿星与提示音
                      </button>
                      <button
                        type="button"
                        disabled={cliHookBusy}
                        onClick={async () => {
                          if (!window.studio?.uninstallCliMonitorHooks) return;
                          setCliHookBusy(true);
                          try {
                            const res = await window.studio.uninstallCliMonitorHooks();
                            if (res?.ok) {
                              await refreshCliMonitorStatus();
                              onNotify("info", "已卸载终端 CLI 监控 Hook");
                            }
                          } catch (err) {
                            onNotify("error", `卸载 Hook 失败：${err instanceof Error ? err.message : String(err)}`);
                          } finally {
                            setCliHookBusy(false);
                          }
                        }}
                        className="studio-btn studio-btn-ghost h-7 px-2.5 text-[12px] text-muted"
                      >
                        卸载 Hook
                      </button>
                    </div>
                  </div>
                )}

                <div className="pt-2 border-t border-hairline flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[12.5px] font-medium text-secondary">
                    <Timer className="w-4 h-4 text-accent" />
                    <span>快捷番茄钟 / 倒计时</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { m: 5, label: "5 分钟专注" },
                      { m: 15, label: "15 分钟专注" },
                      { m: 25, label: "25 分钟专注" },
                      { m: 45, label: "45 分钟专注" },
                      { m: 60, label: "60 分钟专注" },
                    ].map((preset) => (
                      <button
                        key={preset.m}
                        type="button"
                        onClick={async () => {
                          try {
                            const res = await window.studio?.startDesktopPetTimer?.(
                              preset.m,
                              preset.label,
                            );
                            if (res?.ok) {
                              onNotify("success", `桌宠已开启「${preset.label}」`);
                            }
                          } catch (err) {
                            onNotify("error", `开启倒计时失败：${err instanceof Error ? err.message : String(err)}`);
                          }
                        }}
                        className="studio-btn studio-btn-secondary h-7 px-2.5 text-[12px]"
                      >
                        {preset.m} 分钟
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await window.studio?.startDesktopPetTimer?.(0);
                          onNotify("info", "已取消当前桌宠倒计时");
                        } catch (err) {
                          onNotify("error", `取消倒计时失败：${err instanceof Error ? err.message : String(err)}`);
                        }
                      }}
                      className="studio-btn studio-btn-ghost h-7 px-2.5 text-[12px] text-muted"
                    >
                      取消
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* 4. NOTIFICATIONS */}
          {section === "notifications" && (
            <>
              <div>
                <h1 className="text-[20px] font-semibold text-primary">通知与声音</h1>
                <p className="text-[13px] text-muted mt-1">
                  四层防漏提醒：桌面悬浮毛玻璃卡片、系统提示音、Dock 未读角标与桌宠冒泡
                </p>
              </div>

              <div className="studio-card px-5 py-1">
                <ToggleRow
                  title="桌面悬浮提醒弹窗"
                  desc="软件在后台或停留在其他会话时，收到新消息在屏幕右上角弹出毛玻璃卡片，点击直达会话"
                  checked={agentConfig.desktopNotifications !== false}
                  onChange={(next) => void onUpdateAgentConfig({ desktopNotifications: next })}
                />
                <ToggleRow
                  title="新消息与到点提醒声音"
                  desc="使用 macOS 原生系统提示音提醒新消息与番茄钟/日程到期"
                  checked={agentConfig.notificationSound !== false}
                  onChange={(next) => void onUpdateAgentConfig({ notificationSound: next })}
                />
              </div>

              <div className="studio-card p-5 flex items-center justify-between gap-4">
                <div>
                  <div className="text-[13.5px] font-medium text-primary">测试弹窗与提示音</div>
                  <div className="text-[12px] text-muted mt-0.5">
                    立即在屏幕右上角弹出一条测试通知并播放提示音
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await window.studio?.testNotification?.();
                      onNotify("success", "已发送测试通知");
                    } catch (err) {
                      onNotify("error", `发送测试提醒失败：${err instanceof Error ? err.message : String(err)}`);
                    }
                  }}
                  className="studio-btn studio-btn-secondary h-8 px-3.5 text-[12.5px] shrink-0"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>发送测试提醒</span>
                </button>
              </div>
            </>
          )}

          {/* 5. KEYBOARD SHORTCUTS */}
          {section === "shortcuts" && (
            <>
              <div>
                <h1 className="text-[20px] font-semibold text-primary">键盘快捷键</h1>
                <p className="text-[13px] text-muted mt-1">
                  全局与工作台高频操作快捷键一览
                </p>
              </div>

              <div className="studio-card px-5 py-1 divide-y divide-[var(--border-hairline)]">
                {[
                  { label: "打开全局命令面板（搜联系人 / 换肤 / 桌宠）", keys: "⌘ K" },
                  { label: "打开或退出设置中心", keys: "⌘ ," },
                  { label: "快速切换左侧 7 大工作台面板", keys: "⌘ 1 ~ ⌘ 7" },
                  { label: "对话工作台内搜索当前聊天记录", keys: "⌘ F" },
                  { label: "聊天输入框粘贴剪贴板截图直发", keys: "⌘ V" },
                  { label: "保存全局人设 / 人物专属记忆", keys: "⌘ S" },
                  { label: "关闭当前弹窗或返回应用", keys: "Esc" },
                ].map((row) => (
                  <div key={row.keys} className="py-3 flex items-center justify-between gap-4">
                    <span className="text-[13px] text-primary">{row.label}</span>
                    <kbd className="px-2 py-1 rounded-lg bg-surface-2 border border-hairline font-mono text-[12px] text-secondary">
                      {row.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* 6. REPLY & HUMAN REALISM & SUBAGENT LIMITS */}
          {section === "reply" && (
            <>
              <div>
                <h1 className="text-[20px] font-semibold text-primary">回复与拟人策略</h1>
                <p className="text-[13px] text-muted mt-1">
                  消息聚合节奏、真人打字延迟、去 AI 味护栏、夜间作息与后台 Subagent 并发配额
                </p>
              </div>

              <div className="studio-card p-5 space-y-4">
                <div className="text-[14px] font-semibold text-primary flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-accent" />
                  <span>基础回复节奏</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <label className="space-y-1 text-[12px] text-muted">
                    <span>消息聚合防抖 (ms)</span>
                    <NumericInput
                      value={agentConfig.debounceMs}
                      min={0}
                      max={60000}
                      step={500}
                      onChange={(v) => void onUpdateAgentConfig({ debounceMs: v })}
                      className="studio-input w-full h-8 px-2.5 text-[12.5px] font-mono text-primary"
                    />
                  </label>
                  <label className="space-y-1 text-[12px] text-muted">
                    <span>最大气泡数</span>
                    <NumericInput
                      value={agentConfig.maxBubbles}
                      min={1}
                      max={8}
                      onChange={(v) => void onUpdateAgentConfig({ maxBubbles: v })}
                      className="studio-input w-full h-8 px-2.5 text-[12.5px] font-mono text-primary"
                    />
                  </label>
                  <label className="space-y-1 text-[12px] text-muted">
                    <span>单条最大字数</span>
                    <NumericInput
                      value={agentConfig.maxReplyChars}
                      min={100}
                      max={4000}
                      step={100}
                      onChange={(v) => void onUpdateAgentConfig({ maxReplyChars: v })}
                      className="studio-input w-full h-8 px-2.5 text-[12.5px] font-mono text-primary"
                    />
                  </label>
                  <label className="space-y-1 text-[12px] text-muted">
                    <span>人工接管暂停 (分)</span>
                    <NumericInput
                      value={agentConfig.manualSendPauseMinutes ?? 10}
                      min={0}
                      max={1440}
                      onChange={(v) => void onUpdateAgentConfig({ manualSendPauseMinutes: v })}
                      className="studio-input w-full h-8 px-2.5 text-[12.5px] font-mono text-primary"
                    />
                  </label>
                </div>
              </div>

              <div className="studio-card px-5 py-1">
                <ToggleRow
                  title="防图灵测试守卫（Friend / Guest）"
                  desc="自动拦截超长圆周率、大数心算、藏头诗、JSON 导出等暴露 AI 身份的试探陷阱"
                  checked={agentConfig.humanRealism?.antiTuringTestGuard !== false}
                  onChange={(next) => void patchHuman({ antiTuringTestGuard: next })}
                />
                <ToggleRow
                  title="中文去 AI 味护栏（Humanizer-zh）"
                  desc="清除「综上所述 / 值得注意的是 / 底层逻辑 / 赋能」等大模型书面腔与客服结束语"
                  checked={agentConfig.humanRealism?.humanizerZhEnabled !== false}
                  onChange={(next) => void patchHuman({ humanizerZhEnabled: next })}
                />
                <ToggleRow
                  title="拟人打字延迟"
                  desc="按回复字数动态模拟手机打字耗时，避免秒回长段露馅"
                  checked={agentConfig.humanRealism?.typingDelayEnabled !== false}
                  onChange={(next) => void patchHuman({ typingDelayEnabled: next })}
                />
                <ToggleRow
                  title="动态作息生活感注入"
                  desc="根据北京时间早中晚自动注入轻微生活状态，让对话更有活人感"
                  checked={agentConfig.humanRealism?.dynamicStateEnabled !== false}
                  onChange={(next) => void patchHuman({ dynamicStateEnabled: next })}
                />
                <ToggleRow
                  title="夜间睡眠静默窗口（仅对非 Owner 生效）"
                  desc="凌晨时段不再秒回好友/群聊（主人 24 小时随时在线）"
                  checked={agentConfig.humanRealism?.sleepWindowEnabled !== false}
                  onChange={(next) => void patchHuman({ sleepWindowEnabled: next })}
                />
                {agentConfig.humanRealism?.sleepWindowEnabled !== false && (
                  <div className="py-3 flex flex-wrap items-center gap-4 text-[12.5px] text-secondary">
                    <span className="inline-flex items-center gap-1.5">
                      <Moon className="w-3.5 h-3.5 text-muted" />
                      <span>入睡</span>
                      <NumericInput
                        value={agentConfig.humanRealism?.sleepHoursBeijing?.[0] ?? 1.5}
                        min={0}
                        max={24}
                        step={0.5}
                        integer={false}
                        onChange={(v) =>
                          void patchHuman({
                            sleepHoursBeijing: [
                              v,
                              agentConfig.humanRealism?.sleepHoursBeijing?.[1] ?? 8.5,
                            ],
                          })
                        }
                        className="studio-input w-16 h-7 px-2 text-center font-mono text-primary"
                      />
                      <span>点 — 起床</span>
                      <NumericInput
                        value={agentConfig.humanRealism?.sleepHoursBeijing?.[1] ?? 8.5}
                        min={0}
                        max={24}
                        step={0.5}
                        integer={false}
                        onChange={(v) =>
                          void patchHuman({
                            sleepHoursBeijing: [
                              agentConfig.humanRealism?.sleepHoursBeijing?.[0] ?? 1.5,
                              v,
                            ],
                          })
                        }
                        className="studio-input w-16 h-7 px-2 text-center font-mono text-primary"
                      />
                      <span>点</span>
                    </span>
                    <select
                      value={agentConfig.humanRealism?.sleepMode || "groggy"}
                      onChange={(e) =>
                        void patchHuman({
                          sleepMode: e.target.value === "silent" ? "silent" : "groggy",
                        })
                      }
                      className="studio-input h-7 px-2 text-[12px]"
                    >
                      <option value="groggy">迷糊回一句后静默</option>
                      <option value="silent">完全静默</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="studio-card p-5 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="text-[14px] font-semibold text-primary">后台 Subagent 并发与配额</div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={agentConfig.subagentEnabled !== false}
                    onClick={() =>
                      void onUpdateAgentConfig({
                        subagentEnabled: agentConfig.subagentEnabled === false,
                      })
                    }
                    className={`w-10 h-5.5 rounded-full p-0.5 transition-colors flex items-center ${
                      agentConfig.subagentEnabled !== false ? "bg-[var(--accent)]" : "bg-surface-3"
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-full bg-white shadow-sm transform transition-transform ${
                        agentConfig.subagentEnabled !== false
                          ? "translate-x-[18px]"
                          : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <label className="space-y-1 text-[12px] text-muted">
                    <span>Owner 单会话并发</span>
                    <NumericInput
                      value={agentConfig.subagentLimits?.ownerMaxPerThread ?? 6}
                      min={1}
                      max={32}
                      onChange={(v) => void patchLimits({ ownerMaxPerThread: v })}
                      className="studio-input w-full h-8 px-2.5 font-mono text-primary"
                    />
                  </label>
                  <label className="space-y-1 text-[12px] text-muted">
                    <span>Friend 单会话并发</span>
                    <NumericInput
                      value={agentConfig.subagentLimits?.friendMaxPerThread ?? 2}
                      min={0}
                      max={16}
                      onChange={(v) => void patchLimits({ friendMaxPerThread: v })}
                      className="studio-input w-full h-8 px-2.5 font-mono text-primary"
                    />
                  </label>
                  <label className="space-y-1 text-[12px] text-muted">
                    <span>Friend 每日上限 (0无限)</span>
                    <NumericInput
                      value={agentConfig.subagentLimits?.friendDailyLimit ?? 10}
                      min={0}
                      max={200}
                      onChange={(v) => void patchLimits({ friendDailyLimit: v })}
                      className="studio-input w-full h-8 px-2.5 font-mono text-primary"
                    />
                  </label>
                </div>
              </div>
            </>
          )}

          {/* 7. MEMORY ROTATION STRATEGY */}
          {section === "memory" && (
            <>
              <div>
                <h1 className="text-[20px] font-semibold text-primary">记忆轮换策略</h1>
                <p className="text-[13px] text-muted mt-1">
                  全局公共设置，统一作用于所有联系人的人物专属记忆、睡眠期提炼与 1M 上下文防退化轮换
                </p>
              </div>

              <div className="studio-card px-5 py-1">
                <ToggleRow
                  title="启用按人隔离的人物专属记忆"
                  desc="为每位联系人维护独立档案（手动备注 + 自动沉淀事实 + 递进前情摘要），彻底防止串台"
                  checked={agentConfig.memoryAutomation?.enabled !== false}
                  onChange={(next) => void patchMemAuto({ enabled: next })}
                />
                <ToggleRow
                  title="静默睡眠期自动提炼个人细节"
                  desc="对话静默后自动在后台提炼客观喜好、近期安排与约定，不占用聊天响应时间"
                  checked={agentConfig.memoryAutomation?.autoExtract !== false}
                  onChange={(next) => void patchMemAuto({ autoExtract: next })}
                />
              </div>

              <div className="studio-card p-5 space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
                  <label className="space-y-1 text-[12px] text-muted">
                    <span>上下文轮换水位 (K tokens)</span>
                    <NumericInput
                      value={Math.round((agentConfig.memoryAutomation?.contextTokenBudget ?? 160000) / 1000)}
                      min={16}
                      max={950}
                      step={20}
                      onChange={(k) => void patchMemAuto({ contextTokenBudget: k * 1000 })}
                      className="studio-input w-full h-8 px-2.5 font-mono text-primary"
                    />
                  </label>
                  <label className="space-y-1 text-[12px] text-muted">
                    <span>最大轮次兜底</span>
                    <NumericInput
                      value={agentConfig.memoryAutomation?.maxSessionTurns ?? 500}
                      min={30}
                      max={2000}
                      step={20}
                      onChange={(v) => void patchMemAuto({ maxSessionTurns: v })}
                      className="studio-input w-full h-8 px-2.5 font-mono text-primary"
                    />
                  </label>
                  <label className="space-y-1 text-[12px] text-muted">
                    <span>闲置自动轮换 (天)</span>
                    <NumericInput
                      value={Math.max(1, Math.round((agentConfig.memoryAutomation?.rotateIdleHours ?? 336) / 24))}
                      min={1}
                      max={90}
                      onChange={(days) => void patchMemAuto({ rotateIdleHours: days * 24 })}
                      className="studio-input w-full h-8 px-2.5 font-mono text-primary"
                    />
                  </label>
                  <label className="space-y-1 text-[12px] text-muted">
                    <span>最多保留事实条数</span>
                    <NumericInput
                      value={agentConfig.memoryAutomation?.maxFacts ?? 40}
                      min={5}
                      max={100}
                      onChange={(v) => void patchMemAuto({ maxFacts: v })}
                      className="studio-input w-full h-8 px-2.5 font-mono text-primary"
                    />
                  </label>
                  <label className="space-y-1 text-[12px] text-muted">
                    <span>最多保留前情摘要段</span>
                    <NumericInput
                      value={agentConfig.memoryAutomation?.maxEpisodes ?? 6}
                      min={1}
                      max={15}
                      onChange={(v) => void patchMemAuto({ maxEpisodes: v })}
                      className="studio-input w-full h-8 px-2.5 font-mono text-primary"
                    />
                  </label>
                </div>
              </div>

              <div className="studio-card p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-[14px] font-semibold text-primary">
                    记忆提炼与智能整理模型
                  </div>
                  <div className="text-[12.5px] text-muted mt-0.5">
                    {agentConfig.memoryAutomation?.memoryModel &&
                    (agentConfig.memoryAutomation.memoryModel.harness ||
                      agentConfig.memoryAutomation.memoryModel.model ||
                      agentConfig.memoryAutomation.memoryModel.providerId)
                      ? `当前指定：${[
                          agentConfig.memoryAutomation.memoryModel.harness || agentConfig.activeHarness,
                          agentConfig.memoryAutomation.memoryModel.model,
                          agentConfig.memoryAutomation.memoryModel.reasoningEffort,
                        ]
                          .filter(Boolean)
                          .join(" · ")}`
                      : "当前策略：自动轻量降档（AGY 重模型降为 low，Codex/Claude 强制 effort=low）"}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onJumpToHarness("routing")}
                  className="studio-btn studio-btn-secondary h-8 px-3.5 text-[12.5px] shrink-0"
                >
                  <Cpu className="w-3.5 h-3.5 text-accent" />
                  <span>配置专属模型</span>
                </button>
              </div>
            </>
          )}

          {/* 8. IMAGE GEN & VISION */}
          {section === "image" && (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h1 className="text-[20px] font-semibold text-primary">生图与视觉</h1>
                  <p className="text-[13px] text-muted mt-1">
                    配置聊天文生图/P图（及自定义灵宠 AI 生成）所用的生图模型与网关，与「模型与 Harness → 生图模型」实时同步
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onJumpToHarness("imagegen")}
                  className="studio-btn studio-btn-secondary h-8 px-3 text-[12px] shrink-0"
                >
                  <Cpu className="w-3.5 h-3.5 text-accent" />
                  <span>在「模型与 Harness」中管理与测试</span>
                </button>
              </div>

              <div className="studio-card px-5 py-1">
                <ToggleRow
                  title="启用本机生图与 P 图能力"
                  desc="允许 Owner/Friend 聊天生图改图，以及在桌面灵宠页一键 AI 生成自定义形象"
                  checked={agentConfig.imageGen?.enabled !== false}
                  onChange={(next) =>
                    void onUpdateAgentConfig({
                      imageGen: { ...agentConfig.imageGen, enabled: next },
                    })
                  }
                />
              </div>

              <div className="studio-card p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <label className="space-y-1 text-[12px] text-muted">
                    <span>生图模型</span>
                    <input
                      type="text"
                      value={imgModelDraft}
                      onChange={(e) => setImgModelDraft(e.target.value)}
                      onBlur={() => {
                        const clean = imgModelDraft.trim();
                        if (clean !== (agentConfig.imageGen?.model || "")) {
                          void onUpdateAgentConfig({
                            imageGen: { ...agentConfig.imageGen, model: clean },
                          });
                        }
                      }}
                      placeholder="gpt-image-2.6-sunburst"
                      className="studio-input w-full h-8 px-2.5 font-mono text-[12.5px] text-primary"
                    />
                  </label>
                  <label className="space-y-1 text-[12px] text-muted">
                    <span>默认尺寸</span>
                    <select
                      value={agentConfig.imageGen?.defaultSize || "1024x1024"}
                      onChange={(e) =>
                        void onUpdateAgentConfig({
                          imageGen: {
                            ...agentConfig.imageGen,
                            defaultSize: e.target.value as AgentConfig["imageGen"]["defaultSize"],
                          },
                        })
                      }
                      className="studio-input w-full h-8 px-2.5 text-[12.5px]"
                    >
                      <option value="1024x1024">1024 × 1024（方形）</option>
                      <option value="1536x1024">1536 × 1024（横图）</option>
                      <option value="1024x1536">1024 × 1536（竖图）</option>
                    </select>
                  </label>
                  <label className="space-y-1 text-[12px] text-muted">
                    <span>默认画质</span>
                    <select
                      value={agentConfig.imageGen?.defaultQuality || "medium"}
                      onChange={(e) =>
                        void onUpdateAgentConfig({
                          imageGen: {
                            ...agentConfig.imageGen,
                            defaultQuality: e.target.value as AgentConfig["imageGen"]["defaultQuality"],
                          },
                        })
                      }
                      className="studio-input w-full h-8 px-2.5 text-[12.5px]"
                    >
                      <option value="low">low（快速）</option>
                      <option value="medium">medium（均衡）</option>
                      <option value="high">high（精细）</option>
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <label className="space-y-1 text-[12px] text-muted">
                    <span>自定义 Base URL（留空继承当前 Codex Provider）</span>
                    <input
                      type="text"
                      value={imgBaseUrlDraft}
                      onChange={(e) => setImgBaseUrlDraft(e.target.value)}
                      onBlur={() => {
                        const clean = imgBaseUrlDraft.trim();
                        if (clean !== (agentConfig.imageGen?.baseUrl || "")) {
                          void onUpdateAgentConfig({
                            imageGen: { ...agentConfig.imageGen, baseUrl: clean },
                          });
                        }
                      }}
                      placeholder="留空自动继承"
                      className="studio-input w-full h-8 px-2.5 font-mono text-[12.5px] text-primary"
                    />
                  </label>
                  <label className="space-y-1 text-[12px] text-muted">
                    <span>自定义 API Key（留空继承）</span>
                    <input
                      type="password"
                      value={imgApiKeyDraft}
                      onChange={(e) => setImgApiKeyDraft(e.target.value)}
                      onBlur={() => {
                        const clean = imgApiKeyDraft.trim();
                        if (clean !== (agentConfig.imageGen?.apiKey || "")) {
                          void onUpdateAgentConfig({
                            imageGen: { ...agentConfig.imageGen, apiKey: clean },
                          });
                        }
                      }}
                      placeholder="留空自动继承"
                      className="studio-input w-full h-8 px-2.5 font-mono text-[12.5px] text-primary"
                    />
                  </label>
                </div>
              </div>
            </>
          )}

          {/* 9. SYSTEM PERMISSIONS & STICKER DNS DIAGNOSTICS */}
          {section === "system" && (
            <>
              <div>
                <h1 className="text-[20px] font-semibold text-primary">权限与诊断</h1>
                <p className="text-[13px] text-muted mt-1">
                  macOS 隐私授权状态、表情包 CDN Fake-IP 排障与本地数据目录
                </p>
              </div>

              {/* Sticker CDN Fake-IP Diagnostic */}
              <div className="studio-card p-5 space-y-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Wifi className="w-4 h-4 text-accent" />
                    <span className="text-[14px] font-semibold text-primary">
                      表情包 CDN / 代理 Fake-IP 诊断
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={checkingDns}
                    onClick={() => void runDnsCheck()}
                    className="studio-btn studio-btn-secondary h-7 px-2.5 text-[12px]"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${checkingDns ? "animate-spin" : ""}`} />
                    <span>重新检测</span>
                  </button>
                </div>

                {dnsDiag ? (
                  <div className="space-y-3">
                    <div
                      className={`p-3 rounded-xl text-[12.5px] flex items-start justify-between gap-3 ${
                        dnsDiag.blockedByFakeIp
                          ? "bg-[var(--amber-soft)] text-amber-tone"
                          : "bg-[var(--emerald-soft)] text-emerald-tone"
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="font-semibold">
                          {dnsDiag.blockedByFakeIp
                            ? "检测到微信表情 CDN 被 Clash Fake-IP (198.18.x.x) 劫持"
                            : "微信表情 CDN DNS 解析正常（公网 IP）"}
                        </div>
                        <div className="opacity-90 leading-relaxed">
                          {dnsDiag.blockedByFakeIp
                            ? "wx 原生引擎出于安全校验会拒绝从非公网 Fake-IP 下载表情包（报错 sticker_source_dns_not_public）。把右侧 fake-ip-filter 规则加入 Clash Verge 的 DNS / 全局扩展脚本即可解决。"
                            : "当前可以正常下载好友发来的动画表情与高清原图。"}
                        </div>
                      </div>
                      {dnsDiag.blockedByFakeIp && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(dnsDiag.recommendedFilterYaml);
                              onNotify("success", "已复制 Clash fake-ip-filter 规则");
                            } catch {
                              onNotify("error", "复制失败");
                            }
                          }}
                          className="studio-btn studio-btn-secondary h-7 px-2.5 text-[11.5px] shrink-0"
                        >
                          <Copy className="w-3 h-3" />
                          <span>复制规则</span>
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11.5px] font-mono">
                      {dnsDiag.checkedDomains.map((d) => (
                        <div
                          key={d.domain}
                          className="px-3 py-2 rounded-xl bg-surface-2/60 border border-hairline"
                        >
                          <div className="text-primary truncate">{d.domain}</div>
                          <div
                            className={`mt-0.5 truncate ${
                              d.isFakeIp ? "text-amber-tone" : "text-muted"
                            }`}
                          >
                            {d.addresses[0] || "解析失败"}
                            {d.isFakeIp ? " (Fake-IP)" : ""}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="text-[12.5px] text-muted">正在检测本机 DNS…</div>
                )}
              </div>

              {/* macOS Permissions */}
              <div className="studio-card p-5 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[14px] font-semibold text-primary">macOS 隐私与系统权限</span>
                  <button
                    type="button"
                    disabled={checkingPerms}
                    onClick={() => void runPermissionCheck()}
                    className="studio-btn studio-btn-ghost h-7 px-2.5 text-[12px]"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${checkingPerms ? "animate-spin" : ""}`} />
                    <span>刷新状态</span>
                  </button>
                </div>

                <div className="divide-y divide-[var(--border-hairline)]">
                  {[
                    {
                      kind: "screen" as const,
                      title: "录屏与系统录音",
                      desc: "Studio 主进程截取外部窗口；已勾选仍不可用时请检查应用签名",
                      ok: perms?.screenRecording === "granted",
                    },
                    {
                      kind: "accessibility" as const,
                      title: "辅助功能",
                      desc: "用于桌面微信自动翻页抓取与窗口自动化操控",
                      ok: Boolean(perms?.accessibility),
                    },
                    {
                      kind: "fullDisk" as const,
                      title: "完全磁盘访问权限",
                      desc: "允许 Owner 全权模式读取受保护路径",
                      ok: Boolean(perms?.fullDiskAccess),
                    },
                  ].map((item) => (
                    <div key={item.kind} className="py-3 flex items-center justify-between gap-3">
                      <div>
                        <div className="text-[13px] font-medium text-primary flex items-center gap-2">
                          <span>{item.title}</span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                              item.ok
                                ? "bg-[var(--emerald-soft)] text-emerald-tone"
                                : "bg-[var(--amber-soft)] text-amber-tone"
                            }`}
                          >
                            {item.ok ? "已授权" : "未授权"}
                          </span>
                        </div>
                        <div className="text-[12px] text-muted mt-0.5">{item.desc}</div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const next = await window.studio?.requestMacPermission?.(item.kind);
                            if (next) setPerms(next);
                          } catch (err) {
                            onNotify("error", `跳转系统授权失败：${err instanceof Error ? err.message : String(err)}`);
                          }
                        }}
                        className="studio-btn studio-btn-secondary h-7 px-3 text-[12px] shrink-0"
                      >
                        {item.kind === "screen" && item.ok ? "检查状态" : "前往授权"}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Storage & Diagnostics */}
              <div className="studio-card p-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[14px] font-semibold text-primary">本地数据与诊断报告</div>
                  <div className="text-[12px] text-muted mt-0.5">
                    所有记忆、皮肤壁纸、自定义灵宠和日志全部保存在本机私有目录
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void window.studio?.openDataDir?.()}
                    className="studio-btn studio-btn-secondary h-8 px-3 text-[12px]"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>打开数据目录</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void window.studio?.openLogsDir?.()}
                    className="studio-btn studio-btn-secondary h-8 px-3 text-[12px]"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>日志目录</span>
                  </button>
                  <button
                    type="button"
                    disabled={exportingDiag}
                    onClick={async () => {
                      if (!window.studio?.exportDiagnostics) return;
                      setExportingDiag(true);
                      try {
                        const res = await window.studio.exportDiagnostics();
                        if (res.ok && res.filePath) {
                          onNotify("success", `诊断报告已导出到 ${res.filePath}`);
                        } else if (!res.canceled && res.error) {
                          onNotify("error", res.error);
                        }
                      } catch (err) {
                        onNotify("error", `导出诊断失败：${err instanceof Error ? err.message : String(err)}`);
                      } finally {
                        setExportingDiag(false);
                      }
                    }}
                    className="studio-btn studio-btn-secondary h-8 px-3 text-[12px]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>导出脱敏诊断</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </main>

      {/* Custom Pet Creator / Editor Modal */}
      {petModalOpen && petDraft && (
        <div
          className="fixed inset-0 z-[75] bg-[var(--bg-backdrop)] backdrop-blur-sm flex items-center justify-center p-4 animate-fade-up"
          onMouseDown={(e) => {
            if (!generatingPet && !savingPet && e.target === e.currentTarget) {
              setPetModalOpen(false);
            }
          }}
        >
          <div className="w-full max-w-[580px] max-h-[88vh] flex flex-col rounded-2xl bg-surface border border-strong overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-hairline flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Cat className="w-4 h-4 text-accent" />
                <h3 className="text-[15px] font-semibold text-primary">
                  {petDraft.id ? "编辑自定义灵宠" : "创建自定义桌面灵宠"}
                </h3>
              </div>
              <button
                type="button"
                disabled={generatingPet || savingPet}
                onClick={() => setPetModalOpen(false)}
                className="studio-btn studio-btn-ghost w-8 h-8 p-0 disabled:opacity-40"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              {/* Mode Tabs: Upload vs AI Generate */}
              {!petDraft.id && (
                <div className="studio-segment grid grid-cols-2">
                  <button
                    type="button"
                    data-active={petDraft.mode === "upload"}
                    onClick={() => setPetDraft({ ...petDraft, mode: "upload" })}
                    className="studio-segment-item !py-1.5"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>本地上传 PNG / GIF / SVG</span>
                  </button>
                  <button
                    type="button"
                    data-active={petDraft.mode === "ai"}
                    onClick={() => setPetDraft({ ...petDraft, mode: "ai" })}
                    className="studio-segment-item !py-1.5"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    <span>AI 一键生成透明底灵宠</span>
                  </button>
                </div>
              )}

              {/* AI Prompt Generator */}
              {petDraft.mode === "ai" && (
                <div className="p-3.5 rounded-xl bg-surface-2/60 border border-hairline space-y-2.5">
                  <div className="text-[12.5px] font-medium text-primary">
                    描述你想要的桌宠形象（自动调用本机 GPT Image 生成并去背）
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={petDraft.aiPrompt}
                      onChange={(e) => setPetDraft({ ...petDraft, aiPrompt: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handleAiGeneratePet();
                        }
                      }}
                      placeholder="例如：戴降噪耳机捧着咖啡杯的像素橘猫、软萌蓝胖小水滴…"
                      className="studio-input flex-1 h-9 px-3 text-[13px]"
                    />
                    <button
                      type="button"
                      disabled={generatingPet || !petDraft.aiPrompt.trim()}
                      onClick={() => void handleAiGeneratePet()}
                      className="studio-btn studio-btn-primary h-9 px-3.5 text-[12.5px] shrink-0"
                    >
                      {generatingPet ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Wand2 className="w-3.5 h-3.5" />
                      )}
                      <span>{generatingPet ? "生成中…" : "生成"}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Main + Optional State Slots */}
              <div className="grid grid-cols-3 gap-3">
                {(
                  [
                    {
                      slot: "idle" as const,
                      title: "默认主形象 *",
                      hint: "支持 PNG / GIF / WebP / SVG",
                      dataUrl: petDraft.idleDataUrl,
                    },
                    {
                      slot: "happy" as const,
                      title: "开心 / 提醒态（可选）",
                      hint: "摸头或来消息时切换",
                      dataUrl: petDraft.happyDataUrl,
                    },
                    {
                      slot: "sleep" as const,
                      title: "夜间打盹态（可选）",
                      hint: "睡眠时段自动切换",
                      dataUrl: petDraft.sleepDataUrl,
                    },
                  ] as const
                ).map((item) => (
                  <div
                    key={item.slot}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const file = e.dataTransfer.files?.[0];
                      if (!file) return;
                      const p =
                        window.studio?.getPathForFile?.(file) ||
                        (file as File & { path?: string }).path ||
                        "";
                      if (p) void handlePickPetSlot(item.slot, p);
                    }}
                    className="p-3 rounded-xl border border-dashed border-strong bg-surface-2/40 flex flex-col items-center text-center gap-2"
                  >
                    <div className="text-[12px] font-medium text-primary">{item.title}</div>
                    <button
                      type="button"
                      onClick={() => void handlePickPetSlot(item.slot)}
                      className="w-20 h-20 rounded-xl bg-surface border border-hairline hover:border-accent flex items-center justify-center overflow-hidden p-1.5 transition-colors"
                    >
                      {item.dataUrl ? (
                        <img
                          src={item.dataUrl}
                          alt={item.title}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <Upload className="w-5 h-5 text-muted" />
                      )}
                    </button>
                    <div className="text-[10.5px] text-faint leading-tight">{item.hint}</div>
                    {item.slot !== "idle" && item.dataUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setPetDraft((prev) =>
                            prev
                              ? item.slot === "happy"
                                ? { ...prev, happyImageFile: "", happyDataUrl: "" }
                                : { ...prev, sleepImageFile: "", sleepDataUrl: "" }
                              : prev,
                          )
                        }
                        className="text-[11px] text-rose-tone hover:underline"
                      >
                        清除
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {/* Metadata Inputs */}
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1 text-[12px] text-secondary">
                  <span>灵宠名称 *</span>
                  <input
                    type="text"
                    value={petDraft.name}
                    onChange={(e) => setPetDraft({ ...petDraft, name: e.target.value })}
                    placeholder="如：橘子猫 / 摸鱼小狗"
                    className="studio-input w-full h-9 px-3 text-[13px]"
                  />
                </label>
                <label className="space-y-1 text-[12px] text-secondary">
                  <span>简短描述（可选）</span>
                  <input
                    type="text"
                    value={petDraft.description}
                    onChange={(e) => setPetDraft({ ...petDraft, description: e.target.value })}
                    placeholder="如：专属摸鱼搭子"
                    className="studio-input w-full h-9 px-3 text-[13px]"
                  />
                </label>
              </div>

              <label className="block space-y-1 text-[12px] text-secondary">
                <span>自定义摸头台词（可选，每行一条，点击桌宠随机弹出）</span>
                <textarea
                  rows={3}
                  value={petDraft.patLinesText}
                  onChange={(e) => setPetDraft({ ...petDraft, patLinesText: e.target.value })}
                  placeholder={"今天也要元气满满呀 ✨\n摸摸头，有微信消息我第一时间喊你！"}
                  className="studio-input w-full px-3 py-2 text-[12.5px] resize-none"
                />
              </label>
            </div>

            <div className="px-5 py-3.5 border-t border-hairline flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={generatingPet || savingPet}
                onClick={() => setPetModalOpen(false)}
                className="studio-btn studio-btn-ghost h-8 px-3 text-[12.5px]"
              >
                取消
              </button>
              <button
                type="button"
                disabled={generatingPet || savingPet || !petDraft.name.trim() || !petDraft.idleImageFile}
                onClick={() => void handleSaveCustomPet()}
                className="studio-btn studio-btn-primary h-8 px-4 text-[12.5px]"
              >
                {savingPet ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                <span>保存并立即启用</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Context Menu for Pet Cards */}
      {petContextMenu && (() => {
        const isSelected = curPet.character === petContextMenu.petId;
        return (
          <>
            <div
              className="fixed inset-0 z-40"
              onClick={() => setPetContextMenu(null)}
              onContextMenu={(e) => {
                e.preventDefault();
                setPetContextMenu(null);
              }}
            />
            <div
              role="menu"
              className="fixed z-50 w-[192px] rounded-xl bg-surface border border-strong p-1.5 space-y-0.5 animate-fade-up"
              style={{
                top: petContextMenu.top,
                left: petContextMenu.left,
                boxShadow: "var(--shadow-modal)",
              }}
            >
              <div className="px-2.5 py-1.5 border-b border-hairline mb-1 flex items-center justify-between gap-2">
                <span className="text-[12.5px] font-medium text-primary truncate">
                  {petContextMenu.name}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-medium shrink-0 ${
                    isSelected
                      ? "bg-[var(--accent-soft)] text-accent"
                      : "bg-surface-2 text-muted"
                  }`}
                >
                  {isSelected
                    ? "当前使用"
                    : petContextMenu.kind === "builtin"
                      ? "内置"
                      : "自定义"}
                </span>
              </div>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const targetId = petContextMenu.petId;
                  setPetContextMenu(null);
                  if (isSelected && curPet.enabled) return;
                  void patchPet(
                    curPet.enabled
                      ? { character: targetId }
                      : { character: targetId, enabled: true },
                  );
                }}
                className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
              >
                <Cat className="w-3.5 h-3.5 text-accent shrink-0" />
                <span className="flex-1 truncate">设为当前灵宠</span>
                {isSelected && <Check className="w-3.5 h-3.5 text-accent shrink-0" />}
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={async () => {
                  const targetId = petContextMenu.petId;
                  setPetContextMenu(null);
                  try {
                    if (curPet.character !== targetId) {
                      await patchPet({ character: targetId });
                    }
                    await window.studio?.testDesktopPetEffect?.("happy");
                  } catch (err) {
                    onNotify(
                      "error",
                      `触发桌宠互动失败：${err instanceof Error ? err.message : String(err)}`,
                    );
                  }
                }}
                className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-tone shrink-0" />
                <span>测试摸头互动</span>
              </button>

              {petContextMenu.kind === "custom" && petContextMenu.customPet && (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      const cp = petContextMenu.customPet!;
                      setPetContextMenu(null);
                      openEditPetModal(cp);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
                  >
                    <Pencil className="w-3.5 h-3.5 text-muted shrink-0" />
                    <span>编辑形象与台词…</span>
                  </button>

                  <div className="my-1 border-t border-hairline" />

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      const targetId = petContextMenu.petId;
                      if (petContextMenu.confirmDelete) {
                        void handleDeleteCustomPet(targetId);
                      } else {
                        setPetContextMenu((prev) =>
                          prev ? { ...prev, confirmDelete: true } : null,
                        );
                      }
                    }}
                    className={`w-full px-2.5 py-1.5 rounded-lg text-left text-[12px] transition-colors flex items-center gap-2 ${
                      petContextMenu.confirmDelete
                        ? "bg-[var(--rose-soft)] text-rose-tone font-medium"
                        : "text-rose-tone hover:bg-[var(--rose-soft)]"
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{petContextMenu.confirmDelete ? "确认删除？" : "删除灵宠"}</span>
                  </button>
                </>
              )}
            </div>
          </>
        );
      })()}
    </div>
  );
};
