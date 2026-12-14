"use client";

import { useCallback, useEffect, useState } from "react";
import { CommonDataTable, type CommonTableColumn } from "@/components/common-data-table";
import { SalesQuoteAcceptButton } from "@/components/sales-quote-accept-button";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import type { CustomerContractPrice, PendingAcceptedQuote } from "@/lib/store";
import { formatWon } from "@/domains/shared/money";

export function CustomerContractPrices({ customerId }: { customerId: string }) {
  const [items, setItems] = useState<CustomerContractPrice[]>([]);
  const [pendingQuotes, setPendingQuotes] = useState<PendingAcceptedQuote[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      const response = await fetch(`/api/customers/${encodeURIComponent(customerId)}/contract-prices`, {
        cache: "no-store"
      });
      const payload = await response.json() as {
        agreements?: CustomerContractPrice[];
        message?: string;
        pendingQuotes?: PendingAcceptedQuote[];
      };
      if (!response.ok) throw new Error(payload.message || "계약 단가 조회 실패");
      setItems(payload.agreements || []);
      setPendingQuotes(payload.pendingQuotes || []);
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }, [customerId]);

  useEffect(() => {
    void load();
  }, [load]);

  const close = async (id: string, mode: "cancel" | "end") => {
    const response = await fetch(`/api/customers/${encodeURIComponent(customerId)}/contract-prices`, {
      body: JSON.stringify({ agreementId: id, mode }),
      headers: { "Content-Type": "application/json" },
      method: "PATCH"
    });
    if (response.ok) await load();
  };

  const columns: CommonTableColumn<CustomerContractPrice>[] = [
    { key: "product", label: "품목코드·품목", value: (item) => `${item.productCode || "코드 미정"} · ${item.productName}`, sortable: true, searchable: true, render: (item) => <span className="font-semibold">{item.productCode || "코드 미정"} · {item.productName}</span> },
    { key: "unit", label: "단위", value: (item) => item.salesUnit },
    { key: "price", label: "계약 단가", value: (item) => item.unitPrice, align: "right", sortable: true, render: (item) => <span className="font-semibold tabular-nums">{formatWon(item.unitPrice)}</span> },
    { key: "tax", label: "과세", value: (item) => item.taxType === "taxable" ? "과세" : "면세" },
    { key: "period", label: "적용 기간", value: (item) => `${item.effectiveFrom} ~ ${item.effectiveUntil || "현재"}`, sortable: true },
    { key: "source", label: "근거", value: (item) => item.sourceQuoteId ? "견적" : "수동" },
    { key: "actions", label: "상태", value: (item) => item.status, exportable: false, align: "right", render: (item) => item.status === "active" ? (
      <span className="inline-flex gap-3">
        <Button className="text-xs text-slate-600" size="inline" variant="link" onClick={() => void close(item.id, "end")} type="button">종료</Button>
        <Button className="text-xs text-rose-700" size="inline" variant="link" onClick={() => void close(item.id, "cancel")} type="button">취소</Button>
      </span>
    ) : <StatusBadge tone="neutral">{item.status === "ended" ? "종료" : "취소"}</StatusBadge> }
  ];

  if (status === "loading") {
    return <p className="mt-3 text-sm font-medium text-slate-500">계약 단가를 불러오는 중입니다.</p>;
  }
  if (status === "error") {
    return <button className="maju-button-secondary mt-3" onClick={() => void load()} type="button">조회 재시도</button>;
  }

  return (
    <div className="mt-3 space-y-3">
      {pendingQuotes.length ? (
        <section aria-label="미반영 수락 견적" className="rounded-lg border border-amber-200 bg-amber-50 p-4">
          <p className="text-sm font-bold text-amber-950">수락됐지만 단가 미반영 견적 {pendingQuotes.length}건</p>
          <p className="mt-1 text-xs font-medium text-amber-800">견적별 반영 버튼을 누르면 계약 단가를 다시 적용합니다.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {pendingQuotes.map((quote) => (
              <div className="flex items-center gap-2 rounded-lg bg-white px-3 py-2 ring-1 ring-amber-200" key={quote.id}>
                <span className="font-mono text-xs font-semibold text-slate-600">{quote.quoteNumber}</span>
                <SalesQuoteAcceptButton mode="apply" onCompleted={load} quoteId={quote.id} />
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {!items.length ? (
        <p className="rounded-lg bg-slate-50 p-4 text-sm font-medium text-slate-500">수락된 견적에서 반영된 계약 단가가 없습니다.</p>
      ) : (
        <CommonDataTable phoneCards="compact" columns={columns} filename="계약-단가.csv" rowKey={(item) => item.id} rows={items} selectable={false} settingsKey="customer-contract-prices" />
      )}
    </div>
  );
}
