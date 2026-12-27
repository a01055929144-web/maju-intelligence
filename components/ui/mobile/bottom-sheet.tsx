"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { trapTabTarget } from "@/components/ui/dialog";

export const SHEET_HEIGHTS = ["small", "medium", "large"] as const;
export type SheetHeight = (typeof SHEET_HEIGHTS)[number];
const HEIGHT_CLASS: Record<SheetHeight, string> = { small: "h-[22vh]", medium: "h-[50vh]", large: "h-[85vh]" };
const HEIGHT_RATIO: Record<SheetHeight, number> = { small: 0.22, medium: 0.5, large: 0.85 };

/** 12/27 대표 "아래 창을 끌어 올리게": 끌다 놓은 높이(px)에서 가장 가까운 단계. */
export function snapSheetHeight(px: number, viewportHeight: number): SheetHeight {
  return SHEET_HEIGHTS.reduce((best, key) => Math.abs(HEIGHT_RATIO[key] * viewportHeight - px) < Math.abs(HEIGHT_RATIO[best] * viewportHeight - px) ? key : best, "medium" as SheetHeight);
}

/** 다음 높이 단계(작게 → 중간 → 크게 → 작게). */
export const nextSheetHeight = (height: SheetHeight): SheetHeight => SHEET_HEIGHTS[(SHEET_HEIGHTS.indexOf(height) + 1) % SHEET_HEIGHTS.length];

type Props = {
  readonly children: ReactNode;
  readonly title: ReactNode;
  readonly onClose?: () => void;
  /** modal = 뒤를 막는 아래 올라오는 창(공용 Dialog의 모바일 모양). docked = 지도 위에 붙은 시트(뒤 화면 계속 조작). */
  readonly mode?: "modal" | "docked";
  readonly height?: SheetHeight;
  /** 주면 손잡이가 단추가 되어 누를 때마다 다음 높이로 바뀐다. */
  readonly onHeightChange?: (height: SheetHeight) => void;
  /** 하단 메뉴와 함께 쓰는 지도 화면에서 시트가 메뉴를 가리지 않게 한다. */
  readonly aboveBottomNav?: boolean;
  /** 호출부가 이미 하단 안전 영역 위에 놓였으면 내부 여백을 다시 더하지 않는다. */
  readonly safeAreaPadding?: boolean;
  /** 제목 줄 오른쪽 버튼(예: 내 위치). 엄지가 닿는 시트 안에 둔다. */
  readonly headerAction?: ReactNode;
};

// shortcut: 손잡이는 누르면 단계가 바뀌는 단추만(끌어 올리기 없음). 끌기가 필요하면 포인터 이벤트로 단계 사이를 스냅.
export function BottomSheet({ aboveBottomNav = false, children, headerAction, height = "medium", mode = "modal", onClose, onHeightChange, safeAreaPadding = true, title }: Props) {
  // 끌기: 손잡이·제목 줄을 위아래로 끌면 높이가 따라오고, 놓으면 가까운 단계(작게·중간·크게)에 붙는다. 살짝 누르면 지금처럼 다음 단계.
  const [dragPx, setDragPx] = useState<number | null>(null);
  const dragRef = useRef<{ startY: number; startPx: number; moved: boolean } | null>(null);
  const suppressClickRef = useRef(false);
  const onDragStart = (event: ReactPointerEvent<HTMLElement>) => {
    if (!onHeightChange || mode !== "docked" || !ref.current) return;
    dragRef.current = { moved: false, startPx: ref.current.getBoundingClientRect().height, startY: event.clientY };
  };
  const onDragMove = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.abs(dy) < 8) return;
    // 실제로 끌기 시작한 뒤에만 포인터를 잡는다(살짝 누른 버튼 클릭은 그대로 버튼에).
    if (!drag.moved) event.currentTarget.setPointerCapture?.(event.pointerId);
    drag.moved = true;
    const vh = window.innerHeight;
    setDragPx(Math.min(vh * 0.9, Math.max(vh * 0.15, drag.startPx - dy)));
  };
  const onDragEnd = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag?.moved || dragPx === null) { setDragPx(null); return; }
    suppressClickRef.current = true;
    onHeightChange?.(snapSheetHeight(dragPx, window.innerHeight));
    setDragPx(null);
  };
  const dragProps = onHeightChange && mode === "docked" ? { onPointerCancel: onDragEnd, onPointerDown: onDragStart, onPointerMove: onDragMove, onPointerUp: onDragEnd, style: { touchAction: "none" as const } } : {};
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (mode !== "modal") return;
    const panel = ref.current;
    if (!panel) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusables = () => Array.from(panel.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'));
    (focusables()[0] ?? panel).focus();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); closeRef.current?.(); return; }
      if (event.key !== "Tab") return;
      const active = document.activeElement instanceof HTMLElement && panel.contains(document.activeElement) ? document.activeElement : null;
      const target = trapTabTarget(focusables(), active, event.shiftKey);
      if (target) { event.preventDefault(); target.focus(); }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = previous;
      if (opener && document.contains(opener)) opener.focus();
    };
  }, [mode]);

  const handle = onHeightChange
    ? <button aria-label="시트 높이 바꾸기" className="mx-auto flex h-7 w-full cursor-grab items-center justify-center" onClick={() => { if (suppressClickRef.current) { suppressClickRef.current = false; return; } onHeightChange(nextSheetHeight(height)); }} type="button" {...dragProps}><span className="h-1.5 w-12 rounded-full bg-slate-300" /></button>
    : <span aria-hidden="true" className="mx-auto mt-2 block h-1 w-10 rounded-full bg-slate-300" />;
  const sheet = (
    <div
      aria-label={typeof title === "string" ? title : undefined}
      aria-modal={mode === "modal" ? true : undefined}
      className={`fixed inset-x-0 z-[70] flex flex-col rounded-t-lg bg-white shadow-2xl outline-none ${safeAreaPadding ? "pb-[env(safe-area-inset-bottom)]" : "pb-0"} ${aboveBottomNav ? "bottom-[calc(4.5rem+env(safe-area-inset-bottom))]" : "bottom-0"} ${mode === "docked" ? `mx-auto max-w-[480px] ${HEIGHT_CLASS[height]} ${dragPx === null ? "transition-[height] duration-200" : ""}` : "max-h-[85vh]"}`}
      style={dragPx === null ? undefined : { height: dragPx }}
      ref={ref}
      role="dialog"
      tabIndex={-1}
    >
      {handle}
      <div className="flex items-center justify-between gap-2 px-4 pb-2" {...(onHeightChange && mode === "docked" ? { onPointerCancel: onDragEnd, onPointerDown: onDragStart, onPointerMove: onDragMove, onPointerUp: onDragEnd } : {})}>
        <h2 className="min-w-0 truncate text-[18px] font-bold">{title}</h2>
        {headerAction}
        {onClose ? <button aria-label="닫기" className="grid h-11 w-11 place-items-center text-slate-600" onClick={onClose} type="button">✕</button> : null}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">{children}</div>
    </div>
  );
  if (mode === "docked") return sheet;
  return <div className="fixed inset-0 z-[70] bg-slate-950/45" onClick={(event) => { if (event.target === event.currentTarget) onClose?.(); }}>{sheet}</div>;
}
