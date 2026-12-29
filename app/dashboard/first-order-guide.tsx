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

  if (!status) return null;
  const { completed, next } = firstOrderProgress(status);
  const action = status.order ? orderSteps.find(step => step.key === "order") : next;
  if (!action) return null;
  return (
    <section aria-labelledby="first-order-title" className="mx-auto w-full max-w-7xl px-4 pt-4 sm:px-6 lg:px-8">
      <Card className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 id="first-order-title" className="font-bold">첫 주문까지</h2>
          <span className="text-sm font-semibold tabular-nums text-teal-700">{status.order ? "첫 주문 완료" : `${completed}/${orderSteps.length} 완료`}</span>
        </div>
        {status.order ? <p className="text-sm">첫 주문을 받았습니다.</p> : <ol className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3 lg:grid-cols-6">
          {orderSteps.map(({ key, label }, index) => (
            <li key={key} aria-current={key === next?.key ? "step" : undefined}
              className="rounded-md bg-slate-50 p-2 aria-[current=step]:bg-teal-50">
              <p className="font-semibold">{index + 1}. {label}</p>
              <span className={status[key] ? "text-teal-700" : "text-slate-600"}>
                {status[key] === null ? "확인 필요" : status[key] ? "완료" : "미완료"}
              </span>
            </li>
          ))}
        </ol>}
        <Link className={buttonClass({ size: "touch", className: "w-full sm:w-auto" })} href={action.href}>
          {status[action.key] === null ? `${action.label} 확인하기` : action.action}
        </Link>
      </Card>
    </section>
  );
}
