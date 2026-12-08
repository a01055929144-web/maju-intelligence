import * as React from "react";
import { cn } from "@/lib/utils";
import { chipClass } from "@/components/ui/chip";

// 탭 한 개(docs/design/DESIGN_SYSTEM.md 3절). 탭 줄 전체를 그릴 때는 Tabs를 쓰고,
// 화면이 탭을 직접 배치해야 할 때(목록/요약 전환, 섹션 이동 등)만 이 부품을 쓴다.
//  - underline: 밑줄형(화면·섹션 탭). 줄 아래 테두리는 감싸는 쪽이 그린다.
//  - segment: 회색 틀 안 칸 전환(목록↔요약 같은 2~4개 보기 전환). 감싸는 틀은 tabSegmentGroupClass.
//  - chip: 칩 모양 탭(Tabs variant="chip"과 같음).
export type TabButtonVariant = "underline" | "segment" | "chip";

export const tabSegmentGroupClass = "flex gap-1 rounded-lg bg-slate-100 p-1";

export function tabButtonClass({ selected, variant = "underline", className }: { selected?: boolean; variant?: TabButtonVariant; className?: string } = {}) {
  if (variant === "chip") return chipClass({ selected, className: cn("shrink-0", className) });
  return cn(
    "inline-flex shrink-0 items-center justify-center gap-1.5 text-sm font-bold transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600/30 disabled:pointer-events-none disabled:opacity-40",
    variant === "underline"
      ? cn("h-11 border-b-2 px-3 sm:h-10", selected ? "border-teal-700 text-teal-800" : "border-transparent text-slate-500 hover:text-slate-800")
      : cn("h-11 flex-1 rounded-md px-3 sm:h-9", selected ? "bg-white text-slate-950 shadow-sm ring-1 ring-inset ring-slate-200" : "text-slate-500 hover:text-slate-800"),
    className
  );
}

type TabButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { selected?: boolean; variant?: TabButtonVariant };

export const TabButton = React.forwardRef<HTMLButtonElement, TabButtonProps>(function TabButton({ selected = false, variant = "underline", className, type = "button", role = "tab", ...props }, ref) {
  // role="tab"이면 aria-selected, 그 밖(예: 링크 같은 섹션 이동)이면 aria-pressed로 켜짐을 알린다.
  const state = role === "tab" ? { "aria-selected": selected } : { "aria-pressed": selected };
  return <button className={tabButtonClass({ selected, variant, className })} ref={ref} role={role} type={type} {...state} {...props} />;
});
