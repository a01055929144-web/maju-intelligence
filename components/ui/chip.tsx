import * as React from "react";
import { cn } from "@/lib/utils";

// 필터·빠른 선택 칩(docs/design/DESIGN_SYSTEM.md 3절). 동그란 모양, 켜짐은 selected(=aria-pressed)로.
// 동작 버튼(저장·주문 등)은 칩이 아니라 Button.
type ChipProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { selected?: boolean };

export function chipClass({ selected, className }: { selected?: boolean; className?: string } = {}) {
  return cn(
    "inline-flex min-h-11 items-center justify-center gap-1 whitespace-nowrap rounded-full border px-3 text-xs font-semibold transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600/30 disabled:pointer-events-none disabled:opacity-50 sm:min-h-8",
    selected ? "border-teal-600 bg-teal-50 text-teal-800" : "border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50 aria-pressed:border-teal-600 aria-pressed:bg-teal-50 aria-pressed:text-teal-800",
    className
  );
}

export function Chip({ selected, className, type = "button", ...props }: ChipProps) {
  return <button aria-pressed={selected} className={chipClass({ selected, className })} type={type} {...props} />;
}
