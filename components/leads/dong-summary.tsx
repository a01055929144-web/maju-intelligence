"use client";

import { useEffect, useState } from "react";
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

export function DongSummary(props: Props) {
  if (!props.regionFilter) return null;
  return <RegionSummary key={props.regionFilter} {...props} />;
}

function RegionSummary({ leads, regionFilter, dongFilter, setDongFilter, favoriteIds }: Props) {
  const [open, setOpen] = useState(false);
  const [counts, setCounts] = useState<Map<string, number> | null>();
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ region: regionFilter });
    const company = new URLSearchParams(window.location.search).get("companyId");
    if (company) params.set("companyId", company);
    fetch(`/api/leads/dong-customers?${params}`, { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!controller.signal.aborted) setCounts(new Map<string, number>(data.counts));
      })
      .catch(() => { if (!controller.signal.aborted) setCounts(null); });
    return () => controller.abort();
  }, [open, regionFilter]);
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

  for (const dong of Array.from(counts?.keys() ?? [])) {
    if (!rows.has(dong)) rows.set(dong, { total: 0, active: 0, converted: 0, untouched: 0 });
  }

  return (
    <details onToggle={(event) => { setOpen(event.currentTarget.open); setCounts(undefined); }} className="rounded-lg border bg-white text-sm">
      <summary className="min-h-11 cursor-pointer px-3 py-3 font-semibold">동별 현황 · {regionFilter}</summary>
      <p className="px-3 pb-2 text-xs">불러온 리드 기준 · 거절·보류·제외는 리드 수에만 포함합니다.</p>
      {counts === null && <p role="alert" className="px-3 pb-2 text-xs">거래처 수 조회 실패 · 접었다 다시 열어 주세요.</p>}
      {counts === undefined && <p role="status" className="px-3 pb-2 text-xs">거래처 수 확인 중</p>}
      {!rows.size && counts && <p className="p-3">선택 지역에 리드와 거래처가 없습니다.</p>}
      {Array.from(rows).sort(([a], [b]) => a.localeCompare(b, "ko")).map(([dong, row]) => (
        <ListRowButton key={dong} disabled={!dong || !row.total} selected={Boolean(dong) && dongFilter === dong}
          onClick={() => setDongFilter(dong === dongFilter ? "" : dong)}>
          <span className="min-w-0 flex-1 break-words font-semibold">{dong || "동 미확인"} · 리드 {row.total}</span>
          <span className="grid shrink-0 text-right text-xs tabular-nums sm:flex sm:gap-3">
            <span>거래처 {counts?.get(dong) ?? (counts ? 0 : "—")}</span>
            <span>진행 중 {row.active}</span>
            <span>거래 전환 {row.converted}</span>
            <span>미접촉 {row.untouched}</span>
          </span>
        </ListRowButton>
      ))}
    </details>
  );
}
