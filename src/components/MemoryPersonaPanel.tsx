import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpenText,
  ChevronDown,
  ChevronRight,
  Columns2,
  FileCode2,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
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

const SNIPPETS: Array<{ label: string; template: string }> = [
  {
    label: "+ 添加联系人备注",
    template:
      "\n### 联系人备注：[姓名 / wxid]\n- 关系：\n- 称呼习惯：\n- 聊天偏好与禁忌：\n",
  },
  {
    label: "+ 添加口头禅",
    template:
      "\n### 常用口头禅与语气\n- 常见表达：嗯嗯 / 哈哈 / 行呀 / 晚点看\n- 标点习惯：少用句号，多用自然短句分段\n",
  },
  {
    label: "+ 添加近期备忘",
    template:
      "\n### 近期备忘与日程\n- 本周安排：\n- 正在忙的项目：\n- 回复节奏说明：\n",
  },
  {
    label: "+ 添加回复边界",
    template:
      "\n### 边界与禁忌规则\n- 不主动承诺金钱转账、借钱或签署协议\n- 涉及隐私验证码/账号密码一律拒绝并提醒本人确认\n",
  },
];

function renderSimpleMarkdown(md: string): React.ReactNode {
  const lines = md.split("\n");
  return (
    <div className="space-y-1.5 text-[13px] leading-relaxed text-secondary">
      {lines.map((line, i) => {
        if (line.startsWith("### ")) {
          return (
            <h4 key={i} className="text-[13.5px] font-semibold text-primary pt-2">
              {line.slice(4)}
            </h4>
          );
        }
        if (line.startsWith("## ")) {
          return (
            <h3
              key={i}
              className="text-[14.5px] font-semibold text-primary pt-3 pb-1 border-b border-hairline"
            >
              {line.slice(3)}
            </h3>
          );
        }
        if (line.startsWith("# ")) {
          return (
            <h2 key={i} className="text-[16px] font-bold text-primary pt-2">
              {line.slice(2)}
            </h2>
          );
        }
        if (line.startsWith("> ")) {
          return (
            <blockquote
              key={i}
              className="pl-3 py-0.5 border-l-2 border-indigo-500/50 text-muted italic"
            >
              {line.slice(2)}
            </blockquote>
          );
        }
        if (line.trim().startsWith("- ") || line.trim().startsWith("* ")) {
          return (
            <div key={i} className="flex items-start gap-2 pl-2">
              <span className="text-indigo-400 mt-1.5 w-1.5 h-1.5 rounded-full bg-indigo-400/70 shrink-0" />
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
  const [draft, setDraft] = useState(memoryText);
  const [promptDraft, setPromptDraft] = useState(agentConfig.systemPrompt || "");
  const [splitPreview, setSplitPreview] = useState(false);
  const [promptExpanded, setPromptExpanded] = useState(false);
  const [savingMemory, setSavingMemory] = useState(false);
  const [savingPrompt, setSavingPrompt] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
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
      onNotify("success", "已保存高级 System Prompt");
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
          handleSaveMemoryClick();
        }
        if (isPromptDirty) {
          handleSavePromptClick();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isMemoryDirty, isPromptDirty, handleSaveMemoryClick, handleSavePromptClick]);

  const insertSnippet = (snippet: string) => {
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

  const stats = useMemo(() => {
    const chars = draft.length;
    const lines = draft ? draft.split("\n").length : 0;
    return { chars, lines };
  }, [draft]);

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full bg-canvas">
      {/* Header with macOS drag strip */}
      <header className="min-h-[54px] px-6 py-2 border-b border-hairline flex items-center justify-between gap-4 titlebar-drag shrink-0">
        <div className="no-drag flex items-center gap-2.5 min-w-0">
          <BookOpenText className="w-4 h-4 text-indigo-400 shrink-0" />
          <h2 className="text-[14.5px] font-semibold text-primary">
            全局记忆与人设
          </h2>
          <span className="px-2 py-0.5 rounded bg-surface-2 border border-hairline text-[11px] font-mono text-muted">
            memory.md
          </span>
          {isMemoryDirty && (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 text-[11px] font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
              <span>未保存</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0 no-drag">
          <span className="text-[11.5px] font-mono text-faint hidden sm:inline">
            {stats.chars.toLocaleString()} 字 · {stats.lines} 行
          </span>

          <button
            type="button"
            onClick={() => setSplitPreview((v) => !v)}
            className={`studio-btn px-2.5 py-1.5 text-[12px] border ${
              splitPreview
                ? "bg-indigo-500/15 border-indigo-500/30 text-indigo-400"
                : "studio-btn-secondary"
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" />
            <span>{splitPreview ? "关闭预览" : "分栏预览"}</span>
          </button>

          {isMemoryDirty && (
            <button
              type="button"
              onClick={() => setDraft(memoryText)}
              className="studio-btn studio-btn-ghost px-2.5 py-1.5 text-[12px]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>还原</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleSaveMemoryClick}
            disabled={savingMemory || !isMemoryDirty}
            className="studio-btn studio-btn-primary px-3.5 py-1.5 text-[12px]"
          >
            {savingMemory ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span>保存</span>
            <kbd className="ml-0.5 text-[10px] font-mono opacity-80">⌘S</kbd>
          </button>
        </div>
      </header>

      {/* Quick Snippet Chips */}
      <div className="px-6 py-2.5 border-b border-hairline flex items-center gap-2 flex-wrap bg-sidebar/30 shrink-0">
        <span className="text-[11.5px] text-faint inline-flex items-center gap-1 mr-1">
          <Sparkles className="w-3 h-3" />
          <span>快捷插入：</span>
        </span>
        {SNIPPETS.map((s) => (
          <button
            key={s.label}
            type="button"
            onClick={() => insertSnippet(s.template)}
            className="px-2.5 py-1 rounded-lg bg-surface border border-hairline hover:border-strong text-[11.5px] text-secondary hover:text-primary transition-colors inline-flex items-center gap-1"
          >
            <Plus className="w-3 h-3 text-indigo-400" />
            <span>{s.label.replace(/^\+\s*/, "")}</span>
          </button>
        ))}
      </div>

      {/* Main Editor + Optional Split Preview */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <div className={`flex-1 flex flex-col min-w-0 ${splitPreview ? "border-r border-hairline" : ""}`}>
          <textarea
            ref={textareaRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            spellCheck={false}
            placeholder="# 全局记忆与人设&#10;&#10;在这里记录你的身份背景、语气口癖、核心联系人关系与长期备忘。每次 AI 回复与主动聊天都会自动读取这份文档..."
            className="flex-1 w-full resize-none bg-canvas px-6 py-5 text-[13.5px] leading-7 font-mono text-primary placeholder:text-faint focus:outline-none"
          />
        </div>

        {splitPreview && (
          <div className="w-[46%] overflow-y-auto px-6 py-5 bg-surface/40">
            <div className="text-[11px] font-mono uppercase tracking-wider text-faint mb-3">
              Markdown 预览
            </div>
            {draft.trim() ? (
              renderSimpleMarkdown(draft)
            ) : (
              <p className="text-[12.5px] text-faint">暂无内容可预览</p>
            )}
          </div>
        )}
      </div>

      {/* Collapsible systemPrompt Advanced Editor */}
      <div className="border-t border-hairline bg-sidebar/50 shrink-0">
        <button
          type="button"
          onClick={() => setPromptExpanded((v) => !v)}
          className="w-full px-6 py-2.5 flex items-center justify-between text-left hover:bg-[var(--bg-hover)] transition-colors"
        >
          <div className="flex items-center gap-2">
            {promptExpanded ? (
              <ChevronDown className="w-4 h-4 text-muted" />
            ) : (
              <ChevronRight className="w-4 h-4 text-muted" />
            )}
            <FileCode2 className="w-3.5 h-3.5 text-muted" />
            <span className="text-[12.5px] font-medium text-primary">
              高级系统提示词（systemPrompt）
            </span>
            <span className="text-[11px] font-mono text-faint">
              {promptDraft.length} 字
            </span>
            {isPromptDirty && (
              <span className="w-2 h-2 rounded-full bg-amber-400" title="未保存修改" />
            )}
          </div>
          <span className="text-[11.5px] text-muted">
            {promptExpanded ? "收起" : "展开高级编辑"}
          </span>
        </button>

        {promptExpanded && (
          <div className="px-6 pb-4 pt-1 space-y-2.5 animate-fade-up">
            <p className="text-[11.5px] text-muted">
              控制 Agent 的底层行为规范、分段发气泡格式（<span className="font-mono">NO_REPLY</span>、表情包调用、朋友圈互动准则等）。修改后立即作用于后续对话轮次。
            </p>
            <textarea
              rows={7}
              value={promptDraft}
              onChange={(e) => setPromptDraft(e.target.value)}
              spellCheck={false}
              placeholder="输入自定义系统提示词..."
              className="studio-input w-full px-3.5 py-2.5 text-[12px] leading-6 font-mono resize-y"
            />
            <div className="flex items-center justify-end gap-2">
              {isPromptDirty && (
                <button
                  type="button"
                  onClick={() => setPromptDraft(agentConfig.systemPrompt || "")}
                  className="studio-btn studio-btn-ghost px-3 py-1.5 text-[12px]"
                >
                  放弃更改
                </button>
              )}
              <button
                type="button"
                onClick={handleSavePromptClick}
                disabled={savingPrompt || !isPromptDirty}
                className="studio-btn studio-btn-primary px-3.5 py-1.5 text-[12px]"
              >
                {savingPrompt ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>保存 System Prompt</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
