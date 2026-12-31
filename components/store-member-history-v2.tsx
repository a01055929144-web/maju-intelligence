"use client";

import { useMemo, useState } from "react";
import type { StorePortalOrder } from "@/lib/store/07-store-portal";
import { storeHistoryDateRange, type StoreHistoryPeriod } from "@/domains/order/store-history-period";
import { StoreHistoryV2 } from "./storefront/store-history-v2";
import { StoreOrderDetail } from "./orders/store-order-detail";
import { StoreChip } from "./ui/store/store-button";
import { Button, buttonClass } from "./ui/button";

const labels: Array<[StoreHistoryPeriod, string]> = [["month", "이번 달"], ["previous", "지난달"], ["three", "최근 3개월"], ["custom", "직접 선택"]];

export function StoreMemberHistoryV2({ allowStatementDownload, companyId, storeAccountId, orders, deliveryPhotosEnabled, reorderHref, today, initialPeriod = "month", initialFrom = "", initialTo = "", overdueOrderIds = [] }: {
  allowStatementDownload?: boolean;
  companyId: string; storeAccountId: string; orders: StorePortalOrder[]; deliveryPhotosEnabled: boolean; reorderHref?: string;
  today: string; initialPeriod?: StoreHistoryPeriod; initialFrom?: string; initialTo?: string; overdueOrderIds?: string[];
}) {
  const [period, setPeriod] = useState(initialPeriod);
  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(initialTo);
  const range = storeHistoryDateRange(period, today, from, to);
  const overdue = useMemo(() => new Set(overdueOrderIds), [overdueOrderIds]);
  const shown = range ? orders.filter(order => order.delivery_date && order.delivery_date >= range.from && order.delivery_date <= range.to) : [];
  const navigate = (next: StoreHistoryPeriod, customFrom = from, customTo = to) => {
    const url = new URL(window.location.href);
    url.searchParams.set("view", "history");
    url.searchParams.set("historyPeriod", next);
    if (next === "custom") { url.searchParams.set("historyFrom", customFrom); url.searchParams.set("historyTo", customTo); }
    else { url.searchParams.delete("historyFrom"); url.searchParams.delete("historyTo"); }
    window.location.assign(url.toString());
  };
  const mapped = shown.map(order => ({ ...order, hasStatement: Boolean(order.document), deliveryDate: order.delivery_date, submittedAt: order.submitted_at,
    knownTotal: order.known_total, marketPricePending: order.has_market_price, lines: order.lines ?? [], overduePayment: overdue.has(order.id) }));
  return <div className="space-y-3">
    <div aria-label="배송일 기간" className="flex flex-wrap gap-2" role="group">{labels.map(([value, label]) => <StoreChip key={value} selected={period === value}
      onClick={() => { setPeriod(value); if (value !== "custom") navigate(value); }}>{label}</StoreChip>)}</div>
    {period === "custom" ? <div className="flex flex-wrap items-end gap-2 rounded-lg border bg-slate-50 p-3">
      <label className="text-sm">시작일<input aria-label="주문 내역 시작일" className="maju-input ml-2" onChange={event => setFrom(event.target.value)} type="date" value={from} /></label>
      <label className="text-sm">종료일<input aria-label="주문 내역 종료일" className="maju-input ml-2" onChange={event => setTo(event.target.value)} type="date" value={to} /></label>
      <Button disabled={!storeHistoryDateRange("custom", today, from, to)} onClick={() => navigate("custom", from, to)} type="button" variant="outline">적용</Button>
    </div> : null}
    {allowStatementDownload && range && <a className={buttonClass({ variant: "outline", size: "touch" })}
      href={`/api/store/period-statement?${new URLSearchParams({ companyId, storeAccountId, from: range.from, to: range.to })}`} download>
      전표일 기준 기간 명세서 내려받기 (CSV)
    </a>}
    {orders.length === 100 ? <p className="text-sm text-slate-600">한 번에 최대 100건을 표시합니다. 더 찾으려면 배송일 기간을 좁혀 주세요.</p> : null}
    <StoreHistoryV2 detailIncludesLines busy={false} canOrder={Boolean(reorderHref)} orders={mapped} pricesVisible={orders.some(order => order.known_total !== null)}
      onReorder={reorderHref ? order => {
        const url = new URL(reorderHref, window.location.origin);
        // 링크에는 주문 번호나 품목을 담지 않고 이 탭에서만 선택을 전달한다.
        try {
          const key = window.crypto.randomUUID();
          sessionStorage.setItem("store:reorder:" + key, order.id);
          url.searchParams.set("reorder", key);
        } catch {
          // 저장소가 막혀 있으면 기존 주문 내역에서 직접 고른다.
        }
        window.location.assign(url.href);
      } : undefined}
      renderDetail={order => <StoreOrderDetail companyId={companyId} deliveryPhotosEnabled={deliveryPhotosEnabled}
        order={order as StorePortalOrder} storeAccountId={storeAccountId} />} />
  </div>;
}
