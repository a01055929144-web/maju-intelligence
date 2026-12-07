import * as React from "react";
import { cn } from "@/lib/utils";

// 눌리는 카드(숫자 요약·목록 한 줄 전체를 누르는 것). 내용은 위에서 아래로 쌓인다.
// docs/design/DESIGN_SYSTEM.md 3절 — 버튼 모양이 아닌 '카드'를 누르게 할 때만.
export function CardButton({ className, type = "button", ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      className={cn("block min-h-[44px] w-full rounded-lg border border-slate-200 bg-white p-3 text-left transition duration-150 hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600/30 disabled:pointer-events-none disabled:opacity-50 aria-pressed:border-teal-600 aria-pressed:bg-teal-50", className)}
      type={type}
      {...props}
    />
  );
}
