"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { PurchaseHistoryPanel } from "@/components/purchase-history-panel";
import { SummaryCards } from "@/components/purchase-import/checklist/summary-cards";
import type { PurchaseHistoryItem } from "@/domains/pricing/purchase-receipt";
import type { PurchaseDateBatch } from "@/lib/pricing/purchase-cost-date";
import { formatWon } from "@/domains/shared/money";

/** 휴대폰(768px 미만): 올리기·확인은 PC에서. 여기서는 읽기만 합니다. */
export function PurchaseMobileHome({ batch, history, companyId }: { batch: PurchaseDateBatch | null; history: PurchaseHistoryItem[]; companyId: string }) {
  const [full, setFull] = useState(false);
  const changes = history.filter((item) => item.changeAmount).sort((a, b) => b.latestDate.localeCompare(a.latestDate)).slice(0, 5);
  return <div className="space-y-3 md:hidden">
    <section aria-label="PC 안내" className="rounded-lg border border-slate-200 bg-white p-3">
      <p className="text-base font-semibold">엑셀 올리기와 확인은 PC에서 해 주세요</p>
      <p className="mt-1 text-sm text-slate-600">휴대폰에서는 지난 저장 결과와 매입 이력만 볼 수 있어요.</p>
    </section>
    <section aria-label="최근 저장" className="space-y-2 rounded-lg border border-slate-200 bg-white p-3">
      <h2 className="text-base font-semibold">최근 저장</h2>
      {batch ? <>
        <p className="break-all text-sm text-slate-600">{batch.sourceFileName || "매입가 반영"}{batch.status === "restored" ? " · 되돌림" : ""}</p>
        <SummaryCards className="grid-cols-2" cards={[
          { label: "매입 이력", value: `${batch.rowCount}행` },
          { label: "보류 (이력만)", value: `${batch.historyOnlyProductCount}품목` },
          { label: "업로드 적용일", value: batch.receiptDate || "-" },
          { label: "판매가", value: batch.recalcRunId ? "바뀜" : "변경 없음" }
        ]} />
      </> : <p className="text-sm text-slate-600">저장한 기록이 아직 없습니다.</p>}
    </section>
    <section aria-label="최근 매입가 변동" className="space-y-2 rounded-lg border border-slate-200 bg-white p-3">
      <h2 className="text-base font-semibold">최근 매입가 변동</h2>
      {changes.length ? <ul className="space-y-2 text-sm">{changes.map((item) => <li className="flex justify-between gap-2" key={item.key}>
        <span>{item.name} {item.spec}</span>
        <span className={`whitespace-nowrap font-semibold tabular-nums ${item.changeAmount! > 0 ? "text-rose-700" : "text-teal-800"}`}>{formatWon(item.latestCost - item.changeAmount!)} → {formatWon(item.latestCost)} {item.changeAmount! > 0 ? "▲" : "▼"}</span>
      </li>)}</ul> : <p className="text-sm text-slate-600">최근 변동이 없습니다.</p>}
      <Button aria-expanded={full} className="w-full" onClick={() => setFull((value) => !value)} size="touch" type="button" variant="outline">매입 이력 전체</Button>
    </section>
    {full ? <PurchaseHistoryPanel companyId={companyId} refreshKey={0} /> : null}
  </div>;
}
