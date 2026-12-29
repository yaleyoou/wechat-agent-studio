import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Cpu,
  Crown,
  Download,
  Eye,
  EyeOff,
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
  ProviderProfile,
  ProviderTestResult,
  ThreadModelOverride,
  ThreadRole,
} from "@shared/types";
import { ModelCombobox } from "./ModelCombobox";

interface HarnessPanelProps {
  agentConfig: AgentConfig;
  providers: ProviderProfile[];
  harnesses: HarnessDetection[];
  onAfterChange: () => Promise<void>;
  onUpdateAgentConfig: (patch: Partial<AgentConfig>) => Promise<void>;
  onNotify: (level: "info" | "success" | "warn" | "error", text: string) => void;
}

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
    desc: "全工作区与跨会话工具调度，适合分配主力旗舰模型",
    badgeClass:
      "bg-amber-500/15 border-amber-500/35 text-amber-600 dark:text-amber-400",
  },
  {
    key: "role:friend",
    role: "friend",
    title: "信任好友 Friend",
    desc: "日常高频聊天、生图与查资料，可按需指定均衡或拟人模型",
    badgeClass:
      "bg-emerald-500/15 border-emerald-500/30 text-emerald-600 dark:text-emerald-400",
  },
  {
    key: "role:guest",
    role: "guest",
    title: "纯聊天 Guest",
    desc: "群聊与只读闲聊，可切至更快更省的轻量引擎或模型",
    badgeClass:
      "bg-slate-500/15 border-slate-500/30 text-slate-600 dark:text-slate-300",
  },
];

const HARNESS_META: Record<
  HarnessId,
  {
    name: string;
    subtitle: string;
    defaultWireApi: ProviderProfile["wireApi"];
    defaultBaseUrl: string;
    modelSuggestions: string[];
  }
> = {
  codex: {
    name: "Codex CLI",
    subtitle: "OpenAI Responses / Codex CLI",
    defaultWireApi: "responses",
    defaultBaseUrl: "https://api.openai.com/v1",
    modelSuggestions: ["gpt-5.4", "gpt-5.3-codex", "o3", "gpt-5"],
  },
  claude: {
    name: "Claude Code (CC)",
    subtitle: "Anthropic Messages / Claude CLI",
    defaultWireApi: "anthropic",
    defaultBaseUrl: "https://api.anthropic.com",
    modelSuggestions: ["claude-sonnet-4-6", "claude-opus-4-6", "claude-haiku-4-5"],
  },
  agy: {
    name: "Antigravity CLI (AGY)",
    subtitle: "Google OAuth / AGY CLI",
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

export const HarnessPanel: React.FC<HarnessPanelProps> = ({
  agentConfig,
  providers,
  harnesses,
  onAfterChange,
  onUpdateAgentConfig,
  onNotify,
}) => {
  const [selectedHarness, setSelectedHarness] = useState<HarnessId>(
    agentConfig.activeHarness || "codex",
  );
  const [detecting, setDetecting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importNotes, setImportNotes] = useState<string[] | null>(null);
  const [testingIds, setTestingIds] = useState<Record<string, boolean>>({});
  const [testResults, setTestResults] = useState<Record<string, ProviderTestResult>>({});

  // Role & Background Subagent routing draft state
  const [roleOverridesDraft, setRoleOverridesDraft] = useState<
    Record<string, ThreadModelOverride>
  >(agentConfig.threadOverrides || {});
  const [subagentDraft, setSubagentDraft] = useState<ThreadModelOverride>(
    agentConfig.subagentDefaults || {},
  );
  const [savingRouting, setSavingRouting] = useState(false);

  useEffect(() => {
    setRoleOverridesDraft(agentConfig.threadOverrides || {});
  }, [agentConfig.threadOverrides]);

  useEffect(() => {
    setSubagentDraft(agentConfig.subagentDefaults || {});
  }, [agentConfig.subagentDefaults]);

  const routingDirty = useMemo(
    () =>
      JSON.stringify(roleOverridesDraft) !==
        JSON.stringify(agentConfig.threadOverrides || {}) ||
      JSON.stringify(subagentDraft) !==
        JSON.stringify(agentConfig.subagentDefaults || {}),
    [
      roleOverridesDraft,
      subagentDraft,
      agentConfig.threadOverrides,
      agentConfig.subagentDefaults,
    ],
  );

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

      await onUpdateAgentConfig({
        threadOverrides: cleanOverrides,
        subagentDefaults: cleanSub,
      });
      onNotify("success", "分角色与后台 Subagent 模型分流配置已保存");
    } finally {
      setSavingRouting(false);
    }
  }, [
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
    if (!editorOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setEditorOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editorOpen]);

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
    if (!window.studio) return;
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

    // Try JSON first (e.g. cc-switch / claude settings.json / custom object)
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

    // Fallback: .env / TOML / freeform key=value lines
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
      name: prev.name.trim() || name || (baseUrl ? (() => {
        try {
          return new URL(baseUrl).hostname;
        } catch {
          return prev.name;
        }
      })() : prev.name),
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
      {/* Top Header with macOS drag region */}
      <header className="min-h-[54px] px-6 py-2 border-b border-hairline flex items-center justify-between gap-4 titlebar-drag shrink-0">
        <div className="no-drag min-w-0">
          <h2 className="text-[14.5px] font-semibold text-primary">
            模型与 Harness 管理
          </h2>
          <p className="text-[11.5px] text-muted truncate">
            独立隔离切换 Codex CLI / Claude Code / Antigravity CLI 供应商配置，类似 cc-switch
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 no-drag">
          <button
            type="button"
            onClick={handleDetectHarnesses}
            disabled={detecting}
            className="studio-btn studio-btn-secondary px-2.5 py-1.5 text-[12px]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${detecting ? "animate-spin" : ""}`} />
            <span>检测 CLI</span>
          </button>

          <button
            type="button"
            onClick={handleImportLocal}
            disabled={importing}
            className="studio-btn studio-btn-secondary px-2.5 py-1.5 text-[12px]"
            title="从 ~/.codex, ~/.claude, ~/.cc-switch 全部配置与本机 agy 一键导入"
          >
            {importing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5 text-indigo-400" />
            )}
            <span>导入本机 / cc-switch</span>
          </button>

          <button
            type="button"
            onClick={openCreateEditor}
            className="studio-btn studio-btn-primary px-3 py-1.5 text-[12px]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>新建 Provider</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
        {/* Import Notes Callout */}
        {importNotes && importNotes.length > 0 && (
          <div className="p-3.5 rounded-xl bg-indigo-500/10 border border-indigo-500/25 flex items-start justify-between gap-3 animate-fade-up">
            <div className="space-y-1 text-[12px]">
              <div className="font-medium text-indigo-400 flex items-center gap-1.5">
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

        {/* 3 Harness Cards Side-by-Side */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {HARNESS_ORDER.map((harnessId) => {
            const meta = HARNESS_META[harnessId];
            const det = detectionMap[harnessId];
            const isSelectedTab = selectedHarness === harnessId;
            const isActiveHarness = agentConfig.activeHarness === harnessId;
            const count = providers.filter((p) => p.harness === harnessId).length;

            return (
              <div
                key={harnessId}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedHarness(harnessId)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelectedHarness(harnessId);
                  }
                }}
                className={`p-4 rounded-xl border text-left cursor-pointer transition-all flex flex-col justify-between gap-3 ${
                  isSelectedTab
                    ? "bg-surface border-indigo-500/50 ring-1 ring-indigo-500/20 shadow-sm"
                    : "bg-surface/70 border-hairline hover:border-strong"
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center border shrink-0 ${
                          isActiveHarness
                            ? "bg-emerald-500/12 border-emerald-500/30 text-emerald-500"
                            : "bg-surface-2 border-hairline text-muted"
                        }`}
                      >
                        <Terminal className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-semibold text-primary truncate">
                          {meta.name}
                        </div>
                        <div className="text-[11px] text-muted truncate">
                          {meta.subtitle}
                        </div>
                      </div>
                    </div>

                    {isActiveHarness && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 border border-emerald-500/25 text-[10.5px] font-medium shrink-0">
                        当前默认
                      </span>
                    )}
                  </div>

                  {/* CLI Detection Badge */}
                  <div className="p-2 rounded-lg bg-surface-2/80 border border-hairline space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            det?.installed ? "bg-emerald-500" : "bg-zinc-500"
                          }`}
                        />
                        <span className={det?.installed ? "text-primary" : "text-muted"}>
                          {det?.installed ? "CLI 已安装" : "未检测到 CLI"}
                        </span>
                      </span>
                      {det?.version && (
                        <span className="font-mono text-[10.5px] text-muted truncate max-w-[130px]">
                          {det.version}
                        </span>
                      )}
                    </div>
                    <div
                      className="text-[10.5px] font-mono text-faint truncate"
                      title={det?.binaryPath || det?.authNote || ""}
                    >
                      {det?.binaryPath || det?.authNote || "请确认 CLI 已加入 PATH"}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-hairline">
                  <span className="text-[11px] text-muted font-mono">
                    {count} 个 Provider
                  </span>

                  {isActiveHarness ? (
                    <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-emerald-500">
                      <Check className="w-3.5 h-3.5" />
                      <span>默认推理引擎</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => handleSetDefaultHarness(harnessId, e)}
                      disabled={activatingId === `harness-${harnessId}`}
                      className="studio-btn studio-btn-secondary px-2.5 py-1 text-[11.5px]"
                    >
                      {activatingId === `harness-${harnessId}` && (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      )}
                      <span>设为当前默认引擎</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </section>

        {/* Provider Cards List for Selected Harness */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-indigo-400" />
              <h3 className="text-[13.5px] font-semibold text-primary">
                {HARNESS_META[selectedHarness].name} · Provider 列表
              </h3>
              <span className="px-1.5 py-0.5 rounded bg-surface-2 border border-hairline text-[11px] font-mono text-muted">
                {harnessProviders.length}
              </span>
            </div>

            {selectedHarness === "agy" && (
              <span className="text-[11.5px] text-muted">
                AGY 通过本机 <span className="font-mono text-secondary">agy login</span> Google OAuth 鉴权
              </span>
            )}
          </div>

          {harnessProviders.length === 0 ? (
            <div className="studio-card p-10 text-center space-y-3">
              <p className="text-[13px] font-medium text-primary">
                当前 {HARNESS_META[selectedHarness].name} 暂无 Provider 配置
              </p>
              <p className="text-[12px] text-muted">
                你可以一键从本机配置文件导入，或手动新建一个隔离的 Provider。
              </p>
              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleImportLocal}
                  className="studio-btn studio-btn-secondary px-3 py-1.5 text-[12px]"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>从本机导入</span>
                </button>
                <button
                  type="button"
                  onClick={openCreateEditor}
                  className="studio-btn studio-btn-primary px-3 py-1.5 text-[12px]"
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

                return (
                  <div
                    key={provider.id}
                    className={`studio-card p-4 transition-all ${
                      isSelectedForHarness
                        ? "border-indigo-500/40"
                        : "hover:border-strong"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      {/* Left Info */}
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              isGlobalLive
                                ? "bg-emerald-500"
                                : isSelectedForHarness
                                  ? "bg-indigo-400"
                                  : "bg-surface-3"
                            }`}
                          />
                          <h4 className="text-[13.5px] font-semibold text-primary">
                            {provider.name}
                          </h4>

                          <span className="px-1.5 py-0.5 rounded text-[10.5px] font-medium bg-surface-2 border border-hairline text-muted">
                            {provider.useSystemDefault
                              ? "本机系统默认配置"
                              : "独立隔离配置"}
                          </span>

                          {isGlobalLive && (
                            <span className="px-1.5 py-0.5 rounded text-[10.5px] font-medium bg-emerald-500/15 text-emerald-500">
                              正在生效
                            </span>
                          )}
                          {!isGlobalLive && isSelectedForHarness && (
                            <span className="px-1.5 py-0.5 rounded text-[10.5px] font-medium bg-indigo-500/15 text-indigo-400">
                              本引擎已启用
                            </span>
                          )}
                        </div>

                        {/* Mono Spec Chips + Inline Model Selector */}
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[11.5px] font-mono text-muted">
                          <span className="truncate max-w-[300px]" title={provider.baseUrl}>
                            <span className="text-faint">Base URL: </span>
                            <span className="text-secondary">
                              {provider.useSystemDefault
                                ? "继承本机 CLI 配置"
                                : provider.baseUrl || (provider.harness === "agy" ? "Google OAuth" : "默认")}
                            </span>
                          </span>

                          {/* Direct Model Picker right on Provider Card */}
                          {(() => {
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
                                [
                                  ...fallbackList,
                                  provider.model,
                                ].filter((x): x is string => Boolean(x && x.trim())),
                              ),
                            );
                            const isFetchingCard = Boolean(fetchingCardIds[provider.id]);
                            const isSavingModel = savingCardModelId === provider.id;
                            return (
                              <span className="inline-flex items-center gap-1.5">
                                <span className="text-faint">Model:</span>
                                <select
                                  value={provider.model || ""}
                                  disabled={isSavingModel}
                                  onChange={(e) => handleQuickModelChange(provider, e.target.value)}
                                  className="studio-input px-2 py-0.5 text-[11.5px] font-mono text-primary max-w-[220px] cursor-pointer"
                                  title="直接切换该 Provider 使用的模型"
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
                                  className="studio-btn studio-btn-ghost px-1.5 py-0.5 text-[10.5px] text-indigo-400 hover:text-indigo-300"
                                  title={
                                    provider.harness === "agy"
                                      ? "运行 agy models 拉取可用模型列表"
                                      : "请求该节点 /v1/models 拉取全部可用模型"
                                  }
                                >
                                  <RefreshCw
                                    className={`w-3 h-3 ${isFetchingCard ? "animate-spin" : ""}`}
                                  />
                                  <span>
                                    {provider.availableModels?.length
                                      ? `拉取(${provider.availableModels.length})`
                                      : "拉取模型"}
                                  </span>
                                </button>
                              </span>
                            );
                          })()}

                          {provider.reasoningEffort && (
                            <span>
                              <span className="text-faint">Effort: </span>
                              <span className="px-1.5 py-0.5 rounded bg-surface-2 text-secondary text-[10.5px]">
                                {provider.reasoningEffort}
                              </span>
                            </span>
                          )}

                          {provider.harness === "agy" && provider.agyMode && (
                            <span>
                              <span className="text-faint">Mode: </span>
                              <span className="px-1.5 py-0.5 rounded bg-surface-2 text-secondary text-[10.5px]">
                                {provider.agyMode}
                              </span>
                            </span>
                          )}

                          {provider.harness === "claude" &&
                            provider.extraModels &&
                            (provider.extraModels.haiku ||
                              provider.extraModels.sonnet ||
                              provider.extraModels.opus) && (
                              <span className="text-[11px] text-faint">
                                映射:{" "}
                                {[
                                  provider.extraModels.haiku && `H=${provider.extraModels.haiku}`,
                                  provider.extraModels.sonnet && `S=${provider.extraModels.sonnet}`,
                                  provider.extraModels.opus && `O=${provider.extraModels.opus}`,
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </span>
                            )}
                        </div>
                      </div>

                      {/* Right Actions */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleTestProvider(provider)}
                          disabled={testing}
                          className="studio-btn studio-btn-secondary px-2.5 py-1.5 text-[12px]"
                        >
                          {testing ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
                          ) : (
                            <Zap className="w-3.5 h-3.5 text-amber-400" />
                          )}
                          <span>连通性测速</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleSelectProvider(provider)}
                          disabled={activatingId === provider.id}
                          className={`studio-btn px-3 py-1.5 text-[12px] border ${
                            isGlobalLive
                              ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-500"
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
                          onClick={() => handleDeleteProvider(provider)}
                          disabled={deletingId === provider.id}
                          className="studio-btn studio-btn-ghost w-8 h-8 p-0 hover:text-rose-400"
                          title="删除配置"
                        >
                          {deletingId === provider.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Inline Test Result Bar */}
                    {testRes && (
                      <div
                        className={`mt-3 px-3 py-2 rounded-lg border text-[12px] flex items-start justify-between gap-2 animate-fade-up ${
                          testRes.ok
                            ? "bg-emerald-500/10 border-emerald-500/25 text-emerald-400"
                            : "bg-rose-500/10 border-rose-500/25 text-rose-400"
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
                            <span className="text-primary/90">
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

        {/* Per-Role & Background Subagent Model Routing */}
        <section className="studio-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-hairline">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-indigo-400" />
              <h3 className="text-[13.5px] font-semibold text-primary">
                按角色分流与后台 Subagent 模型配置
              </h3>
              <span className="px-2 py-0.5 rounded bg-surface-2 border border-hairline text-[11px] font-mono text-muted">
                全局默认：{HARNESS_META[agentConfig.activeHarness]?.name || agentConfig.activeHarness}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {routingDirty && (
                <button
                  type="button"
                  onClick={() => {
                    setRoleOverridesDraft(agentConfig.threadOverrides || {});
                    setSubagentDraft(agentConfig.subagentDefaults || {});
                  }}
                  className="studio-btn studio-btn-ghost px-2.5 py-1 text-[11.5px]"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>还原</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleSaveRouting}
                disabled={savingRouting || !routingDirty}
                className="studio-btn studio-btn-primary px-3 py-1.5 text-[12px]"
              >
                {savingRouting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>{routingDirty ? "保存分流配置" : "已保存"}</span>
              </button>
            </div>
          </div>

          <p className="text-[11.5px] text-muted leading-relaxed">
            优先级：<span className="font-mono text-secondary">单会话覆盖 &gt; 角色分流覆盖 &gt; 全局引擎</span>。留空字段自动继承上级默认配置。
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
                <div
                  key={item.key}
                  className="p-3.5 rounded-xl bg-surface-2/45 border border-hairline space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10.5px] font-mono font-medium shrink-0 ${item.badgeClass}`}
                      >
                        {item.role === "owner" && <Crown className="w-3 h-3" />}
                        {item.role === "friend" && (
                          <ShieldCheck className="w-3 h-3" />
                        )}
                        {item.role === "guest" && (
                          <MessageCircle className="w-3 h-3" />
                        )}
                        <span>{item.title}</span>
                      </span>
                      <span className="text-[11.5px] text-muted">
                        {item.desc}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded text-[10.5px] font-mono border ${
                          hasOverride
                            ? "bg-indigo-500/12 border-indigo-500/30 text-indigo-400"
                            : "bg-surface border-hairline text-faint"
                        }`}
                      >
                        {hasOverride ? "已分流覆盖" : "继承全局"}
                      </span>
                      {hasOverride && (
                        <button
                          type="button"
                          onClick={() => clearRoleOverride(item.key)}
                          className="studio-btn studio-btn-ghost px-2 py-1 text-[11px]"
                          title="清除该角色的引擎/Provider/模型覆盖，恢复继承全局设置"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>恢复继承</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    <div className="space-y-1">
                      <label className="text-[11px] text-muted">
                        引擎 Harness
                      </label>
                      <select
                        value={ov?.harness || ""}
                        onChange={(e) => {
                          const val = e.target.value as HarnessId | "";
                          const nextHarness = val || agentConfig.activeHarness;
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
                          });
                        }}
                        className="studio-input w-full px-2.5 py-1.5 text-[12px]"
                      >
                        <option value="">
                          继承全局引擎 ({agentConfig.activeHarness})
                        </option>
                        <option value="codex">Codex (codex)</option>
                        <option value="claude">Claude Code (claude)</option>
                        <option value="agy">Antigravity (agy)</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] text-muted">
                        Provider（可选）
                      </label>
                      <select
                        value={ov?.providerId || ""}
                        onChange={(e) =>
                          updateRoleOverride(item.key, {
                            providerId: e.target.value || undefined,
                          })
                        }
                        className="studio-input w-full px-2.5 py-1.5 text-[12px]"
                      >
                        <option value="">
                          继承默认 Provider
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

                    <div className="space-y-1">
                      <label className="text-[11px] text-muted">
                        Model 覆盖（可选）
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
                            : "留空继承 Provider 模型"
                        }
                        inheritLabel={
                          selectedProvider?.model
                            ? `继承 Provider 默认 (${selectedProvider.model})`
                            : "留空（继承 Provider 默认模型）"
                        }
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] text-muted">
                        推理强度 (effort)
                      </label>
                      <select
                        value={ov?.reasoningEffort || ""}
                        onChange={(e) =>
                          updateRoleOverride(item.key, {
                            reasoningEffort: (e.target.value ||
                              undefined) as ThreadModelOverride["reasoningEffort"],
                          })
                        }
                        className="studio-input w-full px-2.5 py-1.5 text-[12px]"
                      >
                        <option value="">
                          继承 Provider
                          {selectedProvider?.reasoningEffort
                            ? ` (${selectedProvider.reasoningEffort})`
                            : ""}
                        </option>
                        <option value="low">low（快速/省额度）</option>
                        <option value="medium">medium（均衡）</option>
                        <option value="high">high（深度思考）</option>
                        <option value="xhigh">xhigh（极深推理）</option>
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
                <div className="p-3.5 rounded-xl bg-cyan-500/[0.04] border border-cyan-500/25 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10.5px] font-mono font-medium shrink-0 bg-cyan-500/15 border-cyan-500/35 text-cyan-600 dark:text-cyan-400">
                        <Sparkles className="w-3 h-3" />
                        <span>后台 Subagent 默认配置</span>
                      </span>
                      <span className="text-[11.5px] text-muted">
                        聊天未指定模型时使用此配置；主人聊天里说“用 6.3 astra / 用 claude / 用 gemini neon high 帮我…”会动态派生对应模型
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded text-[10.5px] font-mono border ${
                          hasSubOverride
                            ? "bg-cyan-500/12 border-cyan-500/30 text-cyan-600 dark:text-cyan-400"
                            : "bg-surface border-hairline text-faint"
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
                          className="studio-btn studio-btn-ghost px-2 py-1 text-[11px]"
                          title="恢复为继承当前会话引擎与模型"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>恢复继承</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    <div className="space-y-1">
                      <label className="text-[11px] text-muted">
                        默认 Subagent 引擎
                      </label>
                      <select
                        value={subOv?.harness || ""}
                        onChange={(e) => {
                          const val = e.target.value as HarnessId | "";
                          const nextHarness = val || agentConfig.activeHarness;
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
                          });
                        }}
                        className="studio-input w-full px-2.5 py-1.5 text-[12px]"
                      >
                        <option value="">
                          继承当前会话引擎 ({agentConfig.activeHarness})
                        </option>
                        <option value="codex">Codex (codex)</option>
                        <option value="claude">Claude Code (claude)</option>
                        <option value="agy">Antigravity (agy)</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] text-muted">
                        Provider（可选）
                      </label>
                      <select
                        value={subOv?.providerId || ""}
                        onChange={(e) =>
                          updateSubagentDefaults({
                            providerId: e.target.value || undefined,
                          })
                        }
                        className="studio-input w-full px-2.5 py-1.5 text-[12px]"
                      >
                        <option value="">
                          继承该引擎默认 Provider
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

                    <div className="space-y-1">
                      <label className="text-[11px] text-muted">
                        默认 Model（如 gpt-6.2-sol）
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
                            : "如 gpt-6.2-sol / gpt-6.3-astra"
                        }
                        inheritLabel={
                          selectedSubProvider?.model
                            ? `继承 Provider 默认 (${selectedSubProvider.model})`
                            : "留空（继承 Provider 默认模型）"
                        }
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] text-muted">
                        推理强度 (effort)
                      </label>
                      <select
                        value={subOv?.reasoningEffort || ""}
                        onChange={(e) =>
                          updateSubagentDefaults({
                            reasoningEffort: (e.target.value ||
                              undefined) as ThreadModelOverride["reasoningEffort"],
                          })
                        }
                        className="studio-input w-full px-2.5 py-1.5 text-[12px]"
                      >
                        <option value="">
                          继承 Provider
                          {selectedSubProvider?.reasoningEffort
                            ? ` (${selectedSubProvider.reasoningEffort})`
                            : ""}
                        </option>
                        <option value="low">low（快速/省额度）</option>
                        <option value="medium">medium（均衡）</option>
                        <option value="high">high（深度思考）</option>
                        <option value="xhigh">xhigh（极深推理）</option>
                      </select>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        </section>
      </div>

      {/* Slide-over Provider Editor Drawer */}
      {editorOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[2px]"
          onClick={() => setEditorOpen(false)}
        >
          <form
            onSubmit={handleSaveDraft}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[470px] h-full bg-surface border-l border-strong flex flex-col animate-fade-up"
            style={{ boxShadow: "var(--shadow-modal)" }}
          >
            {/* Drawer Header */}
            <div className="px-5 py-4 border-b border-hairline flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <h3 className="text-[14.5px] font-semibold text-primary">
                  {isEditingExisting ? "编辑 Provider" : "新建 Provider"}
                </h3>
                <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-400 text-[11px] font-mono font-medium">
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
                  <label className="text-[12px] font-medium text-secondary">
                    目标 Harness 引擎
                  </label>
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-surface-2 border border-hairline">
                    {HARNESS_ORDER.map((hId) => (
                      <button
                        key={hId}
                        type="button"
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
                        className={`py-1.5 px-2 rounded-md text-[11.5px] font-medium transition-colors ${
                          draft.harness === hId
                            ? "bg-surface text-primary shadow-sm"
                            : "text-muted hover:text-primary"
                        }`}
                      >
                        {hId === "codex" ? "Codex CLI" : hId === "claude" ? "Claude Code" : "AGY"}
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
                    className="w-full px-3.5 py-2 flex items-center justify-between text-[11.5px] text-secondary hover:text-primary transition-colors"
                  >
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <Download className="w-3.5 h-3.5 text-indigo-400" />
                      <span>快速粘贴导入 Base URL / API Key（支持 JSON / .env / TOML）</span>
                    </span>
                    <span className="text-faint">{pasteImportOpen ? "收起" : "展开"}</span>
                  </button>
                  {pasteImportOpen && (
                    <div className="px-3.5 pb-3 space-y-2 border-t border-hairline pt-2.5">
                      <textarea
                        rows={3}
                        value={pasteImportText}
                        onChange={(e) => setPasteImportText(e.target.value)}
                        placeholder={
                          '粘贴示例：\nBASE_URL=https://api.example.com/v1\nAPI_KEY=sk-xxxx\nMODEL=gpt-5.4\n（或直接粘贴 settings.json / config.toml 片段）'
                        }
                        className="studio-input w-full px-2.5 py-2 text-[11.5px] font-mono resize-y"
                      />
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={handleApplyPasteImport}
                          className="studio-btn studio-btn-primary px-3 py-1 text-[11.5px]"
                        >
                          解析并自动填入
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Name */}
              <div className="space-y-1.5">
                <label className="text-[12px] font-medium text-secondary">
                  配置名称
                </label>
                <input
                  type="text"
                  required
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder={`例如：${HARNESS_META[draft.harness].name} 主力节点`}
                  className="studio-input w-full px-3 py-2 text-[12.5px]"
                />
              </div>

              {/* System Default Toggle */}
              <div className="p-3.5 rounded-xl bg-surface-2/70 border border-hairline flex items-start justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-[12.5px] font-medium text-primary">
                    使用本机系统默认配置
                  </div>
                  <p className="text-[11.5px] text-muted leading-relaxed">
                    开启时直接复用本机默认 CLI 凭据与配置；关闭后解锁独立隔离的 Base URL、API Key 与模型参数。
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
                    draft.useSystemDefault ? "bg-indigo-500" : "bg-surface-3"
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
                <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-start gap-2.5 text-[11.5px] text-secondary">
                  <Shield className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
                  <p className="leading-relaxed">
                    Antigravity CLI (AGY) 通过本机 Google OAuth（终端执行{" "}
                    <span className="font-mono text-primary">agy login</span>
                    ）完成登录鉴权，一般无需单独配置 API Key。
                  </p>
                </div>
              )}

              {/* Connection Credentials (Unlocked when useSystemDefault is OFF) */}
              {!draft.useSystemDefault ? (
                <div className="space-y-4 pt-1">
                  {/* Base URL */}
                  <div className="space-y-1.5">
                    <label className="text-[12px] font-medium text-secondary">
                      Base URL {draft.harness === "agy" && "（可选）"}
                    </label>
                    <input
                      type="text"
                      value={draft.baseUrl}
                      onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
                      placeholder={HARNESS_META[draft.harness].defaultBaseUrl || "https://..."}
                      className="studio-input w-full px-3 py-2 text-[12.5px] font-mono"
                    />
                  </div>

                  {/* API Key with Eye Toggle */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[12px] font-medium text-secondary">
                        API Key {draft.harness === "agy" && "（AGY 默认 OAuth 可留空）"}
                      </label>
                      <span className="text-[10.5px] text-faint">本地 0600 受保护存储</span>
                    </div>
                    <div className="relative">
                      <input
                        type={showApiKey ? "text" : "password"}
                        value={draft.apiKey}
                        onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
                        placeholder="sk-..."
                        className="studio-input w-full pl-3 pr-9 py-2 text-[12.5px] font-mono"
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
                <div className="p-3.5 rounded-xl border border-dashed border-hairline text-[12px] text-muted space-y-1">
                  <p className="text-secondary font-medium">
                    当前为「本机系统默认凭据」模式
                  </p>
                  <p className="leading-relaxed">
                    鉴权直接继承{" "}
                    <span className="font-mono text-primary">
                      {draft.harness === "codex"
                        ? "~/.codex/config.toml"
                        : draft.harness === "claude"
                          ? "~/.claude/settings.json"
                          : "agy login OAuth"}
                    </span>
                    ，但仍可在下方自由拉取并指定具体模型与推理强度。
                  </p>
                </div>
              )}

              {/* Model Selection + Live Fetch (ALWAYS available, even in System Default mode) */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[12px] font-medium text-secondary">
                    Model（可手动输入，或点右侧实时拉取）
                  </label>
                  <button
                    type="button"
                    onClick={handleFetchModelsInDraft}
                    disabled={fetchingModels}
                    className="studio-btn studio-btn-secondary px-2.5 py-1 text-[11.5px] text-indigo-400"
                  >
                    <RefreshCw className={`w-3 h-3 ${fetchingModels ? "animate-spin" : ""}`} />
                    <span>
                      {fetchingModels
                        ? "拉取中..."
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
                  placeholder="留空则使用 CLI 默认模型，或从下方列表选择"
                  className="studio-input w-full px-3 py-2 text-[12.5px] font-mono"
                />

                {fetchModelsError && (
                  <p className="text-[11.5px] text-rose-400 leading-relaxed break-all">
                    {fetchModelsError}
                  </p>
                )}

                {fetchedModels.length > 8 && (
                  <input
                    type="text"
                    value={modelSearch}
                    onChange={(e) => setModelSearch(e.target.value)}
                    placeholder={`筛选已拉取的 ${fetchedModels.length} 个模型...`}
                    className="studio-input w-full px-2.5 py-1.5 text-[11.5px]"
                  />
                )}

                <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto p-1 rounded-lg bg-surface-2/40 border border-hairline">
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, model: "" })}
                    className={`px-2 py-0.5 rounded text-[11px] font-mono border transition-colors ${
                      !draft.model.trim()
                        ? "bg-indigo-500/15 border-indigo-500/35 text-indigo-400"
                        : "bg-surface-2 border-hairline text-muted hover:text-primary"
                    }`}
                  >
                    CLI 默认
                  </button>
                  {draftCandidateModels.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setDraft({ ...draft, model: m })}
                      className={`px-2 py-0.5 rounded text-[11px] font-mono border transition-colors ${
                        draft.model === m
                          ? "bg-indigo-500/15 border-indigo-500/35 text-indigo-400"
                          : "bg-surface-2 border-hairline text-muted hover:text-primary"
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              {/* Harness-specific options (ALWAYS editable) */}
              <div className="space-y-4">
                {draft.harness === "codex" && (
                  <>
                    {!draft.useSystemDefault && (
                      <div className="space-y-1.5">
                        <label className="text-[12px] font-medium text-secondary">
                          Wire API 协议
                        </label>
                        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-surface-2 border border-hairline">
                          {(["responses", "chat"] as const).map((w) => (
                            <button
                              key={w}
                              type="button"
                              onClick={() => setDraft({ ...draft, wireApi: w })}
                              className={`py-1.5 rounded-md text-[12px] font-mono transition-colors ${
                                (draft.wireApi || "responses") === w
                                  ? "bg-surface text-primary shadow-sm"
                                  : "text-muted hover:text-primary"
                              }`}
                            >
                              {w}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <label className="text-[12px] font-medium text-secondary">
                        Reasoning Effort
                      </label>
                      <div className="grid grid-cols-5 gap-1 p-1 rounded-lg bg-surface-2 border border-hairline">
                        {EFFORT_OPTIONS.map((opt) => (
                          <button
                            key={opt.value || "default"}
                            type="button"
                            onClick={() =>
                              setDraft({ ...draft, reasoningEffort: opt.value })
                            }
                            className={`py-1.5 rounded-md text-[11.5px] font-mono transition-colors ${
                              draft.reasoningEffort === opt.value
                                ? "bg-surface text-primary shadow-sm"
                                : "text-muted hover:text-primary"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                {draft.harness === "claude" && (
                  <>
                    <div className="space-y-1.5">
                      <label className="text-[12px] font-medium text-secondary">
                        Reasoning Effort
                      </label>
                      <div className="grid grid-cols-5 gap-1 p-1 rounded-lg bg-surface-2 border border-hairline">
                        {EFFORT_OPTIONS.map((opt) => (
                          <button
                            key={opt.value || "default"}
                            type="button"
                            onClick={() =>
                              setDraft({ ...draft, reasoningEffort: opt.value })
                            }
                            className={`py-1.5 rounded-md text-[11.5px] font-mono transition-colors ${
                              draft.reasoningEffort === opt.value
                                ? "bg-surface text-primary shadow-sm"
                                : "text-muted hover:text-primary"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {!draft.useSystemDefault && (
                      <div className="p-3.5 rounded-xl bg-surface-2/50 border border-hairline space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-[12px] font-medium text-primary">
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
                              className="text-[11px] text-indigo-400 hover:underline"
                            >
                              全部套用主模型
                            </button>
                          )}
                        </div>
                        <div className="space-y-2">
                          {(
                            [
                              { key: "haiku", label: "Haiku 映射", ph: "claude-haiku-4-5" },
                              { key: "sonnet", label: "Sonnet 映射", ph: "claude-sonnet-4-6" },
                              { key: "opus", label: "Opus 映射", ph: "claude-opus-4-6" },
                            ] as const
                          ).map((item) => (
                            <div key={item.key} className="grid grid-cols-[90px_1fr] items-center gap-2">
                              <span className="text-[11.5px] text-muted">{item.label}</span>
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
                                className="studio-input px-2.5 py-1.5 text-[12px] font-mono"
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}

                {draft.harness === "agy" && (
                  <>
                    <div className="space-y-1.5">
                      <label className="text-[12px] font-medium text-secondary">
                        Reasoning Effort
                      </label>
                      <div className="grid grid-cols-5 gap-1 p-1 rounded-lg bg-surface-2 border border-hairline">
                        {EFFORT_OPTIONS.map((opt) => (
                          <button
                            key={opt.value || "default"}
                            type="button"
                            onClick={() =>
                              setDraft({ ...draft, reasoningEffort: opt.value })
                            }
                            className={`py-1.5 rounded-md text-[11.5px] font-mono transition-colors ${
                              draft.reasoningEffort === opt.value
                                ? "bg-surface text-primary shadow-sm"
                                : "text-muted hover:text-primary"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[12px] font-medium text-secondary">
                        AGY Mode
                      </label>
                      <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-surface-2 border border-hairline">
                        {(["auto", "accept-edits", "plan"] as const).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => setDraft({ ...draft, agyMode: mode })}
                            className={`py-1.5 rounded-md text-[11.5px] font-mono transition-colors ${
                              (draft.agyMode || "auto") === mode
                                ? "bg-surface text-primary shadow-sm"
                                : "text-muted hover:text-primary"
                            }`}
                          >
                            {mode}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-[12px] font-medium text-secondary">
                          Extra Settings JSON
                        </label>
                        {extraJsonError ? (
                          <span className="text-[11px] text-rose-400">JSON 语法无效</span>
                        ) : (draft.extraSettingsJson || "").trim() ? (
                          <span className="text-[11px] text-emerald-500">JSON 有效</span>
                        ) : null}
                      </div>
                      <textarea
                        rows={3}
                        value={draft.extraSettingsJson || ""}
                        onChange={(e) =>
                          setDraft({ ...draft, extraSettingsJson: e.target.value })
                        }
                        placeholder='{"temperature": 0.7}'
                        className="studio-input w-full px-3 py-2 text-[12px] font-mono resize-y"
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
                className="studio-btn studio-btn-ghost px-3.5 py-1.5 text-[12.5px]"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={savingDraft}
                className="studio-btn studio-btn-primary px-4 py-1.5 text-[12.5px]"
              >
                {savingDraft && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>保存配置</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
