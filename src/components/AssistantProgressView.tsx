import React, { useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, ChevronRight, Circle, Loader2, X } from "lucide-react";
import type {
  AssistantLiveProgress,
  AssistantPlanStep,
  AssistantProgressStep,
  AssistantThinkingTrace,
} from "@shared/types";

function fmtSeconds(ms: number): string {
  const sec = Math.max(0.1, ms / 1000);
  if (sec < 60) return `${sec.toFixed(1)}s`;
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}m${s}s`;
}

/** Strip `/bin/zsh -lc "..."` / `bash -lc '...'` shell wrappers so users see the real command. */
function cleanCommandPreview(raw?: string): string {
  let cmd = String(raw || "").trim();
  if (!cmd) return "";
  const m = /^(?:\/(?:usr\/)?bin\/)?(?:zsh|bash|sh)\s+-(?:[a-zA-Z]*c)\s+([\s\S]+)$/.exec(cmd);
  if (m) {
    let inner = m[1].trim();
    if (
      (inner.startsWith('"') && inner.endsWith('"')) ||
      (inner.startsWith("'") && inner.endsWith("'"))
    ) {
      inner = inner.slice(1, -1);
    }
    cmd = inner.replace(/\\"/g, '"').replace(/\\'/g, "'");
  }
  return cmd.replace(/\s+/g, " ").trim();
}

/** Extract concise command head (e.g. `git show`, `find`, `rg`, `npm test`) for group summaries. */
function extractCommandHead(raw?: string): string {
  const clean = cleanCommandPreview(raw);
  if (!clean) return "";
  const firstClause = clean.split(/&&|\|\||;|\|/)[0]?.trim() || clean;
  // Skip leading printf/echo banners like `printf '%s\n' ...`
  const tokens = firstClause.split(/\s+/).filter(Boolean);
  if (!tokens.length) return "";
  const head = tokens[0].replace(/^.*\//, "");
  if ((head === "git" || head === "npm" || head === "npx" || head === "python3" || head === "node") && tokens[1] && !tokens[1].startsWith("-")) {
    return `${head} ${tokens[1]}`;
  }
  return head;
}

type DisplayItem =
  | { type: "step"; step: AssistantProgressStep }
  | {
      type: "group";
      id: string;
      steps: AssistantProgressStep[];
      summaryLabel: string;
      summaryDetail: string;
      hasError: boolean;
    };

function isGroupableDoneStep(step: AssistantProgressStep): boolean {
  if (step.status === "running") return false;
  return (
    step.kind === "command" ||
    step.kind === "search" ||
    step.kind === "tool" ||
    step.kind === "error"
  );
}

function summarizeGroup(steps: AssistantProgressStep[]): {
  summaryLabel: string;
  summaryDetail: string;
  hasError: boolean;
} {
  let cmdCount = 0;
  let searchCount = 0;
  let toolCount = 0;
  let errCount = 0;
  const hints: string[] = [];
  const seenHints = new Set<string>();

  for (const s of steps) {
    if (s.kind === "error" || s.status === "error") {
      errCount += 1;
      cmdCount += 1;
    } else if (s.kind === "command") {
      cmdCount += 1;
    } else if (s.kind === "search") {
      searchCount += 1;
    } else {
      toolCount += 1;
    }

    const hint =
      s.kind === "command" || s.kind === "error"
        ? extractCommandHead(s.detail)
        : (s.detail || s.label).replace(/\s+/g, " ").trim().slice(0, 22);
    if (hint && !seenHints.has(hint) && hints.length < 3) {
      seenHints.add(hint);
      hints.push(hint);
    }
  }

  const parts: string[] = [];
  if (cmdCount > 0) parts.push(`${cmdCount} 条命令`);
  if (searchCount > 0) parts.push(`${searchCount} 次检索`);
  if (toolCount > 0) parts.push(`${toolCount} 次工具`);
  const summaryLabel = `已探索 ${parts.join(" · ")}${errCount > 0 ? `（${errCount} 条异常）` : ""}`;
  const summaryDetail = hints.length ? `(${hints.join(", ")}${steps.length > hints.length ? "…" : ""})` : "";
  return { summaryLabel, summaryDetail, hasError: errCount > 0 };
}

/**
 * Group consecutive completed command/search/tool steps into Codex/AGY-style compact rows
 * (`已探索 12 条命令 (git show, find, git log…)`) instead of flooding the chat with 20 lines.
 */
function buildGroupedDisplayItems(steps: AssistantProgressStep[]): DisplayItem[] {
  const items: DisplayItem[] = [];
  let buf: AssistantProgressStep[] = [];

  const flushBuf = () => {
    if (buf.length === 0) return;
    if (buf.length === 1) {
      items.push({ type: "step", step: buf[0] });
    } else {
      const { summaryLabel, summaryDetail, hasError } = summarizeGroup(buf);
      items.push({
        type: "group",
        id: `grp-${buf[0].id}-${buf.length}`,
        steps: [...buf],
        summaryLabel,
        summaryDetail,
        hasError,
      });
    }
    buf = [];
  };

  for (let i = 0; i < steps.length; i += 1) {
    const step = steps[i];
    const isLast = i === steps.length - 1;
    // Keep the very latest running step ungrouped so the user always sees what's executing right now
    if (isGroupableDoneStep(step) && !(isLast && step.status === "running")) {
      buf.push(step);
    } else {
      flushBuf();
      items.push({ type: "step", step });
    }
  }
  flushBuf();
  return items;
}

function StepTimelineRow({
  step,
  expanded,
  onToggle,
}: {
  step: AssistantProgressStep;
  expanded: boolean;
  onToggle: () => void;
}) {
  const isRunning = step.status === "running";
  const isThinking = step.kind === "thinking";
  const isCommand = step.kind === "command";
  const isSearch = step.kind === "search";
  const isError = step.kind === "error" || step.status === "error";

  const cleanedDetail =
    isCommand || isError ? cleanCommandPreview(step.detail) : (step.detail || "").trim();

  const dotClass = isError
    ? "bg-rose-400"
    : isCommand
      ? "bg-amber-400"
      : isSearch
        ? "bg-sky-400"
        : "bg-accent";

  const labelClass = isError
    ? "text-rose-400 font-medium"
    : isCommand
      ? "text-amber-400 font-medium"
      : isSearch
        ? "text-sky-400 font-medium"
        : isThinking
          ? "text-secondary"
          : "text-accent font-medium";

  const displayLabel =
    isThinking && !isRunning && step.durationMs
      ? `思考了 ${fmtSeconds(step.durationMs)}`
      : isCommand && !isRunning
        ? "已执行"
        : step.label;

  return (
    <div className="leading-[1.5]">
      <button
        type="button"
        onClick={cleanedDetail ? onToggle : undefined}
        className={`w-full text-left flex items-center gap-2 text-[12.5px] rounded-md px-1 -mx-1 py-0.5 transition-colors min-w-0 ${
          cleanedDetail ? "hover:bg-[var(--bg-hover)] cursor-pointer" : "cursor-default"
        }`}
      >
        <span className="shrink-0 flex items-center justify-center w-2.5 h-2.5">
          {isRunning ? (
            <Loader2 className="w-2.5 h-2.5 animate-spin text-accent" />
          ) : isThinking ? (
            <span className="w-2 h-2 rounded-full border border-muted/70" />
          ) : (
            <span className={`w-1.5 h-1.5 rounded-full ${dotClass}`} />
          )}
        </span>

        <span className={`shrink-0 ${labelClass}`}>{displayLabel}</span>

        {cleanedDetail && !expanded && (
          <span
            className={`min-w-0 flex-1 truncate ${
              isCommand || isError ? "font-mono text-[12px] text-muted" : "text-muted"
            }`}
          >
            {isThinking ? `(${cleanedDetail})` : cleanedDetail}
          </span>
        )}

        {!isThinking && !isRunning && step.durationMs && step.durationMs >= 1000 && (
          <span className="text-[11px] font-mono tabular-nums text-faint shrink-0">
            {fmtSeconds(step.durationMs)}
          </span>
        )}
      </button>

      {expanded && cleanedDetail && (
        <div
          className={`ml-4.5 mt-1 mb-1.5 pl-2.5 border-l border-hairline text-[12px] leading-relaxed whitespace-pre-wrap break-words ${
            isCommand || isError ? "font-mono text-secondary" : "text-muted"
          }`}
        >
          {cleanedDetail}
        </div>
      )}
    </div>
  );
}

function GroupedStepsRow({
  item,
  groupOpen,
  onToggleGroup,
  expandedStepIds,
  onToggleStep,
}: {
  item: Extract<DisplayItem, { type: "group" }>;
  groupOpen: boolean;
  onToggleGroup: () => void;
  expandedStepIds: Record<string, boolean>;
  onToggleStep: (id: string) => void;
}) {
  return (
    <div className="leading-[1.5]">
      <button
        type="button"
        onClick={onToggleGroup}
        className="w-full text-left flex items-center gap-2 text-[12.5px] rounded-md px-1 -mx-1 py-0.5 hover:bg-[var(--bg-hover)] transition-colors min-w-0"
      >
        <span className="shrink-0 flex items-center justify-center w-2.5 h-2.5">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              item.hasError ? "bg-rose-400" : "bg-amber-400"
            }`}
          />
        </span>
        <span className="text-secondary font-medium shrink-0">{item.summaryLabel}</span>
        {item.summaryDetail && (
          <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-faint">
            {item.summaryDetail}
          </span>
        )}
        {groupOpen ? (
          <ChevronDown className="w-3.5 h-3.5 text-faint shrink-0" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5 text-faint shrink-0" />
        )}
      </button>

      {groupOpen && (
        <div className="ml-4 mt-0.5 mb-1 pl-2.5 border-l border-hairline space-y-0.5">
          {item.steps.map((step) => (
            <StepTimelineRow
              key={step.id}
              step={step}
              expanded={Boolean(expandedStepIds[step.id])}
              onToggle={() => onToggleStep(step.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function PlanChecklist({ plan }: { plan: AssistantPlanStep[] }) {
  if (!plan.length) return null;
  const doneCount = plan.filter((p) => p.status === "done").length;
  return (
    <div className="mt-1.5 pl-2.5 border-l border-hairline space-y-1">
      <div className="text-[11.5px] text-faint font-mono tabular-nums">
        计划进度 {doneCount}/{plan.length}
      </div>
      {plan.map((item, idx) => (
        <div key={`${item.title}-${idx}`} className="flex items-start gap-1.5 text-[12.5px]">
          <span className="mt-[3px] shrink-0">
            {item.status === "done" ? (
              <Check className="w-3 h-3 text-emerald-tone" />
            ) : item.status === "in_progress" ? (
              <Loader2 className="w-3 h-3 animate-spin text-accent" />
            ) : item.status === "failed" ? (
              <X className="w-3 h-3 text-rose-400" />
            ) : (
              <Circle className="w-2.5 h-2.5 text-faint" />
            )}
          </span>
          <span
            className={
              item.status === "done"
                ? "text-faint line-through"
                : item.status === "in_progress"
                  ? "text-primary font-medium"
                  : item.status === "failed"
                    ? "text-rose-400"
                    : "text-muted"
            }
          >
            {item.title}
          </span>
        </div>
      ))}
    </div>
  );
}

const MAX_LIVE_VISIBLE_ITEMS = 4;

export const AssistantLiveProgressView: React.FC<{
  progress?: AssistantLiveProgress | null;
}> = ({ progress }) => {
  const [tickNow, setTickNow] = useState(() => Date.now());
  const [expandedStepIds, setExpandedStepIds] = useState<Record<string, boolean>>({});
  const [expandedGroupIds, setExpandedGroupIds] = useState<Record<string, boolean>>({});
  const [showAllItems, setShowAllItems] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    const t = window.setInterval(() => setTickNow(Date.now()), 200);
    return () => window.clearInterval(t);
  }, []);

  const startedAt = progress?.startedAt || tickNow;
  const elapsedMs = Math.max(0, tickNow - startedAt);
  const steps = progress?.steps || [];
  const plan = progress?.plan || [];
  const visibleSteps = useMemo(() => steps.filter((s) => s.kind !== "text"), [steps]);
  const groupedItems = useMemo(() => buildGroupedDisplayItems(visibleSteps), [visibleSteps]);

  const hiddenCount =
    !showAllItems && groupedItems.length > MAX_LIVE_VISIBLE_ITEMS
      ? groupedItems.length - MAX_LIVE_VISIBLE_ITEMS
      : 0;
  const shownItems =
    hiddenCount > 0 ? groupedItems.slice(-MAX_LIVE_VISIBLE_ITEMS) : groupedItems;

  const draftPreview = steps.filter((s) => s.kind === "text").slice(-1)[0]?.detail;
  const activeVerb = progress?.currentLabel
    ? `${progress.currentLabel}…`
    : "思考中…";

  return (
    <div className="w-full py-1 space-y-1">
      {groupedItems.length > 0 && !collapsed && (
        <div className="space-y-0.5">
          {hiddenCount > 0 && (
            <button
              type="button"
              onClick={() => setShowAllItems(true)}
              className="inline-flex items-center gap-1 text-[11.5px] text-faint hover:text-secondary px-1 -mx-1 py-0.5 transition-colors"
            >
              <ChevronRight className="w-3 h-3" />
              <span>已折叠更早的 {hiddenCount} 组过程（点击展开）</span>
            </button>
          )}
          {shownItems.map((item) =>
            item.type === "group" ? (
              <GroupedStepsRow
                key={item.id}
                item={item}
                groupOpen={Boolean(expandedGroupIds[item.id])}
                onToggleGroup={() =>
                  setExpandedGroupIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                }
                expandedStepIds={expandedStepIds}
                onToggleStep={(id) =>
                  setExpandedStepIds((prev) => ({ ...prev, [id]: !prev[id] }))
                }
              />
            ) : (
              <StepTimelineRow
                key={item.step.id}
                step={item.step}
                expanded={Boolean(expandedStepIds[item.step.id])}
                onToggle={() =>
                  setExpandedStepIds((prev) => ({
                    ...prev,
                    [item.step.id]: !prev[item.step.id],
                  }))
                }
              />
            ),
          )}
        </div>
      )}

      {plan.length > 0 && !collapsed && <PlanChecklist plan={plan} />}

      {draftPreview && !collapsed && (
        <div className="ml-4.5 text-[12.5px] text-secondary/85 line-clamp-2 whitespace-pre-wrap">
          {draftPreview}
        </div>
      )}

      <div className="flex items-center gap-2 pt-0.5 text-[12.5px] text-muted">
        <Loader2 className="w-3.5 h-3.5 animate-spin text-accent shrink-0" />
        <span className="truncate">{activeVerb}</span>
        {progress?.currentDetail && visibleSteps.length === 0 && (
          <span className="text-faint font-mono text-[12px] truncate max-w-[360px]">
            {cleanCommandPreview(progress.currentDetail)}
          </span>
        )}
        <span className="text-[11.5px] font-mono tabular-nums text-faint shrink-0">
          {fmtSeconds(elapsedMs)}
        </span>
        {(visibleSteps.length > 0 || plan.length > 0) && (
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className="text-[11px] text-faint hover:text-primary transition-colors ml-1 shrink-0"
          >
            {collapsed ? `展开过程 (${visibleSteps.length})` : "收起"}
          </button>
        )}
      </div>
    </div>
  );
};

export const AssistantTraceSummary: React.FC<{
  trace: AssistantThinkingTrace;
}> = ({ trace }) => {
  const [open, setOpen] = useState(false);
  const [expandedStepIds, setExpandedStepIds] = useState<Record<string, boolean>>({});
  const [expandedGroupIds, setExpandedGroupIds] = useState<Record<string, boolean>>({});
  const steps = trace.steps || [];
  const plan = trace.plan || [];
  const groupedItems = useMemo(() => buildGroupedDisplayItems(steps), [steps]);

  if (!steps.length && !plan.length) return null;

  const planDone = plan.filter((p) => p.status === "done").length;
  const summaryParts: string[] = [`思考了 ${fmtSeconds(trace.elapsedMs)}`];
  if (steps.length > 0) summaryParts.push(`${steps.length} 个步骤`);
  if (plan.length > 0) summaryParts.push(`计划 ${planDone}/${plan.length}`);

  return (
    <div className="w-full">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 text-[12px] text-faint hover:text-secondary transition-colors py-0.5"
      >
        {open ? (
          <ChevronDown className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5 shrink-0" />
        )}
        <span>{summaryParts.join(" · ")}</span>
      </button>

      {open && (
        <div className="mt-1 mb-2 pl-2 border-l border-hairline space-y-0.5">
          {groupedItems.map((item) =>
            item.type === "group" ? (
              <GroupedStepsRow
                key={item.id}
                item={item}
                groupOpen={Boolean(expandedGroupIds[item.id])}
                onToggleGroup={() =>
                  setExpandedGroupIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                }
                expandedStepIds={expandedStepIds}
                onToggleStep={(id) =>
                  setExpandedStepIds((prev) => ({ ...prev, [id]: !prev[id] }))
                }
              />
            ) : (
              <StepTimelineRow
                key={item.step.id}
                step={item.step}
                expanded={Boolean(expandedStepIds[item.step.id])}
                onToggle={() =>
                  setExpandedStepIds((prev) => ({
                    ...prev,
                    [item.step.id]: !prev[item.step.id],
                  }))
                }
              />
            ),
          )}
          {plan.length > 0 && <PlanChecklist plan={plan} />}
        </div>
      )}
    </div>
  );
};
