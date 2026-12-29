"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Alert = { id: string; type: "delivery_partial" | "delivery_problem" | "delivery_quantity_difference"; customerId: string | null; customerName: string; orderId?: string | null };

export function CustomerMobileDeliveryAlerts() {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/customer/delivery-alerts", { cache: "no-store", signal: controller.signal })
      .then(async (response) => response.ok ? response.json() : Promise.reject())
      .then((payload: { items?: Alert[] }) => setAlerts((payload.items || []).slice(0, 3)))
      .catch(() => undefined);
    return () => controller.abort();
  }, []);
  if (!alerts.length) return null;
  return <section aria-labelledby="mobile-delivery-alerts-title" className="mx-4 mt-4 lg:hidden">
    <div className="flex items-center justify-between"><h2 className="text-lg font-black" id="mobile-delivery-alerts-title">확인할 배송</h2><Link className="text-sm font-bold text-emerald-700" href="/dashboard?routeMode=course&view=course">코스 보기</Link></div>
    <div className="mt-3 space-y-2">{alerts.map((alert) => <Link className="flex min-h-16 items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4" href={alert.type === "delivery_quantity_difference" && alert.orderId ? `/orders?orderId=${encodeURIComponent(alert.orderId)}` : alert.customerId ? `/dashboard?routeMode=course&view=course&customer=${encodeURIComponent(alert.customerId)}` : "/dashboard?routeMode=course&view=course"} key={alert.id}>
      <span className="min-w-0"><strong className="block truncate text-sm text-slate-950">{alert.customerName}</strong><span className="mt-1 block text-xs font-bold text-amber-800">{alert.type === "delivery_partial" ? "수량 다름" : alert.type === "delivery_quantity_difference" ? "수량 차이 신고" : "배송 문제"}</span></span><span aria-hidden className="text-amber-700">›</span>
    </Link>)}</div>
  </section>;
}
