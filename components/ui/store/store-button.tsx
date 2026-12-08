import * as React from "react";
import { cn } from "@/lib/utils";

// 매장(점주) 화면 공용 버튼(docs/design/DESIGN_SYSTEM.md 3-2, 12/8 대표 결정 — 기사 휴대폰 부품과 같은 방식).
// 첫 주문 시안(R32 FO)의 큰 버튼을 기준으로 하되 모서리는 규칙 3가지(md·lg·full)만 쓴다.
// 높이는 PC에서도 실제 px(html 글자 기준 88%에 줄지 않게): md 48 · lg 56(아래 큰 주문 버튼).
export type StoreButtonVariant = "primary" | "outline" | "soft" | "kakao" | "danger";
export type StoreButtonSize = "md" | "lg";

const VARIANT: Record<StoreButtonVariant, string> = {
  primary: "bg-teal-700 text-white hover:bg-teal-800",
  outline: "border border-slate-200 bg-white text-slate-800 hover:bg-slate-50",
  soft: "bg-slate-100 text-slate-700 hover:bg-slate-200",
  kakao: "bg-kakao text-kakao-ink hover:brightness-95",
  danger: "border border-rose-200 bg-white text-rose-800 hover:bg-rose-50"
};
const SIZE: Record<StoreButtonSize, string> = {
  md: "min-h-[48px] px-4 text-[15px]",
  lg: "min-h-[56px] px-5 text-base"
};

export function storeButtonClass({ variant = "primary", size = "md", className }: { variant?: StoreButtonVariant; size?: StoreButtonSize; className?: string } = {}) {
  return cn(
    "inline-flex items-center justify-center gap-2 rounded-lg font-extrabold transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600/30 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
    VARIANT[variant],
    SIZE[size],
    className
  );
}

type StoreButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: StoreButtonVariant; size?: StoreButtonSize };

/** 매장 화면 동작 버튼. 링크(Link·a)로 그려야 하면 storeButtonClass()를 쓴다. */
export function StoreButton({ variant, size, className, type = "button", ...props }: StoreButtonProps) {
  return <button className={storeButtonClass({ variant, size, className })} type={type} {...props} />;
}

/** 매장 화면 분류·필터 칩. 44px, 켜짐은 selected(aria-pressed, 청록 채움). */
export function storeChipClass({ selected, className }: { selected?: boolean; className?: string } = {}) {
  return cn(
    "inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-full px-4 text-sm font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600/30 disabled:opacity-50",
    selected ? "bg-teal-700 text-white" : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
    className
  );
}

export function StoreChip({ selected, className, type = "button", ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { selected?: boolean }) {
  return <button aria-pressed={selected} className={storeChipClass({ selected, className })} type={type} {...props} />;
}

/** 매장 화면 카드·목록 줄 틀(단가표 카드·품목 줄·빈 안내). 누르는 링크에도 그대로 쓴다. */
export const storeCardClass = "rounded-lg border border-slate-200 bg-white p-3.5";
