"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type Status = { orderable: boolean; headline: string; message: string; deliveryInfo?: {
  addressEditHref?: string | null; missing: Array<{ key: string; label: string }>; passwordSet: boolean | null;
} };

/** CX-145 P1-3: 거래처 상세 — 이 매장이 왜 주문이 안 되는지(고객사가 고칠 수 있는 설정 안내). 확인할 수 없으면 아무것도 그리지 않는다. */
export function CustomerOrderStatusCard({ customerId }: { customerId: string }) {
  const [status, setStatus] = useState<Status | null>(null);
  useEffect(() => {
    let live = true;
    setStatus(null);
    fetch(`/api/customers/${encodeURIComponent(customerId)}/order-status`, { cache: "no-store" })
      .then(async response => response.ok ? await response.json() as Status : null).then(next => { if (live) setStatus(next); }).catch(() => undefined);
    return () => { live = false; };
  }, [customerId]);
  if (!status) return null;
  const addressMissing = status.deliveryInfo?.missing.some(item => item.key === "baseAddress" || item.key === "addressDetail");
  return <section aria-label="매장 주문 가능 여부" className={`mt-4 rounded-lg border p-3 text-sm ${status.orderable ? "bg-emerald-50 text-emerald-900" : "bg-amber-50 text-amber-900"}`}>
    <p className="font-semibold" data-testid="order-status-headline">{status.orderable ? "매장 주문: 가능" : `매장 주문 불가 — ${status.headline}`}</p>
    {status.message ? <p className="mt-1">{status.message}</p> : null}
    {status.deliveryInfo?.missing.length ? <p className="mt-1" data-testid="order-status-delivery-info">점주 배송 정보 입력 대기 — 빠진 항목: {status.deliveryInfo.missing.map(item => item.label).join(", ")}</p> : null}
    {addressMissing ? <div className="mt-2" data-testid="order-status-address-guide">
      <p>기본정보의 주소는 지도·표시용입니다. 주문에는 매장에서 확인한 배송 주소와 상세 주소가 모두 필요합니다.</p>
      <p className="mt-1">주소 수정은 연결된 매장의 점주·관리자 로그인이 필요합니다. 고객사 담당자는 매장에 수정을 요청하고, 연결 전이면 새 매장 확인에서 연결을 먼저 완료해 주세요.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {status.deliveryInfo?.addressEditHref
          ? <Link className="inline-flex min-h-11 items-center rounded-md border border-amber-400 bg-white px-3 font-semibold" href={status.deliveryInfo.addressEditHref}>매장 계정으로 배송지 수정</Link>
          : <Link className="inline-flex min-h-11 items-center rounded-md border border-amber-400 bg-white px-3 font-semibold" href="/partners/new-stores">매장 연결 확인</Link>}
      </div>
    </div> : null}
    {status.deliveryInfo?.passwordSet !== null && status.deliveryInfo?.passwordSet !== undefined ? <p className="mt-1" data-testid="order-status-password">출입 비밀번호: {status.deliveryInfo.passwordSet ? "있음" : "없음"}</p> : null}
  </section>;
}
