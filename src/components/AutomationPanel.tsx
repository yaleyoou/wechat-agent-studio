import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bell,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cpu,
  Crown,
  Eye,
  EyeOff,
  Heart,
  Image as ImageIcon,
  Laptop,
  Loader2,
  MessageCircle,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Sliders,
  Sparkles,
  X,
} from "lucide-react";
import type {
  AgentConfig,
  HarnessId,
  ProviderProfile,
  ThreadModelOverride,
  ThreadRole,
  WeChatChat,
  WeChatMoment,
} from "@shared/types";
import { RBAC_META, RBAC_OPTIONS, type RbacRoleState } from "./ChatWorkbench";

interface AutomationPanelProps {
  agentConfig: AgentConfig;
  chats: WeChatChat[];
  providers?: ProviderProfile[];
  onUpdateAgentConfig: (patch: Partial<AgentConfig>) => Promise<void>;
  onNotify: (level: "info" | "success" | "warn" | "error", text: string) => void;
}

const HARNESS_LABELS: Record<HarnessId, string> = {
  codex: "Codex CLI",
  claude: "Claude Code",
  agy: "Antigravity (agy)",
};

const ROLE_OVERRIDE_ITEMS: Array<{
  key: string;
  role: ThreadRole;
  title: string;
  badge: string;
  desc: string;
  badgeClass: string;
}> = [
  {
    key: "role:owner",
    role: "owner",
    title: "主人 Owner",
    badge: "Owner",
    desc: "全工作区与跨会话工具调度，适合分配主力旗舰模型",
    badgeClass:
      "bg-amber-500/15 border-amber-500/35 text-amber-600 dark:text-amber-400",
  },
  {
    key: "role:friend",
    role: "friend",
    title: "信任好友 Friend",
    badge: "Friend",
    desc: "日常高频聊天、生图与查资料，可按需指定均衡或拟人模型",
    badgeClass:
      "bg-emerald-500/15 border-emerald-500/30 text-emerald-600 dark:text-emerald-400",
  },
  {
    key: "role:guest",
    role: "guest",
    title: "纯聊天 Guest",
    badge: "Guest",
    desc: "群聊与只读闲聊，可切至更快更省的轻量引擎或模型",
    badgeClass:
      "bg-slate-500/15 border-slate-500/30 text-slate-600 dark:text-slate-300",
  },
];

const IMAGE_MODEL_PRESETS = [
  "gpt-image-2.6-sunburst",
  "gpt-image-2.6-flare",
  "gpt-image-2.5-sunburst",
  "gpt-image-2",
];

function formatHourValue(h: number): string {
  const clamped = Math.max(0, Math.min(24, Number.isFinite(h) ? h : 0));
  const whole = Math.floor(clamped);
  const mins = Math.round((clamped - whole) * 60);
  return `${String(whole).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

function formatMomentTime(ts?: number | null): string {
  if (!ts) return "";
  const ms = ts < 1e12 ? ts * 1000 : ts;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return "";
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${m}/${day} ${hh}:${mm}`;
}

interface SwitchRowProps {
  title: string;
  desc?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

const SwitchRow: React.FC<SwitchRowProps> = ({ title, desc, checked, onChange }) => (
  <div className="flex items-center justify-between gap-4 py-2.5">
    <div className="min-w-0">
      <div className="text-[12.5px] font-medium text-primary">{title}</div>
      {desc && <div className="text-[11.5px] text-muted mt-0.5">{desc}</div>}
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`w-9 h-5 rounded-full p-0.5 transition-colors shrink-0 ${
        checked ? "bg-emerald-500" : "bg-surface-3"
      }`}
    >
      <span
        className={`block w-4 h-4 rounded-full bg-white shadow transform transition-transform ${
          checked ? "translate-x-4" : "translate-x-0"
        }`}
      />
    </button>
  </div>
);

interface ThreadListEditorProps {
  label: string;
  placeholder: string;
  values: string[];
  chats: WeChatChat[];
  threadAliases?: Record<string, string>;
  filterKind?: "direct" | "group" | "all";
  onChange: (next: string[]) => void;
}

const ThreadListEditor: React.FC<ThreadListEditorProps> = ({
  label,
  placeholder,
  values,
  chats,
  threadAliases,
  filterKind = "all",
  onChange,
}) => {
  const [manualInput, setManualInput] = useState("");
  const chatNameMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of chats) {
      const label = threadAliases?.[c.id]?.trim() || c.displayName || c.id;
      m.set(c.id, label);
    }
    return m;
  }, [chats, threadAliases]);

  const selectableChats = useMemo(
    () =>
      chats.filter((c) => {
        if (values.includes(c.id)) return false;
        if (filterKind === "direct") return c.kind !== "group";
        if (filterKind === "group") return c.kind === "group";
        return true;
      }),
    [chats, values, filterKind],
  );

  const addValue = (id: string) => {
    const clean = id.trim();
    if (!clean || values.includes(clean)) return;
    onChange([...values, clean]);
  };

  const removeValue = (id: string) => {
    onChange(values.filter((v) => v !== id));
  };

  return (
    <div className="space-y-2">
      <div className="text-[12px] font-medium text-secondary">{label}</div>

      <div className="flex flex-wrap gap-1.5 min-h-[28px]">
        {values.length === 0 ? (
          <span className="text-[11.5px] text-faint py-0.5">暂未添加条目</span>
        ) : (
          values.map((id) => {
            const name = threadAliases?.[id]?.trim() || chatNameMap.get(id);
            return (
              <span
                key={id}
                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-surface-2 border border-hairline text-[11.5px] text-primary"
              >
                <span>{name || id}</span>
                {name && name !== id && (
                  <span className="text-[10px] font-mono text-faint max-w-[100px] truncate">
                    {id}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => removeValue(id)}
                  className="text-faint hover:text-rose-400"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            );
          })
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {selectableChats.length > 0 && (
          <select
            value=""
            onChange={(e) => {
              if (e.target.value) addValue(e.target.value);
            }}
            className="studio-input px-2.5 py-1.5 text-[12px] max-w-[220px]"
          >
            <option value="">从已有会话快速选择...</option>
            {selectableChats.map((c) => {
              const display =
                threadAliases?.[c.id]?.trim() || c.displayName || c.id;
              return (
                <option key={c.id} value={c.id}>
                  {display === c.id ? c.id : `${display} (${c.id})`}
                </option>
              );
            })}
          </select>
        )}

        <div className="flex items-center gap-1.5 flex-1 min-w-[200px]">
          <input
            type="text"
            value={manualInput}
            onChange={(e) => setManualInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addValue(manualInput);
                setManualInput("");
              }
            }}
            placeholder={placeholder}
            className="studio-input flex-1 px-2.5 py-1.5 text-[12px] font-mono"
          />
          <button
            type="button"
            onClick={() => {
              addValue(manualInput);
              setManualInput("");
            }}
            className="studio-btn studio-btn-secondary px-2.5 py-1.5 text-[12px]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>添加</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export const AutomationPanel: React.FC<AutomationPanelProps> = ({
  agentConfig,
  chats,
  providers,
  onUpdateAgentConfig,
  onNotify,
}) => {
  const [draft, setDraft] = useState<AgentConfig>(agentConfig);
  const [saving, setSaving] = useState(false);
  const [showImgKey, setShowImgKey] = useState(false);
  const [togglingOpenAtLogin, setTogglingOpenAtLogin] = useState(false);

  // Optional fallback provider list if parent did not pass `providers`
  const [fetchedProviders, setFetchedProviders] = useState<ProviderProfile[]>([]);

  useEffect(() => {
    if (providers !== undefined || !window.studio) return;
    let alive = true;
    window.studio
      .listProviders()
      .then((list) => {
        if (alive && Array.isArray(list)) setFetchedProviders(list);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [providers]);

  const effectiveProviders = useMemo(
    () => (providers !== undefined ? providers : fetchedProviders),
    [providers, fetchedProviders],
  );

  // Proactive quick-trigger states
  const [proactiveTarget, setProactiveTarget] = useState("");
  const [proactiveBusy, setProactiveBusy] = useState<"dry" | "live" | null>(null);
  const [proactiveResult, setProactiveResult] = useState<string | null>(null);

  // Moments states
  const [checkingMoments, setCheckingMoments] = useState<"dry" | "live" | null>(null);
  const [momentsSummary, setMomentsSummary] = useState<string | null>(null);
  const [moments, setMoments] = useState<WeChatMoment[]>([]);
  const [loadingMoments, setLoadingMoments] = useState(false);
  const [likingPostId, setLikingPostId] = useState<string | null>(null);
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [commentReplyTargets, setCommentReplyTargets] = useState<
    Record<string, { commentId: string; authorLabel: string } | null>
  >({});
  const [commentingPostId, setCommentingPostId] = useState<string | null>(null);
  const [momentPhotos, setMomentPhotos] = useState<
    Record<string, { loading?: boolean; dataUrl?: string; error?: string }>
  >({});
  const [lightboxPhoto, setLightboxPhoto] = useState<{
    postId: string;
    index: number;
    total: number;
    authorLabel: string;
  } | null>(null);

  const momentsGenRef = useRef(0);
  const momentPhotosRef = useRef(momentPhotos);
  momentPhotosRef.current = momentPhotos;

  // RBAC Whitelist quick-add state
  const [rbacManualId, setRbacManualId] = useState("");
  const [rbacSelectedChatId, setRbacSelectedChatId] = useState("");
  const [rbacNewRole, setRbacNewRole] = useState<ThreadRole>("friend");

  const chatMap = useMemo(() => {
    const map = new Map<string, WeChatChat>();
    for (const c of chats) map.set(c.id, c);
    return map;
  }, [chats]);

  const resolveChatLabel = useCallback(
    (id: string, fallbackName?: string | null): string =>
      agentConfig.threadAliases?.[id]?.trim() ||
      fallbackName?.trim() ||
      id,
    [agentConfig.threadAliases],
  );

  const setDraftThreadRole = useCallback(
    (threadId: string, nextRole: RbacRoleState) => {
      const cleanId = threadId.trim();
      if (!cleanId) return;
      setDraft((prev) => {
        const chat = chatMap.get(cleanId);
        const isGroup = chat?.kind === "group" || cleanId.endsWith("@chatroom");
        const nextRoles: Record<string, ThreadRole> = {
          ...(prev.threadRoles || {}),
        };

        if (nextRole === "ignore") {
          delete nextRoles[cleanId];
          return {
            ...prev,
            allowDirectThreads: prev.allowDirectThreads.filter((id) => id !== cleanId),
            allowGroupThreads: prev.allowGroupThreads.filter((id) => id !== cleanId),
            threadRoles: nextRoles,
          };
        }

        nextRoles[cleanId] = nextRole;
        const nextDirect = isGroup
          ? prev.allowDirectThreads.filter((id) => id !== cleanId)
          : prev.allowDirectThreads.includes(cleanId)
            ? prev.allowDirectThreads
            : [...prev.allowDirectThreads, cleanId];
        const nextGroup = isGroup
          ? prev.allowGroupThreads.includes(cleanId)
            ? prev.allowGroupThreads
            : [...prev.allowGroupThreads, cleanId]
          : prev.allowGroupThreads.filter((id) => id !== cleanId);

        return {
          ...prev,
          allowDirectThreads: nextDirect,
          allowGroupThreads: nextGroup,
          threadRoles: nextRoles,
        };
      });
    },
    [chatMap],
  );

  const rbacEntries = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ id: string; isGroup: boolean; role: ThreadRole; name: string }> = [];
    const rolesMap = draft.threadRoles || {};

    const pushId = (id: string, defaultGroup: boolean) => {
      if (seen.has(id)) return;
      seen.add(id);
      const chat = chatMap.get(id);
      const isGroup = chat ? chat.kind === "group" : defaultGroup || id.endsWith("@chatroom");
      const role: ThreadRole = rolesMap[id] || (isGroup ? "guest" : "friend");
      list.push({
        id,
        isGroup,
        role,
        name: resolveChatLabel(id, chat?.displayName),
      });
    };

    for (const id of draft.allowDirectThreads) pushId(id, false);
    for (const id of draft.allowGroupThreads) pushId(id, true);
    for (const id of Object.keys(rolesMap)) pushId(id, id.endsWith("@chatroom"));

    const order: Record<ThreadRole, number> = { owner: 0, friend: 1, guest: 2 };
    list.sort((a, b) => order[a.role] - order[b.role]);
    return list;
  }, [draft.allowDirectThreads, draft.allowGroupThreads, draft.threadRoles, chatMap, resolveChatLabel]);

  const unconfiguredChats = useMemo(() => {
    const configured = new Set(rbacEntries.map((e) => e.id));
    return chats.filter((c) => !configured.has(c.id));
  }, [chats, rbacEntries]);

  const isDirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(agentConfig),
    [draft, agentConfig],
  );

  const prevAgentConfigRef = useRef<AgentConfig>(agentConfig);

  useEffect(() => {
    const prevCfg = prevAgentConfigRef.current;
    prevAgentConfigRef.current = agentConfig;
    if (prevCfg === agentConfig) return;
    const prevRest = { ...prevCfg, openAtLogin: undefined };
    const nextRest = { ...agentConfig, openAtLogin: undefined };
    if (JSON.stringify(prevRest) === JSON.stringify(nextRest)) {
      setDraft((cur) => ({ ...cur, openAtLogin: agentConfig.openAtLogin }));
      return;
    }
    setDraft(agentConfig);
  }, [agentConfig]);

  const handleToggleOpenAtLogin = async (next: boolean) => {
    if (togglingOpenAtLogin) return;
    setDraft((prev) => ({ ...prev, openAtLogin: next }));
    if (!window.studio) {
      onNotify("info", `预览模式：登录自动启动已${next ? "开启" : "关闭"}`);
      return;
    }
    setTogglingOpenAtLogin(true);
    try {
      const res = await window.studio.setOpenAtLogin(next);
      if (res.ok) {
        setDraft((prev) => ({ ...prev, openAtLogin: res.openAtLogin }));
        onNotify(
          "success",
          res.openAtLogin
            ? "已开启登录 macOS 时自动启动"
            : "已关闭登录 macOS 时自动启动",
        );
      } else {
        setDraft((prev) => ({
          ...prev,
          openAtLogin: Boolean(agentConfig.openAtLogin),
        }));
        onNotify("error", "设置登录自动启动失败");
      }
    } catch (err) {
      setDraft((prev) => ({
        ...prev,
        openAtLogin: Boolean(agentConfig.openAtLogin),
      }));
      onNotify(
        "error",
        `设置登录自动启动失败：${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      setTogglingOpenAtLogin(false);
    }
  };

  const updateRoleOverride = useCallback(
    (roleKey: string, patch: Partial<ThreadModelOverride>) => {
      setDraft((prev) => {
        const nextMap: Record<string, ThreadModelOverride> = {
          ...(prev.threadOverrides || {}),
        };
        const merged: ThreadModelOverride = {
          ...(nextMap[roleKey] || {}),
          ...patch,
        };
        if (!merged.harness) delete merged.harness;
        if (!merged.providerId) delete merged.providerId;
        if (!merged.model) delete merged.model;
        if (!merged.reasoningEffort) delete merged.reasoningEffort;

        if (!merged.harness && !merged.providerId && !merged.model && !merged.reasoningEffort) {
          delete nextMap[roleKey];
        } else {
          nextMap[roleKey] = merged;
        }
        return {
          ...prev,
          threadOverrides: nextMap,
        };
      });
    },
    [],
  );

  const clearRoleOverride = useCallback((roleKey: string) => {
    setDraft((prev) => {
      const nextMap: Record<string, ThreadModelOverride> = {
        ...(prev.threadOverrides || {}),
      };
      delete nextMap[roleKey];
      return {
        ...prev,
        threadOverrides: nextMap,
      };
    });
  }, []);

  const updateSubagentDefaults = useCallback(
    (patch: Partial<ThreadModelOverride>) => {
      setDraft((prev) => {
        const merged: ThreadModelOverride = {
          ...(prev.subagentDefaults || {}),
          ...patch,
        };
        if (!merged.harness) delete merged.harness;
        if (!merged.providerId) delete merged.providerId;
        if (!merged.model) delete merged.model;
        if (!merged.reasoningEffort) delete merged.reasoningEffort;
        return {
          ...prev,
          subagentDefaults: merged,
        };
      });
    },
    [],
  );

  const clearSubagentDefaults = useCallback(() => {
    setDraft((prev) => ({
      ...prev,
      subagentDefaults: {},
    }));
  }, []);

  // Default proactive target picker
  useEffect(() => {
    if (!proactiveTarget) {
      const candidate =
        draft.proactive.threads[0] ||
        draft.allowDirectThreads[0] ||
        chats.find((c) => c.kind !== "group")?.id ||
        "";
      if (candidate) setProactiveTarget(candidate);
    }
  }, [proactiveTarget, draft.proactive.threads, draft.allowDirectThreads, chats]);

  const handleSave = useCallback(async () => {
    if (saving || !isDirty) return;
    setSaving(true);
    try {
      const cleanSubDefaults: ThreadModelOverride = {};
      if (draft.subagentDefaults?.harness) {
        cleanSubDefaults.harness = draft.subagentDefaults.harness;
      }
      if (draft.subagentDefaults?.providerId) {
        cleanSubDefaults.providerId = draft.subagentDefaults.providerId;
      }
      if (draft.subagentDefaults?.model?.trim()) {
        cleanSubDefaults.model = draft.subagentDefaults.model.trim();
      }
      if (draft.subagentDefaults?.reasoningEffort) {
        cleanSubDefaults.reasoningEffort = draft.subagentDefaults.reasoningEffort;
      }

      const sanitizedDraft: AgentConfig = {
        ...draft,
        subagentDefaults: cleanSubDefaults,
        ...(draft.threadOverrides
          ? {
              threadOverrides: Object.fromEntries(
                Object.entries(draft.threadOverrides)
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
              ),
            }
          : {}),
      };
      await onUpdateAgentConfig(sanitizedDraft);
      onNotify("success", "自动化与朋友圈配置已保存");
    } finally {
      setSaving(false);
    }
  }, [draft, isDirty, onNotify, onUpdateAgentConfig, saving]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        handleSave();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleSave]);

  const handleTriggerProactive = async (dryRun: boolean) => {
    const target = proactiveTarget.trim();
    if (!target) {
      onNotify("warn", "请先选择一个主动聊天目标会话");
      return;
    }
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法触发主动聊天");
      return;
    }
    setProactiveBusy(dryRun ? "dry" : "live");
    setProactiveResult(null);
    try {
      const res = await window.studio.triggerProactiveNow(target, dryRun);
      if (!res.ok) {
        onNotify("error", res.error || "主动聊天触发失败");
      } else {
        setProactiveResult(
          res.preview || (dryRun ? "演练完成（AI 决定本次暂不打扰）" : "已成功发出主动消息"),
        );
        onNotify("success", dryRun ? "主动聊天演练完成" : "已立即发送主动消息");
      }
    } catch (err) {
      onNotify("error", `触发失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setProactiveBusy(null);
    }
  };

  const handleCheckMoments = async (dryRun: boolean) => {
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法巡检朋友圈");
      return;
    }
    setCheckingMoments(dryRun ? "dry" : "live");
    setMomentsSummary(null);
    try {
      const res = await window.studio.checkMomentsNow(dryRun);
      setMomentsSummary(res.summary);
      onNotify(
        res.ok ? "success" : "warn",
        dryRun ? "朋友圈巡检预览已完成" : "朋友圈自动互动已完成",
      );
    } catch (err) {
      onNotify("error", `巡检朋友圈失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setCheckingMoments(null);
    }
  };

  const loadMomentPhoto = useCallback(
    async (postId: string, idx: number, forceRetry = false) => {
      if (!window.studio) return;
      const key = `${postId}:${idx}`;
      const existing = momentPhotosRef.current[key];
      if (!forceRetry && (existing?.loading || existing?.dataUrl)) return;

      setMomentPhotos((prev) => ({
        ...prev,
        [key]: { loading: true },
      }));
      try {
        const res = await window.studio.getMomentMediaPreview(postId, idx);
        if (res.ok && res.dataUrl) {
          setMomentPhotos((prev) => ({
            ...prev,
            [key]: { dataUrl: res.dataUrl },
          }));
        } else {
          setMomentPhotos((prev) => ({
            ...prev,
            [key]: { error: res.error || "加载失败" },
          }));
        }
      } catch (err) {
        setMomentPhotos((prev) => ({
          ...prev,
          [key]: {
            error: err instanceof Error ? err.message : "加载失败",
          },
        }));
      }
    },
    [],
  );

  const loadMomentPhotosForPost = useCallback(
    async (post: WeChatMoment, limit?: number) => {
      if (!post.media || post.media.length === 0) return;
      const count = limit ? Math.min(limit, post.media.length) : post.media.length;
      const indices = Array.from({ length: count }, (_, i) => i);
      await Promise.all(indices.map((i) => loadMomentPhoto(post.id, i)));
    },
    [loadMomentPhoto],
  );

  useEffect(() => {
    if (!lightboxPhoto) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLightboxPhoto(null);
      } else if (e.key === "ArrowLeft" && lightboxPhoto.total > 1) {
        const nextIdx =
          (lightboxPhoto.index - 1 + lightboxPhoto.total) % lightboxPhoto.total;
        setLightboxPhoto((prev) => (prev ? { ...prev, index: nextIdx } : null));
        void loadMomentPhoto(lightboxPhoto.postId, nextIdx);
      } else if (e.key === "ArrowRight" && lightboxPhoto.total > 1) {
        const nextIdx = (lightboxPhoto.index + 1) % lightboxPhoto.total;
        setLightboxPhoto((prev) => (prev ? { ...prev, index: nextIdx } : null));
        void loadMomentPhoto(lightboxPhoto.postId, nextIdx);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightboxPhoto, loadMomentPhoto]);

  const handleLoadMoments = async () => {
    if (!window.studio) {
      onNotify("warn", "浏览器预览模式无法拉取朋友圈动态");
      return;
    }
    setLoadingMoments(true);
    const gen = ++momentsGenRef.current;
    try {
      const list = await window.studio.listMoments(20);
      const safeList = Array.isArray(list) ? list : [];
      setMoments(safeList);

      // Auto-load up to 3 thumbnails per moment for the first 5 moments with media
      const mediaPosts = safeList
        .filter((m) => m.media && m.media.length > 0)
        .slice(0, 5);
      void (async () => {
        for (const post of mediaPosts) {
          if (momentsGenRef.current !== gen) return;
          await loadMomentPhotosForPost(post, 3);
        }
      })();
    } catch (err) {
      onNotify("error", `加载朋友圈失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setLoadingMoments(false);
    }
  };

  const handleLikeMoment = async (postId: string) => {
    if (!window.studio) return;
    setLikingPostId(postId);
    try {
      const res = await window.studio.likeMoment(postId);
      if (res.ok) {
        setMoments((prev) =>
          prev.map((m) => (m.id === postId ? { ...m, likedByMe: true } : m)),
        );
        onNotify("success", "已点赞该条朋友圈");
      }
    } catch (err) {
      onNotify("error", `点赞失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setLikingPostId(null);
    }
  };

  const handleCommentMoment = async (postId: string) => {
    const text = (commentDrafts[postId] || "").trim();
    if (!text || !window.studio) return;
    const replyTarget = commentReplyTargets[postId] || null;
    setCommentingPostId(postId);
    try {
      const res = await window.studio.commentMoment(
        postId,
        text,
        replyTarget?.commentId,
      );
      if (res.ok) {
        setCommentDrafts((prev) => ({ ...prev, [postId]: "" }));
        setCommentReplyTargets((prev) => ({ ...prev, [postId]: null }));
        setMoments((prev) =>
          prev.map((m) =>
            m.id === postId
              ? {
                  ...m,
                  comments: [
                    ...(m.comments || []),
                    {
                      author: "me",
                      authorName: "我",
                      text,
                      ...(replyTarget
                        ? {
                            replyTo: {
                              id: replyTarget.commentId,
                              name: replyTarget.authorLabel,
                            },
                          }
                        : {}),
                    },
                  ],
                }
              : m,
          ),
        );
        onNotify("success", replyTarget ? `已回复 ${replyTarget.authorLabel}` : "评论发送成功");
      }
    } catch (err) {
      onNotify("error", `评论失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setCommentingPostId(null);
    }
  };

  const directChatOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of chats) {
      if (c.kind !== "group") map.set(c.id, resolveChatLabel(c.id, c.displayName));
    }
    for (const id of [...draft.proactive.threads, ...draft.allowDirectThreads]) {
      if (!map.has(id)) map.set(id, resolveChatLabel(id));
    }
    return Array.from(map.entries());
  }, [chats, draft.proactive.threads, draft.allowDirectThreads, resolveChatLabel]);

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full bg-canvas">
      {/* Top Header */}
      <header className="min-h-[54px] px-6 py-2 border-b border-hairline flex items-center justify-between gap-4 titlebar-drag shrink-0">
        <div className="no-drag min-w-0">
          <h2 className="text-[14.5px] font-semibold text-primary">
            自动化与朋友圈
          </h2>
          <p className="text-[11.5px] text-muted truncate">
            防抖合并、白名单策略、主动聊天、朋友圈看图赞评与 GPT Image 生图配置
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 no-drag">
          {isDirty && (
            <button
              type="button"
              onClick={() => setDraft(agentConfig)}
              className="studio-btn studio-btn-ghost px-2.5 py-1.5 text-[12px]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>还原</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || !isDirty}
            className="studio-btn studio-btn-primary px-3.5 py-1.5 text-[12px]"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span>{isDirty ? "保存配置" : "已同步"}</span>
          </button>
        </div>
      </header>

      {/* Scrollable Grouped Settings */}
      <div className="flex-1 overflow-y-auto px-6 py-5">
        <div className="max-w-[860px] mx-auto space-y-6 pb-8">
          {/* 1. 自动回复与防抖节奏 */}
          <section className="studio-card p-5 space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-hairline">
              <Sliders className="w-4 h-4 text-indigo-400" />
              <h3 className="text-[13.5px] font-semibold text-primary">
                自动回复与防抖节奏
              </h3>
            </div>

            <div className="divide-y divide-[var(--border-hairline)]">
              <SwitchRow
                title="启用自动回复（总开关）"
                desc="收到白名单好友/群聊新消息时，由当前 Harness 自动推理回复"
                checked={draft.autoReplyEnabled}
                onChange={(v) => setDraft({ ...draft, autoReplyEnabled: v })}
              />
              <SwitchRow
                title="演练模式（dryRun）"
                desc="仅在后台调用模型并写入运行日志，不向微信发送任何真实消息"
                checked={draft.dryRun}
                onChange={(v) => setDraft({ ...draft, dryRun: v })}
              />
              <SwitchRow
                title="允许联网搜索"
                desc="允许 Harness 在需要查资料或实时信息时访问网络"
                checked={draft.networkAccess}
                onChange={(v) => setDraft({ ...draft, networkAccess: v })}
              />
              <SwitchRow
                title="保留会话记忆 · 自动标记已读"
                desc="按会话持久化短期上下文，并在处理完成后自动清除未读红点"
                checked={draft.keepSessionMemory && draft.markChatRead}
                onChange={(v) =>
                  setDraft({ ...draft, keepSessionMemory: v, markChatRead: v })
                }
              />
              <SwitchRow
                title="群聊必须 @ 我才触发回复"
                desc="开启后，白名单群聊内仅当有人 @ 你或引用你的消息时才介入"
                checked={draft.groupRequireMention}
                onChange={(v) => setDraft({ ...draft, groupRequireMention: v })}
              />
              <SwitchRow
                title="启用后台 Subagent 异步执行耗时任务"
                desc="遇到画图/P图、写代码、深度检索等重任务时，先自然回复“稍等弄完发你”，再派发后台子智能体异步处理并自动回传，不阻塞正常聊天（仅 Owner / Friend 可用）"
                checked={draft.subagentEnabled !== false}
                onChange={(v) => setDraft({ ...draft, subagentEnabled: v })}
              />
            </div>

            {/* Sandbox mode */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div>
                <div className="text-[12.5px] font-medium text-primary">沙箱权限模式</div>
                <div className="text-[11.5px] text-muted">
                  控制本地 CLI Harness 运行时的文件系统写入权限
                </div>
              </div>
              <div className="inline-grid grid-cols-2 gap-1 p-1 rounded-lg bg-surface-2 border border-hairline">
                {(["workspace-write", "read-only"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setDraft({ ...draft, sandboxMode: m })}
                    className={`px-3 py-1 rounded-md text-[11.5px] font-mono transition-colors ${
                      draft.sandboxMode === m
                        ? "bg-surface text-primary shadow-sm"
                        : "text-muted hover:text-primary"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            {/* Timing & Rate Limits Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
              <div className="space-y-1">
                <label className="text-[11.5px] text-muted">防抖窗口 (ms)</label>
                <input
                  type="number"
                  min={0}
                  step={500}
                  value={draft.debounceMs}
                  onChange={(e) =>
                    setDraft({ ...draft, debounceMs: Number(e.target.value) || 0 })
                  }
                  className="studio-input w-full px-2.5 py-1.5 text-[12.5px] font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11.5px] text-muted">最大等待 (ms)</label>
                <input
                  type="number"
                  min={0}
                  step={1000}
                  value={draft.maxDebounceWaitMs}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      maxDebounceWaitMs: Number(e.target.value) || 0,
                    })
                  }
                  className="studio-input w-full px-2.5 py-1.5 text-[12.5px] font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11.5px] text-muted">最大气泡数</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={draft.maxBubbles}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      maxBubbles: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                  className="studio-input w-full px-2.5 py-1.5 text-[12.5px] font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11.5px] text-muted">每分钟限流</label>
                <input
                  type="number"
                  min={1}
                  value={draft.maxRepliesPerMinute}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      maxRepliesPerMinute: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                  className="studio-input w-full px-2.5 py-1.5 text-[12.5px] font-mono"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label className="text-[11.5px] text-muted">
                  慢响应先打招呼延迟 (ms，0 关闭)
                </label>
                <input
                  type="number"
                  min={0}
                  max={120000}
                  step={1000}
                  value={draft.slowAckDelayMs ?? 18000}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      slowAckDelayMs: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="studio-input w-full px-2.5 py-1.5 text-[12.5px] font-mono"
                />
              </div>
            </div>

            {/* Trigger prefixes */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div className="space-y-1">
                <label className="text-[11.5px] text-muted">
                  filehelper / 自聊触发前缀
                </label>
                <input
                  type="text"
                  value={draft.selfTriggerPrefix}
                  onChange={(e) =>
                    setDraft({ ...draft, selfTriggerPrefix: e.target.value })
                  }
                  placeholder="/ai"
                  className="studio-input w-full px-2.5 py-1.5 text-[12px] font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11.5px] text-muted">
                  私聊触发前缀（留空不限）
                </label>
                <input
                  type="text"
                  value={draft.directTriggerPrefix}
                  onChange={(e) =>
                    setDraft({ ...draft, directTriggerPrefix: e.target.value })
                  }
                  placeholder="留空则直接回复"
                  className="studio-input w-full px-2.5 py-1.5 text-[12px] font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11.5px] text-muted">清空会话口令</label>
                <input
                  type="text"
                  value={draft.resetCommand}
                  onChange={(e) =>
                    setDraft({ ...draft, resetCommand: e.target.value })
                  }
                  placeholder="/reset"
                  className="studio-input w-full px-2.5 py-1.5 text-[12px] font-mono"
                />
              </div>
            </div>

            {/* RBAC Whitelist Sub-block */}
            <div className="pt-3 border-t border-hairline space-y-3.5">
              <SwitchRow
                title="允许全部私聊自动回复"
                desc="谨慎开启：关闭时仅对下方已分配角色的会话自动回复；开启后未单独设角色的私聊默认受限"
                checked={draft.allowAllDirect}
                onChange={(v) => setDraft({ ...draft, allowAllDirect: v })}
              />

              {/* RBAC Role Legend */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="p-2.5 rounded-lg bg-surface-2/60 border border-hairline space-y-1">
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10.5px] font-mono font-medium bg-amber-500/15 border-amber-500/35 text-amber-600 dark:text-amber-400">
                    <Crown className="w-3 h-3" />
                    <span>Owner · 主人</span>
                  </span>
                  <p className="text-[11px] text-muted leading-snug">
                    全工作区 + 可指挥 <span className="font-mono">wx</span> 查他人聊天、改记忆、跨会话代发
                  </p>
                </div>

                <div className="p-2.5 rounded-lg bg-surface-2/60 border border-hairline space-y-1">
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10.5px] font-mono font-medium bg-emerald-500/15 border-emerald-500/30 text-emerald-600 dark:text-emerald-400">
                    <ShieldCheck className="w-3 h-3" />
                    <span>Friend · 信任好友</span>
                  </span>
                  <p className="text-[11px] text-muted leading-snug">
                    独立目录可 P 图/查资料，严格禁止查看他人聊天记录
                  </p>
                </div>

                <div className="p-2.5 rounded-lg bg-surface-2/60 border border-hairline space-y-1">
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10.5px] font-mono font-medium bg-slate-500/15 border-slate-500/30 text-slate-600 dark:text-slate-300">
                    <MessageCircle className="w-3 h-3" />
                    <span>Guest · 纯聊天</span>
                  </span>
                  <p className="text-[11px] text-muted leading-snug">
                    只读无网纯聊天，不访问文件、生图或外部工具
                  </p>
                </div>
              </div>

              {/* Configured Threads RBAC List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-medium text-secondary">
                    白名单与 RBAC 角色分配（{rbacEntries.length} 个会话）
                  </span>
                </div>

                {rbacEntries.length === 0 ? (
                  <div className="p-4 rounded-xl border border-dashed border-hairline text-center text-[12px] text-faint">
                    暂无已授权会话，可在下方选择联系人或手动输入 wxid / @chatroom 添加
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--border-hairline)] rounded-xl border border-hairline bg-surface-2/35 overflow-hidden">
                    {rbacEntries.map((entry) => {
                      const roleMeta = RBAC_META[entry.role];
                      return (
                        <div
                          key={entry.id}
                          className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-2.5"
                        >
                          <div className="min-w-0 flex items-center gap-2">
                            <span
                              className={`px-1.5 py-0.5 rounded border text-[10.5px] font-mono font-medium shrink-0 ${roleMeta.pillClass}`}
                            >
                              {roleMeta.short}
                            </span>
                            <span className="text-[12.5px] font-medium text-primary truncate max-w-[180px]">
                              {entry.name}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-surface border border-hairline text-[10px] text-muted shrink-0">
                              {entry.isGroup ? "群聊" : "私聊"}
                            </span>
                            {entry.name !== entry.id && (
                              <span className="text-[10.5px] font-mono text-faint truncate max-w-[150px]">
                                {entry.id}
                              </span>
                            )}
                          </div>

                          {/* 4-State Inline RBAC Segmented Control */}
                          <div className="inline-grid grid-cols-4 gap-0.5 p-0.5 rounded-lg bg-surface border border-hairline shrink-0">
                            {RBAC_OPTIONS.map((opt) => {
                              const active = entry.role === opt.value;
                              const activeTone =
                                opt.value === "owner"
                                  ? "bg-amber-500/20 text-amber-600 dark:text-amber-400 font-semibold"
                                  : opt.value === "friend"
                                    ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-semibold"
                                    : opt.value === "guest"
                                      ? "bg-slate-500/20 text-slate-700 dark:text-slate-200 font-semibold"
                                      : "bg-surface-3 text-primary";
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  onClick={() => setDraftThreadRole(entry.id, opt.value)}
                                  title={`${opt.label}：${opt.desc}`}
                                  className={`px-2 py-1 rounded-md text-[11px] font-mono transition-colors ${
                                    active
                                      ? activeTone
                                      : "text-muted hover:text-primary hover:bg-[var(--bg-hover)]"
                                  }`}
                                >
                                  {opt.short}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Add Thread with Initial Role */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {unconfiguredChats.length > 0 && (
                    <select
                      value={rbacSelectedChatId}
                      onChange={(e) => {
                        const val = e.target.value;
                        setRbacSelectedChatId(val);
                        if (val) {
                          const c = chatMap.get(val);
                          if (c?.kind === "group" || val.endsWith("@chatroom")) {
                            setRbacNewRole("guest");
                          }
                        }
                      }}
                      className="studio-input px-2.5 py-1.5 text-[12px] max-w-[210px]"
                    >
                      <option value="">从已有会话选择...</option>
                      {unconfiguredChats.map((c) => {
                        const display = resolveChatLabel(c.id, c.displayName);
                        return (
                          <option key={c.id} value={c.id}>
                            {c.kind === "group" ? "[群] " : ""}
                            {display === c.id ? c.id : `${display} (${c.id})`}
                          </option>
                        );
                      })}
                    </select>
                  )}

                  <input
                    type="text"
                    value={rbacManualId}
                    onChange={(e) => setRbacManualId(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        const target = (rbacManualId || rbacSelectedChatId).trim();
                        if (target) {
                          setDraftThreadRole(target, rbacNewRole);
                          setRbacManualId("");
                          setRbacSelectedChatId("");
                        }
                      }
                    }}
                    placeholder="或输入 wxid / xxx@chatroom"
                    className="studio-input flex-1 min-w-[170px] px-2.5 py-1.5 text-[12px] font-mono"
                  />

                  <select
                    value={rbacNewRole}
                    onChange={(e) => setRbacNewRole(e.target.value as ThreadRole)}
                    className="studio-input px-2.5 py-1.5 text-[12px]"
                  >
                    <option value="guest">纯聊天 (Guest)</option>
                    <option value="friend">信任好友 (Friend)</option>
                    <option value="owner">主人 (Owner)</option>
                  </select>

                  <button
                    type="button"
                    onClick={() => {
                      const target = (rbacManualId || rbacSelectedChatId).trim();
                      if (!target) return;
                      setDraftThreadRole(target, rbacNewRole);
                      setRbacManualId("");
                      setRbacSelectedChatId("");
                    }}
                    disabled={!(rbacManualId.trim() || rbacSelectedChatId.trim())}
                    className="studio-btn studio-btn-secondary px-3 py-1.5 text-[12px]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>添加角色</span>
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* 1.5 桌面端体验与防抢话 */}
          <section className="studio-card p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-hairline">
              <div className="flex items-center gap-2">
                <Laptop className="w-4 h-4 text-sky-400" />
                <h3 className="text-[13.5px] font-semibold text-primary">
                  桌面端体验与防抢话
                </h3>
              </div>
              <span className="text-[11px] font-mono text-muted">
                macOS 桌面集成
              </span>
            </div>

            <div className="space-y-2 pb-1">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-[12.5px] font-medium text-primary">
                    人工回复后自动暂停 AI（分钟）
                  </div>
                  <div className="text-[11.5px] text-muted mt-0.5">
                    在 Studio 手动发消息后，该会话自动暂停 AI 接管 N 分钟防止抢话；填 0 关闭
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <input
                    type="number"
                    min={0}
                    max={1440}
                    value={draft.manualSendPauseMinutes ?? 10}
                    onChange={(e) => {
                      const raw =
                        e.target.value === ""
                          ? 0
                          : Math.floor(Number(e.target.value));
                      const val = Number.isFinite(raw)
                        ? Math.max(0, Math.min(1440, raw))
                        : 0;
                      setDraft({ ...draft, manualSendPauseMinutes: val });
                    }}
                    className="studio-input w-24 px-2.5 py-1.5 text-[12.5px] font-mono text-right"
                  />
                  <span className="text-[11.5px] text-muted">分钟</span>
                </div>
              </div>
            </div>

            <div className="divide-y divide-[var(--border-hairline)] border-t border-hairline">
              <SwitchRow
                title="新消息 macOS 桌面通知"
                desc="白名单会话收到新消息且窗口不在前台时推送系统通知，点击可直达对应会话"
                checked={draft.desktopNotifications ?? true}
                onChange={(v) =>
                  setDraft({ ...draft, desktopNotifications: v })
                }
              />
              <SwitchRow
                title="登录 macOS 时自动启动"
                desc="开机登录系统后自动启动 WeChat Agent Studio（即时生效，无需点击保存）"
                checked={Boolean(draft.openAtLogin)}
                onChange={(next) => void handleToggleOpenAtLogin(next)}
              />
            </div>
          </section>

          {/* 1.8 按角色分流模型（可选覆盖） */}
          <section className="studio-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-hairline">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-indigo-400" />
                <h3 className="text-[13.5px] font-semibold text-primary">
                  按角色分流模型（可选覆盖）
                </h3>
              </div>
              <span className="px-2 py-0.5 rounded bg-surface-2 border border-hairline text-[11px] font-mono text-muted">
                全局默认：{HARNESS_LABELS[draft.activeHarness] || draft.activeHarness}
              </span>
            </div>

            <p className="text-[11.5px] text-muted leading-relaxed">
              优先级：<span className="font-mono text-secondary">单会话覆盖 &gt; 角色分流覆盖 &gt; 全局引擎</span>。留空字段自动继承上级默认配置。
            </p>

            <div className="space-y-3">
              {ROLE_OVERRIDE_ITEMS.map((item) => {
                const ov = draft.threadOverrides?.[item.key];
                const hasOverride = Boolean(
                  ov &&
                    (ov.harness || ov.providerId || ov.model?.trim() || ov.reasoningEffort),
                );
                const effectiveHarness: HarnessId =
                  ov?.harness || draft.activeHarness;
                const harnessProviders = effectiveProviders.filter(
                  (p) => p.harness === effectiveHarness,
                );
                const activeHarnessProviderId =
                  draft.activeProviderIds?.[effectiveHarness];
                const selectedProvider =
                  harnessProviders.find((p) => p.id === ov?.providerId) ||
                  harnessProviders.find(
                    (p) => p.id === activeHarnessProviderId,
                  ) ||
                  harnessProviders[0] ||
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
                const datalistId = `role-models-${item.role}`;
                const missingSelectedProvider = Boolean(
                  ov?.providerId &&
                    !harnessProviders.some((p) => p.id === ov.providerId),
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
                      {/* Harness Selector */}
                      <div className="space-y-1">
                        <label className="text-[11px] text-muted">
                          引擎 Harness
                        </label>
                        <select
                          value={ov?.harness || ""}
                          onChange={(e) => {
                            const val = e.target.value as HarnessId | "";
                            const nextHarness = val || draft.activeHarness;
                            const keepProvider =
                              ov?.providerId &&
                              effectiveProviders.some(
                                (p) =>
                                  p.id === ov.providerId &&
                                  p.harness === nextHarness,
                              );
                            updateRoleOverride(item.key, {
                              harness: val || undefined,
                              providerId: keepProvider
                                ? ov?.providerId
                                : undefined,
                            });
                          }}
                          className="studio-input w-full px-2.5 py-1.5 text-[12px]"
                        >
                          <option value="">
                            继承全局引擎 ({draft.activeHarness})
                          </option>
                          <option value="codex">Codex (codex)</option>
                          <option value="claude">Claude Code (claude)</option>
                          <option value="agy">Antigravity (agy)</option>
                        </select>
                      </div>

                      {/* Provider Selector */}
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
                          {harnessProviders.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                              {p.model ? ` · ${p.model}` : ""}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Model Datalist + Free Input */}
                      <div className="space-y-1">
                        <label className="text-[11px] text-muted">
                          Model 覆盖（可选）
                        </label>
                        <input
                          type="text"
                          list={datalistId}
                          value={ov?.model || ""}
                          onChange={(e) =>
                            updateRoleOverride(item.key, {
                              model: e.target.value,
                            })
                          }
                          placeholder={
                            selectedProvider?.model
                              ? `默认：${selectedProvider.model}`
                              : "留空继承 Provider 模型"
                          }
                          className="studio-input w-full px-2.5 py-1.5 text-[12px] font-mono"
                        />
                        {candidateModels.length > 0 && (
                          <datalist id={datalistId}>
                            {candidateModels.map((m) => (
                              <option key={m} value={m} />
                            ))}
                          </datalist>
                        )}
                      </div>

                      {/* Reasoning Effort Selector */}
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
                const subOv = draft.subagentDefaults;
                const hasSubOverride = Boolean(
                  subOv &&
                    (subOv.harness ||
                      subOv.providerId ||
                      subOv.model?.trim() ||
                      subOv.reasoningEffort),
                );
                const subHarness: HarnessId = subOv?.harness || draft.activeHarness;
                const subHarnessProviders = effectiveProviders.filter(
                  (p) => p.harness === subHarness,
                );
                const activeSubProviderId = draft.activeProviderIds?.[subHarness];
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
                          聊天未指定模型时使用此配置；聊天里说“用 6.3 astra / 用 claude / 用 gemini neon high 帮我…”会动态派生对应模型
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
                                subOv?.harness || draft.activeHarness,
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
                            const nextHarness = val || draft.activeHarness;
                            const keepProvider =
                              subOv?.providerId &&
                              effectiveProviders.some(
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
                            继承当前会话引擎 ({draft.activeHarness})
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
                        <input
                          type="text"
                          list="subagent-default-models"
                          value={subOv?.model || ""}
                          onChange={(e) =>
                            updateSubagentDefaults({
                              model: e.target.value,
                            })
                          }
                          placeholder={
                            selectedSubProvider?.model
                              ? `默认：${selectedSubProvider.model}`
                              : "如 gpt-6.2-sol / gpt-6.3-astra"
                          }
                          className="studio-input w-full px-2.5 py-1.5 text-[12px] font-mono"
                        />
                        {subCandidateModels.length > 0 && (
                          <datalist id="subagent-default-models">
                            {subCandidateModels.map((m) => (
                              <option key={m} value={m} />
                            ))}
                          </datalist>
                        )}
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

          {/* 2. 主动找人聊天 */}
          <section className="studio-card p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-hairline">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-amber-400" />
                <h3 className="text-[13.5px] font-semibold text-primary">
                  主动找人聊天
                </h3>
              </div>
              <span className="text-[11.5px] font-mono text-muted inline-flex items-center gap-1">
                <Clock className="w-3 h-3" />
                <span>
                  北京时间 {formatHourValue(draft.proactive.activeHoursBeijing[0])}–
                  {formatHourValue(draft.proactive.activeHoursBeijing[1])}
                </span>
              </span>
            </div>

            <SwitchRow
              title="开启主动找人聊天"
              desc="在作息时段内，当双方静默达到设定分钟数时自然找话题冒泡"
              checked={draft.proactive.enabled}
              onChange={(v) =>
                setDraft({ ...draft, proactive: { ...draft.proactive, enabled: v } })
              }
            />

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-[11.5px] text-muted">
                  作息开始 (小时, 如 10)
                </label>
                <input
                  type="number"
                  min={0}
                  max={24}
                  step={0.5}
                  value={draft.proactive.activeHoursBeijing[0]}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      proactive: {
                        ...draft.proactive,
                        activeHoursBeijing: [
                          Number(e.target.value) || 0,
                          draft.proactive.activeHoursBeijing[1],
                        ],
                      },
                    })
                  }
                  className="studio-input w-full px-2.5 py-1.5 text-[12.5px] font-mono"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11.5px] text-muted">
                  作息结束 (小时, 如 23.5)
                </label>
                <input
                  type="number"
                  min={0}
                  max={24}
                  step={0.5}
                  value={draft.proactive.activeHoursBeijing[1]}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      proactive: {
                        ...draft.proactive,
                        activeHoursBeijing: [
                          draft.proactive.activeHoursBeijing[0],
                          Number(e.target.value) || 0,
                        ],
                      },
                    })
                  }
                  className="studio-input w-full px-2.5 py-1.5 text-[12.5px] font-mono"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11.5px] text-muted">静默分钟区间 (最小~最大)</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={5}
                    value={draft.proactive.minSilenceMinutes}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        proactive: {
                          ...draft.proactive,
                          minSilenceMinutes: Number(e.target.value) || 0,
                        },
                      })
                    }
                    className="studio-input w-full px-2 py-1.5 text-[12px] font-mono"
                  />
                  <span className="text-faint">–</span>
                  <input
                    type="number"
                    min={5}
                    value={draft.proactive.maxSilenceMinutes}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        proactive: {
                          ...draft.proactive,
                          maxSilenceMinutes: Number(e.target.value) || 0,
                        },
                      })
                    }
                    className="studio-input w-full px-2 py-1.5 text-[12px] font-mono"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11.5px] text-muted">每日每会话上限</label>
                <input
                  type="number"
                  min={1}
                  value={draft.proactive.maxPerThreadPerDay}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      proactive: {
                        ...draft.proactive,
                        maxPerThreadPerDay: Math.max(1, Number(e.target.value) || 1),
                      },
                    })
                  }
                  className="studio-input w-full px-2.5 py-1.5 text-[12.5px] font-mono"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11.5px] text-muted">未回不连发上限</label>
                <input
                  type="number"
                  min={1}
                  value={draft.proactive.maxUnanswered}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      proactive: {
                        ...draft.proactive,
                        maxUnanswered: Math.max(1, Number(e.target.value) || 1),
                      },
                    })
                  }
                  className="studio-input w-full px-2.5 py-1.5 text-[12.5px] font-mono"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11.5px] text-muted">后台检查间隔 (秒)</label>
                <input
                  type="number"
                  min={30}
                  value={draft.proactive.checkIntervalSeconds}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      proactive: {
                        ...draft.proactive,
                        checkIntervalSeconds: Math.max(30, Number(e.target.value) || 30),
                      },
                    })
                  }
                  className="studio-input w-full px-2.5 py-1.5 text-[12.5px] font-mono"
                />
              </div>
            </div>

            <ThreadListEditor
              label="主动聊天目标白名单（多选）"
              placeholder="输入目标联系人 wxid..."
              values={draft.proactive.threads}
              chats={chats}
              threadAliases={agentConfig.threadAliases}
              filterKind="direct"
              onChange={(next) =>
                setDraft({ ...draft, proactive: { ...draft.proactive, threads: next } })
              }
            />

            {/* Quick Trigger Bar */}
            <div className="p-3.5 rounded-xl bg-surface-2/60 border border-hairline space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={proactiveTarget}
                  onChange={(e) => setProactiveTarget(e.target.value)}
                  className="studio-input px-2.5 py-1.5 text-[12px] flex-1 min-w-[180px]"
                >
                  <option value="">选择测试/发送目标...</option>
                  {directChatOptions.map(([id, name]) => (
                    <option key={id} value={id}>
                      {name === id ? id : `${name} (${id})`}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => handleTriggerProactive(true)}
                  disabled={proactiveBusy !== null || !proactiveTarget}
                  className="studio-btn studio-btn-secondary px-3 py-1.5 text-[12px]"
                >
                  {proactiveBusy === "dry" ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  )}
                  <span>演练一条</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleTriggerProactive(false)}
                  disabled={proactiveBusy !== null || !proactiveTarget}
                  className="studio-btn studio-btn-primary px-3 py-1.5 text-[12px]"
                >
                  {proactiveBusy === "live" ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Play className="w-3.5 h-3.5" />
                  )}
                  <span>立刻发一条</span>
                </button>
              </div>

              {proactiveResult && (
                <div className="p-2.5 rounded-lg bg-surface border border-hairline text-[12px] text-primary whitespace-pre-wrap">
                  {proactiveResult}
                </div>
              )}
            </div>
          </section>

          {/* 3. 朋友圈自动看图赞评 */}
          <section className="studio-card p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-hairline">
              <div className="flex items-center gap-2">
                <Camera className="w-4 h-4 text-emerald-500" />
                <h3 className="text-[13.5px] font-semibold text-primary">
                  朋友圈自动看图赞评
                </h3>
              </div>
              <span className="text-[11.5px] font-mono text-muted">
                每 {draft.moments.checkIntervalMinutes} 分钟巡检
              </span>
            </div>

            <div className="divide-y divide-[var(--border-hairline)]">
              <SwitchRow
                title="开启朋友圈自动巡检"
                desc="定时拉取白名单好友新动态，结合配图内容判断互动"
                checked={draft.moments.enabled}
                onChange={(v) =>
                  setDraft({ ...draft, moments: { ...draft.moments, enabled: v } })
                }
              />
              <SwitchRow
                title="允许自动点赞"
                checked={draft.moments.allowLike}
                onChange={(v) =>
                  setDraft({ ...draft, moments: { ...draft.moments, allowLike: v } })
                }
              />
              <SwitchRow
                title="允许自动评论"
                desc="以真实口吻简短评论，避免机械夸奖"
                checked={draft.moments.allowComment}
                onChange={(v) =>
                  setDraft({ ...draft, moments: { ...draft.moments, allowComment: v } })
                }
              />
              <SwitchRow
                title="酌情回复他人评论（支持表情敷衍）"
                desc="有人回复你的评论或在你的动态下留言时，像真人一样酌情二次回复、发 [旺柴]/[捂脸] 表情敷衍或自然略过（同动态同人最多回 2 次防死循环）"
                checked={draft.moments.allowReplyComments !== false}
                onChange={(v) =>
                  setDraft({
                    ...draft,
                    moments: { ...draft.moments, allowReplyComments: v },
                  })
                }
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              <div className="space-y-1">
                <label className="text-[11.5px] text-muted">最大动态时效 (小时)</label>
                <input
                  type="number"
                  min={1}
                  value={draft.moments.maxPostAgeHours}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      moments: {
                        ...draft.moments,
                        maxPostAgeHours: Math.max(1, Number(e.target.value) || 1),
                      },
                    })
                  }
                  className="studio-input w-full px-2.5 py-1.5 text-[12.5px] font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11.5px] text-muted">每日点赞上限</label>
                <input
                  type="number"
                  min={0}
                  value={draft.moments.maxLikesPerDay}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      moments: {
                        ...draft.moments,
                        maxLikesPerDay: Math.max(0, Number(e.target.value) || 0),
                      },
                    })
                  }
                  className="studio-input w-full px-2.5 py-1.5 text-[12.5px] font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11.5px] text-muted">每日评论上限</label>
                <input
                  type="number"
                  min={0}
                  value={draft.moments.maxCommentsPerDay}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      moments: {
                        ...draft.moments,
                        maxCommentsPerDay: Math.max(0, Number(e.target.value) || 0),
                      },
                    })
                  }
                  className="studio-input w-full px-2.5 py-1.5 text-[12.5px] font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11.5px] text-muted">单条最多看图 (1-9)</label>
                <input
                  type="number"
                  min={1}
                  max={9}
                  value={draft.moments.maxPhotosPerPost ?? 9}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      moments: {
                        ...draft.moments,
                        maxPhotosPerPost: Math.max(
                          1,
                          Math.min(9, Math.floor(Number(e.target.value) || 1)),
                        ),
                      },
                    })
                  }
                  className="studio-input w-full px-2.5 py-1.5 text-[12.5px] font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11.5px] text-muted">巡检间隔 (分钟)</label>
                <input
                  type="number"
                  min={5}
                  value={draft.moments.checkIntervalMinutes}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      moments: {
                        ...draft.moments,
                        checkIntervalMinutes: Math.max(5, Number(e.target.value) || 5),
                      },
                    })
                  }
                  className="studio-input w-full px-2.5 py-1.5 text-[12.5px] font-mono"
                />
              </div>
            </div>

            <ThreadListEditor
              label="朋友圈互动白名单（作者 wxid）"
              placeholder="输入好友 wxid..."
              values={draft.moments.allowAuthors}
              chats={chats}
              threadAliases={agentConfig.threadAliases}
              filterKind="direct"
              onChange={(next) =>
                setDraft({
                  ...draft,
                  moments: { ...draft.moments, allowAuthors: next },
                })
              }
            />

            {/* Moments Action Bar */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleCheckMoments(true)}
                disabled={checkingMoments !== null}
                className="studio-btn studio-btn-secondary px-3 py-1.5 text-[12px]"
              >
                {checkingMoments === "dry" ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                )}
                <span>立刻巡检朋友圈（预览）</span>
              </button>

              <button
                type="button"
                onClick={() => handleCheckMoments(false)}
                disabled={checkingMoments !== null}
                className="studio-btn studio-btn-primary px-3 py-1.5 text-[12px]"
              >
                {checkingMoments === "live" ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Heart className="w-3.5 h-3.5" />
                )}
                <span>立刻巡检朋友圈（真实互动）</span>
              </button>

              <button
                type="button"
                onClick={handleLoadMoments}
                disabled={loadingMoments}
                className="studio-btn studio-btn-ghost px-3 py-1.5 text-[12px] ml-auto"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loadingMoments ? "animate-spin" : ""}`}
                />
                <span>加载最近朋友圈</span>
              </button>
            </div>

            {momentsSummary && (
              <div className="p-3 rounded-xl bg-surface-2 border border-hairline text-[12px] text-secondary whitespace-pre-wrap">
                {momentsSummary}
              </div>
            )}

            {/* Recent Moments Feed */}
            {moments.length > 0 && (
              <div className="space-y-2.5 pt-2 border-t border-hairline">
                <div className="text-[12px] font-medium text-muted">
                  最近朋友圈动态（{moments.length} 条）
                </div>
                <div className="space-y-2.5 max-h-[480px] overflow-y-auto pr-1">
                  {moments.map((post) => {
                    const authorDisplay = resolveChatLabel(
                      post.author,
                      post.authorName,
                    );
                    const mediaList = post.media || [];
                    const hasMedia = mediaList.length > 0;
                    const loadedCount = mediaList.filter((_, idx) =>
                      Boolean(momentPhotos[`${post.id}:${idx}`]?.dataUrl),
                    ).length;
                    const anyLoading = mediaList.some((_, idx) =>
                      Boolean(momentPhotos[`${post.id}:${idx}`]?.loading),
                    );
                    const anyTouched = mediaList.some((_, idx) =>
                      Boolean(momentPhotos[`${post.id}:${idx}`]),
                    );

                    return (
                      <div
                        key={post.id}
                        className="p-3.5 rounded-xl bg-surface-2/60 border border-hairline space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[13px] font-medium text-primary truncate">
                              {authorDisplay}
                            </span>
                            {authorDisplay !== post.author && (
                              <span className="text-[10.5px] font-mono text-faint truncate">
                                {post.author}
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] font-mono text-faint shrink-0">
                            {formatMomentTime(post.createdAt)}
                          </span>
                        </div>

                        {post.text && (
                          <p className="text-[12.5px] text-primary whitespace-pre-wrap leading-relaxed">
                            {post.text}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                          {hasMedia && (
                            <>
                              <span className="px-2 py-0.5 rounded bg-surface border border-hairline">
                                配图 / 媒体 × {mediaList.length}
                              </span>
                              {loadedCount < mediaList.length && (
                                <button
                                  type="button"
                                  disabled={anyLoading}
                                  onClick={() => void loadMomentPhotosForPost(post)}
                                  className="studio-btn studio-btn-secondary px-2 py-0.5 text-[11px]"
                                >
                                  {anyLoading ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <ImageIcon className="w-3 h-3 text-indigo-400" />
                                  )}
                                  <span>
                                    {loadedCount === 0
                                      ? "查看配图"
                                      : `加载其余 ${mediaList.length - loadedCount} 张`}
                                  </span>
                                </button>
                              )}
                            </>
                          )}
                          {post.share?.title && (
                            <span className="px-2 py-0.5 rounded bg-surface border border-hairline truncate max-w-xs">
                              分享：{post.share.title}
                            </span>
                          )}
                          {post.likes && post.likes.length > 0 && (
                            <span className="text-faint">
                              {post.likes.length} 赞
                            </span>
                          )}
                        </div>

                        {/* Inline Moment Photo Preview Strip */}
                        {hasMedia && anyTouched && (
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            {mediaList.map((_, idx) => {
                              const photo = momentPhotos[`${post.id}:${idx}`];
                              if (!photo) return null;
                              if (photo.loading) {
                                return (
                                  <div
                                    key={idx}
                                    className="w-20 h-20 rounded-lg bg-surface border border-hairline flex items-center justify-center text-muted"
                                  >
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                  </div>
                                );
                              }
                              if (photo.dataUrl) {
                                return (
                                  <img
                                    key={idx}
                                    src={photo.dataUrl}
                                    alt={`${authorDisplay} 配图 ${idx + 1}`}
                                    onClick={() =>
                                      setLightboxPhoto({
                                        postId: post.id,
                                        index: idx,
                                        total: mediaList.length,
                                        authorLabel: authorDisplay,
                                      })
                                    }
                                    className="w-20 h-20 object-cover rounded-lg border border-hairline cursor-pointer hover:opacity-90 hover:scale-[1.02] transition-all bg-surface"
                                  />
                                );
                              }
                              return (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={() =>
                                    void loadMomentPhoto(post.id, idx, true)
                                  }
                                  title={photo.error || "点击重试加载配图"}
                                  className="w-20 h-20 rounded-lg bg-surface border border-hairline flex flex-col items-center justify-center gap-1 px-1 text-[10px] text-rose-400 hover:border-strong transition-colors"
                                >
                                  <RefreshCw className="w-3.5 h-3.5" />
                                  <span>重试</span>
                                </button>
                              );
                            })}
                            {mediaList.some(
                              (_, idx) => !momentPhotos[`${post.id}:${idx}`],
                            ) && (
                              <button
                                type="button"
                                onClick={() => void loadMomentPhotosForPost(post)}
                                className="w-20 h-20 rounded-lg bg-surface/60 border border-dashed border-hairline flex flex-col items-center justify-center gap-1 text-[11px] text-muted hover:text-primary hover:border-strong transition-colors"
                                title="加载该条动态剩余配图"
                              >
                                <Plus className="w-4 h-4" />
                                <span>
                                  +
                                  {
                                    mediaList.filter(
                                      (_, idx) =>
                                        !momentPhotos[`${post.id}:${idx}`],
                                    ).length
                                  }
                                </span>
                              </button>
                            )}
                          </div>
                        )}

                        {post.comments && post.comments.length > 0 && (
                          <div className="p-2 rounded-lg bg-surface/70 border border-hairline space-y-1 text-[11.5px]">
                            {post.comments.slice(-8).map((c, idx) => {
                              const commenterLabel = c.author
                                ? resolveChatLabel(c.author, c.authorName)
                                : c.authorName || "好友";
                              const replyToLabel = c.replyTo?.user
                                ? resolveChatLabel(c.replyTo.user, c.replyTo.name)
                                : c.replyTo?.name || null;
                              return (
                                <div
                                  key={c.id || idx}
                                  className="group/c flex items-start justify-between gap-2 text-secondary"
                                >
                                  <div className="min-w-0 break-words">
                                    <span className="font-medium text-primary">
                                      {commenterLabel}
                                    </span>
                                    {replyToLabel && (
                                      <>
                                        <span className="text-faint mx-1">回复</span>
                                        <span className="font-medium text-primary">
                                          {replyToLabel}
                                        </span>
                                      </>
                                    )}
                                    <span className="mr-1">:</span>
                                    <span>{c.text}</span>
                                  </div>
                                  {c.id && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setCommentReplyTargets((prev) => ({
                                          ...prev,
                                          [post.id]: {
                                            commentId: c.id!,
                                            authorLabel: commenterLabel,
                                          },
                                        }))
                                      }
                                      className="opacity-0 group-hover/c:opacity-100 shrink-0 text-[10.5px] text-indigo-400 hover:underline transition-opacity"
                                    >
                                      回复
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* Active Reply Target Banner + Quick WeChat Emoji Chips */}
                        {commentReplyTargets[post.id] && (
                          <div className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg bg-indigo-500/10 border border-indigo-500/25 text-[11px] text-indigo-400">
                            <span className="truncate">
                              正在回复「{commentReplyTargets[post.id]?.authorLabel}」的评论
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              {["[旺柴]", "[捂脸]", "[破涕为笑]", "[吃瓜]"].map((em) => (
                                <button
                                  key={em}
                                  type="button"
                                  onClick={() =>
                                    setCommentDrafts((prev) => ({
                                      ...prev,
                                      [post.id]: (prev[post.id] || "") + em,
                                    }))
                                  }
                                  className="px-1.5 py-0.5 rounded bg-surface hover:bg-surface-2 border border-hairline text-[10.5px] text-secondary"
                                  title={`插入微信表情 ${em}`}
                                >
                                  {em}
                                </button>
                              ))}
                              <button
                                type="button"
                                onClick={() =>
                                  setCommentReplyTargets((prev) => ({
                                    ...prev,
                                    [post.id]: null,
                                  }))
                                }
                                className="p-0.5 hover:text-primary"
                                title="取消回复"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Manual Like & Comment Bar */}
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => handleLikeMoment(post.id)}
                            disabled={likingPostId === post.id || post.likedByMe}
                            className={`studio-btn px-2.5 py-1 text-[11.5px] border ${
                              post.likedByMe
                                ? "bg-rose-500/12 border-rose-500/25 text-rose-400"
                                : "studio-btn-secondary"
                            }`}
                          >
                            {likingPostId === post.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : post.likedByMe ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              <Heart className="w-3 h-3" />
                            )}
                            <span>{post.likedByMe ? "已赞" : "点赞"}</span>
                          </button>

                          <div className="flex-1 flex items-center gap-1.5">
                            <div className="relative flex-1">
                              <MessageCircle className="w-3.5 h-3.5 text-faint absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <input
                                type="text"
                                value={commentDrafts[post.id] || ""}
                                onChange={(e) =>
                                  setCommentDrafts((prev) => ({
                                    ...prev,
                                    [post.id]: e.target.value,
                                  }))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                                    e.preventDefault();
                                    handleCommentMoment(post.id);
                                  }
                                }}
                                placeholder={
                                  commentReplyTargets[post.id]
                                    ? `回复 ${commentReplyTargets[post.id]?.authorLabel}（支持 [旺柴] [捂脸] 等微信表情）...`
                                    : "手动写一条评论..."
                                }
                                className="studio-input w-full pl-8 pr-2.5 py-1 text-[12px]"
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() => handleCommentMoment(post.id)}
                              disabled={
                                commentingPostId === post.id ||
                                !(commentDrafts[post.id] || "").trim()
                              }
                              className="studio-btn studio-btn-secondary px-2.5 py-1 text-[11.5px]"
                            >
                              {commentingPostId === post.id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Send className="w-3 h-3" />
                              )}
                              <span>评论</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* 4. 生图与 P 图配置（GPT Image） */}
          <section className="studio-card p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-hairline">
              <div className="flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-indigo-400" />
                <h3 className="text-[13.5px] font-semibold text-primary">
                  生图与 P 图配置（GPT Image）
                </h3>
              </div>
              <span className="px-2 py-0.5 rounded bg-surface-2 border border-hairline text-[11px] font-mono text-muted">
                {draft.imageGen.model || "gpt-image-2.6-sunburst"}
              </span>
            </div>

            <SwitchRow
              title="启用 AI 生图与改图能力"
              desc="聊天中请求画图、修图或生成表情图时自动调用 GPT Image 接口并回传微信"
              checked={draft.imageGen.enabled}
              onChange={(v) =>
                setDraft({ ...draft, imageGen: { ...draft.imageGen, enabled: v } })
              }
            />

            {/* Model input + quick presets */}
            <div className="space-y-2">
              <label className="text-[12px] font-medium text-secondary">生图模型</label>
              <input
                type="text"
                value={draft.imageGen.model}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    imageGen: { ...draft.imageGen, model: e.target.value },
                  })
                }
                placeholder="gpt-image-2.6-sunburst"
                className="studio-input w-full px-3 py-1.5 text-[12.5px] font-mono"
              />
              <div className="flex flex-wrap gap-1.5">
                {IMAGE_MODEL_PRESETS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        imageGen: { ...draft.imageGen, model: m },
                      })
                    }
                    className={`px-2 py-0.5 rounded text-[11px] font-mono border transition-colors ${
                      draft.imageGen.model === m
                        ? "bg-indigo-500/15 border-indigo-500/35 text-indigo-400"
                        : "bg-surface-2 border-hairline text-muted hover:text-primary"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            {/* Quality & Size */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-[12px] font-medium text-secondary">画质</label>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-surface-2 border border-hairline">
                  {(["low", "medium", "high"] as const).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          imageGen: { ...draft.imageGen, defaultQuality: q },
                        })
                      }
                      className={`py-1.5 rounded-md text-[12px] font-mono transition-colors ${
                        draft.imageGen.defaultQuality === q
                          ? "bg-surface text-primary shadow-sm"
                          : "text-muted hover:text-primary"
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[12px] font-medium text-secondary">默认尺寸</label>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-surface-2 border border-hairline">
                  {(["1024x1024", "1536x1024", "1024x1536"] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          imageGen: { ...draft.imageGen, defaultSize: sz },
                        })
                      }
                      className={`py-1.5 rounded-md text-[11.5px] font-mono transition-colors ${
                        draft.imageGen.defaultSize === sz
                          ? "bg-surface text-primary shadow-sm"
                          : "text-muted hover:text-primary"
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Optional Custom Base URL / API Key */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="space-y-1">
                <label className="text-[11.5px] text-muted">
                  自定义生图 Base URL（可选）
                </label>
                <input
                  type="text"
                  value={draft.imageGen.baseUrl}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      imageGen: { ...draft.imageGen, baseUrl: e.target.value },
                    })
                  }
                  placeholder="留空自动复用当前 Codex 配置"
                  className="studio-input w-full px-3 py-1.5 text-[12px] font-mono"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11.5px] text-muted">
                  自定义生图 API Key（可选）
                </label>
                <div className="relative">
                  <input
                    type={showImgKey ? "text" : "password"}
                    value={draft.imageGen.apiKey}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        imageGen: { ...draft.imageGen, apiKey: e.target.value },
                      })
                    }
                    placeholder="留空自动复用当前 Codex 密钥"
                    className="studio-input w-full pl-3 pr-8 py-1.5 text-[12px] font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowImgKey((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted hover:text-primary"
                  >
                    {showImgKey ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* Fullscreen Moment Photo Lightbox */}
      {lightboxPhoto && (() => {
        const currentPhoto =
          momentPhotos[`${lightboxPhoto.postId}:${lightboxPhoto.index}`];
        return (
          <div
            className="fixed inset-0 z-[70] flex flex-col items-center justify-center bg-black/80 backdrop-blur-sm p-6 animate-fade-up"
            onClick={() => setLightboxPhoto(null)}
          >
            {/* Lightbox Top Bar */}
            <div
              className="w-full max-w-4xl flex items-center justify-between gap-4 pb-3 text-white/90"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-[13.5px] font-medium truncate">
                  {lightboxPhoto.authorLabel}
                </span>
                <span className="px-2 py-0.5 rounded bg-white/10 text-[11.5px] font-mono text-white/80 shrink-0">
                  {lightboxPhoto.index + 1} / {lightboxPhoto.total}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
                aria-label="关闭大图预览"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Image Stage with Prev/Next Controls */}
            <div
              className="relative flex-1 w-full flex items-center justify-center min-h-0"
              onClick={(e) => e.stopPropagation()}
            >
              {lightboxPhoto.total > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    const nextIdx =
                      (lightboxPhoto.index - 1 + lightboxPhoto.total) %
                      lightboxPhoto.total;
                    setLightboxPhoto((prev) =>
                      prev ? { ...prev, index: nextIdx } : null,
                    );
                    void loadMomentPhoto(lightboxPhoto.postId, nextIdx);
                  }}
                  className="absolute left-2 sm:left-4 z-10 p-2.5 rounded-full bg-black/50 hover:bg-black/75 border border-white/15 text-white transition-colors"
                  aria-label="上一张"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}

              {currentPhoto?.dataUrl ? (
                <img
                  src={currentPhoto.dataUrl}
                  alt={`${lightboxPhoto.authorLabel} 配图 ${lightboxPhoto.index + 1}`}
                  className="max-w-[88vw] max-h-[80vh] object-contain rounded-xl shadow-2xl border border-white/10"
                />
              ) : currentPhoto?.loading ? (
                <div className="flex flex-col items-center gap-2 text-white/80">
                  <Loader2 className="w-6 h-6 animate-spin" />
                  <span className="text-[12px]">正在加载原图...</span>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-3 text-white/80">
                  <span className="text-[12.5px]">
                    {currentPhoto?.error || "图片尚未加载"}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void loadMomentPhoto(
                        lightboxPhoto.postId,
                        lightboxPhoto.index,
                        true,
                      )
                    }
                    className="studio-btn studio-btn-secondary px-3 py-1.5 text-[12px]"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>重新加载</span>
                  </button>
                </div>
              )}

              {lightboxPhoto.total > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    const nextIdx =
                      (lightboxPhoto.index + 1) % lightboxPhoto.total;
                    setLightboxPhoto((prev) =>
                      prev ? { ...prev, index: nextIdx } : null,
                    );
                    void loadMomentPhoto(lightboxPhoto.postId, nextIdx);
                  }}
                  className="absolute right-2 sm:right-4 z-10 p-2.5 rounded-full bg-black/50 hover:bg-black/75 border border-white/15 text-white transition-colors"
                  aria-label="下一张"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}
            </div>
          </div>
        );
      })()}
    </div>
  );
};
