import * as React from "react";
import { cn } from "@/lib/utils";

// 휴대폰(기사·직원) 화면 공용 버튼(docs/design/DESIGN_SYSTEM.md 3-1, 12/8 대표 결정).
// 색은 화면 테마 변수(--mobile-*, 어두운/밝은 화면)를 따른다 — 화면 안에서 색을 직접 쓰지 않는다.
// 크기는 손가락 기준 실제 px: sm 44 · md 48(기본) · lg 56(아래 큰 동작) · xl 64(배송 완료 같은 한 번의 큰 동작).
export type MobileButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "warning";
export type MobileButtonSize = "sm" | "md" | "lg" | "xl";

const VARIANT: Record<MobileButtonVariant, string> = {
  primary: "mobile-primary-action",
  secondary: "mobile-secondary-action border",
  ghost: "mobile-ghost-action",
  danger: "mobile-danger-action",
  warning: "mobile-warning-action"
};
const SIZE: Record<MobileButtonSize, string> = {
  sm: "min-h-[44px] px-3 text-sm",
  md: "min-h-[48px] px-4 text-sm",
  lg: "min-h-[56px] px-4 text-base",
  xl: "min-h-[64px] px-5 text-lg"
};

export function mobileButtonClass({ variant = "primary", size = "md", className }: { variant?: MobileButtonVariant; size?: MobileButtonSize; className?: string } = {}) {
  return cn(
    "inline-flex items-center justify-center gap-2 rounded-lg font-bold transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 disabled:pointer-events-none disabled:opacity-50",
    VARIANT[variant],
    SIZE[size],
    className
  );
}

type MobileButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: MobileButtonVariant; size?: MobileButtonSize };

/** 휴대폰 화면 동작 버튼. 파일 고르기처럼 label·링크로 그려야 하면 mobileButtonClass()를 쓴다. */
export function MobileButton({ variant, size, className, type = "button", ...props }: MobileButtonProps) {
  return <button className={mobileButtonClass({ variant, size, className })} type={type} {...props} />;
}

/** 휴대폰 화면 고르기 칩(필터·사유·빠른 선택). 켜짐은 selected(aria-pressed). 동그란 모양, 높이 44px. */
export function MobileChip({ selected, className, type = "button", ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { selected?: boolean }) {
  return <button aria-pressed={selected} className={cn("mobile-chip inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1 rounded-full px-4 text-sm font-bold transition disabled:opacity-50", className)} type={type} {...props} />;
}

/** 휴대폰 화면 눌리는 카드·목록 줄(정류장·매장·선택지). 내용은 자유롭게 놓고, 골라진 것은 selected(aria-pressed). 최소 56px. */
export function MobileCardButton({ selected, className, type = "button", ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { selected?: boolean }) {
  return <button aria-pressed={selected} className={cn("mobile-card-button block min-h-[56px] w-full rounded-lg p-3 text-left transition disabled:opacity-50", className)} type={type} {...props} />;
}
