"use client";

import Link from "next/link";
import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { formatWon } from "@/domains/shared/money";
import { Button } from "@/components/ui/button";

type MobileOrder = {
  id: string;
  customerName: string;
  deliveryDate: string | null;
  knownTotal?: number;
  revision: number;
  status: string;
  lines: Array<{ name: string; quantity: number; unit: string }>;
};

function dateRange() {
  const to = new Date();
  const from = new Date(to);
  from.setDate(from.getDate() - 29);
  const value = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  return { from: value(from), to: value(to) };
}

export function CustomerMobileOrderCards() {
  const [orders, setOrders] = useState<MobileOrder[] | null>(null);
  const [notificationCount, setNotificationCount] = useState(0);
  const [notificationLabel, setNotificationLabel] = useState("새 주문 알림");
  const [selected, setSelected] = useState<MobileOrder | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const range = dateRange();
    const params = new URLSearchParams({ status: "submitted", page: "1", dateField: "submitted", from: range.from, to: range.to });
    void fetch(`/api/orders?${params}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => response.ok ? response.json() : Promise.reject())
      .then((payload: { items?: MobileOrder[] }) => setOrders((payload.items ?? []).slice(0, 3)))
      .catch(() => { if (!controller.signal.aborted) setOrders([]); });
    void fetch("/api/customer/order-notification-count?includeOrders=1", { cache: "no-store", signal: controller.signal })
      .then(async (response) => response.ok ? response.json() : Promise.reject())
      .then((payload: { count?: number; orders?: Array<{ notificationType?: string }> }) => {
        setNotificationCount(Math.max(0, Number(payload.count) || 0));
        const types = new Set((payload.orders ?? []).map(item => item.notificationType));
        setNotificationLabel(types.has("order_changed") ? types.has("new_order") ? "새 주문·변경 알림" : "주문 변경 알림" : "새 주문 알림");
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  if (!orders) return null;
  if (!orders.length) return notificationCount ? <section aria-labelledby="mobile-orders-title" className="mx-4 mt-4 lg:hidden">
    <h2 className="text-lg font-black" id="mobile-orders-title">확인할 주문</h2>
    <Link className="mt-3 flex min-h-16 items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4" href="/orders">
      <strong className="text-sm text-slate-950">{notificationLabel}</strong><span className="shrink-0 rounded-full bg-emerald-100 px-2 py-1 text-xs font-black text-emerald-800">{notificationCount}건</span>
    </Link>
  </section> : null;
  return (
    <section aria-labelledby="mobile-orders-title" className="mx-4 mt-4 lg:hidden">
      <div className="flex items-center justify-between"><h2 className="text-lg font-black" id="mobile-orders-title">확인할 주문</h2><Link className="text-sm font-bold text-emerald-700" href="/orders">전체 보기</Link></div>
      <div className="mt-3 space-y-2">{orders.map((order) => { const changed = order.revision > 1; return <Button className="flex w-full justify-between p-4 text-left" size="touch" variant="outline" key={order.id} onClick={() => setSelected(order)} type="button"><span className="min-w-0"><span className={`mb-1 inline-flex rounded-full px-2 py-0.5 text-xs font-black ${changed ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"}`}>{changed ? "주문 변경" : "새 주문"}</span><strong className="block truncate text-sm text-slate-950">{order.customerName}</strong><span className="mt-1 block text-xs text-slate-500">{order.lines.length}개 품목 · {order.deliveryDate || "배송일 확인 대기"}</span></span><span className="shrink-0 text-sm font-black text-emerald-700">{typeof order.knownTotal === "number" ? formatWon(order.knownTotal) : "금액 비공개"}</span></Button>; })}</div>
      {selected ? <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-labelledby="mobile-order-title"><button aria-label="주문 상세 닫기" className="absolute inset-0 bg-slate-950/40" onClick={() => setSelected(null)} type="button" /><section className="absolute inset-x-0 bottom-0 max-h-[80dvh] overflow-y-auto rounded-t-lg bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl"><div className="flex items-start justify-between gap-3"><div><p className="text-xs font-bold text-emerald-700">{selected.revision > 1 ? "주문 변경" : "새 주문"}</p><h3 className="mt-1 text-xl font-black" id="mobile-order-title">{selected.customerName}</h3></div><button aria-label="주문 상세 닫기" className="grid h-10 w-10 place-items-center rounded-full bg-slate-100" onClick={() => setSelected(null)} type="button"><X className="h-5 w-5" /></button></div><ul className="mt-5 divide-y divide-slate-100">{selected.lines.map((line, index) => <li className="flex justify-between gap-3 py-3 text-sm" key={index}><span className="font-bold text-slate-900">{line.name}</span><span className="shrink-0 text-slate-600">{line.quantity}{line.unit}</span></li>)}</ul><Link className="mt-4 flex min-h-14 items-center justify-center rounded-lg bg-emerald-700 px-4 text-base font-black text-white" href="/orders">주문 확인하기</Link></section></div> : null}
    </section>
  );
}
