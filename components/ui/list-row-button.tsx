import * as React from "react";
import { cn } from "@/lib/utils";

// 목록 한 줄 전체를 누르는 버튼(docs/design/DESIGN_SYSTEM.md 3절).
// 줄 안에 아이콘·이름·보조 글자·숫자를 가로로 놓고, 누르면 상세가 열리거나 그 줄이 골라진다.
//  - 기본: 테두리 없는 줄(목록 안에서 여러 줄이 이어질 때)
//  - bordered: 테두리 있는 줄(줄 하나하나가 떨어져 있을 때)
// 숫자 요약 카드처럼 내용이 위아래로 쌓이면 CardButton을 쓴다. 골라진 줄은 selected(aria-current).
type ListRowButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { selected?: boolean; bordered?: boolean };

export function listRowButtonClass({ selected, bordered, className }: { selected?: boolean; bordered?: boolean; className?: string } = {}) {
  return cn(
    "flex min-h-11 w-full min-w-0 items-center gap-3 rounded-md px-3 py-2 text-left text-sm text-slate-800 transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600/30 disabled:pointer-events-none disabled:opacity-50",
    bordered ? "rounded-lg border border-slate-200 bg-white hover:border-slate-300" : "",
    selected ? (bordered ? "border-teal-600 bg-teal-50" : "bg-teal-50 text-teal-900") : "hover:bg-slate-50",
    className
  );
}

export function ListRowButton({ selected, bordered, className, type = "button", ...props }: ListRowButtonProps) {
  return <button aria-current={selected ? "true" : undefined} className={listRowButtonClass({ selected, bordered, className })} type={type} {...props} />;
}
