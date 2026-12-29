"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { orderSteps, firstOrderProgress, type OrderReadiness } from "@/domains/dashboard/first-order";
import { Card } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";

export function FirstOrderGuide({ companyId }: { companyId: string }) {
  const [status, setStatus] = useState<OrderReadiness | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ companyId });
    fetch(`/api/dashboard/first-order?${query}`, { cache: "no-store", signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(result => { if (!controller.signal.aborted) setStatus(result); })
      .catch(() => { if (!controller.signal.aborted) setStatus(null); });
    return () => controller.abort();
  }, [companyId]);

  return status ? <FirstOrderCard status={status} /> : null;
}

export function FirstOrderCard({ status }: { status: OrderReadiness }) {
  const { next } = firstOrderProgress(status);
  const needsPrice = status.product && status.order === false && (status.unpricedCount ?? 0) > 0;
  const action = status.order ? orderSteps.find(step => step.key === "order") : next;
  if (!action) return null;
  const href = needsPrice ? "/revenue/pricing/catalog?view=prices"
    : status.order && status.firstOrderId ? `/orders?orderId=${encodeURIComponent(status.firstOrderId)}` : action.href;
  const done = orderSteps.filter(step => status[step.key] === true);
  return (
    <section aria-labelledby="first-order-title" className="mx-auto w-full max-w-7xl px-4 pt-4 sm:px-6 lg:px-8">
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="first-order-title" className="font-bold">첫 주문까지</h2>
          <span className="text-sm font-semibold tabular-nums text-teal-700">
            {status.order ? "첫 주문 완료" : `${done.length}/${orderSteps.length} 완료`}
          </span>
        </div>
        {needsPrice && <p className="text-sm">매입가가 있지만 판매가가 0원인 상품이 {status.unpricedCount}개 있습니다.</p>}
        {!needsPrice && action.key === "order" && status.order === false && (
          <p className="text-sm">주문 준비를 마쳤습니다. 매장에 링크를 공유한 뒤 주문 내역을 확인하세요.</p>
        )}
        {status.order ? <p className="text-sm">첫 주문을 받았습니다.</p> : (
          <ol className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3 lg:grid-cols-6">
            {orderSteps.map(({ key, label }, index) => status[key] === true ? null : (
              <li key={key} aria-current={!needsPrice && key === action.key ? "step" : undefined}
                className="rounded-md bg-slate-50 p-2 aria-[current=step]:bg-teal-50">
                <p className="font-semibold">{index + 1}. {label}</p>
                <span className="text-slate-600">{status[key] === null ? "확인 필요" : !needsPrice && key === action.key ? "다음 단계" : "미완료"}</span>
              </li>
            ))}
          </ol>
        )}
        <Link className={buttonClass({ size: "touch", className: "w-full sm:w-auto" })} href={href}>
          {needsPrice ? "판매가 정하기" : status[action.key] === null ? `${action.label} 확인하기` : action.action}
        </Link>
        {done.length > 0 && (
          <details>
            <summary className="min-h-11 cursor-pointer rounded-md py-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-teal-600">
              완료한 단계 {done.length}개
            </summary>
            <ol className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3 lg:grid-cols-6">
              {done.map(step => <li key={step.key} className="p-2 text-slate-700">
                {orderSteps.indexOf(step) + 1}. {step.label} 완료
              </li>)}
            </ol>
          </details>
        )}
      </Card>
    </section>
  );
}
