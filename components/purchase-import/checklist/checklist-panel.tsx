"use client";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { CardButton } from "@/components/ui/card-button";
import { StatusBadge } from "@/components/ui/status-badge";
import { BlockingReasons } from "@/components/purchase-import/blocking-reasons";
import { checklistBlockers, checklistProgress, type ChecklistItem, type ChecklistItemId } from "@/application/pricing/purchase-import-checklist";

/** 3단계: 확인 목록 하나. 카드 안 내용(bodies)은 기존 화면 상태를 가진 쪽에서 그려 넘깁니다. */
export function ChecklistPanel({ items, bodies, onCancel, onNext }: { items: ChecklistItem[]; bodies: Partial<Record<ChecklistItemId, ReactNode>>; onCancel: () => void; onNext: () => void }) {
  const [open, setOpen] = useState<ChecklistItemId | null>(() => items.find((item) => item.unresolved)?.id ?? null);
  const progress = checklistProgress(items);
  const reasons = checklistBlockers(items);
  function go(id: ChecklistItemId) {
    setOpen(id);
    window.setTimeout(() => {
      const header = document.querySelector<HTMLElement>(`#check-${id} button`);
      header?.scrollIntoView({ block: "center" });
      header?.focus({ preventScroll: true });
    }, 0);
  }
  return <>
    <section aria-label="진행" className="space-y-2 rounded-lg border border-slate-200 bg-white p-4">
      <p className="text-base font-semibold" role="status">{progress.total ? `확인할 것 ${progress.total}개 중 ${progress.left}개 남음` : "확인할 것이 없습니다"}</p>
      <progress aria-label="확인 진행" className="block h-2 w-full appearance-none overflow-hidden rounded-full [&::-moz-progress-bar]:bg-teal-700 [&::-webkit-progress-bar]:bg-slate-200 [&::-webkit-progress-value]:bg-teal-700" max={progress.total || 1} value={progress.total ? progress.done : 1} />
    </section>
    <ul className="space-y-2">{items.map((item) => <li className="rounded-lg border border-slate-200 bg-white" id={`check-${item.id}`} key={item.id}>
      <CardButton aria-expanded={open === item.id} className="border-0" onClick={() => setOpen(open === item.id ? null : item.id)}>
        <span className="flex flex-wrap items-center gap-2"><span className="text-base font-semibold">{item.title}</span><StatusBadge tone={item.unresolved || item.badge === "확인 필요" ? "warning" : item.kind === "info" ? "active" : "neutral"}>{item.badge}</StatusBadge><span className="ml-auto text-sm font-semibold text-slate-600">{open === item.id ? "접기" : "펼치기"}</span></span>
        <span className="mt-1 block text-sm text-slate-600">{item.summary}</span>
      </CardButton>
      {open === item.id && bodies[item.id] ? <div className="min-w-0 space-y-2 border-t border-slate-200 p-4 text-sm">{bodies[item.id]}</div> : null}
    </li>)}</ul>
    <div className="space-y-2 border-t border-slate-200 pt-4">
      <BlockingReasons lead="저장하려면" onGo={go} reasons={reasons} />
      {reasons.length ? null : <p className="text-sm font-semibold text-teal-800">필수 확인 끝 · 보류 항목은 이력만 저장돼요</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button onClick={onCancel} type="button" variant="outline">이번 업로드 취소</Button>
        <Button disabled={reasons.length > 0} onClick={onNext} type="button">저장 전 요약 보기</Button>
      </div>
    </div>
  </>;
}

export type CheckRow = { key: string | number; text: ReactNode; action?: ReactNode };

export function CheckRows({ rows }: { rows: CheckRow[] }) {
  return <ul className="space-y-2">{rows.map((row) => <li className="flex flex-wrap items-center gap-2" key={row.key}><span className="mr-auto">{row.text}</span>{row.action}</li>)}</ul>;
}
