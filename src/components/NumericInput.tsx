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
 * and decimal numbers without snapping immediately to `min` or overwriting intermediate
 * `"1.0"` strings, clamping cleanly on blur, Enter, or unmount.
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
  const lastEmittedRef = useRef<number | null>(null);
  const textRef = useRef(text);
  textRef.current = text;
  const valueRef = useRef(value);
  valueRef.current = value;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const boundsRef = useRef({ min, max, integer, fallback });
  boundsRef.current = { min, max, integer, fallback };

  // Sync display text when external value changes (ignoring self-echoes during active decimal typing like "1.0" -> 1)
  const prevExternalValueRef = useRef(value);
  useEffect(() => {
    const externalChanged = prevExternalValueRef.current !== value;
    prevExternalValueRef.current = value;
    if (!Number.isFinite(value)) return;
    if (!focusedRef.current) {
      dirtyRef.current = false;
      lastEmittedRef.current = null;
      setText(String(value));
      return;
    }
    if (externalChanged && value !== lastEmittedRef.current) {
      dirtyRef.current = false;
      lastEmittedRef.current = null;
      setText(String(value));
    }
  }, [value]);

  const clampValueStatic = (raw: string): number => {
    const { min: bMin, max: bMax, integer: bInt, fallback: bFb } = boundsRef.current;
    const curVal = valueRef.current;
    const trimmed = raw.trim();
    let num = trimmed === "" ? NaN : Number(trimmed);
    if (!Number.isFinite(num)) {
      // Preserve current active value if user cleared the input and blurred/escaped
      num = Number.isFinite(curVal)
        ? curVal
        : Number.isFinite(bFb)
          ? (bFb as number)
          : (bMin ?? 0);
    }
    if (bInt) {
      num = Math.trunc(num);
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
    lastEmittedRef.current = null;
    const clamped = clampValueStatic(raw);
    setText(String(clamped));
    if (clamped !== valueRef.current) {
      onChangeRef.current(clamped);
    }
  };

  // Track Escape key in capture phase so modal cancel (Esc) does NOT auto-commit dirty draft on unmount
  const cancelledByEscRef = useRef(false);
  useEffect(() => {
    const onKeyCapture = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        cancelledByEscRef.current = true;
      } else if (focusedRef.current) {
        cancelledByEscRef.current = false;
      }
    };
    window.addEventListener("keydown", onKeyCapture, true);
    return () => {
      window.removeEventListener("keydown", onKeyCapture, true);
      if (dirtyRef.current && !cancelledByEscRef.current) {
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
        if (integer) parsed = Math.trunc(parsed);
        if (typeof min === "number" && parsed < min) return;
        if (typeof max === "number" && parsed > max) return;
        dirtyRef.current = false;
        if (parsed !== value) {
          lastEmittedRef.current = parsed;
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
