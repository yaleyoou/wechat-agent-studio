import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Brain,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  Download,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Info,
  Loader2,
  MessageCircle,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Shield,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import type {
  AgentConfig,
  HarnessDetection,
  HarnessId,
  ImageGenConfig,
  ProviderProfile,
  ProviderTestResult,
  ThreadModelOverride,
  ThreadRole,
} from "@shared/types";
import { ModelCombobox } from "./ModelCombobox";
import { MediaLightbox, type LightboxMedia } from "./MediaLightbox";

export type HarnessSubTab = "providers" | "routing" | "imagegen";

interface HarnessPanelProps {
  initialSubTab?: HarnessSubTab;
  subTabSeq?: number;
  agentConfig: AgentConfig;
  providers: ProviderProfile[];
  harnesses: HarnessDetection[];
  onAfterChange: () => Promise<void>;
  onUpdateAgentConfig: (patch: Partial<AgentConfig>) => Promise<boolean | void>;
  onNotify: (level: "info" | "success" | "warn" | "error", text: string) => void;
}

const IMAGE_MODEL_PRESETS = [
  "gpt-image-2.6-sunburst",
  "gpt-image-1.5",
  "gpt-image-1",
  "gpt-image-1-mini",
  "dall-e-3",
];

const ROLE_OVERRIDE_ITEMS: Array<{
  key: string;
  role: ThreadRole;
  title: string;
  desc: string;
  badgeClass: string;
}> = [
  {
    key: "role:owner",
    role: "owner",
    title: "主人 Owner",
    desc: "全工作区与跨会话工具调度，适合主力旗舰模型",
    badgeClass: "bg-[var(--amber-soft)] text-amber-tone",
  },
  {
    key: "role:friend",
    role: "friend",
    title: "信任好友 Friend",
    desc: "日常高频聊天、生图与查资料，适合拟人或均衡模型",
    badgeClass: "bg-[var(--emerald-soft)] text-emerald-tone",
  },
  {
    key: "role:guest",
    role: "guest",
    title: "纯聊天 Guest",
    desc: "群聊与只读闲聊，适合更轻快的聊天模型",
    badgeClass: "bg-surface-2 text-secondary",
  },
];

const HARNESS_META: Record<
  HarnessId,
  {
    name: string;
    shortName: string;
    subtitle: string;
    defaultWireApi: ProviderProfile["wireApi"];
    defaultBaseUrl: string;
    modelSuggestions: string[];
  }
> = {
  codex: {
    name: "Codex CLI",
    shortName: "Codex",
    subtitle: "OpenAI Responses",
    defaultWireApi: "responses",
    defaultBaseUrl: "https://api.openai.com/v1",
    modelSuggestions: ["gpt-5.4", "gpt-5.3-codex", "o3", "gpt-5"],
  },
  claude: {
    name: "Claude Code",
    shortName: "Claude",
    subtitle: "Anthropic Messages",
    defaultWireApi: "anthropic",
    defaultBaseUrl: "https://api.anthropic.com",
    modelSuggestions: ["claude-sonnet-4-6", "claude-opus-4-6", "claude-haiku-4-5"],
  },
  agy: {
    name: "Antigravity CLI",
    shortName: "AGY",
    subtitle: "Google OAuth",
    defaultWireApi: "agy-oauth",
    defaultBaseUrl: "",
    modelSuggestions: ["gemini-2.5-pro", "claude-sonnet-4-6", "gpt-5.4"],
  },
};

const HARNESS_ORDER: HarnessId[] = ["codex", "claude", "agy"];

const EFFORT_OPTIONS: Array<{ value: ProviderProfile["reasoningEffort"]; label: string }> = [
  { value: "", label: "默认" },
  { value: "low", label: "low" },
  { value: "medium", label: "medium" },
  { value: "high", label: "high" },
  { value: "xhigh", label: "xhigh" },
];

type DraftProvider = Omit<ProviderProfile, "createdAt" | "updatedAt"> & {
  createdAt?: number;
};

function createBlankDraft(harness: HarnessId): DraftProvider {
  const meta = HARNESS_META[harness];
  const randomId = `${harness}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  return {
    id: randomId,
    harness,
    name: "",
    useSystemDefault: harness === "agy",
    baseUrl: meta.defaultBaseUrl,
    apiKey: "",
    model: meta.modelSuggestions[0] || "",
    reasoningEffort: harness === "codex" ? "medium" : "",
    extraModels:
      harness === "claude"
        ? { haiku: "", sonnet: "", opus: "" }
        : undefined,
    wireApi: meta.defaultWireApi,
    agyMode: harness === "agy" ? "auto" : undefined,
    extraSettingsJson: "",
  };
}

function shortVersion(raw?: string | null): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  const match = trimmed.match(/(\d+\.\d+(?:\.\d+)?(?:-[\w.]+)?)/);
  return match ? `v${match[1]}` : trimmed.slice(0, 18);
}

export const HarnessPanel: React.FC<HarnessPanelProps> = ({
  initialSubTab = "providers",
  subTabSeq = 0,
  agentConfig,
  providers,
  harnesses,
  onAfterChange,
  onUpdateAgentConfig,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<HarnessSubTab>(initialSubTab);

  useEffect(() => {
    if (subTabSeq > 0) {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab, subTabSeq]);

  // Image Generation draft & test state
  const normalizeImgCfg = (raw?: ImageGenConfig): ImageGenConfig => ({
    enabled: raw?.enabled !== false,
    model: raw?.model || "gpt-image-2.6-sunburst",
    baseUrl: raw?.baseUrl || "",
    apiKey: raw?.apiKey || "",
    defaultSize: raw?.defaultSize || "1024x1024",
    defaultQuality: raw?.defaultQuality || "medium",
  });
  const [imgDraft, setImgDraft] = useState<ImageGenConfig>(() =>
    normalizeImgCfg(agentConfig.imageGen),
  );
  const lastSyncedImgRef = useRef<string>(JSON.stringify(normalizeImgCfg(agentConfig.imageGen)));
  const [showImgApiKey, setShowImgApiKey] = useState(false);
  const [savingImg, setSavingImg] = useState(false);
  const [testingImg, setTestingImg] = useState(false);
  const [imgTestLightbox, setImgTestLightbox] = useState<LightboxMedia | null>(null);
  const [imgTestResult, setImgTestResult] = useState<{
    ok: boolean;
    latencyMs: number;
    model: string;
    previewDataUrl?: string;
    error?: string;
  } | null>(null);

  const imgDirty = useMemo(
    () =>
      JSON.stringify(normalizeImgCfg(imgDraft)) !==
      JSON.stringify(normalizeImgCfg(agentConfig.imageGen)),
    [imgDraft, agentConfig.imageGen],
  );

  useEffect(() => {
    const incoming = normalizeImgCfg(agentConfig.imageGen);
    const incomingJson = JSON.stringify(incoming);
    const prevServerJson = lastSyncedImgRef.current;
    if (incomingJson === prevServerJson) return;
    lastSyncedImgRef.current = incomingJson;
    setImgDraft((cur) => (JSON.stringify(normalizeImgCfg(cur)) === prevServerJson ? incoming : cur));
  }, [agentConfig.imageGen]);

  const imageModelOptions = useMemo(() => {
    const fromProviders: string[] = [];
    for (const p of providers) {
      for (const m of p.availableModels || []) {
        if (/(?:image|dall-e|flux|imagen|sdxl|recraft)/i.test(m)) {
          fromProviders.push(m);
        }
      }
    }
    return Array.from(
      new Set([imgDraft.model?.trim() || "", ...IMAGE_MODEL_PRESETS, ...fromProviders].filter(Boolean)),
    );
  }, [providers, imgDraft.model]);

  const reusableImageProviders = useMemo(
    () =>
      providers.filter(
        (p) =>
          p.harness === "codex" &&
          !p.useSystemDefault &&
          Boolean(p.baseUrl?.trim() || p.apiKey?.trim()),
      ),
    [providers],
  );

  const handleSaveImageGen = useCallback(async () => {
    if (savingImg || !imgDirty) return;
    setSavingImg(true);
    try {
      const clean: ImageGenConfig = {
        enabled: imgDraft.enabled !== false,
        model: imgDraft.model?.trim() || "gpt-image-2.6-sunburst",
        baseUrl: imgDraft.baseUrl?.trim() || "",
        apiKey: imgDraft.apiKey?.trim() || "",
        defaultSize: imgDraft.defaultSize || "1024x1024",
        defaultQuality: imgDraft.defaultQuality || "medium",
      };
      const ok = await onUpdateAgentConfig({ imageGen: clean });
      if (ok !== false) {
        onNotify("success", "生图模型与网关配置已保存");
      }
    } finally {
      setSavingImg(false);
    }
  }, [imgDirty, imgDraft, onNotify, onUpdateAgentConfig, savingImg]);

  const handleTestImageGen = useCallback(async () => {
    if (testingImg) return;
    if (!window.studio?.testImageGen) {
      onNotify("warn", "浏览器预览模式无法测试本机生图");
      return;
    }
    setTestingImg(true);
    setImgTestResult(null);
    try {
      const res = await window.studio.testImageGen({
        enabled: true,
        model: imgDraft.model?.trim() || "gpt-image-2.6-sunburst",
        baseUrl: imgDraft.baseUrl?.trim() || "",
        apiKey: imgDraft.apiKey?.trim() || "",
        defaultSize: imgDraft.defaultSize || "1024x1024",
        defaultQuality: imgDraft.defaultQuality || "medium",
      });
      setImgTestResult(res);
      if (res.ok) {
        onNotify("success", `生图测试通过（${res.model} · ${(res.latencyMs / 1000).toFixed(1)}s）`);
      } else {
        onNotify("error", res.error || "生图测试失败");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setImgTestResult({
        ok: false,
        latencyMs: 0,
        model: imgDraft.model?.trim() || "gpt-image-2.6-sunburst",
        error: msg,
      });
      onNotify("error", `生图测试失败：${msg}`);
    } finally {
      setTestingImg(false);
    }
  }, [imgDraft, onNotify, testingImg]);
  const [selectedHarness, setSelectedHarness] = useState<HarnessId>(
    agentConfig.activeHarness || "codex",
  );
  const [detecting, setDetecting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importNotes, setImportNotes] = useState<string[] | null>(null);
  const [testingIds, setTestingIds] = useState<Record<string, boolean>>({});
  const [testResults, setTestResults] = useState<Record<string, ProviderTestResult>>({});

  // Role, Background Subagent & Memory Compaction routing draft state
  const [roleOverridesDraft, setRoleOverridesDraft] = useState<
    Record<string, ThreadModelOverride>
  >(agentConfig.threadOverrides || {});
  const [subagentDraft, setSubagentDraft] = useState<ThreadModelOverride>(
    agentConfig.subagentDefaults || {},
  );
  const [memoryModelDraft, setMemoryModelDraft] = useState<ThreadModelOverride>(
    agentConfig.memoryAutomation?.memoryModel || {},
  );
  const [savingRouting, setSavingRouting] = useState(false);

  const lastSyncedOverridesRef = useRef<string>(
    JSON.stringify(agentConfig.threadOverrides || {}),
  );
  const lastSyncedSubagentRef = useRef<string>(
    JSON.stringify(agentConfig.subagentDefaults || {}),
  );
  const lastSyncedMemoryModelRef = useRef<string>(
    JSON.stringify(agentConfig.memoryAutomation?.memoryModel || {}),
  );

  const normalizeRoutingOv = (ov?: ThreadModelOverride): ThreadModelOverride => {
    const clean: ThreadModelOverride = {};
    if (ov?.harness) clean.harness = ov.harness;
    if (ov?.providerId?.trim()) clean.providerId = ov.providerId.trim();
    if (ov?.model?.trim()) clean.model = ov.model.trim();
    if (ov?.reasoningEffort) clean.reasoningEffort = ov.reasoningEffort;
    return clean;
  };

  const routingDirty = useMemo(
    () =>
      JSON.stringify(roleOverridesDraft) !==
        JSON.stringify(agentConfig.threadOverrides || {}) ||
      JSON.stringify(normalizeRoutingOv(subagentDraft)) !==
        JSON.stringify(normalizeRoutingOv(agentConfig.subagentDefaults)) ||
      JSON.stringify(normalizeRoutingOv(memoryModelDraft)) !==
        JSON.stringify(normalizeRoutingOv(agentConfig.memoryAutomation?.memoryModel)),
    [
      roleOverridesDraft,
      subagentDraft,
      memoryModelDraft,
      agentConfig.threadOverrides,
      agentConfig.subagentDefaults,
      agentConfig.memoryAutomation?.memoryModel,
    ],
  );

  useEffect(() => {
    const incomingJson = JSON.stringify(agentConfig.threadOverrides || {});
    const prevServerJson = lastSyncedOverridesRef.current;
    if (incomingJson === prevServerJson) return;
    lastSyncedOverridesRef.current = incomingJson;
    setRoleOverridesDraft((cur) =>
      JSON.stringify(cur) === prevServerJson ? agentConfig.threadOverrides || {} : cur,
    );
  }, [agentConfig.threadOverrides]);

  useEffect(() => {
    const incomingJson = JSON.stringify(agentConfig.subagentDefaults || {});
    const prevServerJson = lastSyncedSubagentRef.current;
    if (incomingJson === prevServerJson) return;
    lastSyncedSubagentRef.current = incomingJson;
    setSubagentDraft((cur) =>
      JSON.stringify(cur) === prevServerJson ? agentConfig.subagentDefaults || {} : cur,
    );
  }, [agentConfig.subagentDefaults]);

  useEffect(() => {
    const incoming = agentConfig.memoryAutomation?.memoryModel || {};
    const incomingJson = JSON.stringify(incoming);
    const prevServerJson = lastSyncedMemoryModelRef.current;
    if (incomingJson === prevServerJson) return;
    lastSyncedMemoryModelRef.current = incomingJson;
    setMemoryModelDraft((cur) =>
      JSON.stringify(cur) === prevServerJson ? incoming : cur,
    );
  }, [agentConfig.memoryAutomation?.memoryModel]);

  const updateRoleOverride = useCallback(
    (roleKey: string, patch: Partial<ThreadModelOverride>) => {
      setRoleOverridesDraft((prev) => {
        const nextMap: Record<string, ThreadModelOverride> = { ...prev };
        const merged: ThreadModelOverride = {
          ...(nextMap[roleKey] || {}),
          ...patch,
        };
        if (!merged.harness) delete merged.harness;
        if (!merged.providerId) delete merged.providerId;
        if (!merged.model) delete merged.model;
        if (!merged.reasoningEffort) delete merged.reasoningEffort;

        if (
          !merged.harness &&
          !merged.providerId &&
          !merged.model &&
          !merged.reasoningEffort
        ) {
          delete nextMap[roleKey];
        } else {
          nextMap[roleKey] = merged;
        }
        return nextMap;
      });
    },
    [],
  );

  const clearRoleOverride = useCallback((roleKey: string) => {
    setRoleOverridesDraft((prev) => {
      const nextMap: Record<string, ThreadModelOverride> = { ...prev };
      delete nextMap[roleKey];
      return nextMap;
    });
  }, []);

  const updateSubagentDefaults = useCallback(
    (patch: Partial<ThreadModelOverride>) => {
      setSubagentDraft((prev) => {
        const merged: ThreadModelOverride = { ...prev, ...patch };
        if (!merged.harness) delete merged.harness;
        if (!merged.providerId) delete merged.providerId;
        if (!merged.model) delete merged.model;
        if (!merged.reasoningEffort) delete merged.reasoningEffort;
        return merged;
      });
    },
    [],
  );

  const clearSubagentDefaults = useCallback(() => {
    setSubagentDraft({});
  }, []);

  const updateMemoryModelDraft = useCallback(
    (patch: Partial<ThreadModelOverride>) => {
      setMemoryModelDraft((prev) => {
        const merged: ThreadModelOverride = { ...prev, ...patch };
        if (!merged.harness) delete merged.harness;
        if (!merged.providerId) delete merged.providerId;
        if (!merged.model) delete merged.model;
        if (!merged.reasoningEffort) delete merged.reasoningEffort;
        return merged;
      });
    },
    [],
  );

  const clearMemoryModelDraft = useCallback(() => {
    setMemoryModelDraft({});
  }, []);

  const handleSaveRouting = useCallback(async () => {
    if (savingRouting || !routingDirty) return;
    setSavingRouting(true);
    try {
      const cleanSub: ThreadModelOverride = {};
      if (subagentDraft.harness) cleanSub.harness = subagentDraft.harness;
      if (subagentDraft.providerId) cleanSub.providerId = subagentDraft.providerId;
      if (subagentDraft.model?.trim()) cleanSub.model = subagentDraft.model.trim();
      if (subagentDraft.reasoningEffort) {
        cleanSub.reasoningEffort = subagentDraft.reasoningEffort;
      }

      const cleanMemModel: ThreadModelOverride = {};
      if (memoryModelDraft.harness) cleanMemModel.harness = memoryModelDraft.harness;
      if (memoryModelDraft.providerId) cleanMemModel.providerId = memoryModelDraft.providerId;
      if (memoryModelDraft.model?.trim()) cleanMemModel.model = memoryModelDraft.model.trim();
      if (memoryModelDraft.reasoningEffort) {
        cleanMemModel.reasoningEffort = memoryModelDraft.reasoningEffort;
      }

      const cleanOverrides: Record<string, ThreadModelOverride> = Object.fromEntries(
        Object.entries(roleOverridesDraft)
          .map(([k, ov]) => {
            if (!ov) return null;
            const clean: ThreadModelOverride = {};
            if (ov.harness) clean.harness = ov.harness;
            if (ov.providerId) clean.providerId = ov.providerId;
            const trimmedModel = ov.model?.trim();
            if (trimmedModel) clean.model = trimmedModel;
            if (ov.reasoningEffort) clean.reasoningEffort = ov.reasoningEffort;
            return clean.harness ||
              clean.providerId ||
              clean.model ||
              clean.reasoningEffort
              ? ([k, clean] as const)
              : null;
          })
          .filter(
            (entry): entry is readonly [string, ThreadModelOverride] =>
              entry !== null,
          ),
      );

      const ok = await onUpdateAgentConfig({
        threadOverrides: cleanOverrides,
        subagentDefaults: cleanSub,
        memoryAutomation: {
          enabled: agentConfig.memoryAutomation?.enabled !== false,
          autoExtract: agentConfig.memoryAutomation?.autoExtract !== false,
          contextTokenBudget: agentConfig.memoryAutomation?.contextTokenBudget ?? 160000,
          maxSessionTurns: agentConfig.memoryAutomation?.maxSessionTurns ?? 500,
          rotateIdleHours: agentConfig.memoryAutomation?.rotateIdleHours ?? 336,
          maxEpisodes: agentConfig.memoryAutomation?.maxEpisodes ?? 6,
          maxFacts: agentConfig.memoryAutomation?.maxFacts ?? 40,
          memoryModel: cleanMemModel,
        },
      });
      if (ok !== false) {
        onNotify("success", "分角色、Subagent 与记忆整理模型分流配置已保存");
      }
    } finally {
      setSavingRouting(false);
    }
  }, [
    agentConfig.memoryAutomation,
    memoryModelDraft,
    onNotify,
    onUpdateAgentConfig,
    roleOverridesDraft,
    routingDirty,
    savingRouting,
    subagentDraft,
  ]);

  const [fetchingCardIds, setFetchingCardIds] = useState<Record<string, boolean>>({});
  const [savingCardModelId, setSavingCardModelId] = useState<string | null>(null);
  const [activatingId, setActivatingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteProviderId, setConfirmDeleteProviderId] = useState<string | null>(null);

  // Editor Drawer state
  const [editorOpen, setEditorOpen] = useState(false);
  const [isEditingExisting, setIsEditingExisting] = useState(false);
  const [draft, setDraft] = useState<DraftProvider>(() => createBlankDraft("codex"));
  const [showApiKey, setShowApiKey] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [fetchedModels, setFetchedModels] = useState<string[]>([]);
  const [modelSearch, setModelSearch] = useState("");
  const [fetchModelsError, setFetchModelsError] = useState<string | null>(null);
  const [pasteImportOpen, setPasteImportOpen] = useState(false);
  const [pasteImportText, setPasteImportText] = useState("");

  const detectionMap = useMemo(() => {
    const map: Partial<Record<HarnessId, HarnessDetection>> = {};
    for (const h of harnesses) map[h.harness] = h;
    return map;
  }, [harnesses]);

  const harnessProviders = useMemo(
    () => providers.filter((p) => p.harness === selectedHarness),
    [providers, selectedHarness],
  );

  // Validate JSON in extraSettingsJson
  const extraJsonError = useMemo(() => {
    const raw = (draft.extraSettingsJson || "").trim();
    if (!raw) return null;
    try {
      JSON.parse(raw);
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : "JSON 语法错误";
    }
  }, [draft.extraSettingsJson]);

  useEffect(() => {
    if (!confirmDeleteProviderId) return;
    const t = window.setTimeout(() => setConfirmDeleteProviderId(null), 3500);
    return () => window.clearTimeout(t);
  }, [confirmDeleteProviderId]);

  useEffect(() => {
    if (!editorOpen && !confirmDeleteProviderId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (confirmDeleteProviderId) {
          setConfirmDeleteProviderId(null);
          return;
        }
        if (editorOpen && !savingDraft) {
          setEditorOpen(false);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editorOpen, savingDraft, confirmDeleteProviderId]);

  const handleDetectHarnesses = async () => {
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法检测本机 CLI");
      return;
    }
    setDetecting(true);
    try {
      await window.studio.detectHarnesses();
      await onAfterChange();
      onNotify("success", "已完成本机 CLI 环境重新检测");
    } catch (err) {
      onNotify("error", `检测失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setDetecting(false);
    }
  };

  const handleImportLocal = async () => {
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法导入本机配置文件");
      return;
    }
    setImporting(true);
    try {
      const res = await window.studio.importLocalProviders();
      await onAfterChange();
      setImportNotes(res.notes && res.notes.length > 0 ? res.notes : null);
      onNotify(
        "success",
        res.imported.length > 0
          ? `已从本机导入 ${res.imported.length} 个 Provider 配置`
          : "本机配置扫描完成，未发现需要新增的 Provider",
      );
    } catch (err) {
      onNotify("error", `导入失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setImporting(false);
    }
  };

  const handleSetDefaultHarness = async (harness: HarnessId, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法保存默认引擎");
      return;
    }
    const existingForHarness = providers.filter((p) => p.harness === harness);
    const preferredProviderId =
      agentConfig.activeProviderIds[harness] ||
      existingForHarness[0]?.id ||
      "";
    setActivatingId(`harness-${harness}`);
    try {
      await window.studio.selectHarnessProvider(harness, preferredProviderId);
      setSelectedHarness(harness);
      await onAfterChange();
      onNotify("success", `已将 ${HARNESS_META[harness].name} 设为默认推理引擎`);
    } catch (err) {
      onNotify("error", `切换引擎失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setActivatingId(null);
    }
  };

  const handleSelectProvider = async (provider: ProviderProfile) => {
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法切换 Provider");
      return;
    }
    setActivatingId(provider.id);
    try {
      await window.studio.selectHarnessProvider(provider.harness, provider.id);
      await onAfterChange();
      onNotify(
        "success",
        `已启用 ${HARNESS_META[provider.harness].name} · ${provider.name}`,
      );
    } catch (err) {
      onNotify("error", `启用失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setActivatingId(null);
    }
  };

  const handleTestProvider = async (provider: ProviderProfile) => {
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法测速");
      return;
    }
    setTestingIds((prev) => ({ ...prev, [provider.id]: true }));
    try {
      const result = await window.studio.testProvider(provider.id);
      setTestResults((prev) => ({ ...prev, [provider.id]: result }));
      if (result.ok) {
        onNotify("success", `${provider.name} 连通正常（${result.latencyMs} ms）`);
      } else {
        onNotify("error", `${provider.name} 连通测试失败：${result.error || "未知错误"}`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setTestResults((prev) => ({
        ...prev,
        [provider.id]: { ok: false, latencyMs: 0, error: msg },
      }));
      onNotify("error", `测速异常：${msg}`);
    } finally {
      setTestingIds((prev) => ({ ...prev, [provider.id]: false }));
    }
  };

  const handleDeleteProvider = async (provider: ProviderProfile) => {
    if (!window.studio || deletingId) return;
    setConfirmDeleteProviderId(null);
    setDeletingId(provider.id);
    try {
      await window.studio.deleteProvider(provider.id);
      await onAfterChange();
      onNotify("info", `已删除 Provider「${provider.name}」`);
    } catch (err) {
      onNotify("error", `删除失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setDeletingId(null);
    }
  };

  const handleQuickModelChange = async (provider: ProviderProfile, nextModel: string) => {
    if (!window.studio) return;
    setSavingCardModelId(provider.id);
    try {
      await window.studio.upsertProvider({
        ...provider,
        model: nextModel.trim(),
      });
      await onAfterChange();
      onNotify(
        "success",
        `已将「${provider.name}」模型切换为 ${nextModel.trim() || "默认"}`,
      );
    } catch (err) {
      onNotify("error", `切换模型失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSavingCardModelId(null);
    }
  };

  const handleFetchModelsForCard = async (provider: ProviderProfile) => {
    if (!window.studio) return;
    setFetchingCardIds((prev) => ({ ...prev, [provider.id]: true }));
    try {
      const res = await window.studio.fetchProviderModels({
        harness: provider.harness,
        providerId: provider.id,
        baseUrl: provider.baseUrl,
        apiKey: provider.apiKey,
        useSystemDefault: provider.useSystemDefault,
      });
      if (res.ok && res.models.length > 0) {
        await onAfterChange();
        onNotify("success", `已从「${provider.name}」拉取到 ${res.models.length} 个可用模型`);
      } else {
        onNotify("error", res.error || "未能获取到模型列表");
      }
    } catch (err) {
      onNotify("error", `拉取模型失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setFetchingCardIds((prev) => ({ ...prev, [provider.id]: false }));
    }
  };

  const handleFetchModelsInDraft = async () => {
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法请求远端模型接口");
      return;
    }
    setFetchingModels(true);
    setFetchModelsError(null);
    try {
      const res = await window.studio.fetchProviderModels({
        harness: draft.harness,
        providerId: isEditingExisting ? draft.id : undefined,
        baseUrl: draft.baseUrl,
        apiKey: draft.apiKey,
        useSystemDefault: draft.useSystemDefault,
      });
      if (res.ok && res.models.length > 0) {
        setFetchedModels(res.models);
        setDraft((prev) => ({
          ...prev,
          availableModels: res.models,
          model: prev.model.trim() ? prev.model : res.models[0],
        }));
        onNotify("success", `成功拉取 ${res.models.length} 个模型，点击即可选用`);
      } else {
        setFetchModelsError(res.error || "未能获取到模型列表");
        onNotify("error", res.error || "未能获取到模型列表");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setFetchModelsError(msg);
      onNotify("error", `拉取模型失败：${msg}`);
    } finally {
      setFetchingModels(false);
    }
  };

  const handleApplyPasteImport = () => {
    const raw = pasteImportText.trim();
    if (!raw) return;

    let baseUrl = "";
    let apiKey = "";
    let model = "";
    let name = "";

    if (raw.startsWith("{")) {
      try {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        const env =
          parsed.env && typeof parsed.env === "object" && !Array.isArray(parsed.env)
            ? (parsed.env as Record<string, unknown>)
            : parsed;
        const pick = (...keys: string[]): string => {
          for (const k of keys) {
            const v = env[k] ?? parsed[k];
            if (typeof v === "string" && v.trim()) return v.trim();
          }
          return "";
        };
        baseUrl = pick("ANTHROPIC_BASE_URL", "OPENAI_BASE_URL", "BASE_URL", "base_url", "baseUrl", "url");
        apiKey = pick(
          "ANTHROPIC_AUTH_TOKEN",
          "ANTHROPIC_API_KEY",
          "OPENAI_API_KEY",
          "API_KEY",
          "api_key",
          "apiKey",
          "experimental_bearer_token",
          "token",
        );
        model = pick(
          "ANTHROPIC_MODEL",
          "ANTHROPIC_DEFAULT_SONNET_MODEL",
          "OPENAI_MODEL",
          "MODEL",
          "model",
        );
        name = pick("name", "provider", "label");
      } catch {
        // Fall through to regex extraction
      }
    }

    if (!baseUrl || !apiKey || !model) {
      const matchVal = (re: RegExp): string => {
        const m = raw.match(re);
        return m?.[1]?.trim().replace(/^["']|["']$/g, "") || "";
      };
      if (!baseUrl) {
        baseUrl =
          matchVal(/(?:ANTHROPIC_BASE_URL|OPENAI_BASE_URL|BASE_URL|base_url|baseUrl)\s*[:=]\s*([^\s,;\n]+)/i) ||
          matchVal(/(https?:\/\/[^\s"'`]+)/i);
      }
      if (!apiKey) {
        apiKey = matchVal(
          /(?:ANTHROPIC_AUTH_TOKEN|ANTHROPIC_API_KEY|OPENAI_API_KEY|API_KEY|api_key|apiKey|experimental_bearer_token)\s*[:=]\s*([^\s,;\n]+)/i,
        );
      }
      if (!model) {
        model = matchVal(
          /(?:ANTHROPIC_MODEL|OPENAI_MODEL|MODEL|model)\s*[:=]\s*([^\s,;\n]+)/i,
        );
      }
    }

    if (!baseUrl && !apiKey && !model) {
      onNotify("warn", "未识别出 Base URL、API Key 或 Model，支持 JSON / .env / TOML 键值对");
      return;
    }

    setDraft((prev) => ({
      ...prev,
      useSystemDefault: false,
      name:
        prev.name.trim() ||
        name ||
        (baseUrl
          ? (() => {
              try {
                return new URL(baseUrl).hostname;
              } catch {
                return prev.name;
              }
            })()
          : prev.name),
      baseUrl: baseUrl || prev.baseUrl,
      apiKey: apiKey || prev.apiKey,
      model: model || prev.model,
    }));
    setPasteImportOpen(false);
    setPasteImportText("");
    onNotify("success", "已自动填入解析出的配置，可点击「获取模型列表」拉取该节点全部模型");
  };

  const openCreateEditor = () => {
    const blank = createBlankDraft(selectedHarness);
    setDraft(blank);
    setFetchedModels([]);
    setModelSearch("");
    setFetchModelsError(null);
    setPasteImportOpen(false);
    setPasteImportText("");
    setIsEditingExisting(false);
    setShowApiKey(false);
    setEditorOpen(true);
  };

  const openEditEditor = (p: ProviderProfile) => {
    setDraft({
      id: p.id,
      harness: p.harness,
      name: p.name,
      useSystemDefault: p.useSystemDefault,
      baseUrl: p.baseUrl || "",
      apiKey: p.apiKey || "",
      model: p.model || "",
      reasoningEffort: p.reasoningEffort || "",
      extraModels: p.extraModels
        ? {
            haiku: p.extraModels.haiku || "",
            sonnet: p.extraModels.sonnet || "",
            opus: p.extraModels.opus || "",
          }
        : p.harness === "claude"
          ? { haiku: "", sonnet: "", opus: "" }
          : undefined,
      wireApi: p.wireApi || HARNESS_META[p.harness].defaultWireApi,
      agyMode: p.agyMode || (p.harness === "agy" ? "auto" : undefined),
      extraSettingsJson: p.extraSettingsJson || "",
      availableModels: p.availableModels ? [...p.availableModels] : undefined,
      createdAt: p.createdAt,
    });
    setFetchedModels(p.availableModels ? [...p.availableModels] : []);
    setModelSearch("");
    setFetchModelsError(null);
    setPasteImportOpen(false);
    setPasteImportText("");
    setIsEditingExisting(true);
    setShowApiKey(false);
    setEditorOpen(true);
  };

  const draftCandidateModels = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    const add = (m?: string) => {
      const s = (m || "").trim();
      if (s && !seen.has(s)) {
        seen.add(s);
        out.push(s);
      }
    };
    const fetchedPool = fetchedModels.length > 0 ? fetchedModels : draft.availableModels || [];
    for (const m of fetchedPool) add(m);
    add(draft.model);
    if (fetchedPool.length === 0 && !draft.model.trim()) {
      for (const m of HARNESS_META[draft.harness].modelSuggestions) add(m);
    }
    const q = modelSearch.trim().toLowerCase();
    return q ? out.filter((m) => m.toLowerCase().includes(q)) : out;
  }, [fetchedModels, draft.availableModels, draft.model, draft.harness, modelSearch]);

  const handleSaveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法写入 Provider 配置");
      return;
    }
    if (!draft.name.trim()) {
      onNotify("warn", "请填写配置名称");
      return;
    }
    if (draft.harness === "agy" && extraJsonError) {
      onNotify("warn", `Extra Settings JSON 格式有误：${extraJsonError}`);
      return;
    }

    setSavingDraft(true);
    try {
      const cleanExtra =
        draft.harness === "claude" && draft.extraModels
          ? {
              haiku: draft.extraModels.haiku?.trim() || undefined,
              sonnet: draft.extraModels.sonnet?.trim() || undefined,
              opus: draft.extraModels.opus?.trim() || undefined,
            }
          : undefined;

      await window.studio.upsertProvider({
        ...draft,
        name: draft.name.trim(),
        baseUrl: draft.baseUrl.trim(),
        apiKey: draft.apiKey.trim(),
        model: draft.model.trim(),
        extraModels: cleanExtra,
        extraSettingsJson: draft.extraSettingsJson?.trim() || undefined,
        availableModels:
          fetchedModels.length > 0
            ? fetchedModels
            : draft.availableModels && draft.availableModels.length > 0
              ? draft.availableModels
              : undefined,
      });
      await onAfterChange();
      setEditorOpen(false);
      onNotify("success", isEditingExisting ? "Provider 配置已更新" : "已新建 Provider 配置");
    } catch (err) {
      onNotify("error", `保存 Provider 失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSavingDraft(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full bg-canvas relative">
      {/* Unified 52px Header */}
      <header className="page-header px-6 border-b border-hairline flex items-center justify-between gap-4 titlebar-drag">
        <div className="no-drag flex items-center gap-3 min-w-0">
          <h2 className="text-[15px] font-semibold text-primary truncate">
            模型与 Harness
          </h2>
        </div>

        <div className="flex items-center gap-2 shrink-0 no-drag">
          <button
            type="button"
            onClick={() => {
              const next = !agentConfig.autoFallbackProvider;
              void onUpdateAgentConfig({ autoFallbackProvider: next });
              onNotify("info", next ? "已开启限流自动切换备用源" : "已关闭限流自动切换备用源");
            }}
            className={`studio-btn h-8 px-2.5 text-[12px] border ${
              agentConfig.autoFallbackProvider
                ? "bg-[var(--emerald-soft)] border-emerald-500/35 text-emerald-tone font-medium"
                : "studio-btn-secondary text-muted"
            }`}
            title="遇到 429 / 额度用尽时自动降级切换到同引擎或另一引擎的备用 Provider"
          >
            <span>限流自动降级：{agentConfig.autoFallbackProvider ? "开" : "关"}</span>
          </button>

          <button
            type="button"
            onClick={handleDetectHarnesses}
            disabled={detecting}
            className="studio-btn studio-btn-secondary h-8 px-3 text-[12.5px]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${detecting ? "animate-spin" : ""}`} />
            <span>检测 CLI</span>
          </button>

          <button
            type="button"
            onClick={handleImportLocal}
            disabled={importing}
            className="studio-btn studio-btn-secondary h-8 px-3 text-[12.5px]"
            title="从 ~/.codex, ~/.claude, ~/.cc-switch 全部配置与本机 agy 一键导入"
          >
            {importing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5 text-accent" />
            )}
            <span>导入本机</span>
          </button>

          <button
            type="button"
            onClick={openCreateEditor}
            className="studio-btn studio-btn-primary h-8 px-3.5 text-[12.5px]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>新建 Provider</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto px-6 py-5">
        <div className="max-w-[960px] mx-auto space-y-5 pb-8">
          {/* Import Notes Callout */}
          {importNotes && importNotes.length > 0 && (
            <div className="p-3.5 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-start justify-between gap-3 animate-fade-up">
              <div className="space-y-1 text-[12.5px]">
                <div className="font-medium text-accent flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5" />
                  <span>本机配置扫描结果</span>
                </div>
                <ul className="list-disc pl-4 text-secondary space-y-0.5">
                  {importNotes.map((note, idx) => (
                    <li key={idx}>{note}</li>
                  ))}
                </ul>
              </div>
              <button
                type="button"
                onClick={() => setImportNotes(null)}
                className="text-muted hover:text-primary p-1"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Compact 3-Column Harness Switcher Bar */}
          <section className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {HARNESS_ORDER.map((harnessId) => {
              const meta = HARNESS_META[harnessId];
              const det = detectionMap[harnessId];
              const isSelectedTab = selectedHarness === harnessId && subTab === "providers";
              const isActiveHarness = agentConfig.activeHarness === harnessId;
              const count = providers.filter((p) => p.harness === harnessId).length;
              const verText = shortVersion(det?.version);

              return (
                <div
                  key={harnessId}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    setSelectedHarness(harnessId);
                    setSubTab("providers");
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedHarness(harnessId);
                      setSubTab("providers");
                    }
                  }}
                  title={det?.binaryPath || det?.authNote || meta.subtitle}
                  className={`px-4 py-3.5 rounded-2xl border text-left cursor-pointer transition-all flex flex-col justify-between gap-2.5 ${
                    isSelectedTab
                      ? "bg-surface border-[var(--accent-border)] ring-1 ring-[var(--accent-soft)] shadow-sm"
                      : "bg-surface/75 border-hairline hover:border-strong"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                          isActiveHarness
                            ? "bg-[var(--emerald-soft)] text-emerald-tone"
                            : "bg-surface-2 text-muted"
                        }`}
                      >
                        <Terminal className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[14px] font-semibold text-primary truncate">
                          {meta.name}
                        </div>
                        <div className="text-[12px] text-muted truncate">
                          {meta.subtitle}
                        </div>
                      </div>
                    </div>

                    {isActiveHarness ? (
                      <span className="px-2 py-0.5 rounded-full bg-[var(--emerald-soft)] text-emerald-tone text-[12px] font-medium shrink-0">
                        默认
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => handleSetDefaultHarness(harnessId, e)}
                        disabled={activatingId === `harness-${harnessId}`}
                        className="studio-btn studio-btn-ghost h-7 px-2.5 text-[12px] text-secondary hover:text-primary shrink-0"
                      >
                        {activatingId === `harness-${harnessId}` ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : null}
                        <span>设为默认</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-hairline text-[12px]">
                    <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          det?.installed ? "bg-emerald-500" : "bg-zinc-400"
                        }`}
                      />
                      <span className={det?.installed ? "text-secondary" : "text-faint"}>
                        {det?.installed ? "已安装" : "未安装"}
                      </span>
                      {verText && (
                        <span className="font-mono text-faint truncate">{verText}</span>
                      )}
                    </span>

                    <span className="text-muted tabular-nums shrink-0">
                      {count} 个配置
                    </span>
                  </div>
                </div>
              );
            })}
          </section>

          {/* Segmented Sub-Tab Switcher: Providers vs Role & Subagent Routing */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="studio-segment">
              <button
                type="button"
                data-active={subTab === "providers"}
                onClick={() => setSubTab("providers")}
                className="studio-segment-item"
              >
                <span>供应商配置</span>
                <span className="text-[12px] font-mono text-faint tabular-nums">
                  {harnessProviders.length}
                </span>
              </button>
              <button
                type="button"
                data-active={subTab === "routing"}
                onClick={() => setSubTab("routing")}
                className="studio-segment-item"
              >
                <span>角色与 Subagent 分流</span>
                {routingDirty && (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-amber-500"
                    title="有未保存更改"
                  />
                )}
              </button>
              <button
                type="button"
                data-active={subTab === "imagegen"}
                onClick={() => setSubTab("imagegen")}
                className="studio-segment-item"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>生图模型</span>
                {imgDirty && (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-amber-500"
                    title="有未保存更改"
                  />
                )}
              </button>
            </div>

            {subTab === "providers" && selectedHarness === "agy" && (
              <span className="text-[12.5px] text-muted">
                AGY 通过本机 <span className="font-mono text-secondary">agy login</span> 完成 Google OAuth 鉴权
              </span>
            )}

            {subTab === "imagegen" && (
              <div className="flex items-center gap-2">
                {imgDirty && (
                  <button
                    type="button"
                    onClick={() => setImgDraft(normalizeImgCfg(agentConfig.imageGen))}
                    className="studio-btn studio-btn-ghost h-8 px-2.5 text-[12.5px]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>还原</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleTestImageGen()}
                  disabled={testingImg}
                  className="studio-btn studio-btn-secondary h-8 px-3 text-[12.5px]"
                >
                  {testingImg ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Zap className="w-3.5 h-3.5 text-amber-tone" />
                  )}
                  <span>{testingImg ? "生成测试中…" : "测试生图"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveImageGen()}
                  disabled={savingImg || !imgDirty}
                  className="studio-btn studio-btn-primary h-8 px-3.5 text-[12.5px]"
                >
                  {savingImg ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>{imgDirty ? "保存生图配置" : "已保存"}</span>
                </button>
              </div>
            )}

            {subTab === "routing" && (
              <div className="flex items-center gap-2">
                {routingDirty && (
                  <button
                    type="button"
                    onClick={() => {
                      setRoleOverridesDraft(agentConfig.threadOverrides || {});
                      setSubagentDraft(agentConfig.subagentDefaults || {});
                      setMemoryModelDraft(agentConfig.memoryAutomation?.memoryModel || {});
                    }}
                    className="studio-btn studio-btn-ghost h-8 px-2.5 text-[12.5px]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>还原</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleSaveRouting}
                  disabled={savingRouting || !routingDirty}
                  className="studio-btn studio-btn-primary h-8 px-3.5 text-[12.5px]"
                >
                  {savingRouting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>{routingDirty ? "保存分流配置" : "已保存"}</span>
                </button>
              </div>
            )}
          </div>

          {/* SUB-TAB 1: Providers List */}
          {subTab === "providers" && (
            <section className="space-y-3">
              {harnessProviders.length === 0 ? (
                <div className="studio-card p-10 text-center space-y-3">
                  <p className="text-[14px] font-medium text-primary">
                    {HARNESS_META[selectedHarness].name} 暂无供应商配置
                  </p>
                  <p className="text-[13px] text-muted">
                    可以从本机一键导入现有配置，或手动新建独立隔离的供应商。
                  </p>
                  <div className="flex items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleImportLocal}
                      className="studio-btn studio-btn-secondary h-8 px-3.5 text-[12.5px]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>从本机导入</span>
                    </button>
                    <button
                      type="button"
                      onClick={openCreateEditor}
                      className="studio-btn studio-btn-primary h-8 px-3.5 text-[12.5px]"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>新建 Provider</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {harnessProviders.map((provider) => {
                    const isSelectedForHarness =
                      agentConfig.activeProviderIds[selectedHarness] === provider.id;
                    const isGlobalLive =
                      isSelectedForHarness &&
                      agentConfig.activeHarness === selectedHarness;
                    const testing = Boolean(testingIds[provider.id]);
                    const testRes = testResults[provider.id];

                    const fetchedList = (provider.availableModels || [])
                      .map((x) => x.trim())
                      .filter(Boolean);
                    const fallbackList =
                      fetchedList.length > 0
                        ? fetchedList
                        : provider.model?.trim()
                          ? [
                              provider.model.trim(),
                              provider.extraModels?.opus || "",
                              provider.extraModels?.sonnet || "",
                              provider.extraModels?.haiku || "",
                            ]
                          : HARNESS_META[provider.harness].modelSuggestions;
                    const modelChoices = Array.from(
                      new Set(
                        [...fallbackList, provider.model].filter((x): x is string =>
                          Boolean(x && x.trim()),
                        ),
                      ),
                    );
                    const isFetchingCard = Boolean(fetchingCardIds[provider.id]);
                    const isSavingModel = savingCardModelId === provider.id;
                    const endpointDisplay = provider.useSystemDefault
                      ? "继承本机 CLI 配置"
                      : provider.baseUrl ||
                        (provider.harness === "agy" ? "Google OAuth" : "默认官方节点");

                    return (
                      <div
                        key={provider.id}
                        className={`studio-card p-4 transition-all ${
                          isSelectedForHarness
                            ? "border-[var(--accent-border)]"
                            : "hover:border-strong"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          {/* Row 1 Left: Status dot + Name + Status */}
                          <div className="min-w-0 flex items-center gap-2.5 flex-wrap">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                isGlobalLive
                                  ? "bg-emerald-500"
                                  : isSelectedForHarness
                                    ? "bg-[var(--accent)]"
                                    : "bg-surface-3"
                              }`}
                            />
                            <h4 className="text-[14px] font-semibold text-primary">
                              {provider.name}
                            </h4>

                            {isGlobalLive && (
                              <span className="px-2 py-0.5 rounded-full text-[12px] font-medium bg-[var(--emerald-soft)] text-emerald-tone">
                                生效中
                              </span>
                            )}
                            {!isGlobalLive && isSelectedForHarness && (
                              <span className="px-2 py-0.5 rounded-full text-[12px] font-medium bg-[var(--accent-soft)] text-accent">
                                本引擎已选
                              </span>
                            )}
                            {provider.useSystemDefault && (
                              <span className="text-[12px] text-faint">本机默认</span>
                            )}
                          </div>

                          {/* Row 1 Right: Actions */}
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleTestProvider(provider)}
                              disabled={testing}
                              className="studio-btn studio-btn-secondary h-8 px-2.5 text-[12.5px]"
                            >
                              {testing ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-tone" />
                              ) : (
                                <Zap className="w-3.5 h-3.5 text-amber-tone" />
                              )}
                              <span>测速</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleSelectProvider(provider)}
                              disabled={activatingId === provider.id}
                              className={`studio-btn h-8 px-3 text-[12.5px] border ${
                                isGlobalLive
                                  ? "bg-[var(--emerald-soft)] border-emerald-500/25 text-emerald-tone"
                                  : "studio-btn-primary"
                              }`}
                            >
                              {activatingId === provider.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : isGlobalLive ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : null}
                              <span>{isGlobalLive ? "已启用" : "启用"}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => openEditEditor(provider)}
                              className="studio-btn studio-btn-ghost w-8 h-8 p-0"
                              title="编辑配置"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                if (confirmDeleteProviderId === provider.id) {
                                  void handleDeleteProvider(provider);
                                } else {
                                  setConfirmDeleteProviderId(provider.id);
                                }
                              }}
                              disabled={deletingId === provider.id}
                              className={`studio-btn h-8 text-[12px] ${
                                confirmDeleteProviderId === provider.id
                                  ? "px-2.5 bg-[var(--rose-soft)] text-rose-tone font-medium"
                                  : "studio-btn-ghost w-8 p-0 hover:text-rose-tone"
                              }`}
                              title={
                                confirmDeleteProviderId === provider.id
                                  ? "再次点击确认删除该配置"
                                  : "删除配置"
                              }
                            >
                              {deletingId === provider.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : confirmDeleteProviderId === provider.id ? (
                                <span>确认?</span>
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </div>

                        {/* Row 2: Inline Model Picker + Clean Endpoint + Optional Effort/Mode */}
                        <div className="mt-3 pt-3 border-t border-hairline flex flex-wrap items-center gap-x-3 gap-y-2 text-[12.5px]">
                          <div className="inline-flex items-center gap-1.5">
                            <select
                              value={provider.model || ""}
                              disabled={isSavingModel}
                              onChange={(e) => handleQuickModelChange(provider, e.target.value)}
                              className="studio-input h-8 px-2.5 text-[12.5px] font-mono text-primary max-w-[230px] cursor-pointer"
                              title="切换该供应商默认模型"
                            >
                              <option value="">（CLI 默认模型）</option>
                              {modelChoices.map((m) => (
                                <option key={m} value={m}>
                                  {m}
                                </option>
                              ))}
                            </select>

                            <button
                              type="button"
                              onClick={() => handleFetchModelsForCard(provider)}
                              disabled={isFetchingCard}
                              className="studio-btn studio-btn-ghost h-8 px-2 text-[12px] text-accent"
                              title={
                                provider.harness === "agy"
                                  ? "运行 agy models 拉取可用模型列表"
                                  : "请求该节点 /v1/models 拉取全部可用模型"
                              }
                            >
                              <RefreshCw
                                className={`w-3.5 h-3.5 ${isFetchingCard ? "animate-spin" : ""}`}
                              />
                              <span>
                                {provider.availableModels?.length
                                  ? `拉取 (${provider.availableModels.length})`
                                  : "拉取"}
                              </span>
                            </button>
                          </div>

                          <span
                            className="font-mono text-[12.5px] text-muted truncate max-w-[340px]"
                            title={provider.baseUrl || endpointDisplay}
                          >
                            {endpointDisplay}
                          </span>

                          {provider.reasoningEffort && (
                            <span className="px-2 py-0.5 rounded-md bg-surface-2 font-mono text-[12px] text-secondary">
                              {provider.reasoningEffort}
                            </span>
                          )}

                          {provider.harness === "agy" && provider.agyMode && (
                            <span className="px-2 py-0.5 rounded-md bg-surface-2 font-mono text-[12px] text-secondary">
                              {provider.agyMode}
                            </span>
                          )}

                          {provider.harness === "claude" &&
                            provider.extraModels &&
                            (provider.extraModels.haiku ||
                              provider.extraModels.sonnet ||
                              provider.extraModels.opus) && (
                              <span className="text-[12px] font-mono text-faint">
                                {[
                                  provider.extraModels.haiku && `H:${provider.extraModels.haiku}`,
                                  provider.extraModels.sonnet && `S:${provider.extraModels.sonnet}`,
                                  provider.extraModels.opus && `O:${provider.extraModels.opus}`,
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </span>
                            )}
                        </div>

                        {/* Inline Test Result Bar */}
                        {testRes && (
                          <div
                            className={`mt-3 px-3.5 py-2.5 rounded-xl border text-[12.5px] flex items-start justify-between gap-2 animate-fade-up ${
                              testRes.ok
                                ? "bg-[var(--emerald-soft)] border-emerald-500/25 text-emerald-tone"
                                : "bg-[var(--rose-soft)] border-rose-500/25 text-rose-tone"
                            }`}
                          >
                            <div className="flex items-start gap-2 min-w-0">
                              {testRes.ok ? (
                                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                              ) : (
                                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                              )}
                              <div className="min-w-0 break-words">
                                <span className="font-mono font-medium mr-2">
                                  {testRes.latencyMs} ms
                                </span>
                                <span className="text-primary">
                                  {testRes.ok
                                    ? testRes.replyPreview || "连接成功"
                                    : testRes.error || "连接失败"}
                                </span>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setTestResults((prev) => {
                                  const next = { ...prev };
                                  delete next[provider.id];
                                  return next;
                                })
                              }
                              className="opacity-70 hover:opacity-100 shrink-0"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* SUB-TAB 2: Per-Role & Background Subagent Model Routing */}
          {subTab === "routing" && (
            <section className="space-y-3.5">
              <p className="text-[13px] text-muted">
                优先级：<span className="text-secondary font-medium">单会话覆盖 &gt; 角色分流 &gt; 全局默认 ({HARNESS_META[agentConfig.activeHarness]?.name || agentConfig.activeHarness})</span>，留空自动继承上级配置。
              </p>

              <div className="space-y-3">
                {ROLE_OVERRIDE_ITEMS.map((item) => {
                  const ov = roleOverridesDraft[item.key];
                  const hasOverride = Boolean(
                    ov &&
                      (ov.harness ||
                        ov.providerId ||
                        ov.model?.trim() ||
                        ov.reasoningEffort),
                  );
                  const effectiveHarness: HarnessId =
                    ov?.harness || agentConfig.activeHarness;
                  const roleHarnessProviders = providers.filter(
                    (p) => p.harness === effectiveHarness,
                  );
                  const activeHarnessProviderId =
                    agentConfig.activeProviderIds?.[effectiveHarness];
                  const selectedProvider =
                    roleHarnessProviders.find((p) => p.id === ov?.providerId) ||
                    roleHarnessProviders.find(
                      (p) => p.id === activeHarnessProviderId,
                    ) ||
                    roleHarnessProviders[0] ||
                    null;

                  const candidateModels = Array.from(
                    new Set(
                      [
                        ...(selectedProvider?.availableModels || []),
                        selectedProvider?.model || "",
                        selectedProvider?.extraModels?.sonnet || "",
                        selectedProvider?.extraModels?.opus || "",
                        selectedProvider?.extraModels?.haiku || "",
                      ]
                        .map((m) => m.trim())
                        .filter(Boolean),
                    ),
                  );
                  const missingSelectedProvider = Boolean(
                    ov?.providerId &&
                      !roleHarnessProviders.some((p) => p.id === ov.providerId),
                  );

                  return (
                    <div key={item.key} className="studio-card p-4 space-y-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0 flex flex-wrap items-center gap-2.5">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[12.5px] font-medium shrink-0 ${item.badgeClass}`}
                          >
                            {item.role === "owner" && <Crown className="w-3.5 h-3.5" />}
                            {item.role === "friend" && (
                              <ShieldCheck className="w-3.5 h-3.5" />
                            )}
                            {item.role === "guest" && (
                              <MessageCircle className="w-3.5 h-3.5" />
                            )}
                            <span>{item.title}</span>
                          </span>
                          <span className="text-[12.5px] text-muted">
                            {item.desc}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[12px] font-medium ${
                              hasOverride
                                ? "bg-[var(--accent-soft)] text-accent"
                                : "bg-surface-2 text-muted"
                            }`}
                          >
                            {hasOverride ? "已分流" : "继承全局"}
                          </span>
                          {hasOverride && (
                            <button
                              type="button"
                              onClick={() => clearRoleOverride(item.key)}
                              className="studio-btn studio-btn-ghost h-7 px-2 text-[12px]"
                              title="清除该角色的覆盖，恢复继承全局设置"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>恢复继承</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div className="space-y-1.5">
                          <label className="text-[12.5px] text-muted">
                            引擎 Harness
                          </label>
                          <select
                            value={ov?.harness || ""}
                            onChange={(e) => {
                              const val = e.target.value as HarnessId | "";
                              const nextHarness = val || agentConfig.activeHarness;
                              const changedHarness = nextHarness !== effectiveHarness;
                              const keepProvider =
                                ov?.providerId &&
                                providers.some(
                                  (p) =>
                                    p.id === ov.providerId &&
                                    p.harness === nextHarness,
                                );
                              updateRoleOverride(item.key, {
                                harness: val || undefined,
                                providerId: keepProvider ? ov?.providerId : undefined,
                                ...(changedHarness ? { model: undefined, reasoningEffort: undefined } : {}),
                              });
                            }}
                            className="studio-input w-full h-9 px-2.5 text-[13px]"
                          >
                            <option value="">
                              继承全局 ({agentConfig.activeHarness})
                            </option>
                            <option value="codex">Codex CLI</option>
                            <option value="claude">Claude Code</option>
                            <option value="agy">Antigravity CLI</option>
                          </select>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-[12.5px] text-muted">
                            供应商 Provider
                          </label>
                          <select
                            value={ov?.providerId || ""}
                            onChange={(e) =>
                              updateRoleOverride(item.key, {
                                providerId: e.target.value || undefined,
                              })
                            }
                            className="studio-input w-full h-9 px-2.5 text-[13px]"
                          >
                            <option value="">
                              继承默认
                              {selectedProvider && !ov?.providerId
                                ? ` (${selectedProvider.name})`
                                : ""}
                            </option>
                            {missingSelectedProvider && ov?.providerId && (
                              <option value={ov.providerId}>
                                {ov.providerId} (未在列表中)
                              </option>
                            )}
                            {roleHarnessProviders.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                                {p.model ? ` · ${p.model}` : ""}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-[12.5px] text-muted">
                            模型覆盖
                          </label>
                          <ModelCombobox
                            value={ov?.model || ""}
                            onChange={(nextModel) =>
                              updateRoleOverride(item.key, {
                                model: nextModel,
                              })
                            }
                            options={candidateModels}
                            placeholder={
                              selectedProvider?.model
                                ? `默认：${selectedProvider.model}`
                                : "留空继承默认模型"
                            }
                            inheritLabel={
                              selectedProvider?.model
                                ? `继承 Provider 默认 (${selectedProvider.model})`
                                : "留空（继承 Provider 默认模型）"
                            }
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-[12.5px] text-muted">
                            推理强度
                          </label>
                          <select
                            value={ov?.reasoningEffort || ""}
                            onChange={(e) =>
                              updateRoleOverride(item.key, {
                                reasoningEffort: (e.target.value ||
                                  undefined) as ThreadModelOverride["reasoningEffort"],
                              })
                            }
                            className="studio-input w-full h-9 px-2.5 text-[13px]"
                          >
                            <option value="">
                              继承默认
                              {selectedProvider?.reasoningEffort
                                ? ` (${selectedProvider.reasoningEffort})`
                                : ""}
                            </option>
                            <option value="low">low（快速）</option>
                            <option value="medium">medium（均衡）</option>
                            <option value="high">high（深度）</option>
                            <option value="xhigh">xhigh（极深）</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  );
                })}

                {/* Default Background Subagent Engine & Model */}
                {(() => {
                  const subOv = subagentDraft;
                  const hasSubOverride = Boolean(
                    subOv &&
                      (subOv.harness ||
                        subOv.providerId ||
                        subOv.model?.trim() ||
                        subOv.reasoningEffort),
                  );
                  const subHarness: HarnessId =
                    subOv?.harness || agentConfig.activeHarness;
                  const subHarnessProviders = providers.filter(
                    (p) => p.harness === subHarness,
                  );
                  const activeSubProviderId =
                    agentConfig.activeProviderIds?.[subHarness];
                  const selectedSubProvider =
                    subHarnessProviders.find((p) => p.id === subOv?.providerId) ||
                    subHarnessProviders.find((p) => p.id === activeSubProviderId) ||
                    subHarnessProviders[0] ||
                    null;

                  const subCandidateModels = Array.from(
                    new Set(
                      [
                        ...(selectedSubProvider?.availableModels || []),
                        selectedSubProvider?.model || "",
                        selectedSubProvider?.extraModels?.opus || "",
                        selectedSubProvider?.extraModels?.sonnet || "",
                        selectedSubProvider?.extraModels?.haiku || "",
                      ]
                        .map((m) => m.trim())
                        .filter(Boolean),
                    ),
                  );
                  const missingSubProvider = Boolean(
                    subOv?.providerId &&
                      !subHarnessProviders.some((p) => p.id === subOv.providerId),
                  );

                  return (
                    <div className="studio-card p-4 space-y-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0 flex flex-wrap items-center gap-2.5">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[12.5px] font-medium shrink-0 bg-[var(--cyan-soft)] text-cyan-tone">
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>后台 Subagent</span>
                          </span>
                          <span className="text-[12.5px] text-muted">
                            画图、写代码、深搜等耗时任务自动派发到后台执行，不阻塞日常聊天
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[12px] font-mono ${
                              hasSubOverride
                                ? "bg-[var(--cyan-soft)] text-cyan-tone"
                                : "bg-surface-2 text-muted"
                            }`}
                          >
                            {hasSubOverride
                              ? [
                                  subOv?.harness || agentConfig.activeHarness,
                                  subOv?.model?.trim(),
                                  subOv?.reasoningEffort,
                                ]
                                  .filter(Boolean)
                                  .join(" · ")
                              : "继承当前会话"}
                          </span>
                          {hasSubOverride && (
                            <button
                              type="button"
                              onClick={clearSubagentDefaults}
                              className="studio-btn studio-btn-ghost h-7 px-2 text-[12px]"
                              title="恢复为继承当前会话引擎与模型"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>恢复继承</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div className="space-y-1.5">
                          <label className="text-[12.5px] text-muted">
                            默认引擎
                          </label>
                          <select
                            value={subOv?.harness || ""}
                            onChange={(e) => {
                              const val = e.target.value as HarnessId | "";
                              const nextHarness = val || agentConfig.activeHarness;
                              const changedHarness = nextHarness !== subHarness;
                              const keepProvider =
                                subOv?.providerId &&
                                providers.some(
                                  (p) =>
                                    p.id === subOv.providerId &&
                                    p.harness === nextHarness,
                                );
                              updateSubagentDefaults({
                                harness: val || undefined,
                                providerId: keepProvider ? subOv?.providerId : undefined,
                                ...(changedHarness ? { model: undefined, reasoningEffort: undefined } : {}),
                              });
                            }}
                            className="studio-input w-full h-9 px-2.5 text-[13px]"
                          >
                            <option value="">
                              继承当前会话 ({agentConfig.activeHarness})
                            </option>
                            <option value="codex">Codex CLI</option>
                            <option value="claude">Claude Code</option>
                            <option value="agy">Antigravity CLI</option>
                          </select>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-[12.5px] text-muted">
                            供应商 Provider
                          </label>
                          <select
                            value={subOv?.providerId || ""}
                            onChange={(e) =>
                              updateSubagentDefaults({
                                providerId: e.target.value || undefined,
                              })
                            }
                            className="studio-input w-full h-9 px-2.5 text-[13px]"
                          >
                            <option value="">
                              继承默认
                              {selectedSubProvider && !subOv?.providerId
                                ? ` (${selectedSubProvider.name})`
                                : ""}
                            </option>
                            {missingSubProvider && subOv?.providerId && (
                              <option value={subOv.providerId}>
                                {subOv.providerId} (未在列表中)
                              </option>
                            )}
                            {subHarnessProviders.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                                {p.model ? ` · ${p.model}` : ""}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-[12.5px] text-muted">
                            默认模型
                          </label>
                          <ModelCombobox
                            value={subOv?.model || ""}
                            onChange={(nextModel) =>
                              updateSubagentDefaults({
                                model: nextModel,
                              })
                            }
                            options={subCandidateModels}
                            placeholder={
                              selectedSubProvider?.model
                                ? `默认：${selectedSubProvider.model}`
                                : "留空继承默认模型"
                            }
                            inheritLabel={
                              selectedSubProvider?.model
                                ? `继承 Provider 默认 (${selectedSubProvider.model})`
                                : "留空（继承 Provider 默认模型）"
                            }
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-[12.5px] text-muted">
                            推理强度
                          </label>
                          <select
                            value={subOv?.reasoningEffort || ""}
                            onChange={(e) =>
                              updateSubagentDefaults({
                                reasoningEffort: (e.target.value ||
                                  undefined) as ThreadModelOverride["reasoningEffort"],
                              })
                            }
                            className="studio-input w-full h-9 px-2.5 text-[13px]"
                          >
                            <option value="">
                              继承默认
                              {selectedSubProvider?.reasoningEffort
                                ? ` (${selectedSubProvider.reasoningEffort})`
                                : ""}
                            </option>
                            <option value="low">low（快速）</option>
                            <option value="medium">medium（均衡）</option>
                            <option value="high">high（深度）</option>
                            <option value="xhigh">xhigh（极深）</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Dedicated Lightweight Memory Extraction & Compaction Model */}
                {(() => {
                  const memOv = memoryModelDraft;
                  const hasMemOverride = Boolean(
                    memOv &&
                      (memOv.harness ||
                        memOv.providerId ||
                        memOv.model?.trim() ||
                        memOv.reasoningEffort),
                  );
                  const memHarness: HarnessId =
                    memOv?.harness || agentConfig.activeHarness;
                  const memHarnessProviders = providers.filter(
                    (p) => p.harness === memHarness,
                  );
                  const activeMemProviderId =
                    agentConfig.activeProviderIds?.[memHarness];
                  const selectedMemProvider =
                    memHarnessProviders.find((p) => p.id === memOv?.providerId) ||
                    memHarnessProviders.find((p) => p.id === activeMemProviderId) ||
                    memHarnessProviders[0] ||
                    null;

                  const memCandidateModels = Array.from(
                    new Set(
                      [
                        ...(selectedMemProvider?.availableModels || []),
                        selectedMemProvider?.model || "",
                        selectedMemProvider?.extraModels?.haiku || "",
                        selectedMemProvider?.extraModels?.sonnet || "",
                        selectedMemProvider?.extraModels?.opus || "",
                      ]
                        .map((m) => m.trim())
                        .filter(Boolean),
                    ),
                  );
                  const missingMemProvider = Boolean(
                    memOv?.providerId &&
                      !memHarnessProviders.some((p) => p.id === memOv.providerId),
                  );

                  return (
                    <div className="studio-card p-4 space-y-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0 flex flex-wrap items-center gap-2.5">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[12.5px] font-medium shrink-0 bg-[var(--accent-soft)] text-accent">
                            <Brain className="w-3.5 h-3.5" />
                            <span>记忆整理与归并</span>
                          </span>
                          <span className="text-[12.5px] text-muted">
                            负责睡眠期事实提炼、过期记忆清理与超长前情归并；留空时自动将重模型降档为轻量模式
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[12px] font-mono ${
                              hasMemOverride
                                ? "bg-[var(--accent-soft)] text-accent"
                                : "bg-surface-2 text-muted"
                            }`}
                          >
                            {hasMemOverride
                              ? [
                                  memOv?.harness || agentConfig.activeHarness,
                                  memOv?.model?.trim(),
                                  memOv?.reasoningEffort,
                                ]
                                  .filter(Boolean)
                                  .join(" · ")
                              : "自动轻量降档"}
                          </span>
                          {hasMemOverride && (
                            <button
                              type="button"
                              onClick={clearMemoryModelDraft}
                              className="studio-btn studio-btn-ghost h-7 px-2 text-[12px]"
                              title="恢复为自动轻量降档策略"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>恢复自动</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div className="space-y-1.5">
                          <label className="text-[12.5px] text-muted">
                            默认引擎
                          </label>
                          <select
                            value={memOv?.harness || ""}
                            onChange={(e) => {
                              const val = e.target.value as HarnessId | "";
                              const nextHarness = val || agentConfig.activeHarness;
                              const changedHarness = nextHarness !== memHarness;
                              const keepProvider =
                                memOv?.providerId &&
                                providers.some(
                                  (p) =>
                                    p.id === memOv.providerId &&
                                    p.harness === nextHarness,
                                );
                              updateMemoryModelDraft({
                                harness: val || undefined,
                                providerId: keepProvider ? memOv?.providerId : undefined,
                                ...(changedHarness ? { model: undefined, reasoningEffort: undefined } : {}),
                              });
                            }}
                            className="studio-input w-full h-9 px-2.5 text-[13px]"
                          >
                            <option value="">
                              自动跟随会话并降档
                            </option>
                            <option value="codex">Codex CLI</option>
                            <option value="claude">Claude Code</option>
                            <option value="agy">Antigravity CLI</option>
                          </select>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-[12.5px] text-muted">
                            供应商 Provider
                          </label>
                          <select
                            value={memOv?.providerId || ""}
                            onChange={(e) =>
                              updateMemoryModelDraft({
                                providerId: e.target.value || undefined,
                              })
                            }
                            className="studio-input w-full h-9 px-2.5 text-[13px]"
                          >
                            <option value="">
                              继承默认
                              {selectedMemProvider && !memOv?.providerId
                                ? ` (${selectedMemProvider.name})`
                                : ""}
                            </option>
                            {missingMemProvider && memOv?.providerId && (
                              <option value={memOv.providerId}>
                                {memOv.providerId} (未在列表中)
                              </option>
                            )}
                            {memHarnessProviders.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                                {p.model ? ` · ${p.model}` : ""}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-[12.5px] text-muted">
                            整理模型
                          </label>
                          <ModelCombobox
                            value={memOv?.model || ""}
                            onChange={(nextModel) =>
                              updateMemoryModelDraft({
                                model: nextModel,
                              })
                            }
                            options={memCandidateModels}
                            placeholder="留空自动轻量降档（推荐）"
                            inheritLabel="留空（自动轻量降档）"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-[12.5px] text-muted">
                            推理强度
                          </label>
                          <select
                            value={memOv?.reasoningEffort || ""}
                            onChange={(e) =>
                              updateMemoryModelDraft({
                                reasoningEffort: (e.target.value ||
                                  undefined) as ThreadModelOverride["reasoningEffort"],
                              })
                            }
                            className="studio-input w-full h-9 px-2.5 text-[13px]"
                          >
                            <option value="">自动（默认 low）</option>
                            <option value="low">low（快速推荐）</option>
                            <option value="medium">medium（均衡）</option>
                            <option value="high">high（深度）</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </section>
          )}

          {/* SUB-TAB 3: Dedicated Image Generation Model & Gateway */}
          {subTab === "imagegen" && (
            <section className="space-y-4">
              <p className="text-[13px] text-muted">
                跨引擎独立生图服务：无论主聊天或 Subagent 切换到 Codex / Claude / AGY，文生图、P 图及「AI 生成自定义桌面灵宠」均统一走此配置。
              </p>

              {/* Enable & Model Defaults Card */}
              <div className="studio-card p-5 space-y-4">
                <div className="flex items-center justify-between gap-4 pb-3 border-b border-hairline">
                  <div className="min-w-0">
                    <div className="text-[14px] font-semibold text-primary">启用本机生图与 P 图能力</div>
                    <div className="text-[12.5px] text-muted mt-0.5">
                      开启后 Owner / Friend 聊天与桌面灵宠 AI 定制均可自动调用下方生图模型
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={imgDraft.enabled !== false}
                    onClick={() =>
                      setImgDraft((prev) => ({ ...prev, enabled: !(prev.enabled !== false) }))
                    }
                    className={`w-10 h-[22px] rounded-full p-[3px] transition-colors shrink-0 ${
                      imgDraft.enabled !== false ? "bg-emerald-500" : "bg-surface-3"
                    }`}
                  >
                    <span
                      className={`block w-4 h-4 rounded-full bg-white shadow transform transition-transform ${
                        imgDraft.enabled !== false ? "translate-x-[18px]" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="text-[12.5px] text-muted">生图模型</label>
                    <ModelCombobox
                      value={imgDraft.model || ""}
                      onChange={(val) => setImgDraft((prev) => ({ ...prev, model: val }))}
                      options={imageModelOptions}
                      placeholder="gpt-image-2.6-sunburst"
                      inheritLabel="默认 (gpt-image-2.6-sunburst)"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[12.5px] text-muted">默认尺寸</label>
                    <select
                      value={imgDraft.defaultSize || "1024x1024"}
                      onChange={(e) =>
                        setImgDraft((prev) => ({
                          ...prev,
                          defaultSize: e.target.value as ImageGenConfig["defaultSize"],
                        }))
                      }
                      className="studio-input w-full h-9 px-2.5 text-[13px]"
                    >
                      <option value="1024x1024">1024×1024（方图）</option>
                      <option value="1536x1024">1536×1024（横图）</option>
                      <option value="1024x1536">1024×1536（竖图）</option>
                      <option value="auto">auto（自动）</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[12.5px] text-muted">默认画质</label>
                    <select
                      value={imgDraft.defaultQuality || "medium"}
                      onChange={(e) =>
                        setImgDraft((prev) => ({
                          ...prev,
                          defaultQuality: e.target.value as ImageGenConfig["defaultQuality"],
                        }))
                      }
                      className="studio-input w-full h-9 px-2.5 text-[13px]"
                    >
                      <option value="low">low（快速省费）</option>
                      <option value="medium">medium（均衡推荐）</option>
                      <option value="high">high（高清细节）</option>
                      <option value="auto">auto（自动）</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Independent Gateway & Credentials Card */}
              <div className="studio-card p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[14px] font-semibold text-primary">
                      独立生图 API 网关与密钥
                    </div>
                    <div className="text-[12px] text-muted mt-0.5">
                      支持 MLSys 流式网关及任意 OpenAI 兼容生图接口（`/v1/images/generations` & `/edits`）；留空自动继承当前激活 Codex Provider 或 `~/.codex/config.toml`
                    </div>
                  </div>
                  {(imgDraft.baseUrl || imgDraft.apiKey) && (
                    <button
                      type="button"
                      onClick={() =>
                        setImgDraft((prev) => ({ ...prev, baseUrl: "", apiKey: "" }))
                      }
                      className="studio-btn studio-btn-ghost h-7 px-2.5 text-[12px] text-muted"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>留空继承默认</span>
                    </button>
                  )}
                </div>

                {reusableImageProviders.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[12px] text-muted mr-1">一键复用已有供应商：</span>
                    {reusableImageProviders.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setImgDraft((prev) => ({
                            ...prev,
                            baseUrl: p.baseUrl || "",
                            apiKey: p.apiKey || "",
                          }));
                          onNotify("info", `已将「${p.name}」的网关与密钥填入草稿，点击保存生效`);
                        }}
                        className="px-2.5 py-1 rounded-full border border-hairline bg-surface-2/60 hover:border-strong text-[12px] text-secondary hover:text-primary transition-colors"
                      >
                        {p.name}
                      </button>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <label className="space-y-1.5 text-[12.5px] text-muted">
                    <span>Base URL（留空继承默认）</span>
                    <input
                      type="text"
                      value={imgDraft.baseUrl || ""}
                      onChange={(e) =>
                        setImgDraft((prev) => ({ ...prev, baseUrl: e.target.value }))
                      }
                      placeholder="https://api.mlsys.online/v1 或 https://api.openai.com/v1"
                      className="studio-input w-full h-9 px-3 font-mono text-[12.5px] text-primary"
                    />
                  </label>

                  <label className="space-y-1.5 text-[12.5px] text-muted">
                    <span>API Key（留空继承默认）</span>
                    <div className="relative">
                      <input
                        type={showImgApiKey ? "text" : "password"}
                        value={imgDraft.apiKey || ""}
                        onChange={(e) =>
                          setImgDraft((prev) => ({ ...prev, apiKey: e.target.value }))
                        }
                        placeholder="sk-...（仅存于本机 0600 权限文件）"
                        className="studio-input w-full h-9 pl-3 pr-9 font-mono text-[12.5px] text-primary"
                      />
                      <button
                        type="button"
                        onClick={() => setShowImgApiKey((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-primary"
                        aria-label={showImgApiKey ? "隐藏密钥" : "显示密钥"}
                      >
                        {showImgApiKey ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </label>
                </div>

                {/* Live Image Gen Test Result Card */}
                {imgTestResult && (
                  <div
                    className={`p-3.5 rounded-xl border flex items-center gap-3.5 ${
                      imgTestResult.ok
                        ? "bg-[var(--emerald-soft)]/50 border-emerald-500/35"
                        : "bg-[var(--rose-soft)]/60 border-rose-500/35"
                    }`}
                  >
                    {imgTestResult.ok && imgTestResult.previewDataUrl ? (
                      <img
                        src={imgTestResult.previewDataUrl}
                        alt="生图测试预览"
                        onClick={() =>
                          setImgTestLightbox({
                            url: imgTestResult.previewDataUrl!,
                            name: `${imgTestResult.model || "imagegen"}-test.png`,
                          })
                        }
                        className="w-16 h-16 rounded-lg object-cover border border-hairline shrink-0 bg-white cursor-zoom-in hover:brightness-95 transition"
                        title="点击查看大图 / 复制 / 另存"
                      />
                    ) : imgTestResult.ok ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-tone shrink-0" />
                    ) : (
                      <AlertCircle className="w-5 h-5 text-rose-tone shrink-0" />
                    )}
                    <div className="min-w-0 flex-1 text-[12.5px]">
                      <div
                        className={`font-medium ${
                          imgTestResult.ok ? "text-emerald-tone" : "text-rose-tone"
                        }`}
                      >
                        {imgTestResult.ok
                          ? `生图连通测试通过 · ${imgTestResult.model} (${(imgTestResult.latencyMs / 1000).toFixed(1)}s)`
                          : `生图测试失败 · ${imgTestResult.model}`}
                      </div>
                      {imgTestResult.error && (
                        <div className="text-[12px] text-secondary mt-1 break-all">
                          {imgTestResult.error}
                        </div>
                      )}
                      {imgTestResult.ok && imgTestResult.previewDataUrl && (
                        <div className="flex items-center gap-2 mt-2">
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await window.studio?.copyImage?.({
                                dataUrl: imgTestResult.previewDataUrl,
                              });
                              if (res?.ok) onNotify("success", "已复制测试图片到剪贴板");
                              else onNotify("error", res?.error || "复制图片失败");
                            }}
                            className="studio-btn studio-btn-secondary h-7 px-2.5 text-[11.5px]"
                          >
                            <Copy className="w-3 h-3" />
                            <span>复制图片</span>
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await window.studio?.saveLocalFileAs?.({
                                dataUrl: imgTestResult.previewDataUrl,
                                defaultName: `${imgTestResult.model || "imagegen"}-test.png`,
                              });
                              if (res?.ok && res.filePath) {
                                onNotify("success", `已保存到 ${res.filePath}`);
                              } else if (res && !res.canceled && res.error) {
                                onNotify("error", res.error);
                              }
                            }}
                            className="studio-btn studio-btn-secondary h-7 px-2.5 text-[11.5px]"
                          >
                            <Download className="w-3 h-3" />
                            <span>另存为</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      </div>

      {/* Slide-over Provider Editor Drawer */}
      {editorOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[var(--bg-backdrop)] backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (!savingDraft && e.target === e.currentTarget) {
              setEditorOpen(false);
            }
          }}
        >
          <form
            onSubmit={handleSaveDraft}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[480px] h-full bg-surface border-l border-strong flex flex-col animate-fade-up"
            style={{ boxShadow: "var(--shadow-modal)" }}
          >
            {/* Drawer Header */}
            <div className="px-5 py-4 border-b border-hairline flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <h3 className="text-[15px] font-semibold text-primary">
                  {isEditingExisting ? "编辑 Provider" : "新建 Provider"}
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-accent text-[12px] font-medium">
                  {HARNESS_META[draft.harness].name}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="studio-btn studio-btn-ghost w-8 h-8 p-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              {/* Harness Selector when creating new Provider */}
              {!isEditingExisting && (
                <div className="space-y-1.5">
                  <label className="text-[12.5px] font-medium text-secondary">
                    目标 Harness 引擎
                  </label>
                  <div className="studio-segment w-full grid grid-cols-3">
                    {HARNESS_ORDER.map((hId) => (
                      <button
                        key={hId}
                        type="button"
                        data-active={draft.harness === hId}
                        onClick={() => {
                          const meta = HARNESS_META[hId];
                          setDraft((prev) => ({
                            ...prev,
                            harness: hId,
                            useSystemDefault: hId === "agy",
                            baseUrl: prev.baseUrl || meta.defaultBaseUrl,
                            wireApi: meta.defaultWireApi,
                            extraModels:
                              hId === "claude"
                                ? prev.extraModels || { haiku: "", sonnet: "", opus: "" }
                                : undefined,
                            agyMode: hId === "agy" ? prev.agyMode || "auto" : undefined,
                          }));
                          setFetchedModels([]);
                          setFetchModelsError(null);
                        }}
                        className="studio-segment-item !py-1.5 !text-[12.5px]"
                      >
                        {HARNESS_META[hId].shortName}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Quick Paste Import Helper */}
              {draft.harness !== "agy" && (
                <div className="rounded-xl border border-hairline bg-surface-2/40 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setPasteImportOpen((v) => !v)}
                    className="w-full px-3.5 py-2.5 flex items-center justify-between text-[12.5px] text-secondary hover:text-primary transition-colors"
                  >
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <Download className="w-3.5 h-3.5 text-accent" />
                      <span>粘贴导入 JSON / .env / TOML</span>
                    </span>
                    <span className="text-muted text-[12px]">
                      {pasteImportOpen ? "收起" : "展开"}
                    </span>
                  </button>
                  {pasteImportOpen && (
                    <div className="px-3.5 pb-3.5 space-y-2 border-t border-hairline pt-2.5">
                      <textarea
                        rows={3}
                        value={pasteImportText}
                        onChange={(e) => setPasteImportText(e.target.value)}
                        placeholder={
                          "BASE_URL=https://api.example.com/v1\nAPI_KEY=sk-xxxx\nMODEL=gpt-5.4"
                        }
                        className="studio-input w-full px-3 py-2 text-[12.5px] font-mono resize-y"
                      />
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={handleApplyPasteImport}
                          className="studio-btn studio-btn-primary h-8 px-3 text-[12px]"
                        >
                          解析并填入
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Name */}
              <div className="space-y-1.5">
                <label className="text-[12.5px] font-medium text-secondary">
                  配置名称
                </label>
                <input
                  type="text"
                  required
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder={`例如：${HARNESS_META[draft.harness].name} 主力节点`}
                  className="studio-input w-full h-9 px-3 text-[13px]"
                />
              </div>

              {/* System Default Toggle */}
              <div className="p-3.5 rounded-xl bg-surface-2/60 border border-hairline flex items-start justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-[13px] font-medium text-primary">
                    使用本机系统默认配置
                  </div>
                  <p className="text-[12px] text-muted leading-relaxed">
                    开启时复用本机 CLI 凭据；关闭后可独立设置 Base URL 与 API Key。
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.useSystemDefault}
                  onClick={() =>
                    setDraft({ ...draft, useSystemDefault: !draft.useSystemDefault })
                  }
                  className={`w-10 h-5 rounded-full p-0.5 transition-colors shrink-0 mt-0.5 ${
                    draft.useSystemDefault ? "bg-[var(--accent)]" : "bg-surface-3"
                  }`}
                >
                  <span
                    className={`block w-4 h-4 rounded-full bg-white shadow transform transition-transform ${
                      draft.useSystemDefault ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              {/* AGY OAuth Note */}
              {draft.harness === "agy" && (
                <div className="p-3 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-start gap-2.5 text-[12.5px] text-secondary">
                  <Shield className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                  <p className="leading-relaxed">
                    Antigravity CLI 通过本机{" "}
                    <span className="font-mono text-primary">agy login</span> Google OAuth 鉴权，通常无需填写 API Key。
                  </p>
                </div>
              )}

              {/* Connection Credentials */}
              {!draft.useSystemDefault ? (
                <div className="space-y-3.5 pt-1">
                  <div className="space-y-1.5">
                    <label className="text-[12.5px] font-medium text-secondary">
                      Base URL {draft.harness === "agy" && "（可选）"}
                    </label>
                    <input
                      type="text"
                      value={draft.baseUrl}
                      onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
                      placeholder={HARNESS_META[draft.harness].defaultBaseUrl || "https://..."}
                      className="studio-input w-full h-9 px-3 text-[13px] font-mono"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[12.5px] font-medium text-secondary">
                        API Key {draft.harness === "agy" && "（可选）"}
                      </label>
                      <span className="text-[12px] text-faint">本地 0600 加密权限存储</span>
                    </div>
                    <div className="relative">
                      <input
                        type={showApiKey ? "text" : "password"}
                        value={draft.apiKey}
                        onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
                        placeholder="sk-..."
                        className="studio-input w-full h-9 pl-3 pr-9 text-[13px] font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowApiKey((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-primary"
                        aria-label={showApiKey ? "隐藏 API Key" : "显示 API Key"}
                      >
                        {showApiKey ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-3.5 rounded-xl border border-dashed border-hairline text-[12.5px] text-muted space-y-1">
                  <p className="text-secondary font-medium">
                    继承本机系统凭据
                  </p>
                  <p className="leading-relaxed">
                    鉴权读取{" "}
                    <span className="font-mono text-primary">
                      {draft.harness === "codex"
                        ? "~/.codex/config.toml"
                        : draft.harness === "claude"
                          ? "~/.claude/settings.json"
                          : "agy login OAuth"}
                    </span>
                    ，仍可在下方指定具体模型与推理强度。
                  </p>
                </div>
              )}

              {/* Model Selection + Live Fetch */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[12.5px] font-medium text-secondary">
                    默认模型
                  </label>
                  <button
                    type="button"
                    onClick={handleFetchModelsInDraft}
                    disabled={fetchingModels}
                    className="studio-btn studio-btn-secondary h-7 px-2.5 text-[12px] text-accent"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${fetchingModels ? "animate-spin" : ""}`} />
                    <span>
                      {fetchingModels
                        ? "拉取中…"
                        : draft.harness === "agy"
                          ? "拉取 AGY 模型"
                          : "获取模型列表"}
                    </span>
                  </button>
                </div>

                <input
                  type="text"
                  value={draft.model}
                  onChange={(e) => setDraft({ ...draft, model: e.target.value })}
                  placeholder="留空则使用 CLI 默认模型"
                  className="studio-input w-full h-9 px-3 text-[13px] font-mono"
                />

                {fetchModelsError && (
                  <p className="text-[12px] text-rose-tone leading-relaxed break-all">
                    {fetchModelsError}
                  </p>
                )}

                {fetchedModels.length > 8 && (
                  <input
                    type="text"
                    value={modelSearch}
                    onChange={(e) => setModelSearch(e.target.value)}
                    placeholder={`筛选已拉取的 ${fetchedModels.length} 个模型…`}
                    className="studio-input w-full h-8 px-2.5 text-[12.5px]"
                  />
                )}

                <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto p-1.5 rounded-xl bg-surface-2/40 border border-hairline">
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, model: "" })}
                    className={`px-2.5 py-1 rounded-lg text-[12px] font-mono transition-colors ${
                      !draft.model.trim()
                        ? "bg-[var(--accent-soft)] text-accent font-medium"
                        : "bg-surface text-muted hover:text-primary"
                    }`}
                  >
                    CLI 默认
                  </button>
                  {draftCandidateModels.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setDraft({ ...draft, model: m })}
                      className={`px-2.5 py-1 rounded-lg text-[12px] font-mono transition-colors ${
                        draft.model === m
                          ? "bg-[var(--accent-soft)] text-accent font-medium"
                          : "bg-surface text-muted hover:text-primary"
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              {/* Harness-specific options */}
              <div className="space-y-4">
                {draft.harness === "codex" && !draft.useSystemDefault && (
                  <div className="space-y-1.5">
                    <label className="text-[12.5px] font-medium text-secondary">
                      Wire API 协议
                    </label>
                    <div className="studio-segment w-full grid grid-cols-2">
                      {(["responses", "chat"] as const).map((w) => (
                        <button
                          key={w}
                          type="button"
                          data-active={(draft.wireApi || "responses") === w}
                          onClick={() => setDraft({ ...draft, wireApi: w })}
                          className="studio-segment-item !py-1.5 !text-[12.5px] font-mono"
                        >
                          {w}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-[12.5px] font-medium text-secondary">
                    推理强度 (Reasoning Effort)
                  </label>
                  <div className="studio-segment w-full grid grid-cols-5">
                    {EFFORT_OPTIONS.map((opt) => (
                      <button
                        key={opt.value || "default"}
                        type="button"
                        data-active={draft.reasoningEffort === opt.value}
                        onClick={() =>
                          setDraft({ ...draft, reasoningEffort: opt.value })
                        }
                        className="studio-segment-item !py-1.5 !px-1 !text-[12px] font-mono"
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {draft.harness === "claude" && !draft.useSystemDefault && (
                  <div className="p-3.5 rounded-xl bg-surface-2/50 border border-hairline space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-[12.5px] font-medium text-primary">
                        Haiku / Sonnet / Opus 模型映射（可选）
                      </div>
                      {draft.model.trim() && (
                        <button
                          type="button"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              extraModels: {
                                haiku: draft.model.trim(),
                                sonnet: draft.model.trim(),
                                opus: draft.model.trim(),
                              },
                            })
                          }
                          className="text-[12px] text-accent hover:underline"
                        >
                          全部套用主模型
                        </button>
                      )}
                    </div>
                    <div className="space-y-2">
                      {(
                        [
                          { key: "haiku", label: "Haiku", ph: "claude-haiku-4-5" },
                          { key: "sonnet", label: "Sonnet", ph: "claude-sonnet-4-6" },
                          { key: "opus", label: "Opus", ph: "claude-opus-4-6" },
                        ] as const
                      ).map((item) => (
                        <div key={item.key} className="grid grid-cols-[72px_1fr] items-center gap-2">
                          <span className="text-[12.5px] text-muted">{item.label}</span>
                          <input
                            type="text"
                            value={draft.extraModels?.[item.key] || ""}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                extraModels: {
                                  ...draft.extraModels,
                                  [item.key]: e.target.value,
                                },
                              })
                            }
                            placeholder={item.ph}
                            className="studio-input h-8 px-2.5 text-[12.5px] font-mono"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {draft.harness === "agy" && (
                  <>
                    <div className="space-y-1.5">
                      <label className="text-[12.5px] font-medium text-secondary">
                        AGY Mode
                      </label>
                      <div className="studio-segment w-full grid grid-cols-3">
                        {(["auto", "accept-edits", "plan"] as const).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            data-active={(draft.agyMode || "auto") === mode}
                            onClick={() => setDraft({ ...draft, agyMode: mode })}
                            className="studio-segment-item !py-1.5 !text-[12px] font-mono"
                          >
                            {mode}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-[12.5px] font-medium text-secondary">
                          Extra Settings JSON
                        </label>
                        {extraJsonError ? (
                          <span className="text-[12px] text-rose-tone">JSON 语法无效</span>
                        ) : (draft.extraSettingsJson || "").trim() ? (
                          <span className="text-[12px] text-emerald-tone">JSON 有效</span>
                        ) : null}
                      </div>
                      <textarea
                        rows={3}
                        value={draft.extraSettingsJson || ""}
                        onChange={(e) =>
                          setDraft({ ...draft, extraSettingsJson: e.target.value })
                        }
                        placeholder='{"temperature": 0.7}'
                        className="studio-input w-full px-3 py-2 text-[12.5px] font-mono resize-y"
                      />
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Drawer Footer */}
            <div className="px-5 py-3.5 border-t border-hairline flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="studio-btn studio-btn-ghost h-8 px-3.5 text-[12.5px]"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={savingDraft}
                className="studio-btn studio-btn-primary h-8 px-4 text-[12.5px]"
              >
                {savingDraft && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>保存配置</span>
              </button>
            </div>
          </form>
        </div>
      )}

      <MediaLightbox
        media={imgTestLightbox}
        onClose={() => setImgTestLightbox(null)}
        onNotify={onNotify}
      />
    </div>
  );
};
