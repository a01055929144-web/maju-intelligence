import { Button } from "../ui/button";
import { useState } from "react";
import { formatWon } from "@/domains/shared/money";

type Order = {
  submittedAt: string;
  status: string;
  knownTotal: number | null;
  marketPricePending: boolean;
  lines: { product_id: string; product_name: string; quantity: number; sales_unit?: string }[];
};

const periods = ["이번 달", "지난 달", "최근 3개월"];

export function StoreOrderSummary({ orders, page, hasMore, pricesVisible }: { pricesVisible: boolean; orders: Order[]; page: number; hasMore: boolean }) {
  const [period, setPeriod] = useState(0);
  const month = (date: string) => {
    const local = new Date(Date.parse(date) + 9 * 3600000);
    return local.getUTCFullYear() * 12 + local.getUTCMonth();
  };
  const current = month(new Date().toISOString());
  const selected = orders.filter(order => {
    const ago = current - month(order.submittedAt);
    return order.status !== "cancelled" && (period === 2 ? ago >= 0 && ago <= 2 : ago === period);
  });
  const total = selected.every(order => !order.marketPricePending && order.knownTotal != null)
    ? selected.reduce((sum, order) => sum + (order.knownTotal ?? 0), 0) : null;
  const quantities = new Map<string, { name: string; unit: string; quantity: number }>();
  for (const order of selected) for (const line of order.lines) {
    const unit = line.sales_unit || "";
    const key = JSON.stringify([line.product_id, unit]);
    quantities.set(key, { name: line.product_name, unit, quantity: (quantities.get(key)?.quantity ?? 0) + line.quantity });
  }
  const top = Array.from(quantities.values()).sort((a, b) => b.quantity - a.quantity)[0];

  return <section aria-label="발주 요약" className="space-y-3">
    <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1">
      {periods.map((label, index) => <Button variant="ghost" key={label} type="button" aria-pressed={period === index} onClick={() => setPeriod(index)}
        className="min-h-11 rounded-md text-sm font-semibold text-slate-600 aria-pressed:bg-white aria-pressed:text-teal-800 aria-pressed:shadow-sm">{label}</Button>)}
    </div>
    <p className="text-xs text-slate-600">접수일 기준 · 취소 제외 · {page === 1 && hasMore === false ? "전체 내역" : "현재 페이지 일부 내역만 집계"}</p>
    {selected.length ? <div className="grid gap-3 md:grid-cols-2">
      <div className="rounded-lg bg-teal-50 p-4 text-teal-950">
        <h3 className="text-sm font-semibold">{periods[period]} {pricesVisible ? "발주액" : "발주 건수"}</h3>
        <p className="my-1 break-all text-2xl font-bold tabular-nums">{!pricesVisible ? `${selected.length}건` : total === null ? "금액 확인 중" : formatWon(total)}</p>
        {pricesVisible && <p className="text-sm">{selected.length}건{total !== null && ` · 평균 ${formatWon(Math.round(total / selected.length))}`}</p>}
      </div>
      {top && <div className="min-w-0 rounded-lg border p-4"><h3 className="text-sm text-slate-600">주문 수량이 가장 많은 품목</h3>
        <p className="mt-2 break-all text-lg font-semibold">{top.name} · {top.quantity}{top.unit}</p></div>}
    </div> : <p aria-live="polite">현재 페이지에 이 기간의 주문이 없습니다.</p>}
  </section>;
}

