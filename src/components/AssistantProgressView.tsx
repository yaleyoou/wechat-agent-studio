import React, { useEffect, useState } from "react";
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
  const hasLongDetail = Boolean(step.detail && step.detail.length > 72);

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
      : step.label;

  return (
    <div className="leading-[1.55]">
      <button
        type="button"
        onClick={step.detail ? onToggle : undefined}
        className={`w-full text-left flex items-start gap-2 text-[12.5px] rounded-md px-1 -mx-1 py-0.5 transition-colors ${
          step.detail ? "hover:bg-[var(--bg-hover)] cursor-pointer" : "cursor-default"
        }`}
      >
        <span className="mt-[5px] shrink-0 flex items-center justify-center w-2.5 h-2.5">
          {isRunning ? (
            <Loader2 className="w-2.5 h-2.5 animate-spin text-accent" />
          ) : isThinking ? (
            <span className="w-2 h-2 rounded-full border border-muted/70" />
          ) : (
            <span className={`w-1.5 h-1.5 rounded-full ${dotClass}`} />
          )}
        </span>

        <span className="min-w-0 flex-1">
          <span className={labelClass}>{displayLabel}</span>
          {step.detail && !expanded && (
            <span
              className={`ml-1.5 ${
                isCommand ? "font-mono text-[12px] text-secondary" : "text-muted"
              }`}
            >
              {isThinking ? `(${step.detail.slice(0, 96)}${step.detail.length > 96 ? "…" : ""})` : step.detail.slice(0, 110) + (step.detail.length > 110 ? "…" : "")}
            </span>
          )}
          {!isThinking && !isRunning && step.durationMs && step.durationMs >= 1000 && (
            <span className="ml-1.5 text-[11px] font-mono tabular-nums text-faint">
              {fmtSeconds(step.durationMs)}
            </span>
          )}
          {hasLongDetail && (
            <span className="ml-1.5 text-[11px] text-faint">
              {expanded ? "收起" : "展开"}
            </span>
          )}
        </span>
      </button>

      {expanded && step.detail && (
        <div
          className={`ml-4.5 mt-1 mb-1.5 pl-2.5 border-l border-hairline text-[12px] leading-relaxed whitespace-pre-wrap break-words ${
            isCommand ? "font-mono text-secondary" : "text-muted"
          }`}
        >
          {step.detail}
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

export const AssistantLiveProgressView: React.FC<{
  progress?: AssistantLiveProgress | null;
}> = ({ progress }) => {
  const [tickNow, setTickNow] = useState(() => Date.now());
  const [expandedStepIds, setExpandedStepIds] = useState<Record<string, boolean>>({});
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    const t = window.setInterval(() => setTickNow(Date.now()), 200);
    return () => window.clearInterval(t);
  }, []);

  const startedAt = progress?.startedAt || tickNow;
  const elapsedMs = Math.max(0, tickNow - startedAt);
  const steps = progress?.steps || [];
  const plan = progress?.plan || [];
  const visibleSteps = steps.filter((s) => s.kind !== "text");
  const draftPreview = steps.filter((s) => s.kind === "text").slice(-1)[0]?.detail;

  const activeVerb = progress?.currentLabel
    ? `${progress.currentLabel}…`
    : "思考中…";

  return (
    <div className="w-full py-1 space-y-1">
      {visibleSteps.length > 0 && !collapsed && (
        <div className="space-y-0.5">
          {visibleSteps.map((step) => (
            <StepTimelineRow
              key={step.id}
              step={step}
              expanded={Boolean(expandedStepIds[step.id])}
              onToggle={() =>
                setExpandedStepIds((prev) => ({ ...prev, [step.id]: !prev[step.id] }))
              }
            />
          ))}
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
            {progress.currentDetail}
          </span>
        )}
        <span className="text-[11.5px] font-mono tabular-nums text-faint shrink-0">
          {fmtSeconds(elapsedMs)}
        </span>
        {(visibleSteps.length > 1 || plan.length > 0) && (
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
  const steps = trace.steps || [];
  const plan = trace.plan || [];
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
        <div className="mt-1 mb-2 pl-2 border-l border-hairline space-y-1">
          {steps.map((step) => (
            <StepTimelineRow
              key={step.id}
              step={step}
              expanded={Boolean(expandedStepIds[step.id])}
              onToggle={() =>
                setExpandedStepIds((prev) => ({ ...prev, [step.id]: !prev[step.id] }))
              }
            />
          ))}
          {plan.length > 0 && <PlanChecklist plan={plan} />}
        </div>
      )}
    </div>
  );
};
