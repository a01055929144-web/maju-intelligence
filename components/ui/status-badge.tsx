import * as React from "react";
import { cn } from "@/lib/utils";
import type { MajuStatusTone } from "@/lib/design/colors";

// 상태 표시는 이 배지로만(docs/design/DESIGN_SYSTEM.md 1-3). 색의 뜻은 고정:
// success 완료·정상·이익 · warning 확인 필요·대기 · danger 오류·손해·반품 · active 진행 중·선택 · neutral 끝남·비활성
// promo는 행사 배지 전용.
export type StatusTone = MajuStatusTone | "promo";

const tones: Record<StatusTone, string> = {
  success: "border-emerald-200 bg-emerald-50 text-emerald-700",
  warning: "border-amber-200 bg-amber-50 text-amber-800",
  danger: "border-rose-200 bg-rose-50 text-rose-700",
  active: "border-teal-200 bg-teal-50 text-teal-800",
  neutral: "border-slate-200 bg-slate-50 text-slate-600",
  promo: "border-orange-200 bg-orange-50 text-orange-700"
};

const dots: Record<StatusTone, string> = {
  success: "bg-emerald-500",
  warning: "bg-amber-500",
  danger: "bg-rose-500",
  active: "bg-teal-600",
  neutral: "bg-slate-400",
  promo: "bg-orange-500"
};

type StatusBadgeProps = React.HTMLAttributes<HTMLSpanElement> & {
  tone?: StatusTone;
  /** 앞에 작은 점 */
  dot?: boolean;
  icon?: React.ReactNode;
};

export function StatusBadge({ tone = "neutral", dot = false, icon, className, children, ...props }: StatusBadgeProps) {
  return (
    <span className={cn("inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-md border px-2 text-xs font-medium", tones[tone], className)} {...props}>
      {dot ? <span aria-hidden="true" className={cn("h-1.5 w-1.5 rounded-full", dots[tone])} /> : null}
      {icon}
      {children}
    </span>
  );
}
