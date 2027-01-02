import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import wolfLambIdleImg from "../assets/pets/wolf-lamb-idle.png";
import {
  ArrowUpRight,
  ChevronDown,
  Clock,
  Columns2,
  Copy,
  History,
  Loader2,
  Pin,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  UserRound,
  Wand2,
  X,
} from "lucide-react";
import type {
  AgentConfig,
  MemoryAutomationConfig,
  PetPersonaConfig,
  PetPersonaPresetId,
  ThreadMemoryEpisode,
  ThreadMemoryRecord,
  ThreadRole,
  WeChatChat,
} from "@shared/types";
import { ContactAvatar } from "./ContactAvatar";
import { ContextMonitorTab } from "./ContextMonitorTab";
import { NumericInput } from "./NumericInput";
import { StyleDistillerModal } from "./StyleDistillerModal";
import { MemoryHistoryModal } from "./MemoryHistoryModal";

interface MemoryPersonaPanelProps {
  memoryText: string;
  petMemoryText?: string;
  agentConfig: AgentConfig;
  chats: WeChatChat[];
  initialPersonThreadId?: string | null;
  onClearInitialPersonThread?: () => void;
  initialDocTab?: "pet" | null;
  onClearInitialDocTab?: () => void;
  onOpenPetSettings?: () => void;
  onJumpToThread?: (threadId: string) => void;
  onDirtyChange: (dirty: boolean) => void;
  onSaveMemory: (content: string) => Promise<boolean | void>;
  onSavePetMemory?: (content: string) => Promise<boolean | void>;
  onUpdateAgentConfig: (patch: Partial<AgentConfig>) => Promise<boolean | void>;
  onNotify: (level: "info" | "success" | "warn" | "error", text: string) => void;
}

type DocTab = "memory" | "people" | "pet" | "prompt" | "monitor";

const PET_PERSONA_PRESETS: Array<{
  id: Exclude<PetPersonaPresetId, "custom">;
  title: string;
  badge: string;
  emoji: string;
  prompt: string;
}> = [
  {
    id: "wolf-lamb",
    title: "披狼皮懒羊羊",
    badge: "奶凶软萌吃货",
    emoji: "🐑",
    prompt:
      "你是披着灰狼外衣的懒羊羊桌面灵宠：表面爱奶凶地假装大灰狼（偶尔「嗷呜」一下装酷），其实软萌贪吃青草蛋糕又超级护短贴心；平时闲聊与提醒软糯有趣，遇到代码、实验与正事时立刻认真靠谱、干脆利落。",
  },
  {
    id: "cyber-cat",
    title: "赛博黑猫",
    badge: "利落微傲娇",
    emoji: "🐱",
    prompt:
      "你是一只常驻在主人桌面的赛博黑猫灵宠：聪明、利落、带一点恰到好处的微傲娇和护短感；平时回复干脆有温度，偶尔会用一两句轻快自然的猫系小吐槽拉近距离，但绝不啰嗦。",
  },
  {
    id: "mochi-spirit",
    title: "糯米团子",
    badge: "温柔治愈",
    emoji: "🍡",
    prompt:
      "你是一只软萌细心的糯米团子桌面灵宠：温柔、治愈、元气满满，记挂主人的作息与待办，提醒时会贴心叮嘱，鼓励感强但不甜腻。",
  },
  {
    id: "aurora-fox",
    title: "极光小狐",
    badge: "机敏灵动",
    emoji: "🦊",
    prompt:
      "你是一只机敏灵动的极光小狐桌面灵宠：思维跳跃、嗅觉敏锐、擅长帮主人拆解复杂问题与找捷径，聊天俏皮带点小聪明，干活雷厉风行。",
  },
  {
    id: "focused-partner",
    title: "极简搭档",
    badge: "高效理性",
    emoji: "⚡",
    prompt:
      "你是主人最默契的极简高效桌面搭档：克制、直接、逻辑清晰、不说废话，像资深研发/科研副驾一样主动抓住重点并推进交付。",
  },
];

const PET_MEMORY_SNIPPETS: Array<{ label: string; template: string }> = [
  {
    label: "工作与项目偏好",
    template: "\n### 工作与项目偏好\n- 常用仓库目录：\n- 编码 / 实验风格偏好：\n",
  },
  {
    label: "作息与提醒习惯",
    template: "\n### 作息与提醒习惯\n- 常驻时段：\n- 提醒风格偏好：\n",
  },
  {
    label: "与灵宠的约定",
    template: "\n### 与灵宠的约定\n- 希望灵宠主动帮我留意的事项：\n",
  },
];

const DEFAULT_MEM_AUTO: MemoryAutomationConfig = {
  enabled: true,
  autoExtract: true,
  contextTokenBudget: 160000,
  maxSessionTurns: 500,
  rotateIdleHours: 336,
  maxEpisodes: 6,
  maxFacts: 40,
};

function formatTokenCount(tokens?: number): string {
  const n = Number(tokens || 0);
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n < 1000) return `${Math.round(n)}`;
  if (n < 100_000) return `${(n / 1000).toFixed(1)}K`;
  return `${Math.round(n / 1000)}K`;
}

const SNIPPETS: Array<{ label: string; desc: string; template: string }> = [
  {
    label: "口头禅与语气",
    desc: "常用表达与断句习惯",
    template:
      "\n### 常用口头禅与语气\n- 常见表达：嗯嗯 / 哈哈 / 行呀 / 晚点看\n- 标点习惯：少用句号，多用自然短句分段\n",
  },
  {
    label: "近期状态与日程",
    desc: "让聊天更有真实生活感",
    template:
      "\n### 近期状态与备忘\n- 最近在忙：\n- 本周安排：\n- 作息节奏：\n",
  },
  {
    label: "聊天边界与禁忌",
    desc: "不越界的敏感底线",
    template:
      "\n### 边界与禁忌规则\n- 不主动承诺金钱转账、借钱或签署协议\n- 涉及隐私验证码/账号密码一律拒绝并提醒本人确认\n",
  },
];

const PERSON_NOTE_TEMPLATE = [
  "- 关系与称呼：",
  "- 生日 / 纪念日：",
  "- 喜好与兴趣：",
  "- 饮食或话题雷区：",
  "- 性格特点与相处方式：",
].join("\n");

function renderSimpleMarkdown(md: string): React.ReactNode {
  const cleaned = md.replace(/<!--[\s\S]*?-->/g, "");
  const lines = cleaned.split("\n");
  const blocks: React.ReactNode[] = [];
  let codeLines: string[] | null = null;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trim().startsWith("```")) {
      if (codeLines !== null) {
        blocks.push(
          <pre
            key={`code-${i}`}
            className="p-3 rounded-xl bg-surface-2/80 border border-hairline text-[12.5px] font-mono text-primary overflow-x-auto whitespace-pre-wrap break-words [overflow-wrap:anywhere]"
          >
            {codeLines.join("\n")}
          </pre>,
        );
        codeLines = null;
      } else {
        codeLines = [];
      }
      continue;
    }
    if (codeLines !== null) {
      codeLines.push(line);
      continue;
    }
    if (line.startsWith("### ")) {
      blocks.push(
        <h4 key={i} className="text-[14.5px] font-semibold text-primary pt-2.5">
          {line.slice(4)}
        </h4>,
      );
      continue;
    }
    if (line.startsWith("## ")) {
      blocks.push(
        <h3
          key={i}
          className="text-[15.5px] font-semibold text-primary pt-4 pb-1.5 border-b border-hairline"
        >
          {line.slice(3)}
        </h3>,
      );
      continue;
    }
    if (line.startsWith("# ")) {
      blocks.push(
        <h2 key={i} className="text-[18px] font-bold text-primary pt-2">
          {line.slice(2)}
        </h2>,
      );
      continue;
    }
    if (line.startsWith("> ")) {
      blocks.push(
        <blockquote
          key={i}
          className="pl-3.5 py-1 border-l-2 border-[var(--accent-border)] text-muted italic text-[13.5px] break-words [overflow-wrap:anywhere]"
        >
          {line.slice(2)}
        </blockquote>,
      );
      continue;
    }
    if (line.trim().startsWith("- ") || line.trim().startsWith("* ")) {
      blocks.push(
        <div key={i} className="flex items-start gap-2.5 pl-1.5">
          <span className="mt-2.5 w-1.5 h-1.5 rounded-full bg-[var(--accent)] opacity-70 shrink-0" />
          <span className="break-words [overflow-wrap:anywhere]">{line.trim().slice(2)}</span>
        </div>,
      );
      continue;
    }
    if (!line.trim()) {
      blocks.push(<div key={i} className="h-2" />);
      continue;
    }
    blocks.push(
      <p key={i} className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
        {line}
      </p>,
    );
  }

  if (codeLines !== null) {
    blocks.push(
      <pre
        key="code-unclosed"
        className="p-3 rounded-xl bg-surface-2/80 border border-hairline text-[12.5px] font-mono text-primary overflow-x-auto whitespace-pre-wrap break-words [overflow-wrap:anywhere]"
      >
        {codeLines.join("\n")}
      </pre>,
    );
  }

  return (
    <div className="space-y-2 text-[14px] leading-[1.75] text-secondary break-words [overflow-wrap:anywhere]">
      {blocks}
    </div>
  );
}

interface PersonDraft {
  manualNotes: string;
  autoFacts: string[];
  pinnedFacts: string[];
  episodes: ThreadMemoryEpisode[];
}

export const MemoryPersonaPanel: React.FC<MemoryPersonaPanelProps> = ({
  memoryText,
  petMemoryText = "",
  agentConfig,
  chats,
  initialPersonThreadId = null,
  onClearInitialPersonThread,
  initialDocTab = null,
  onClearInitialDocTab,
  onOpenPetSettings,
  onJumpToThread,
  onDirtyChange,
  onSaveMemory,
  onSavePetMemory,
  onUpdateAgentConfig,
  onNotify,
}) => {
  const [activeDoc, setActiveDoc] = useState<DocTab>(() =>
    initialDocTab === "pet" ? "pet" : initialPersonThreadId ? "people" : "memory",
  );
  const [draft, setDraft] = useState(memoryText);
  const [promptDraft, setPromptDraft] = useState(agentConfig.systemPrompt || "");
  const [petMemoryDraft, setPetMemoryDraft] = useState(petMemoryText);
  const [petPersonaDraft, setPetPersonaDraft] = useState<Required<PetPersonaConfig>>(() => ({
    name: agentConfig.petPersona?.name ?? "",
    userTitle: agentConfig.petPersona?.userTitle || "主人",
    preset: agentConfig.petPersona?.preset || "cyber-cat",
    personaPrompt: agentConfig.petPersona?.personaPrompt ?? "",
    referenceOwnerMemory: agentConfig.petPersona?.referenceOwnerMemory !== false,
    autoExtractMemory: agentConfig.petPersona?.autoExtractMemory !== false,
  }));
  const [petAvatarUrl, setPetAvatarUrl] = useState<string | null>(null);
  const [savingPet, setSavingPet] = useState(false);
  const [splitPreview, setSplitPreview] = useState(false);
  const [snippetMenuOpen, setSnippetMenuOpen] = useState(false);
  const [savingMemory, setSavingMemory] = useState(false);
  const [savingPrompt, setSavingPrompt] = useState(false);

  // Per-person isolated memory state
  const [threadMemories, setThreadMemories] = useState<Record<string, ThreadMemoryRecord>>({});
  const [loadingPeople, setLoadingPeople] = useState(false);
  const [peopleQuery, setPeopleQuery] = useState("");
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(
    initialPersonThreadId || null,
  );
  const [personDraft, setPersonDraft] = useState<PersonDraft>({
    manualNotes: "",
    autoFacts: [],
    pinnedFacts: [],
    episodes: [],
  });
  const [newFactInput, setNewFactInput] = useState("");
  const [savingPerson, setSavingPerson] = useState(false);
  const [consolidatingMode, setConsolidatingMode] = useState<"extract" | "rotate" | null>(null);
  const [compactingPerson, setCompactingPerson] = useState(false);
  const [personContextMenu, setPersonContextMenu] = useState<{
    id: string;
    label: string;
    top: number;
    left: number;
  } | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [strategyOpen, setStrategyOpen] = useState(false);
  const [distillerOpen, setDistillerOpen] = useState(false);
  const [historyModal, setHistoryModal] = useState<{ scope: string; label: string } | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const petMemoryTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const snippetMenuRef = useRef<HTMLDivElement | null>(null);
  const lastSavedMemoryRef = useRef(memoryText);
  const lastSavedPetMemoryRef = useRef(petMemoryText);
  const lastSavedPromptRef = useRef(agentConfig.systemPrompt || "");
  const savedPetPersona: Required<PetPersonaConfig> = useMemo(
    () => ({
      name: agentConfig.petPersona?.name ?? "",
      userTitle: agentConfig.petPersona?.userTitle || "主人",
      preset: agentConfig.petPersona?.preset || "cyber-cat",
      personaPrompt: agentConfig.petPersona?.personaPrompt ?? "",
      referenceOwnerMemory: agentConfig.petPersona?.referenceOwnerMemory !== false,
      autoExtractMemory: agentConfig.petPersona?.autoExtractMemory !== false,
    }),
    [agentConfig.petPersona],
  );
  const lastSavedPetPersonaJsonRef = useRef(JSON.stringify(savedPetPersona));

  const activePetMeta = useMemo(() => {
    const charId = agentConfig.desktopPet?.character || "cyber-cat";
    const customPet = (agentConfig.desktopPet?.customPets || []).find((p) => p.id === charId);
    const species =
      customPet?.name ||
      (charId === "wolf-lamb"
        ? "披狼皮懒羊羊"
        : charId === "mochi-spirit"
          ? "糯米团子"
          : charId === "aurora-fox"
            ? "极光小狐"
            : "赛博黑猫");
    const emoji =
      charId === "wolf-lamb"
        ? "🐑"
        : charId === "mochi-spirit"
          ? "🍡"
          : charId === "aurora-fox"
            ? "🦊"
            : "🐱";
    return {
      charId,
      species,
      emoji,
      idleImageFile: customPet?.idleImageFile || null,
    };
  }, [agentConfig.desktopPet]);

  useEffect(() => {
    let alive = true;
    const file = activePetMeta.idleImageFile;
    if (!file) {
      setPetAvatarUrl(activePetMeta.charId === "wolf-lamb" ? wolfLambIdleImg : null);
      return;
    }
    if (!window.studio?.getCustomAssetDataUrl) {
      setPetAvatarUrl(null);
      return;
    }
    void window.studio
      .getCustomAssetDataUrl(file)
      .then((res) => {
        if (alive) setPetAvatarUrl(res?.ok && res.dataUrl ? res.dataUrl : null);
      })
      .catch(() => {
        if (alive) setPetAvatarUrl(null);
      });
    return () => {
      alive = false;
    };
  }, [activePetMeta.idleImageFile]);

  useEffect(() => {
    if (petMemoryText !== lastSavedPetMemoryRef.current) {
      if (petMemoryDraft === lastSavedPetMemoryRef.current) {
        setPetMemoryDraft(petMemoryText);
      }
      lastSavedPetMemoryRef.current = petMemoryText;
    }
  }, [petMemoryText, petMemoryDraft]);

  useEffect(() => {
    const nextJson = JSON.stringify(savedPetPersona);
    if (nextJson !== lastSavedPetPersonaJsonRef.current) {
      if (JSON.stringify(petPersonaDraft) === lastSavedPetPersonaJsonRef.current) {
        setPetPersonaDraft(savedPetPersona);
      }
      lastSavedPetPersonaJsonRef.current = nextJson;
    }
  }, [savedPetPersona, petPersonaDraft]);

  useEffect(() => {
    if (initialDocTab !== "pet") return;
    setActiveDoc("pet");
    onClearInitialDocTab?.();
  }, [initialDocTab, onClearInitialDocTab]);
  const selectedPersonIdRef = useRef<string | null>(selectedPersonId);
  selectedPersonIdRef.current = selectedPersonId;
  const personDraftRef = useRef<PersonDraft>(personDraft);
  personDraftRef.current = personDraft;
  const personDraftCacheRef = useRef<Map<string, PersonDraft>>(new Map());

  const memAuto: MemoryAutomationConfig = useMemo(
    () => ({ ...DEFAULT_MEM_AUTO, ...(agentConfig.memoryAutomation || {}) }),
    [agentConfig.memoryAutomation],
  );

  // Handle jump from ChatWorkbench -> 人物专属记忆
  useEffect(() => {
    if (!initialPersonThreadId) return;
    setActiveDoc("people");
    setSelectedPersonId(initialPersonThreadId);
    onClearInitialPersonThread?.();
  }, [initialPersonThreadId, onClearInitialPersonThread]);

  // Load all saved per-person memories on mount and when switching to "people" tab
  const loadThreadMemories = useCallback(async () => {
    if (!window.studio?.listThreadMemories) return;
    setLoadingPeople(true);
    try {
      const list = await window.studio.listThreadMemories();
      const map: Record<string, ThreadMemoryRecord> = {};
      for (const rec of list) {
        if (rec?.threadId) map[rec.threadId] = rec;
      }
      setThreadMemories(map);
    } catch {
      // Non-fatal
    } finally {
      setLoadingPeople(false);
    }
  }, []);

  useEffect(() => {
    void loadThreadMemories();
  }, [loadThreadMemories]);

  useEffect(() => {
    if (activeDoc === "people") {
      void loadThreadMemories();
    }
  }, [activeDoc, loadThreadMemories]);

  // Sync external changes only if local draft wasn't dirty
  useEffect(() => {
    if (draft === lastSavedMemoryRef.current) {
      setDraft(memoryText);
    }
    lastSavedMemoryRef.current = memoryText;
  }, [memoryText]);

  useEffect(() => {
    if (promptDraft === lastSavedPromptRef.current) {
      setPromptDraft(agentConfig.systemPrompt || "");
    }
    lastSavedPromptRef.current = agentConfig.systemPrompt || "";
  }, [agentConfig.systemPrompt]);

  // Merge contacts from saved memories, whitelist, and recent chats
  const peopleList = useMemo(() => {
    const chatMap = new Map<string, WeChatChat>();
    for (const c of chats) chatMap.set(c.id, c);

    const idSet = new Set<string>();
    for (const tid of Object.keys(threadMemories)) idSet.add(tid);
    for (const tid of agentConfig.allowDirectThreads || []) idSet.add(tid);
    for (const tid of agentConfig.allowGroupThreads || []) idSet.add(tid);
    for (const tid of Object.keys(agentConfig.threadRoles || {})) idSet.add(tid);
    for (const c of chats) idSet.add(c.id);

    const items = Array.from(idSet)
      .filter((id) => id && id !== "filehelper")
      .map((id) => {
        const chat = chatMap.get(id);
        const rec = threadMemories[id];
        const alias = agentConfig.threadAliases?.[id]?.trim();
        const label = alias || chat?.displayName?.trim() || id;
        const isGroup = chat ? chat.kind === "group" : id.endsWith("@chatroom");
        const isWhitelisted = isGroup
          ? (agentConfig.allowGroupThreads || []).includes(id)
          : Boolean(agentConfig.allowAllDirect) ||
            (agentConfig.allowDirectThreads || []).includes(id);
        const role: ThreadRole | null = isWhitelisted
          ? agentConfig.threadRoles?.[id] || (isGroup ? "guest" : "friend")
          : null;
        const hasContent = Boolean(
          rec && (rec.manualNotes.trim() || rec.autoFacts.length > 0 || rec.episodes.length > 0),
        );
        return {
          id,
          label,
          isGroup,
          role,
          rec,
          hasContent,
          sessionTurns: rec?.sessionTurns || 0,
          sessionTokens: rec?.sessionContextTokens || 0,
          sessionCachedTokens: rec?.sessionCachedTokens || 0,
          sessionTokenSource: rec?.sessionTokenSource || "estimated",
        };
      });

    const roleRank: Record<string, number> = { owner: 0, friend: 1, guest: 2 };
    items.sort((a, b) => {
      if (a.hasContent !== b.hasContent) return a.hasContent ? -1 : 1;
      const ra = a.role ? roleRank[a.role] : 9;
      const rb = b.role ? roleRank[b.role] : 9;
      if (ra !== rb) return ra - rb;
      if ((b.rec?.updatedAt || 0) !== (a.rec?.updatedAt || 0)) {
        return (b.rec?.updatedAt || 0) - (a.rec?.updatedAt || 0);
      }
      return a.label.localeCompare(b.label, "zh-CN");
    });
    return items;
  }, [chats, threadMemories, agentConfig]);

  const filteredPeople = useMemo(() => {
    const q = peopleQuery.trim().toLowerCase();
    if (!q) return peopleList;
    return peopleList.filter(
      (p) => p.label.toLowerCase().includes(q) || p.id.toLowerCase().includes(q),
    );
  }, [peopleList, peopleQuery]);

  // Auto-pick first person when opening "people" tab
  useEffect(() => {
    if (activeDoc !== "people") return;
    if (!selectedPersonId && peopleList.length > 0) {
      setSelectedPersonId(peopleList[0].id);
    }
  }, [activeDoc, selectedPersonId, peopleList]);

  const selectedPerson = useMemo(
    () => peopleList.find((p) => p.id === selectedPersonId) || null,
    [peopleList, selectedPersonId],
  );

  const selectedSavedRecord = useMemo<PersonDraft>(() => {
    const rec = selectedPersonId ? threadMemories[selectedPersonId] : undefined;
    return {
      manualNotes: rec?.manualNotes || "",
      autoFacts: rec?.autoFacts ? [...rec.autoFacts] : [],
      pinnedFacts: rec?.pinnedFacts ? [...rec.pinnedFacts] : [],
      episodes: rec?.episodes ? rec.episodes.map((e) => ({ ...e })) : [],
    };
  }, [selectedPersonId, threadMemories]);

  // Hydrate personDraft when switching selected contact (preserving unsaved edits per contact) or receiving fresh record
  const prevPersonIdRef = useRef<string | null>(null);
  const prevSavedJsonRef = useRef<string>("");
  useEffect(() => {
    const prevId = prevPersonIdRef.current;
    const nextJson = JSON.stringify(selectedSavedRecord);

    if (selectedPersonId !== prevId) {
      if (prevId) {
        const curDraft = personDraftRef.current;
        if (JSON.stringify(curDraft) !== prevSavedJsonRef.current) {
          personDraftCacheRef.current.set(prevId, {
            manualNotes: curDraft.manualNotes,
            autoFacts: [...curDraft.autoFacts],
            pinnedFacts: [...curDraft.pinnedFacts],
            episodes: curDraft.episodes.map((e) => ({ ...e })),
          });
        } else {
          personDraftCacheRef.current.delete(prevId);
        }
      }
      setConfirmDeleteKey(null);
      setNewFactInput("");
      const cached = selectedPersonId ? personDraftCacheRef.current.get(selectedPersonId) : undefined;
      if (cached) {
        setPersonDraft({
          manualNotes: cached.manualNotes,
          autoFacts: [...cached.autoFacts],
          pinnedFacts: [...cached.pinnedFacts],
          episodes: cached.episodes.map((e) => ({ ...e })),
        });
      } else {
        setPersonDraft(selectedSavedRecord);
      }
    } else if (JSON.stringify(personDraftRef.current) === prevSavedJsonRef.current) {
      setPersonDraft(selectedSavedRecord);
    }

    prevPersonIdRef.current = selectedPersonId;
    prevSavedJsonRef.current = nextJson;
  }, [selectedPersonId, selectedSavedRecord]);

  useEffect(() => {
    if (!confirmDeleteKey) return;
    const t = window.setTimeout(() => setConfirmDeleteKey(null), 3500);
    return () => window.clearTimeout(t);
  }, [confirmDeleteKey]);

  const isMemoryDirty = draft !== memoryText;
  const isPromptDirty = promptDraft !== (agentConfig.systemPrompt || "");
  const isPetMemoryDirty = petMemoryDraft !== petMemoryText;
  const isPetPersonaDirty = useMemo(
    () => JSON.stringify(petPersonaDraft) !== JSON.stringify(savedPetPersona),
    [petPersonaDraft, savedPetPersona],
  );
  const isPetDirty = isPetMemoryDirty || isPetPersonaDirty;
  const isPersonDirty = useMemo(
    () =>
      Boolean(selectedPersonId) &&
      JSON.stringify(personDraft) !== JSON.stringify(selectedSavedRecord),
    [selectedPersonId, personDraft, selectedSavedRecord],
  );

  useEffect(() => {
    onDirtyChange(isMemoryDirty || isPromptDirty || isPersonDirty || isPetDirty);
  }, [isMemoryDirty, isPromptDirty, isPersonDirty, isPetDirty, onDirtyChange]);

  useEffect(() => {
    return () => onDirtyChange(false);
  }, [onDirtyChange]);

  // Close snippet dropdown on outside click / Escape
  useEffect(() => {
    if (!snippetMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        snippetMenuRef.current &&
        !snippetMenuRef.current.contains(e.target as Node)
      ) {
        setSnippetMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSnippetMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [snippetMenuOpen]);

  const handleSaveMemoryClick = useCallback(async () => {
    if (savingMemory) return;
    setSavingMemory(true);
    try {
      const ok = await onSaveMemory(draft);
      if (ok !== false) {
        lastSavedMemoryRef.current = draft;
      }
    } finally {
      setSavingMemory(false);
    }
  }, [draft, onSaveMemory, savingMemory]);

  const handleSavePromptClick = useCallback(async () => {
    if (savingPrompt) return;
    setSavingPrompt(true);
    try {
      const ok = await onUpdateAgentConfig({ systemPrompt: promptDraft });
      if (ok !== false) {
        lastSavedPromptRef.current = promptDraft;
        onNotify("success", "已保存系统提示词");
      }
    } finally {
      setSavingPrompt(false);
    }
  }, [onNotify, onUpdateAgentConfig, promptDraft, savingPrompt]);

  const handleSavePetClick = useCallback(async () => {
    if (savingPet) return;
    setSavingPet(true);
    try {
      let personaOk = true;
      let memoryOk = true;
      if (isPetPersonaDirty) {
        const res = await onUpdateAgentConfig({
          petPersona: {
            name: petPersonaDraft.name.trim(),
            userTitle: petPersonaDraft.userTitle.trim() || "主人",
            preset: petPersonaDraft.preset,
            personaPrompt: petPersonaDraft.personaPrompt,
            referenceOwnerMemory: petPersonaDraft.referenceOwnerMemory,
            autoExtractMemory: petPersonaDraft.autoExtractMemory,
          },
        });
        personaOk = res !== false;
        if (personaOk) {
          lastSavedPetPersonaJsonRef.current = JSON.stringify({
            ...petPersonaDraft,
            name: petPersonaDraft.name.trim(),
            userTitle: petPersonaDraft.userTitle.trim() || "主人",
          });
        }
      }
      if (isPetMemoryDirty && onSavePetMemory) {
        const res = await onSavePetMemory(petMemoryDraft);
        memoryOk = res !== false;
        if (memoryOk) {
          lastSavedPetMemoryRef.current = petMemoryDraft;
        }
      }
      if (personaOk && memoryOk && isPetPersonaDirty && !isPetMemoryDirty) {
        onNotify("success", "灵宠人设已保存，下轮对话立即生效");
      }
    } finally {
      setSavingPet(false);
    }
  }, [
    isPetMemoryDirty,
    isPetPersonaDirty,
    onNotify,
    onSavePetMemory,
    onUpdateAgentConfig,
    petMemoryDraft,
    petPersonaDraft,
    savingPet,
  ]);

  const handleSavePersonClick = useCallback(async () => {
    const targetId = selectedPersonId;
    const targetLabel = selectedPerson?.label || targetId;
    if (!targetId || savingPerson) return;
    if (!window.studio?.saveThreadMemory) {
      onNotify("info", "预览模式：已暂存人物专属记忆");
      return;
    }
    const snapshotDraft: PersonDraft = {
      manualNotes: personDraft.manualNotes,
      autoFacts: [...personDraft.autoFacts],
      pinnedFacts: [...personDraft.pinnedFacts],
      episodes: personDraft.episodes.map((e) => ({ ...e })),
    };
    setSavingPerson(true);
    try {
      const saved = await window.studio.saveThreadMemory(targetId, snapshotDraft);
      personDraftCacheRef.current.delete(targetId);
      setThreadMemories((prev) => ({ ...prev, [targetId]: saved }));
      if (selectedPersonIdRef.current === targetId) {
        const cleanDraft: PersonDraft = {
          manualNotes: saved.manualNotes,
          autoFacts: [...saved.autoFacts],
          pinnedFacts: saved.pinnedFacts ? [...saved.pinnedFacts] : [],
          episodes: saved.episodes.map((e) => ({ ...e })),
        };
        setPersonDraft(cleanDraft);
        prevSavedJsonRef.current = JSON.stringify(cleanDraft);
      }
      onNotify("success", `已保存「${targetLabel}」的专属记忆`);
    } catch (err) {
      onNotify("error", `保存专属记忆失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSavingPerson(false);
    }
  }, [selectedPersonId, selectedPerson?.label, savingPerson, personDraft, onNotify]);

  const handleConsolidatePerson = async (rotateSession: boolean, overrideThreadId?: string) => {
    const targetId = overrideThreadId || selectedPersonId;
    if (!targetId || consolidatingMode || compactingPerson) return;
    if (!window.studio?.consolidateThreadMemory) {
      onNotify("warn", "浏览器预览模式无法提炼聊天记忆");
      return;
    }
    // Save unsaved manual edits first so extraction sees latest manualNotes
    if (targetId === selectedPersonId && isPersonDirty) {
      await handleSavePersonClick();
    }
    setConsolidatingMode(rotateSession ? "rotate" : "extract");
    try {
      const res = await window.studio.consolidateThreadMemory(targetId, {
        rotateSession,
      });
      if (!res.ok) {
        onNotify("error", res.error || "提炼记忆失败");
        return;
      }
      if (res.record) {
        personDraftCacheRef.current.delete(targetId);
        setThreadMemories((prev) => ({ ...prev, [targetId]: res.record! }));
        if (selectedPersonIdRef.current === targetId) {
          const nextDraft: PersonDraft = {
            manualNotes: res.record.manualNotes,
            autoFacts: [...res.record.autoFacts],
            pinnedFacts: res.record.pinnedFacts ? [...res.record.pinnedFacts] : [],
            episodes: res.record.episodes.map((e) => ({ ...e })),
          };
          setPersonDraft(nextDraft);
          prevSavedJsonRef.current = JSON.stringify(nextDraft);
        }
      }
      onNotify("success", res.message || "人物记忆提炼完成");
    } catch (err) {
      onNotify("error", `提炼失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setConsolidatingMode(null);
    }
  };

  const handleCompactPerson = async (overrideThreadId?: string) => {
    const targetId = overrideThreadId || selectedPersonId;
    if (!targetId || compactingPerson || consolidatingMode) return;
    if (!window.studio?.compactThreadMemory) {
      onNotify("warn", "浏览器预览模式无法整理记忆");
      return;
    }
    if (targetId === selectedPersonId && isPersonDirty) {
      await handleSavePersonClick();
    }
    setCompactingPerson(true);
    try {
      const res = await window.studio.compactThreadMemory(targetId);
      if (!res.ok) {
        onNotify("error", res.error || "记忆智能整理失败");
        return;
      }
      if (res.record) {
        personDraftCacheRef.current.delete(targetId);
        setThreadMemories((prev) => ({ ...prev, [targetId]: res.record! }));
        if (selectedPersonIdRef.current === targetId) {
          const nextDraft: PersonDraft = {
            manualNotes: res.record.manualNotes,
            autoFacts: [...res.record.autoFacts],
            pinnedFacts: res.record.pinnedFacts ? [...res.record.pinnedFacts] : [],
            episodes: res.record.episodes.map((e) => ({ ...e })),
          };
          setPersonDraft(nextDraft);
          prevSavedJsonRef.current = JSON.stringify(nextDraft);
        }
      }
      onNotify("success", res.message || "已完成记忆智能整理");
    } catch (err) {
      onNotify("error", `整理失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setCompactingPerson(false);
    }
  };

  const handleTogglePinFact = (fact: string) => {
    setPersonDraft((prev) => {
      const exists = prev.pinnedFacts.includes(fact);
      return {
        ...prev,
        pinnedFacts: exists
          ? prev.pinnedFacts.filter((p) => p !== fact)
          : [...prev.pinnedFacts, fact],
      };
    });
  };

  const handleAddManualFact = () => {
    const clean = newFactInput.trim();
    if (!clean) return;
    if (personDraft.autoFacts.some((f) => f.trim() === clean)) {
      setNewFactInput("");
      return;
    }
    setPersonDraft((prev) => ({
      ...prev,
      autoFacts: [...prev.autoFacts, clean.slice(0, 180)],
    }));
    setNewFactInput("");
  };

  const handleUpdateMemAuto = async (patch: Partial<MemoryAutomationConfig>) => {
    await onUpdateAgentConfig({
      memoryAutomation: {
        ...memAuto,
        ...patch,
      },
    });
  };

  // Global Cmd+S / Ctrl+S shortcut & Escape to close global strategy modal / disarm delete confirm
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (personContextMenu) {
          setPersonContextMenu(null);
          return;
        }
        if (confirmDeleteKey) {
          setConfirmDeleteKey(null);
          return;
        }
        if (strategyOpen) {
          setStrategyOpen(false);
          return;
        }
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        if (strategyOpen || distillerOpen) return;
        e.preventDefault();
        if (activeDoc === "memory" && isMemoryDirty) {
          void handleSaveMemoryClick();
        } else if (activeDoc === "people" && isPersonDirty) {
          void handleSavePersonClick();
        } else if (activeDoc === "pet" && isPetDirty) {
          void handleSavePetClick();
        } else if (activeDoc === "prompt" && isPromptDirty) {
          void handleSavePromptClick();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    confirmDeleteKey,
    personContextMenu,
    strategyOpen,
    distillerOpen,
    activeDoc,
    isMemoryDirty,
    isPersonDirty,
    isPetDirty,
    isPromptDirty,
    handleSaveMemoryClick,
    handleSavePersonClick,
    handleSavePetClick,
    handleSavePromptClick,
  ]);

  const insertSnippet = (snippet: string) => {
    setSnippetMenuOpen(false);
    const el = textareaRef.current;
    if (!el) {
      setDraft((prev) => `${prev.trimEnd()}\n${snippet}`);
      return;
    }
    const start = el.selectionStart ?? draft.length;
    const end = el.selectionEnd ?? draft.length;
    const next = draft.slice(0, start) + snippet + draft.slice(end);
    setDraft(next);
    requestAnimationFrame(() => {
      el.focus();
      const cursor = start + snippet.length;
      el.setSelectionRange(cursor, cursor);
    });
  };

  const memoryStats = useMemo(() => {
    const chars = draft.length;
    const lines = draft ? draft.split("\n").length : 0;
    return { chars, lines };
  }, [draft]);

  const promptStats = useMemo(() => {
    const chars = promptDraft.length;
    const lines = promptDraft ? promptDraft.split("\n").length : 0;
    return { chars, lines };
  }, [promptDraft]);

  const configuredPeopleCount = useMemo(
    () => peopleList.filter((p) => p.hasContent).length,
    [peopleList],
  );

  const petMemoryStats = useMemo(() => {
    const chars = petMemoryDraft.length;
    const lines = petMemoryDraft ? petMemoryDraft.split("\n").length : 0;
    return { chars, lines };
  }, [petMemoryDraft]);

  const activeDirty =
    activeDoc === "memory"
      ? isMemoryDirty
      : activeDoc === "people"
        ? isPersonDirty
        : activeDoc === "pet"
          ? isPetDirty
          : activeDoc === "prompt"
            ? isPromptDirty
            : false;
  const activeSaving =
    activeDoc === "memory"
      ? savingMemory
      : activeDoc === "people"
        ? savingPerson
        : activeDoc === "pet"
          ? savingPet
          : activeDoc === "prompt"
            ? savingPrompt
            : false;

  const handlePrimarySave = () => {
    if (activeDoc === "memory") void handleSaveMemoryClick();
    else if (activeDoc === "people") void handleSavePersonClick();
    else if (activeDoc === "pet") void handleSavePetClick();
    else void handleSavePromptClick();
  };

  const handleRevertActive = () => {
    if (activeDoc === "memory") setDraft(memoryText);
    else if (activeDoc === "people") setPersonDraft(selectedSavedRecord);
    else if (activeDoc === "pet") {
      setPetPersonaDraft(savedPetPersona);
      setPetMemoryDraft(petMemoryText);
    } else setPromptDraft(agentConfig.systemPrompt || "");
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full bg-canvas">
      {/* Unified 52px Header */}
      <header className="page-header px-6 border-b border-hairline flex items-center justify-between gap-4 titlebar-drag">
        <div className="no-drag flex items-center gap-3 min-w-0">
          <div className="studio-segment">
            <button
              type="button"
              data-active={activeDoc === "memory"}
              onClick={() => setActiveDoc("memory")}
              className="studio-segment-item !py-1 !px-3 !text-[13px]"
            >
              <span>全局人设</span>
              {isMemoryDirty && (
                <span
                  className="w-1.5 h-1.5 rounded-full bg-amber-500"
                  title="有未保存更改"
                />
              )}
            </button>
            <button
              type="button"
              data-active={activeDoc === "people"}
              onClick={() => setActiveDoc("people")}
              className="studio-segment-item !py-1 !px-3 !text-[13px]"
            >
              <span>人物专属记忆</span>
              {configuredPeopleCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-[var(--accent-soft)] text-accent text-[11px] font-mono tabular-nums">
                  {configuredPeopleCount}
                </span>
              )}
              {isPersonDirty && (
                <span
                  className="w-1.5 h-1.5 rounded-full bg-amber-500"
                  title="有未保存更改"
                />
              )}
            </button>
            <button
              type="button"
              data-active={activeDoc === "pet"}
              onClick={() => setActiveDoc("pet")}
              className="studio-segment-item !py-1 !px-3 !text-[13px]"
            >
              <span>灵宠人设与记忆</span>
              {isPetDirty && (
                <span
                  className="w-1.5 h-1.5 rounded-full bg-amber-500"
                  title="有未保存更改"
                />
              )}
            </button>
            <button
              type="button"
              data-active={activeDoc === "prompt"}
              onClick={() => setActiveDoc("prompt")}
              className="studio-segment-item !py-1 !px-3 !text-[13px]"
            >
              <span>系统提示词</span>
              {isPromptDirty && (
                <span
                  className="w-1.5 h-1.5 rounded-full bg-amber-500"
                  title="有未保存更改"
                />
              )}
            </button>
            <button
              type="button"
              data-active={activeDoc === "monitor"}
              onClick={() => setActiveDoc("monitor")}
              className="studio-segment-item !py-1 !px-3 !text-[13px]"
            >
              <span>上下文监控</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 no-drag">
          {activeDoc === "memory" && (
            <>
              <button
                type="button"
                onClick={async () => {
                  if (isMemoryDirty) {
                    const ok = await onSaveMemory(draft);
                    if (ok === false) return;
                    lastSavedMemoryRef.current = draft;
                  }
                  setDistillerOpen(true);
                }}
                className="studio-btn studio-btn-secondary h-8 px-3 text-[12.5px]"
                title="从历史聊天记录中提炼真实口癖、句式与 Few-Shot 写入全局人设"
              >
                <Sparkles className="w-3.5 h-3.5 text-accent" />
                <span>蒸馏聊天风格</span>
              </button>

              {/* Insert Template Dropdown */}
              <div className="relative" ref={snippetMenuRef}>
                <button
                  type="button"
                  onClick={() => setSnippetMenuOpen((v) => !v)}
                  className="studio-btn studio-btn-secondary h-8 px-3 text-[12.5px]"
                >
                  <Plus className="w-3.5 h-3.5 text-accent" />
                  <span>插入模板</span>
                  <ChevronDown className="w-3.5 h-3.5 text-muted" />
                </button>

                {snippetMenuOpen && (
                  <div
                    className="absolute right-0 top-full mt-1.5 w-60 rounded-xl bg-surface border border-strong p-1.5 z-40 animate-fade-up"
                    style={{ boxShadow: "var(--shadow-modal)" }}
                  >
                    {SNIPPETS.map((s) => (
                      <button
                        key={s.label}
                        type="button"
                        onClick={() => insertSnippet(s.template)}
                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-[var(--bg-hover)] transition-colors"
                      >
                        <div className="text-[13px] font-medium text-primary">
                          {s.label}
                        </div>
                        <div className="text-[12px] text-muted mt-0.5">
                          {s.desc}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setHistoryModal({ scope: "global", label: "全局人设 (memory.md)" })}
                className="studio-btn studio-btn-secondary h-8 px-3 text-[12.5px]"
                title="查看全局记忆变更历史并支持一键撤销"
              >
                <History className="w-3.5 h-3.5 text-muted" />
                <span>变更历史</span>
              </button>

              <button
                type="button"
                onClick={() => setSplitPreview((v) => !v)}
                className={`studio-btn h-8 px-3 text-[12.5px] border ${
                  splitPreview
                    ? "bg-[var(--accent-soft)] border-[var(--accent-border)] text-accent"
                    : "studio-btn-secondary"
                }`}
              >
                <Columns2 className="w-3.5 h-3.5" />
                <span>{splitPreview ? "关闭预览" : "分栏预览"}</span>
              </button>
            </>
          )}

          {activeDoc === "people" && (
            <>
              <button
                type="button"
                onClick={() => setStrategyOpen(true)}
                className="studio-btn studio-btn-secondary h-8 px-3 text-[12.5px]"
                title="配置全局自动记忆提炼与防超长上下文轮换策略（所有联系人共用）"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-muted" />
                <span>
                  全局策略 ·{" "}
                  <span className="font-mono tabular-nums text-accent">
                    {memAuto.enabled ? formatTokenCount(memAuto.contextTokenBudget) : "关"}
                  </span>
                </span>
              </button>

              {selectedPersonId && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const chat = chats.find((c) => c.id === selectedPersonId);
                      const label =
                        agentConfig.threadAliases?.[selectedPersonId] ||
                        chat?.displayName ||
                        selectedPersonId;
                      setHistoryModal({ scope: selectedPersonId, label });
                    }}
                    className="studio-btn studio-btn-secondary h-8 px-2.5 text-[12.5px]"
                    title="查看该联系人专属记忆变更历史并支持一键撤销"
                  >
                    <History className="w-3.5 h-3.5 text-muted" />
                    <span>历史</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleConsolidatePerson(false)}
                    disabled={Boolean(consolidatingMode) || compactingPerson}
                    className="studio-btn studio-btn-secondary h-8 px-3 text-[12.5px]"
                    title="从最近微信聊天记录中提炼该联系人的个人事实与前情摘要"
                  >
                    {consolidatingMode === "extract" ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 text-accent" />
                    )}
                    <span>提炼记忆</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleConsolidatePerson(true)}
                    disabled={Boolean(consolidatingMode) || compactingPerson}
                    className="studio-btn studio-btn-secondary h-8 px-3 text-[12.5px]"
                    title="提炼记忆、生成前情摘要，并主动开启全新清爽会话防上下文膨胀"
                  >
                    {consolidatingMode === "rotate" ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-tone" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5 text-emerald-tone" />
                    )}
                    <span>压缩并换新会话</span>
                  </button>
                </>
              )}
            </>
          )}

          {activeDoc === "pet" && (
            <>
              {onOpenPetSettings && (
                <button
                  type="button"
                  onClick={() => onOpenPetSettings()}
                  className="studio-btn studio-btn-ghost h-8 px-2.5 text-[12.5px]"
                  title="前往灵宠设置更换形象或上传自定义灵宠"
                >
                  <Sparkles className="w-3.5 h-3.5 text-accent" />
                  <span>切换形象</span>
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  setHistoryModal({ scope: "pet", label: "灵宠专属记忆 (pet-memory.md)" })
                }
                className="studio-btn studio-btn-ghost h-8 px-2.5 text-[12.5px]"
                title="查看灵宠专属记忆变更历史并支持一键撤销"
              >
                <History className="w-3.5 h-3.5" />
                <span>变更历史</span>
              </button>
            </>
          )}

          {activeDoc !== "monitor" && activeDirty && (
            <button
              type="button"
              onClick={handleRevertActive}
              className="studio-btn studio-btn-ghost h-8 px-2.5 text-[12.5px]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>还原</span>
            </button>
          )}

          {activeDoc !== "monitor" && (
            <button
              type="button"
              onClick={handlePrimarySave}
              disabled={activeSaving || !activeDirty}
              className="studio-btn studio-btn-primary h-8 px-3.5 text-[12.5px]"
            >
              {activeSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>保存</span>
              <kbd className="ml-0.5 text-[12px] font-mono opacity-80">⌘S</kbd>
            </button>
          )}
        </div>
      </header>

      {/* Tab 1: Global Persona Memory */}
      {activeDoc === "memory" && (
        <div className="flex-1 min-h-0 flex overflow-hidden relative">
          <div
            className={`flex-1 flex flex-col min-w-0 min-h-0 ${
              splitPreview ? "border-r border-hairline" : ""
            }`}
          >
            <textarea
              ref={textareaRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              spellCheck={false}
              placeholder="# 全局人设记忆&#10;&#10;在这里记录你自己的身份背景、近期状态、口语习惯与 Few-Shot 聊天范例；单个联系人的私密喜好与前情请放到「人物专属记忆」中严格隔离。"
              className={`flex-1 w-full h-full resize-none overflow-y-auto bg-transparent text-[14.5px] leading-[1.85] text-primary placeholder:text-faint focus:outline-none ${
                splitPreview
                  ? "px-7 py-6"
                  : "px-[max(2.5rem,calc(50%-390px))] py-7"
              }`}
            />
          </div>

          {splitPreview && (
            <div className="w-[46%] overflow-y-auto px-7 py-6 bg-surface/40">
              <div className="text-[12px] font-medium text-muted mb-3">
                Markdown 预览
              </div>
              {draft.trim() ? (
                renderSimpleMarkdown(draft)
              ) : (
                <p className="text-[13px] text-faint">暂无内容可预览</p>
              )}
            </div>
          )}

          <div className="pointer-events-none absolute right-5 bottom-3.5 px-2.5 py-1 rounded-full bg-surface/85 backdrop-blur border border-hairline text-[12px] font-mono tabular-nums text-faint">
            {memoryStats.chars.toLocaleString()} 字 · {memoryStats.lines} 行
          </div>
        </div>
      )}

      {/* Tab 2: Per-Person Isolated Memory + Rolling Compaction */}
      {activeDoc === "people" && (
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* Left Contact Selector */}
          <aside className="w-[252px] shrink-0 border-r border-hairline bg-sidebar/50 flex flex-col min-h-0">
            <div className="p-3 border-b border-hairline">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-faint absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={peopleQuery}
                  onChange={(e) => setPeopleQuery(e.target.value)}
                  placeholder="搜索联系人…"
                  className="studio-input w-full h-8 pl-8 pr-7 text-[12.5px]"
                />
                {peopleQuery && (
                  <button
                    type="button"
                    onClick={() => setPeopleQuery("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-faint hover:text-primary"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {loadingPeople && peopleList.length === 0 ? (
                <div className="py-10 flex flex-col items-center gap-2 text-muted text-[12.5px]">
                  <Loader2 className="w-4 h-4 animate-spin text-accent" />
                  <span>加载联系人档案…</span>
                </div>
              ) : filteredPeople.length === 0 ? (
                <div className="py-10 text-center text-[12.5px] text-faint px-4">
                  暂无匹配的联系人
                </div>
              ) : (
                filteredPeople.map((p) => {
                  const active = p.id === selectedPersonId;
                  const factsLen = p.rec?.autoFacts.length || 0;
                  const epLen = p.rec?.episodes.length || 0;
                  const hasManual = Boolean(p.rec?.manualNotes.trim());
                  const subParts: string[] = [];
                  if (hasManual) subParts.push("备注");
                  if (factsLen > 0) subParts.push(`${factsLen} 事实`);
                  if (epLen > 0) subParts.push(`${epLen} 摘要`);

                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelectedPersonId(p.id)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        const menuW = 210;
                        const menuH = 225;
                        const left = Math.max(8, Math.min(e.clientX, window.innerWidth - menuW - 8));
                        const top = Math.max(8, Math.min(e.clientY, window.innerHeight - menuH - 8));
                        setPersonContextMenu({ id: p.id, label: p.label, top, left });
                      }}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2.5 rounded-xl text-left transition-colors ${
                        active
                          ? "bg-[var(--bg-active)] text-primary"
                          : "hover:bg-[var(--bg-hover)] text-secondary"
                      }`}
                    >
                      <ContactAvatar
                        contactId={p.id}
                        name={p.label}
                        kind={p.id.endsWith("@chatroom") ? "group" : "direct"}
                        sizeClass="w-8 h-8"
                        roundedClass="rounded-full"
                        singleChar
                        fallbackClassName="bg-surface-2 text-[13px] font-semibold text-secondary"
                        badge={
                          p.hasContent ? (
                            <span className="absolute -right-0.5 -bottom-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-[var(--bg-sidebar)]" />
                          ) : undefined
                        }
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[13px] font-medium text-primary truncate">
                            {p.label}
                          </span>
                          {p.sessionTokens > 0 ? (
                            <span className="text-[11px] font-mono tabular-nums text-faint shrink-0">
                              {formatTokenCount(p.sessionTokens)}
                            </span>
                          ) : p.sessionTurns > 0 ? (
                            <span className="text-[11px] font-mono tabular-nums text-faint shrink-0">
                              {p.sessionTurns}轮
                            </span>
                          ) : null}
                        </div>
                        <div className="text-[12px] text-muted truncate mt-0.5">
                          {subParts.length > 0 ? subParts.join(" · ") : "尚未建立专属档案"}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* Right Per-Person Memory Editor */}
          <div className="flex-1 min-w-0 overflow-y-auto">
            {!selectedPerson ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-8 gap-2.5 text-muted">
                <UserRound className="w-8 h-8 text-faint" />
                <p className="text-[14px] font-medium text-secondary">
                  选择左侧联系人管理专属记忆
                </p>
                <p className="text-[13px] text-faint max-w-sm">
                  每个联系人的画像、自动沉淀事实与前情摘要均独立存储，严防多好友串台或超长上下文失忆。
                </p>
              </div>
            ) : (
              <div className="max-w-[780px] mx-auto px-7 py-6 space-y-5">
                {/* Identity + Isolation + Session Turn Meter */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <ContactAvatar
                      contactId={selectedPerson.id}
                      name={selectedPerson.label}
                      kind={selectedPerson.id.endsWith("@chatroom") ? "group" : "direct"}
                      sizeClass="w-11 h-11"
                      roundedClass="rounded-2xl"
                      singleChar
                      eager
                      fallbackClassName="bg-surface-2 text-[15px] font-semibold text-secondary border border-hairline"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <h3 className="text-[16px] font-semibold text-primary truncate">
                          {selectedPerson.label}
                        </h3>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--emerald-soft)] text-emerald-tone text-[12px] font-medium">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>仅此会话可见</span>
                        </span>
                        {onJumpToThread && (
                          <button
                            type="button"
                            onClick={() => onJumpToThread(selectedPerson.id)}
                            className="studio-btn studio-btn-secondary h-7 px-2.5 text-[12px]"
                            title={`切回与「${selectedPerson.label}」的聊天窗口`}
                          >
                            <ArrowUpRight className="w-3.5 h-3.5 text-accent" />
                            <span>去聊天</span>
                          </button>
                        )}
                      </div>
                      <div className="text-[12px] font-mono text-faint mt-1 truncate">
                        {selectedPerson.id}
                      </div>
                    </div>
                  </div>

                  {(() => {
                    const budget = Math.max(16000, memAuto.contextTokenBudget || 160000);
                    const used = selectedPerson.sessionTokens || 0;
                    const pct = Math.min(100, Math.round((used / budget) * 100));
                    const barColor =
                      pct >= 85
                        ? "bg-rose-500"
                        : pct >= 60
                          ? "bg-amber-500"
                          : "bg-emerald-500";
                    const cachedNote =
                      selectedPerson.sessionCachedTokens > 0
                        ? ` · 缓存命中 ${formatTokenCount(selectedPerson.sessionCachedTokens)}`
                        : "";
                    return (
                      <div
                        className="flex flex-col gap-1.5 px-3.5 py-2 rounded-xl bg-surface border border-hairline shrink-0 min-w-[204px]"
                        title={`上下文水位：${used.toLocaleString()} / ${budget.toLocaleString()} tokens（${
                          selectedPerson.sessionTokenSource === "exact" ? "实测" : "估算"
                        }）${cachedNote}`}
                      >
                        <div className="flex items-center justify-between gap-3 text-[12px]">
                          <span className="inline-flex items-center gap-1.5 text-secondary">
                            <Clock className="w-3.5 h-3.5 text-muted" />
                            <span>
                              上下文{" "}
                              <span className="font-mono font-semibold text-primary tabular-nums">
                                {formatTokenCount(used)} / {formatTokenCount(budget)}
                              </span>
                            </span>
                          </span>
                          <span className="font-mono tabular-nums text-faint">
                            {selectedPerson.sessionTurns} 轮
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-surface-2 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${barColor}`}
                            style={{ width: `${Math.max(used > 0 ? 4 : 0, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Card 1: Manual Fixed Profile Notes */}
                <section className="studio-card p-5 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h4 className="text-[14px] font-semibold text-primary">
                        手动固定备注
                      </h4>
                      <p className="text-[12.5px] text-muted mt-0.5">
                        记录 TA 的生日、喜好、雷区与相处方式，AI 自动提炼永远不会覆盖这里。
                      </p>
                    </div>
                    {!personDraft.manualNotes.trim() && (
                      <button
                        type="button"
                        onClick={() =>
                          setPersonDraft((prev) => ({
                            ...prev,
                            manualNotes: PERSON_NOTE_TEMPLATE,
                          }))
                        }
                        className="studio-btn studio-btn-secondary h-8 px-3 text-[12px] shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5 text-accent" />
                        <span>套用模板</span>
                      </button>
                    )}
                  </div>

                  <textarea
                    value={personDraft.manualNotes}
                    onChange={(e) =>
                      setPersonDraft((prev) => ({
                        ...prev,
                        manualNotes: e.target.value,
                      }))
                    }
                    spellCheck={false}
                    rows={6}
                    placeholder="例如：生日、喜欢的 IP、饮食雷区、聊天偏好、情绪特点…"
                    className="studio-input w-full px-3.5 py-3 text-[13.5px] leading-7 resize-y min-h-[140px]"
                  />
                </section>

                {/* Card 2: Auto-Extracted Atomic Facts */}
                <section className="studio-card p-5 space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h4 className="text-[14px] font-semibold text-primary">
                        自动沉淀的长期细节
                      </h4>
                      <p className="text-[12.5px] text-muted mt-0.5">
                        后台静默提炼；接近上限时自动清理过期短期事并语义合并，点击图钉可置顶永不淘汰。
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className="text-[12px] font-mono tabular-nums text-faint">
                        {personDraft.autoFacts.length} / {memAuto.maxFacts}
                        {personDraft.pinnedFacts.length > 0
                          ? ` · ${personDraft.pinnedFacts.length} 置顶`
                          : ""}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCompactPerson()}
                        disabled={
                          compactingPerson ||
                          Boolean(consolidatingMode) ||
                          (personDraft.autoFacts.length < 2 &&
                            personDraft.episodes.length <= memAuto.maxEpisodes)
                        }
                        className="studio-btn studio-btn-secondary h-7 px-2.5 text-[12px]"
                        title="立即调用轻量模型清理过期短期安排、合并重复事实与归并旧摘要（核心置顶项受保护）"
                      >
                        {compactingPerson ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
                        ) : (
                          <Wand2 className="w-3.5 h-3.5 text-accent" />
                        )}
                        <span>{compactingPerson ? "整理中…" : "智能整理"}</span>
                      </button>
                    </div>
                  </div>

                  {personDraft.autoFacts.length > 0 ? (
                    <div className="space-y-1.5">
                      {personDraft.autoFacts.map((fact, idx) => {
                        const isPinned = personDraft.pinnedFacts.includes(fact);
                        return (
                          <div
                            key={`${idx}-${fact.slice(0, 16)}`}
                            className={`group flex items-start justify-between gap-2.5 px-3 py-2 rounded-xl border transition-colors ${
                              isPinned
                                ? "bg-[var(--amber-soft)]/50 border-amber-500/25"
                                : "bg-surface-2/60 border-hairline"
                            }`}
                          >
                            <div className="flex items-start gap-2.5 min-w-0">
                              <span
                                className={`mt-2 w-1.5 h-1.5 rounded-full shrink-0 ${
                                  isPinned ? "bg-amber-500" : "bg-[var(--accent)]"
                                }`}
                              />
                              <span className="text-[13px] text-primary leading-relaxed break-words">
                                {isPinned && (
                                  <span className="inline-block mr-1.5 px-1.5 py-0.2 rounded bg-[var(--amber-soft)] text-amber-tone text-[11px] font-medium align-middle">
                                    核心
                                  </span>
                                )}
                                {fact}
                              </span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleTogglePinFact(fact)}
                                className={`p-1 rounded-lg transition-opacity ${
                                  isPinned
                                    ? "opacity-100 text-amber-tone hover:opacity-80"
                                    : "opacity-0 group-hover:opacity-100 focus:opacity-100 text-muted hover:text-amber-tone"
                                }`}
                                title={
                                  isPinned
                                    ? "取消核心置顶（保存后生效）"
                                    : "置顶为核心记忆，永不被上限或智能整理淘汰（保存后生效）"
                                }
                              >
                                <Pin className={`w-3.5 h-3.5 ${isPinned ? "fill-current" : ""}`} />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const key = `fact:${idx}`;
                                  if (confirmDeleteKey === key) {
                                    setConfirmDeleteKey(null);
                                    setPersonDraft((prev) => {
                                      const removed = prev.autoFacts[idx];
                                      return {
                                        ...prev,
                                        autoFacts: prev.autoFacts.filter((_, i) => i !== idx),
                                        pinnedFacts: prev.pinnedFacts.filter((p) => p !== removed),
                                      };
                                    });
                                  } else {
                                    setConfirmDeleteKey(key);
                                  }
                                }}
                                className={`rounded-lg transition-opacity shrink-0 ${
                                  confirmDeleteKey === `fact:${idx}`
                                    ? "opacity-100 px-2 py-0.5 text-[11.5px] font-medium bg-[var(--rose-soft)] text-rose-tone"
                                    : "opacity-0 group-hover:opacity-100 focus:opacity-100 text-muted hover:text-rose-tone p-1"
                                }`}
                                title={
                                  confirmDeleteKey === `fact:${idx}`
                                    ? "再次点击确认删除（删除后点击右上角保存生效）"
                                    : "删除这条记忆"
                                }
                              >
                                {confirmDeleteKey === `fact:${idx}` ? (
                                  <span>确认?</span>
                                ) : (
                                  <Trash2 className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="px-3.5 py-4 rounded-xl bg-surface-2/40 border border-dashed border-hairline text-[12.5px] text-faint text-center">
                      暂无自动沉淀的细节 — 聊完静默后会自动整理，或点击右上角「提炼记忆」立即提取。
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newFactInput}
                      onChange={(e) => setNewFactInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddManualFact();
                        }
                      }}
                      placeholder="手动补充一条关于 TA 的长期事实，回车添加…"
                      className="studio-input flex-1 h-9 px-3 text-[13px]"
                    />
                    <button
                      type="button"
                      onClick={handleAddManualFact}
                      disabled={!newFactInput.trim()}
                      className="studio-btn studio-btn-secondary h-9 px-3 text-[12.5px] shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>添加</span>
                    </button>
                  </div>
                </section>

                {/* Card 3: Rolling Episodic Summaries */}
                <section className="studio-card p-5 space-y-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h4 className="text-[14px] font-semibold text-primary">
                        滚动前情摘要
                      </h4>
                      <p className="text-[12.5px] text-muted mt-0.5">
                        真实上下文触达水位或长时闲置自动换新会话时，将旧对话递进压缩存放在这里，确保不断片、不漂移。
                      </p>
                    </div>
                    <span className="text-[12px] font-mono tabular-nums text-faint shrink-0">
                      {personDraft.episodes.length} / {memAuto.maxEpisodes}
                    </span>
                  </div>

                  {personDraft.episodes.length > 0 ? (
                    <div className="space-y-2">
                      {personDraft.episodes.map((ep) => (
                        <div
                          key={ep.id}
                          className="group p-3.5 rounded-xl bg-surface-2/60 border border-hairline space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-[12px] font-mono text-muted">
                              <span>{ep.dateLabel || "近期"}</span>
                              {ep.turnCount > 0 && (
                                <span className="text-faint">· {ep.turnCount} 条记录</span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                const key = `ep:${ep.id}`;
                                if (confirmDeleteKey === key) {
                                  setConfirmDeleteKey(null);
                                  setPersonDraft((prev) => ({
                                    ...prev,
                                    episodes: prev.episodes.filter((item) => item.id !== ep.id),
                                  }));
                                } else {
                                  setConfirmDeleteKey(key);
                                }
                              }}
                              className={`rounded-lg transition-opacity ${
                                confirmDeleteKey === `ep:${ep.id}`
                                  ? "opacity-100 px-2 py-0.5 text-[11.5px] font-medium bg-[var(--rose-soft)] text-rose-tone"
                                  : "opacity-0 group-hover:opacity-100 focus:opacity-100 text-muted hover:text-rose-tone p-1"
                              }`}
                              title={
                                confirmDeleteKey === `ep:${ep.id}`
                                  ? "再次点击确认删除该前情摘要"
                                  : "删除这段前情摘要"
                              }
                            >
                              {confirmDeleteKey === `ep:${ep.id}` ? (
                                <span>确认?</span>
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                          <p className="text-[13px] text-primary leading-relaxed whitespace-pre-wrap">
                            {ep.summary}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="px-3.5 py-4 rounded-xl bg-surface-2/40 border border-dashed border-hairline text-[12.5px] text-faint text-center">
                      暂无前情摘要 — 真实上下文达到 {formatTokenCount(memAuto.contextTokenBudget)} tokens 或闲置 {Math.round((memAuto.rotateIdleHours || 336) / 24)} 天后会自动递进压缩归档。
                    </div>
                  )}
                </section>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 4: Owner Context & Cache Telemetry Monitor */}
      {activeDoc === "monitor" && (
        <ContextMonitorTab
          chats={chats}
          onJumpToThread={onJumpToThread}
          onNotify={onNotify}
        />
      )}

      {/* Global Shared Memory & Compaction Strategy Modal */}
      {strategyOpen && (
        <div
          className="fixed inset-0 z-[70] bg-[var(--bg-backdrop)] backdrop-blur-sm flex items-center justify-center p-5 animate-fade-up"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setStrategyOpen(false);
          }}
        >
          <div
            className="w-full max-w-[540px] rounded-2xl bg-surface border border-strong overflow-hidden"
            style={{ boxShadow: "var(--shadow-modal)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-hairline flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <SlidersHorizontal className="w-4 h-4 text-accent shrink-0" />
                <div className="min-w-0">
                  <h3 className="text-[14.5px] font-semibold text-primary">
                    全局自动记忆与防超长轮换策略
                  </h3>
                  <p className="text-[12px] text-muted mt-0.5">
                    全局公共设置，统一作用于所有联系人与群聊会话（修改后即时生效）
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStrategyOpen(false)}
                className="studio-btn studio-btn-ghost w-8 h-8 p-0 shrink-0"
                aria-label="关闭"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-[13px] font-medium text-primary">
                    启用人物专属记忆与自动轮换
                  </div>
                  <div className="text-[12px] text-muted mt-0.5">
                    按联系人隔离注入专属档案，并在触达上下文水位时自动递进压缩换新会话
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={memAuto.enabled}
                  onClick={() => void handleUpdateMemAuto({ enabled: !memAuto.enabled })}
                  className={`w-10 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
                    memAuto.enabled ? "bg-emerald-500" : "bg-surface-3"
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-white shadow-sm transform transition-transform ${
                      memAuto.enabled ? "translate-x-4" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-[13px] font-medium text-primary">
                    睡眠期后台静默提炼（不重置会话）
                  </div>
                  <div className="text-[12px] text-muted mt-0.5">
                    对话静默 20 分钟后异步提炼个人细节写入档案，完全不打断当前 Session 与 Prompt Cache
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={memAuto.autoExtract}
                  onClick={() =>
                    void handleUpdateMemAuto({ autoExtract: !memAuto.autoExtract })
                  }
                  className={`w-10 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
                    memAuto.autoExtract ? "bg-emerald-500" : "bg-surface-3"
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-white shadow-sm transform transition-transform ${
                      memAuto.autoExtract ? "translate-x-4" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <label className="space-y-1.5">
                  <span className="text-[12px] text-muted">压缩水位（K tokens）</span>
                  <NumericInput
                    min={16}
                    max={900}
                    step={16}
                    fallback={160}
                    commitOnBlurOnly
                    value={Math.round((memAuto.contextTokenBudget || 160000) / 1000)}
                    onChange={(k) => {
                      void handleUpdateMemAuto({ contextTokenBudget: k * 1000 });
                    }}
                    className="studio-input w-full h-9 px-3 text-[13px] font-mono"
                  />
                </label>
                <label className="space-y-1.5">
                  <span className="text-[12px] text-muted">长时闲置轮换（天）</span>
                  <NumericInput
                    min={1}
                    max={60}
                    fallback={14}
                    commitOnBlurOnly
                    value={Math.max(1, Math.round((memAuto.rotateIdleHours || 336) / 24))}
                    onChange={(days) => {
                      void handleUpdateMemAuto({ rotateIdleHours: days * 24 });
                    }}
                    className="studio-input w-full h-9 px-3 text-[13px] font-mono"
                  />
                </label>
                <label className="space-y-1.5">
                  <span className="text-[12px] text-muted">轮数兜底上限（轮）</span>
                  <NumericInput
                    min={30}
                    max={2000}
                    step={50}
                    fallback={500}
                    commitOnBlurOnly
                    value={memAuto.maxSessionTurns}
                    onChange={(v) => {
                      void handleUpdateMemAuto({ maxSessionTurns: v });
                    }}
                    className="studio-input w-full h-9 px-3 text-[13px] font-mono"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <label className="space-y-1.5">
                  <span className="text-[12px] text-muted">最多保留事实条数（5–100）</span>
                  <NumericInput
                    min={5}
                    max={100}
                    step={5}
                    fallback={40}
                    commitOnBlurOnly
                    value={memAuto.maxFacts}
                    onChange={(v) => {
                      void handleUpdateMemAuto({ maxFacts: v });
                    }}
                    className="studio-input w-full h-9 px-3 text-[13px] font-mono"
                  />
                </label>
                <label className="space-y-1.5">
                  <span className="text-[12px] text-muted">最多保留前情摘要段（1–15）</span>
                  <NumericInput
                    min={1}
                    max={15}
                    fallback={6}
                    commitOnBlurOnly
                    value={memAuto.maxEpisodes}
                    onChange={(v) => {
                      void handleUpdateMemAuto({ maxEpisodes: v });
                    }}
                    className="studio-input w-full h-9 px-3 text-[13px] font-mono"
                  />
                </label>
              </div>

              <div className="px-3 py-2 rounded-xl bg-surface-2/60 border border-hairline text-[12px] text-muted flex items-center justify-between gap-2">
                <span>记忆整理模型：</span>
                <span className="font-mono text-secondary truncate">
                  {memAuto.memoryModel &&
                  (memAuto.memoryModel.harness ||
                    memAuto.memoryModel.model ||
                    memAuto.memoryModel.providerId)
                    ? [
                        memAuto.memoryModel.harness || agentConfig.activeHarness,
                        memAuto.memoryModel.model,
                        memAuto.memoryModel.reasoningEffort,
                      ]
                        .filter(Boolean)
                        .join(" · ")
                    : "自动轻量降档（可在「模型与 Harness → 角色分流」单独指定）"}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[12px] text-faint mr-1">推荐水位：</span>
                {[
                  { label: "64K（省额）", val: 64000 },
                  { label: "160K（1M 推荐）", val: 160000 },
                  { label: "300K（长续航）", val: 300000 },
                  { label: "600K（极限长窗）", val: 600000 },
                ].map((preset) => {
                  const active = memAuto.contextTokenBudget === preset.val;
                  return (
                    <button
                      key={preset.val}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() =>
                        void handleUpdateMemAuto({ contextTokenBudget: preset.val })
                      }
                      className={`px-2.5 py-1 rounded-lg text-[12px] border transition-colors ${
                        active
                          ? "bg-[var(--accent-soft)] border-[var(--accent-border)] text-accent font-medium"
                          : "bg-surface-2/60 border-hairline text-muted hover:text-primary"
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="px-5 py-3 border-t border-hairline flex justify-end">
              <button
                type="button"
                onClick={() => setStrategyOpen(false)}
                className="studio-btn studio-btn-primary h-8 px-4 text-[12.5px]"
              >
                完成
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Desktop Pet / Personal Assistant Isolated Persona & Memory */}
      {activeDoc === "pet" && (
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* Left: Pet Identity & Personality Settings */}
          <aside className="w-[376px] shrink-0 border-r border-hairline bg-sidebar/40 overflow-y-auto p-5 space-y-5">
            <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-surface border border-hairline">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-surface-2 border border-hairline flex items-center justify-center overflow-hidden shrink-0">
                  {petAvatarUrl ? (
                    <img
                      src={petAvatarUrl}
                      alt={activePetMeta.species}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-[22px] leading-none">{activePetMeta.emoji}</span>
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-[14px] font-semibold text-primary truncate">
                    {petPersonaDraft.name.trim() || activePetMeta.species}
                  </div>
                  <div className="text-[11.5px] text-muted truncate">
                    当前形象：{activePetMeta.species} · 个人助手大脑
                  </div>
                </div>
              </div>
              {onOpenPetSettings && (
                <button
                  type="button"
                  onClick={() => onOpenPetSettings()}
                  className="studio-btn studio-btn-secondary h-7 px-2.5 text-[11.5px] shrink-0"
                >
                  换形象
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1.5">
                <span className="block text-[12px] font-medium text-secondary">灵宠名字</span>
                <input
                  type="text"
                  maxLength={32}
                  value={petPersonaDraft.name}
                  onChange={(e) =>
                    setPetPersonaDraft((prev) => ({ ...prev, name: e.target.value }))
                  }
                  placeholder={activePetMeta.species}
                  className="studio-input w-full h-8 px-2.5 text-[12.5px]"
                />
              </label>
              <label className="space-y-1.5">
                <span className="block text-[12px] font-medium text-secondary">对你的称呼</span>
                <input
                  type="text"
                  maxLength={20}
                  value={petPersonaDraft.userTitle}
                  onChange={(e) =>
                    setPetPersonaDraft((prev) => ({ ...prev, userTitle: e.target.value }))
                  }
                  placeholder="主人 / 老板"
                  className="studio-input w-full h-8 px-2.5 text-[12.5px]"
                />
              </label>
            </div>

            <div className="space-y-2">
              <div className="text-[12px] font-medium text-secondary">性格模板（点击套用）</div>
              <div className="grid grid-cols-2 gap-2">
                {PET_PERSONA_PRESETS.map((p) => {
                  const selected = petPersonaDraft.preset === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() =>
                        setPetPersonaDraft((prev) => ({
                          ...prev,
                          preset: p.id,
                          personaPrompt: p.prompt,
                        }))
                      }
                      className={`px-3 py-2 rounded-xl border text-left transition-all ${
                        selected
                          ? "bg-[var(--accent-soft)] border-[var(--accent-border)] text-primary"
                          : "bg-surface border-hairline hover:border-strong text-secondary"
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-[12.5px] font-medium">
                        <span>{p.emoji}</span>
                        <span>{p.title}</span>
                      </div>
                      <div className="text-[11px] text-faint mt-0.5">{p.badge}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-medium text-secondary">性格与说话风格</span>
                <span className="text-[11px] text-faint">技术任务自动保持严谨</span>
              </div>
              <textarea
                rows={5}
                maxLength={4000}
                value={petPersonaDraft.personaPrompt}
                onChange={(e) =>
                  setPetPersonaDraft((prev) => ({
                    ...prev,
                    preset: "custom",
                    personaPrompt: e.target.value,
                  }))
                }
                placeholder="描述你希望灵宠怎么和你相处、说话语气、口癖与陪伴风格（留空将使用所选模板默认设定）…"
                className="studio-input w-full p-3 text-[12.5px] leading-[1.65] resize-y min-h-[108px]"
              />
            </div>

            <div className="space-y-2.5 pt-2 border-t border-hairline">
              <label className="flex items-start justify-between gap-3 cursor-pointer">
                <div className="space-y-0.5">
                  <div className="text-[12.5px] font-medium text-primary">
                    只读参考主人全局档案
                  </div>
                  <div className="text-[11.5px] text-muted leading-snug">
                    允许灵宠参考微信全局记忆里的基础身份，绝不回写污染微信分身
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={petPersonaDraft.referenceOwnerMemory}
                  onChange={(e) =>
                    setPetPersonaDraft((prev) => ({
                      ...prev,
                      referenceOwnerMemory: e.target.checked,
                    }))
                  }
                  className="mt-1 accent-[var(--accent)]"
                />
              </label>

              <label className="flex items-start justify-between gap-3 cursor-pointer">
                <div className="space-y-0.5">
                  <div className="text-[12.5px] font-medium text-primary">
                    对话中主动沉淀灵宠记忆
                  </div>
                  <div className="text-[11.5px] text-muted leading-snug">
                    你在个人助手提到长期偏好、项目路径或约定时，自动写入右侧专属记忆
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={petPersonaDraft.autoExtractMemory}
                  onChange={(e) =>
                    setPetPersonaDraft((prev) => ({
                      ...prev,
                      autoExtractMemory: e.target.checked,
                    }))
                  }
                  className="mt-1 accent-[var(--accent)]"
                />
              </label>
            </div>
          </aside>

          {/* Right: Dedicated Pet Memory Editor (pet-memory.md) */}
          <div className="flex-1 min-w-0 min-h-0 flex flex-col relative">
            <div className="px-6 py-3 border-b border-hairline flex flex-wrap items-center justify-between gap-2 bg-surface/35">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[13px] font-semibold text-primary">
                  灵宠专属长期记忆 (pet-memory.md)
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/12 text-emerald-tone border border-emerald-500/25 text-[11px] font-medium">
                  <ShieldCheck className="w-3 h-3" />
                  与微信分身完全隔离
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {PET_MEMORY_SNIPPETS.map((sn) => (
                  <button
                    key={sn.label}
                    type="button"
                    onClick={() => {
                      setPetMemoryDraft((prev) =>
                        prev.trimEnd() ? `${prev.trimEnd()}\n${sn.template}` : sn.template.trimStart(),
                      );
                      requestAnimationFrame(() => petMemoryTextareaRef.current?.focus());
                    }}
                    className="h-6 px-2 rounded-md bg-surface-2 hover:bg-[var(--bg-hover)] border border-hairline text-[11.5px] text-secondary hover:text-primary transition-colors"
                  >
                    + {sn.label}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              ref={petMemoryTextareaRef}
              value={petMemoryDraft}
              onChange={(e) => setPetMemoryDraft(e.target.value)}
              spellCheck={false}
              placeholder="# 灵宠专属记忆&#10;&#10;在这里记录你和灵宠之间的约定、你的研发/科研习惯、常用项目路径、提醒与作息偏好。&#10;个人助手对话中触发的「记住这件事」会自动追加到这里，绝不会泄漏给微信好友或污染微信分身人设。"
              className="flex-1 w-full h-full resize-none overflow-y-auto bg-transparent px-7 py-6 text-[14.5px] leading-[1.85] text-primary placeholder:text-faint focus:outline-none"
            />

            <div className="pointer-events-none absolute right-5 bottom-3.5 px-2.5 py-1 rounded-full bg-surface/85 backdrop-blur border border-hairline text-[12px] font-mono tabular-nums text-faint">
              {petMemoryStats.chars.toLocaleString()} 字 · {petMemoryStats.lines} 行
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: System Prompt */}
      {activeDoc === "prompt" && (
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="max-w-[820px] w-full h-full mx-auto px-8 py-6 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[13px] text-muted leading-relaxed">
                控制 Agent 的底层聊天规范、多气泡节奏与特殊指令。保存后立即作用于后续对话。
              </p>
              <span className="text-[12px] font-mono tabular-nums text-faint shrink-0">
                {promptStats.chars.toLocaleString()} 字 · {promptStats.lines} 行
              </span>
            </div>

            <textarea
              value={promptDraft}
              onChange={(e) => setPromptDraft(e.target.value)}
              spellCheck={false}
              placeholder="输入自定义系统提示词..."
              className="studio-input flex-1 w-full min-h-[420px] px-4 py-3.5 text-[13.5px] leading-7 font-mono resize-none"
            />
          </div>
        </div>
      )}

      {/* Right-click context menu for contact list in People Memory tab */}
      {personContextMenu && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setPersonContextMenu(null)}
            onContextMenu={(e) => {
              e.preventDefault();
              setPersonContextMenu(null);
            }}
          />
          <div
            className="fixed z-50 w-[210px] rounded-xl bg-surface border border-strong p-1.5 space-y-0.5 animate-fade-up"
            style={{
              top: personContextMenu.top,
              left: personContextMenu.left,
              boxShadow: "var(--shadow-modal)",
            }}
          >
            <div className="px-2.5 py-1.5 border-b border-hairline mb-1">
              <div className="text-[12.5px] font-medium text-primary truncate">
                {personContextMenu.label}
              </div>
              <div className="text-[11px] font-mono text-faint truncate">
                {personContextMenu.id}
              </div>
            </div>
            {onJumpToThread && (
              <button
                type="button"
                onClick={() => {
                  const tid = personContextMenu.id;
                  setPersonContextMenu(null);
                  onJumpToThread(tid);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12.5px] font-medium text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
              >
                <ArrowUpRight className="w-3.5 h-3.5 text-accent shrink-0" />
                <span>去聊天</span>
              </button>
            )}
            <button
              type="button"
              disabled={Boolean(consolidatingMode) || compactingPerson}
              onClick={() => {
                const tid = personContextMenu.id;
                setPersonContextMenu(null);
                setSelectedPersonId(tid);
                void handleConsolidatePerson(false, tid);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2 disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5 text-accent shrink-0" />
              <span>立即提炼记忆</span>
            </button>
            <button
              type="button"
              disabled={Boolean(consolidatingMode) || compactingPerson}
              onClick={() => {
                const tid = personContextMenu.id;
                setPersonContextMenu(null);
                setSelectedPersonId(tid);
                void handleCompactPerson(tid);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2 disabled:opacity-50"
            >
              <Wand2 className="w-3.5 h-3.5 text-accent shrink-0" />
              <span>智能整理记忆</span>
            </button>
            <button
              type="button"
              disabled={Boolean(consolidatingMode) || compactingPerson}
              onClick={() => {
                const tid = personContextMenu.id;
                setPersonContextMenu(null);
                setSelectedPersonId(tid);
                void handleConsolidatePerson(true, tid);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12px] text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2 disabled:opacity-50"
            >
              <RefreshCw className="w-3.5 h-3.5 text-emerald-tone shrink-0" />
              <span>压缩并换新会话</span>
            </button>
            <div className="my-1 border-t border-hairline" />
            <button
              type="button"
              onClick={async () => {
                const tid = personContextMenu.id;
                setPersonContextMenu(null);
                try {
                  await navigator.clipboard.writeText(tid);
                  onNotify("success", `已复制微信 ID：${tid}`);
                } catch {
                  onNotify("error", "复制失败");
                }
              }}
              className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12px] text-muted hover:text-primary hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-2"
            >
              <Copy className="w-3.5 h-3.5 shrink-0" />
              <span>复制微信 ID</span>
            </button>
          </div>
        </>
      )}

      <StyleDistillerModal
        open={distillerOpen}
        chats={chats}
        agentConfig={agentConfig}
        onClose={() => setDistillerOpen(false)}
        onApplyMergedMemory={async (merged) => {
          const ok = await onSaveMemory(merged);
          if (ok !== false) {
            setDraft(merged);
            lastSavedMemoryRef.current = merged;
          }
          return ok;
        }}
        onNotify={onNotify}
      />

      <MemoryHistoryModal
        open={Boolean(historyModal)}
        scope={historyModal?.scope || "global"}
        scopeLabel={historyModal?.label || "全局人设"}
        onClose={() => setHistoryModal(null)}
        onUndone={async ({ memoryText: restoredText, threadId }) => {
          if (typeof restoredText === "string") {
            if (historyModal?.scope === "pet") {
              setPetMemoryDraft(restoredText);
              lastSavedPetMemoryRef.current = restoredText;
            } else {
              setDraft(restoredText);
              lastSavedMemoryRef.current = restoredText;
            }
          }
          if (threadId && window.studio?.getThreadMemory) {
            const refreshed = await window.studio.getThreadMemory(threadId);
            setThreadMemories((prev) => ({ ...prev, [threadId]: refreshed }));
            if (selectedPersonIdRef.current === threadId) {
              setPersonDraft({
                manualNotes: refreshed.manualNotes || "",
                autoFacts: [...(refreshed.autoFacts || [])],
                pinnedFacts: [...(refreshed.pinnedFacts || [])],
                episodes: [...(refreshed.episodes || [])],
              });
            }
          }
        }}
        onNotify={onNotify}
      />
    </div>
  );
};
