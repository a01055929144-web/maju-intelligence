"use client";

import { useCallback, useEffect, useRef, type ComponentProps } from "react";
import { Button } from "./button";

/** One normal click; holding repeats the same one-unit action, never a larger quantity jump. */
export function QuantityStepButton({ onStep, repeatEnabled = false, disabled, children, ...props }: Omit<ComponentProps<typeof Button>, "onClick" | "onPointerDown"> & { onStep: () => void; repeatEnabled?: boolean }) {
  const action = useRef(onStep);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const repeated = useRef(false);
  const pressing = useRef(false);
  useEffect(() => { action.current = onStep; }, [onStep]);
  const stop = useCallback(() => { pressing.current = false; if (timer.current !== null) clearTimeout(timer.current); timer.current = null; }, []);
  const cancel = useCallback(() => { if (pressing.current) { stop(); repeated.current = true; } }, [stop]);
  useEffect(() => {
    const hide = () => { if (document.hidden) cancel(); };
    window.addEventListener("blur", cancel);
    document.addEventListener("visibilitychange", hide);
    return () => { cancel(); window.removeEventListener("blur", cancel); document.removeEventListener("visibilitychange", hide); };
  }, [cancel]);
  useEffect(() => { if (disabled || !repeatEnabled) cancel(); }, [disabled, repeatEnabled, cancel]);
  return <Button {...props} className={`min-h-[44px] min-w-[44px] touch-manipulation select-none ${props.className || ""}`} disabled={disabled}
    onPointerDown={event => {
      if (disabled || !repeatEnabled || event.button !== 0 || !event.isPrimary) return;
      stop(); pressing.current = true; repeated.current = false;
      event.currentTarget.setPointerCapture(event.pointerId);
      let ticks = 0;
      const repeat = () => {
        if (!pressing.current) return;
        repeated.current = true; action.current(); ticks++;
        if (pressing.current) timer.current = setTimeout(repeat, ticks >= 5 ? 60 : 180);
      };
      timer.current = setTimeout(repeat, 400);
    }} onPointerUp={stop} onPointerCancel={cancel} onLostPointerCapture={cancel} onPointerLeave={cancel} onBlur={cancel}
    onKeyDown={event => { if (event.key === "Enter" || event.key === " ") event.stopPropagation(); }}
    onContextMenu={event => { if (repeatEnabled) event.preventDefault(); }}
    onClick={event => { if (!disabled && (!repeatEnabled || event.detail === 0 || !repeated.current)) action.current(); }} type="button">{children}</Button>;
}
