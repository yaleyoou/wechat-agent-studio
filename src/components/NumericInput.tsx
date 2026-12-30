import React, { useEffect, useRef, useState } from "react";

interface NumericInputProps {
  value: number;
  onChange: (next: number) => void;
  min?: number;
  max?: number;
  step?: number;
  integer?: boolean;
  fallback?: number;
  commitOnBlurOnly?: boolean;
  className?: string;
  title?: string;
  disabled?: boolean;
}

/**
 * Smooth numeric input that lets users freely backspace/clear or type multi-digit
 * numbers without snapping immediately to `min` on every keystroke, clamping cleanly
 * on blur, Enter, or unmount.
 */
export const NumericInput: React.FC<NumericInputProps> = ({
  value,
  onChange,
  min,
  max,
  step,
  integer = true,
  fallback,
  commitOnBlurOnly = false,
  className,
  title,
  disabled,
}) => {
  const [text, setText] = useState<string>(() =>
    Number.isFinite(value) ? String(value) : String(fallback ?? min ?? 0),
  );
  const focusedRef = useRef(false);
  const dirtyRef = useRef(false);
  const textRef = useRef(text);
  textRef.current = text;
  const valueRef = useRef(value);
  valueRef.current = value;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const boundsRef = useRef({ min, max, integer, fallback });
  boundsRef.current = { min, max, integer, fallback };

  // Sync display text whenever external value prop changes (e.g. clicking a preset button)
  const prevExternalValueRef = useRef(value);
  useEffect(() => {
    const externalChanged = prevExternalValueRef.current !== value;
    prevExternalValueRef.current = value;
    if ((!focusedRef.current || externalChanged) && Number.isFinite(value)) {
      dirtyRef.current = false;
      setText(String(value));
    }
  }, [value]);

  const clampValueStatic = (raw: string): number => {
    const { min: bMin, max: bMax, integer: bInt, fallback: bFb } = boundsRef.current;
    const curVal = valueRef.current;
    const trimmed = raw.trim();
    let num = trimmed === "" ? NaN : Number(trimmed);
    if (!Number.isFinite(num)) {
      num = Number.isFinite(bFb) ? (bFb as number) : Number.isFinite(curVal) ? curVal : (bMin ?? 0);
    }
    if (bInt) {
      num = Math.floor(num);
    }
    if (typeof bMin === "number" && Number.isFinite(bMin)) {
      num = Math.max(bMin, num);
    }
    if (typeof bMax === "number" && Number.isFinite(bMax)) {
      num = Math.min(bMax, num);
    }
    return num;
  };

  const commit = (raw: string) => {
    dirtyRef.current = false;
    const clamped = clampValueStatic(raw);
    setText(String(clamped));
    if (clamped !== valueRef.current) {
      onChangeRef.current(clamped);
    }
  };

  // Flush uncommitted edits on unmount (e.g. Esc closing modal or Cmd+1..6 tab switch)
  useEffect(() => {
    return () => {
      if (dirtyRef.current) {
        dirtyRef.current = false;
        const clamped = clampValueStatic(textRef.current);
        if (clamped !== valueRef.current) {
          onChangeRef.current(clamped);
        }
      }
    };
  }, []);

  return (
    <input
      type="number"
      min={min}
      max={max}
      step={step}
      title={title}
      disabled={disabled}
      value={text}
      onFocus={() => {
        focusedRef.current = true;
      }}
      onChange={(e) => {
        const raw = e.target.value;
        setText(raw);
        dirtyRef.current = true;
        if (commitOnBlurOnly) return;
        const trimmed = raw.trim();
        if (trimmed === "" || trimmed === "-" || trimmed.endsWith(".")) return;
        let parsed = Number(trimmed);
        if (!Number.isFinite(parsed)) return;
        if (integer) parsed = Math.floor(parsed);
        if (typeof min === "number" && parsed < min) return;
        if (typeof max === "number" && parsed > max) return;
        dirtyRef.current = false;
        if (parsed !== value) {
          onChange(parsed);
        }
      }}
      onBlur={() => {
        focusedRef.current = false;
        commit(text);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
      className={className}
    />
  );
};
