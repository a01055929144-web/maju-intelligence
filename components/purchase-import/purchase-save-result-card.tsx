"use client";

import { CommonDataTable, type CommonTableColumn } from "@/components/common-data-table";
import { Button } from "@/components/ui/button";
import { SummaryCards } from "./checklist/summary-cards";

type SaveReason = { reason: string; count: number; rows?: readonly number[] };

export type PurchaseSaveResultCardProps = {
  currentCount: number;
  historyOnlyCount: number;
  savedRows?: number;
  heldRows?: number;
  documentCount?: number;
  reasons?: readonly SaveReason[];
  onHistory?: () => void;
  onRestore?: () => void;
  restoreDisabled?: boolean;
  onRetry?: () => void;
};

const columns: CommonTableColumn<SaveReason>[] = [
  { key: "reason", label: "보류 이유", mobileTitle: true, wrap: true, value: item => item.reason },
  { key: "count", label: "보류 행 수", align: "right", value: item => item.count },
  { key: "rows", label: "원본 행 번호", wrap: true, value: item => item.rows?.join(", ") || "미제공" },
];

export function PurchaseSaveResultCard({
  currentCount, historyOnlyCount, savedRows, heldRows, documentCount, reasons,
  onHistory, onRestore, restoreDisabled, onRetry,
}: PurchaseSaveResultCardProps) {
  const cards = [
    ...(savedRows == null ? [] : [{ label: "저장", value: `${savedRows.toLocaleString("ko-KR")}행` }]),
    ...(heldRows == null ? [] : [{ label: "보류", value: `${heldRows.toLocaleString("ko-KR")}행` }]),
    ...(documentCount == null ? [] : [{ label: "매입 전표", value: `${documentCount.toLocaleString("ko-KR")}건` }]),
  ];
  const changed = currentCount > 0;
  return (
    <section aria-label="매입가 저장 결과" className={`min-w-0 space-y-3 rounded-lg border p-4 ${changed ? "border-teal-200 bg-teal-50" : "border-amber-300 bg-amber-50"}`}>
      <p className={`text-xl font-black ${changed ? "text-teal-900" : "text-amber-900"}`} role={changed ? "status" : "alert"}>
        현재 매입가 변경 {currentCount}품목 / 이력만 {historyOnlyCount}품목
      </p>
      {!changed && <p className="text-sm font-semibold text-amber-900">현재 매입가가 바뀐 상품이 없습니다. 저장 방식을 확인해 다시 올려 주세요.</p>}
      {cards.length > 0 && <SummaryCards cards={cards} className="grid-cols-1 sm:grid-cols-3" />}
      {reasons && reasons.length > 0 && (
        <div className="min-w-0 rounded-lg border border-slate-200 bg-white">
          <CommonDataTable<SaveReason>
            columns={columns}
            phoneCards="compact"
            rowKey={item => item.reason}
            rows={[...reasons]}
            selectable={false}
            settingsKey="purchase-save-result-reasons"
          />
        </div>
      )}
      {((!changed && onRetry) || onHistory || onRestore) && (
        <div className="flex flex-wrap gap-2">
          {!changed && onRetry && <Button type="button" size="touch" onClick={onRetry}>다시 저장</Button>}
          {onHistory && <Button type="button" size="touch" variant="outline" onClick={onHistory}>매입 이력 보기</Button>}
          {onRestore && <Button type="button" size="touch" variant="outline" disabled={restoreDisabled} onClick={onRestore}>되돌리기</Button>}
        </div>
      )}
    </section>
  );
}
