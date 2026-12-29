"use client";

import { ListRowButton } from "@/components/ui/list-row-button";
import { toLeadStageValue } from "@/domains/lead/lead-status";
import { getLeadWorkflowTab, type LeadWorkflowSource } from "@/domains/lead/workflow-tab";

type Props = {
  /** #2459의 시·군·구 조건을 적용하고 동 필터를 적용하기 전의 목록 */
  leads: readonly (LeadWorkflowSource & { id: string; administrativeDong?: string | null })[];
  regionFilter: string;
  dongFilter: string;
  setDongFilter: (dong: string) => void;
  favoriteIds: ReadonlySet<string>;
};

export function DongSummary({ leads, regionFilter, dongFilter, setDongFilter, favoriteIds }: Props) {
  if (!regionFilter) return null;
  const rows = new Map<string, { total: number; active: number; converted: number; untouched: number }>();
  for (const lead of leads) {
    const dong = lead.administrativeDong;
    const row = rows.get(dong ?? "") ?? { total: 0, active: 0, converted: 0, untouched: 0 };
    row.total++;
    const stage = toLeadStageValue(lead.status);
    if (stage === "전환 진행") row.converted++;
    else if (stage !== "검토 필요" && stage !== "보류") {
      const tab = getLeadWorkflowTab(lead, favoriteIds.has(lead.id));
      if (tab === "active") row.active++;
      if (tab === "new" || tab === "existing") row.untouched++;
    }
    rows.set(dong ?? "", row);
  }

  return (
    <details className="rounded-lg border bg-white text-sm">
      <summary className="min-h-11 cursor-pointer px-3 py-3 font-semibold">동별 현황 · {regionFilter}</summary>
      <p className="px-3 pb-2 text-xs">불러온 리드 기준 · 거절·보류·제외는 전체에만 포함합니다.</p>
      {!rows.size && <p className="p-3">선택 지역에 리드가 없습니다.</p>}
      {Array.from(rows).sort(([a], [b]) => a.localeCompare(b, "ko")).map(([dong, row]) => (
        <ListRowButton key={dong} disabled={!dong} selected={Boolean(dong) && dongFilter === dong}
          onClick={() => setDongFilter(dong === dongFilter ? "" : dong)}>
          <span className="min-w-0 flex-1 break-words font-semibold">{dong || "동 미확인"} · 전체 {row.total}</span>
          <span className="grid shrink-0 text-right text-xs tabular-nums sm:flex sm:gap-3">
            <span>진행 중 {row.active}</span>
            <span>거래 전환 {row.converted}</span>
            <span>미접촉 {row.untouched}</span>
          </span>
        </ListRowButton>
      ))}
    </details>
  );
}
