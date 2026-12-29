import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  Columns2,
  Loader2,
  Plus,
  RotateCcw,
  Save,
} from "lucide-react";
import type { AgentConfig } from "@shared/types";

interface MemoryPersonaPanelProps {
  memoryText: string;
  agentConfig: AgentConfig;
  onDirtyChange: (dirty: boolean) => void;
  onSaveMemory: (content: string) => Promise<void>;
  onUpdateAgentConfig: (patch: Partial<AgentConfig>) => Promise<void>;
  onNotify: (level: "info" | "success" | "warn" | "error", text: string) => void;
}

type DocTab = "memory" | "prompt";

const SNIPPETS: Array<{ label: string; desc: string; template: string }> = [
  {
    label: "联系人备注",
    desc: "记录称呼、偏好与禁忌",
    template:
      "\n### 联系人备注：[姓名 / wxid]\n- 关系：\n- 称呼习惯：\n- 聊天偏好与禁忌：\n",
  },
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

function renderSimpleMarkdown(md: string): React.ReactNode {
  const lines = md.split("\n");
  return (
    <div className="space-y-2 text-[14px] leading-[1.75] text-secondary">
      {lines.map((line, i) => {
        if (line.startsWith("### ")) {
          return (
            <h4 key={i} className="text-[14.5px] font-semibold text-primary pt-2.5">
              {line.slice(4)}
            </h4>
          );
        }
        if (line.startsWith("## ")) {
          return (
            <h3
              key={i}
              className="text-[15.5px] font-semibold text-primary pt-4 pb-1.5 border-b border-hairline"
            >
              {line.slice(3)}
            </h3>
          );
        }
        if (line.startsWith("# ")) {
          return (
            <h2 key={i} className="text-[18px] font-bold text-primary pt-2">
              {line.slice(2)}
            </h2>
          );
        }
        if (line.startsWith("> ")) {
          return (
            <blockquote
              key={i}
              className="pl-3.5 py-1 border-l-2 border-[var(--accent-border)] text-muted italic text-[13.5px]"
            >
              {line.slice(2)}
            </blockquote>
          );
        }
        if (line.trim().startsWith("- ") || line.trim().startsWith("* ")) {
          return (
            <div key={i} className="flex items-start gap-2.5 pl-1.5">
              <span className="mt-2.5 w-1.5 h-1.5 rounded-full bg-[var(--accent)] opacity-70 shrink-0" />
              <span>{line.trim().slice(2)}</span>
            </div>
          );
        }
        if (!line.trim()) {
          return <div key={i} className="h-2" />;
        }
        return (
          <p key={i} className="whitespace-pre-wrap">
            {line}
          </p>
        );
      })}
    </div>
  );
}

export const MemoryPersonaPanel: React.FC<MemoryPersonaPanelProps> = ({
  memoryText,
  agentConfig,
  onDirtyChange,
  onSaveMemory,
  onUpdateAgentConfig,
  onNotify,
}) => {
  const [activeDoc, setActiveDoc] = useState<DocTab>("memory");
  const [draft, setDraft] = useState(memoryText);
  const [promptDraft, setPromptDraft] = useState(agentConfig.systemPrompt || "");
  const [splitPreview, setSplitPreview] = useState(false);
  const [snippetMenuOpen, setSnippetMenuOpen] = useState(false);
  const [savingMemory, setSavingMemory] = useState(false);
  const [savingPrompt, setSavingPrompt] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const snippetMenuRef = useRef<HTMLDivElement | null>(null);
  const lastSavedMemoryRef = useRef(memoryText);
  const lastSavedPromptRef = useRef(agentConfig.systemPrompt || "");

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

  const isMemoryDirty = draft !== memoryText;
  const isPromptDirty = promptDraft !== (agentConfig.systemPrompt || "");

  useEffect(() => {
    onDirtyChange(isMemoryDirty || isPromptDirty);
  }, [isMemoryDirty, isPromptDirty, onDirtyChange]);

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
      await onSaveMemory(draft);
      lastSavedMemoryRef.current = draft;
    } finally {
      setSavingMemory(false);
    }
  }, [draft, onSaveMemory, savingMemory]);

  const handleSavePromptClick = useCallback(async () => {
    if (savingPrompt) return;
    setSavingPrompt(true);
    try {
      await onUpdateAgentConfig({ systemPrompt: promptDraft });
      lastSavedPromptRef.current = promptDraft;
      onNotify("success", "已保存系统提示词");
    } finally {
      setSavingPrompt(false);
    }
  }, [onNotify, onUpdateAgentConfig, promptDraft, savingPrompt]);

  // Global Cmd+S / Ctrl+S shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (isMemoryDirty) {
          void handleSaveMemoryClick();
        }
        if (isPromptDirty) {
          void handleSavePromptClick();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isMemoryDirty, isPromptDirty, handleSaveMemoryClick, handleSavePromptClick]);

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

  const activeDirty = activeDoc === "memory" ? isMemoryDirty : isPromptDirty;
  const activeSaving = activeDoc === "memory" ? savingMemory : savingPrompt;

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
              <span>全局记忆</span>
              {isMemoryDirty && (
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
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 no-drag">
          {activeDoc === "memory" && (
            <>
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

          {activeDirty && (
            <button
              type="button"
              onClick={() =>
                activeDoc === "memory"
                  ? setDraft(memoryText)
                  : setPromptDraft(agentConfig.systemPrompt || "")
              }
              className="studio-btn studio-btn-ghost h-8 px-2.5 text-[12.5px]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>还原</span>
            </button>
          )}

          <button
            type="button"
            onClick={
              activeDoc === "memory"
                ? handleSaveMemoryClick
                : handleSavePromptClick
            }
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
        </div>
      </header>

      {/* Main Document Area */}
      {activeDoc === "memory" ? (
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
              placeholder="# 全局记忆与人设&#10;&#10;在这里记录你的身份背景、口语习惯、核心联系人关系与近期动态，对话与朋友圈互动都会自动读取。"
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

          {/* Subtle bottom-right counter */}
          <div className="pointer-events-none absolute right-5 bottom-3.5 px-2.5 py-1 rounded-full bg-surface/85 backdrop-blur border border-hairline text-[12px] font-mono tabular-nums text-faint">
            {memoryStats.chars.toLocaleString()} 字 · {memoryStats.lines} 行
          </div>
        </div>
      ) : (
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
    </div>
  );
};
