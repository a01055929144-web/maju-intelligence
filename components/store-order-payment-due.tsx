"use client";

import { useEffect, useRef, useState } from "react";
import type { StoreOrderPaymentDue } from "@/lib/store/08-store-order-payment-due";

const dateFormat = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium" });

export function StoreOrderPaymentDue({ companyId, storeAccountId, orderId }: { companyId: string; storeAccountId: string; orderId: string }) {
  const container = useRef<HTMLDivElement>(null);
  const [due, setDue] = useState<StoreOrderPaymentDue | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const node = container.current;
    if (!node) return;
    const controller = new AbortController();
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      const params = new URLSearchParams({ companyId, storeAccountId, orderId });
      void fetch(`/api/store/order-payment-due?${params}`, { cache: "no-store", signal: controller.signal })
        .then(async response => {
          if (response.status === 404) return null;
          if (!response.ok) throw new Error("due_read_failed");
          return (await response.json() as { due: StoreOrderPaymentDue }).due;
        })
        .then(setDue)
        .catch(() => { if (!controller.signal.aborted) setError(true); });
    });
    observer.observe(node);
    return () => { controller.abort(); observer.disconnect(); };
  }, [companyId, storeAccountId, orderId]);
  return <div aria-live="polite" className="min-h-px" data-testid="store-payment-due" ref={container}>
    {due ? <p className="text-sm">입금 기한 <time dateTime={due.date}>{dateFormat.format(new Date(due.date))}</time> · 확정 당시 {due.rule}</p> : null}
    {error ? <p className="text-sm text-rose-700" role="alert">확정 기한을 불러오지 못했습니다. 주문 내역을 다시 열어 주세요.</p> : null}
  </div>;
}
