"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";

export type MultiSelectOption = { value: string; label?: string; count?: number };

/**
 * 여러 개를 고르는 필터 메뉴(예: 업종). 고른 뒤에도 다른 항목이 계속 보이도록 options는 부모가
 * 필터 적용 전 목록으로 넘긴다. Esc·바깥 클릭으로 닫힌다.
 */
export function MultiSelectMenu({
  allLabel,
  embedded = false,
  label,
  onChange,
  options,
  selected
}: {
  /** 아무것도 안 골랐을 때 버튼 글자(예: "업종 전체") */
  allLabel: string;
  /** 이미 열린 필터 팝오버 안에서는 선택 목록만 공용으로 렌더링한다. */
  embedded?: boolean;
  /** 접근성 이름(예: "업종") */
  label: string;
  onChange: (next: string[]) => void;
  options: MultiSelectOption[];
  selected: string[];
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const selectedSet = new Set(selected);
  const buttonText = selected.length === 0 ? allLabel : selected.length === 1 ? selected[0] : `${label} ${selected.length}개`;

  function toggle(value: string) {
    onChange(selectedSet.has(value) ? selected.filter((item) => item !== value) : [...selected, value]);
  }

  const optionList = (
    <div className={embedded ? "max-h-[300px] overflow-y-auto" : "absolute left-0 z-40 mt-1 max-h-80 w-64 overflow-y-auto rounded-lg border border-slate-200 bg-white p-1 shadow-lg"} role="group" aria-label={`${label} 선택`}>
      {options.length === 0 ? <p className="px-3 py-2 text-sm text-slate-500">고를 항목이 없습니다.</p> : null}
      {options.map((option) => (
        <label className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-100" key={option.value}>
          <input checked={selectedSet.has(option.value)} className="h-4 w-4 accent-teal-700" onChange={() => toggle(option.value)} type="checkbox" />
          <span className="min-w-0 flex-1 truncate">{option.label || option.value}</span>
          {option.count !== undefined ? <span className="text-xs font-medium text-slate-500">{option.count.toLocaleString()}</span> : null}
        </label>
      ))}
      {selected.length ? (
        <div className="border-t border-slate-100 p-1">
          <Button className="w-full" onClick={() => onChange([])} size="sm" type="button" variant="ghost">선택 모두 해제</Button>
        </div>
      ) : null}
    </div>
  );

  if (embedded) return optionList;

  return (
    <div className="relative min-w-0" ref={root}>
      <Button
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={selected.length ? `${label}: ${selected.join(", ")}` : label}
        aria-pressed={selected.length > 0}
        className="w-full justify-between text-xs"
        onClick={() => setOpen((value) => !value)}
        size="sm"
        type="button"
        variant="outline"
      >
        <span className="truncate">{buttonText}</span>
        <ChevronDown className="h-4 w-4 shrink-0" />
      </Button>
      {open ? optionList : null}
    </div>
  );
}
