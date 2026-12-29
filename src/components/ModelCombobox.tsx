import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search, Sparkles, X } from "lucide-react";

interface ModelComboboxProps {
  value: string;
  onChange: (next: string) => void;
  options: string[];
  placeholder?: string;
  inheritLabel?: string;
  className?: string;
}

const SECONDARY_MODEL_RE = /(?:audio|realtime|image|tts|whisper|embedding|moderation|auto-review)/i;

function sortModelOptions(options: string[], currentValue: string): string[] {
  const unique = Array.from(
    new Set(options.map((m) => m.trim()).filter(Boolean)),
  );
  const currentLower = currentValue.trim().toLowerCase();

  return unique.sort((a, b) => {
    const aCur = a.toLowerCase() === currentLower ? 1 : 0;
    const bCur = b.toLowerCase() === currentLower ? 1 : 0;
    if (aCur !== bCur) return bCur - aCur;

    const aSec = SECONDARY_MODEL_RE.test(a) ? 1 : 0;
    const bSec = SECONDARY_MODEL_RE.test(b) ? 1 : 0;
    if (aSec !== bSec) return aSec - bSec;

    // Show newer versions (e.g. gpt-6.3, gpt-6.2, claude-opus-5) closer to the top
    return b.localeCompare(a, undefined, { numeric: true, sensitivity: "base" });
  });
}

export const ModelCombobox: React.FC<ModelComboboxProps> = ({
  value,
  onChange,
  options,
  placeholder = "选择或输入模型 ID...",
  inheritLabel = "留空（继承 Provider 默认模型）",
  className = "",
}) => {
  const [open, setOpen] = useState(false);
  const [filterText, setFilterText] = useState("");
  const [isFiltering, setIsFiltering] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [popupStyle, setPopupStyle] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
    placement: "bottom" | "top";
  } | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const sortedOptions = useMemo(
    () => sortModelOptions(options, value),
    [options, value],
  );

  const visibleOptions = useMemo(() => {
    if (!isFiltering || !filterText.trim()) {
      return sortedOptions;
    }
    const q = filterText.trim().toLowerCase();
    return sortedOptions.filter((m) => m.toLowerCase().includes(q));
  }, [sortedOptions, isFiltering, filterText]);

  const trimmedValue = value.trim();
  const hasExactMatch = useMemo(
    () =>
      Boolean(
        trimmedValue &&
          sortedOptions.some(
            (m) => m.toLowerCase() === trimmedValue.toLowerCase(),
          ),
      ),
    [sortedOptions, trimmedValue],
  );

  const updatePosition = () => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const gap = 6;
    const margin = 12;
    const spaceBelow = window.innerHeight - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const preferredHeight = 276;

    const openBelow = spaceBelow >= 190 || spaceBelow >= spaceAbove;
    const available = openBelow ? spaceBelow : spaceAbove;
    const maxHeight = Math.max(120, Math.min(preferredHeight, available - gap));
    const width = Math.max(rect.width, 240);
    const left = Math.max(
      margin,
      Math.min(rect.left, window.innerWidth - width - margin),
    );
    const top = openBelow
      ? rect.bottom + gap
      : Math.max(margin, rect.top - gap - maxHeight);

    setPopupStyle({
      top,
      left,
      width,
      maxHeight,
      placement: openBelow ? "bottom" : "top",
    });
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const handleReposition = () => updatePosition();
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current?.contains(target) ||
        popupRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
      setIsFiltering(false);
    };

    window.addEventListener("resize", handleReposition);
    window.addEventListener("scroll", handleReposition, true);
    document.addEventListener("mousedown", handlePointerDown);
    return () => {
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
      document.removeEventListener("mousedown", handlePointerDown);
    };
  }, [open]);

  // Reset highlight index when list opens or filter changes
  useEffect(() => {
    if (!open) return;
    if (!isFiltering && trimmedValue) {
      const idx = visibleOptions.findIndex(
        (m) => m.toLowerCase() === trimmedValue.toLowerCase(),
      );
      setActiveIndex(idx >= 0 ? idx : 0);
    } else {
      setActiveIndex(0);
    }
  }, [open, isFiltering, filterText, trimmedValue, visibleOptions]);

  // Keep active keyboard item scrolled into view
  useEffect(() => {
    if (!open || !listRef.current) return;
    const activeEl = listRef.current.querySelector<HTMLElement>(
      `[data-combo-idx="${activeIndex}"]`,
    );
    activeEl?.scrollIntoView({ block: "nearest" });
  }, [open, activeIndex]);

  const openFullList = () => {
    setIsFiltering(false);
    setFilterText("");
    setOpen(true);
  };

  const handleSelect = (nextModel: string) => {
    onChange(nextModel);
    setIsFiltering(false);
    setFilterText("");
    setOpen(false);
    inputRef.current?.blur();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) {
        openFullList();
      } else if (visibleOptions.length > 0) {
        setActiveIndex((prev) => (prev + 1) % visibleOptions.length);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        openFullList();
      } else if (visibleOptions.length > 0) {
        setActiveIndex(
          (prev) => (prev - 1 + visibleOptions.length) % visibleOptions.length,
        );
      }
    } else if (e.key === "Enter" && open) {
      e.preventDefault();
      if (visibleOptions[activeIndex]) {
        handleSelect(visibleOptions[activeIndex]);
      } else {
        setOpen(false);
        setIsFiltering(false);
      }
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      setIsFiltering(false);
    }
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="relative flex items-center">
        <input
          ref={inputRef}
          type="text"
          value={value}
          onFocus={() => openFullList()}
          onClick={() => {
            if (!open) openFullList();
          }}
          onChange={(e) => {
            const next = e.target.value;
            onChange(next);
            setFilterText(next);
            setIsFiltering(true);
            if (!open) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          autoComplete="off"
          spellCheck={false}
          className="studio-input w-full pl-2.5 pr-12 py-1.5 text-[12px] font-mono truncate"
        />

        <div className="absolute right-1.5 flex items-center gap-0.5">
          {value && (
            <button
              type="button"
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                onChange("");
                setFilterText("");
                setIsFiltering(false);
                inputRef.current?.focus();
                setOpen(true);
              }}
              className="p-0.5 rounded text-faint hover:text-primary hover:bg-surface-3 transition-colors"
              title="清空模型覆盖（恢复继承 Provider 默认）"
            >
              <X className="w-3 h-3" />
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.stopPropagation();
              if (open && !isFiltering) {
                setOpen(false);
              } else {
                openFullList();
                inputRef.current?.focus();
              }
            }}
            className="p-0.5 rounded text-muted hover:text-primary hover:bg-surface-3 transition-colors"
            title="展开全部可选模型"
          >
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-150 ${
                open ? "rotate-180 text-indigo-400" : ""
              }`}
            />
          </button>
        </div>
      </div>

      {open &&
        popupStyle &&
        createPortal(
          <div
            ref={popupRef}
            style={{
              position: "fixed",
              top: popupStyle.top,
              left: popupStyle.left,
              width: popupStyle.width,
              maxHeight: popupStyle.maxHeight,
              boxShadow: "var(--shadow-modal)",
            }}
            className="z-[90] flex flex-col rounded-xl bg-surface border border-strong overflow-hidden animate-fade-up"
          >
            {/* Header / Quick filter indicator */}
            <div className="px-2.5 py-1.5 border-b border-hairline bg-surface-2/70 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1.5 text-[10.5px] text-muted min-w-0">
                <Search className="w-3 h-3 shrink-0 text-faint" />
                <span className="truncate">
                  {isFiltering && filterText.trim()
                    ? `筛选「${filterText.trim()}」· ${visibleOptions.length} 项`
                    : `全部模型 · 共 ${sortedOptions.length} 项（可输入筛选）`}
                </span>
              </div>
              {isFiltering && filterText.trim() && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setIsFiltering(false);
                    setFilterText("");
                  }}
                  className="text-[10.5px] text-indigo-400 hover:underline shrink-0"
                >
                  看全部
                </button>
              )}
            </div>

            {/* Scrollable Options List */}
            <div
              ref={listRef}
              className="flex-1 overflow-y-auto overscroll-contain p-1 space-y-0.5"
            >
              {/* Option to clear / inherit */}
              {(!isFiltering || !filterText.trim()) && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleSelect("")}
                  className={`w-full px-2.5 py-1.5 rounded-lg text-left text-[11.5px] flex items-center justify-between gap-2 transition-colors ${
                    !trimmedValue
                      ? "bg-indigo-500/12 text-indigo-400 font-medium"
                      : "text-muted hover:bg-surface-2 hover:text-primary"
                  }`}
                >
                  <span className="truncate">{inheritLabel}</span>
                  {!trimmedValue && <Check className="w-3.5 h-3.5 shrink-0" />}
                </button>
              )}

              {/* Custom typed model option if not in preset list */}
              {isFiltering && trimmedValue && !hasExactMatch && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleSelect(trimmedValue)}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-[11.5px] flex items-center gap-1.5 bg-indigo-500/10 text-indigo-400 hover:bg-indigo-500/18 transition-colors"
                >
                  <Sparkles className="w-3 h-3 shrink-0" />
                  <span className="truncate font-mono">
                    使用自定义：{trimmedValue}
                  </span>
                </button>
              )}

              {visibleOptions.length === 0 ? (
                <div className="px-2.5 py-4 text-center text-[11.5px] text-faint">
                  {sortedOptions.length === 0
                    ? "当前 Provider 暂无缓存模型列表，可直接输入模型 ID 或先在「模型与 Harness」拉取"
                    : "没有匹配的模型，可直接回车使用自定义输入"}
                </div>
              ) : (
                visibleOptions.map((model, idx) => {
                  const isSelected =
                    trimmedValue.toLowerCase() === model.toLowerCase();
                  const isActive = idx === activeIndex;
                  const isSecondary = SECONDARY_MODEL_RE.test(model);
                  return (
                    <button
                      key={model}
                      type="button"
                      data-combo-idx={idx}
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => handleSelect(model)}
                      className={`w-full px-2.5 py-1.5 rounded-lg text-left text-[12px] font-mono flex items-center justify-between gap-2 transition-colors ${
                        isSelected
                          ? "bg-indigo-500/15 text-indigo-400 font-medium"
                          : isActive
                            ? "bg-surface-2 text-primary"
                            : isSecondary
                              ? "text-faint hover:bg-surface-2 hover:text-secondary"
                              : "text-secondary hover:bg-surface-2 hover:text-primary"
                      }`}
                    >
                      <span className="truncate">{model}</span>
                      {isSelected && (
                        <Check className="w-3.5 h-3.5 shrink-0 text-indigo-400" />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
};
