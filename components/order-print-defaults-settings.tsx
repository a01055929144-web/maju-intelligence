"use client";

import { useEffect, useState } from "react";
import type { OrderPrintOptions } from "@/domains/order/order-print";
import { DEFAULT_ORDER_PRINT_PREFERENCES, readOrderPrintPreferences, saveOrderPrintPreferences } from "@/lib/order-print-preferences";

const FIELDS: ReadonlyArray<[keyof OrderPrintOptions, string]> = [
  ["showDeliveryAddress", "배송지"], ["showLoadingPosition", "적재 위치"], ["showRequestMemo", "요청사항"], ["showOrderedBy", "주문자"], ["showCompanyPhone", "고객사 대표번호"],
];

export function OrderPrintDefaultsSettings({ accountId, companyId }: { accountId: string; companyId: string }) {
  const [preferences, setPreferences] = useState(DEFAULT_ORDER_PRINT_PREFERENCES);
  const [message, setMessage] = useState("");
  useEffect(() => setPreferences(readOrderPrintPreferences(companyId, accountId)), [accountId, companyId]);
  function update(key: keyof OrderPrintOptions, checked: boolean) {
    const next = { ...preferences, [key]: checked };
    setPreferences(next);
    setMessage(saveOrderPrintPreferences(companyId, accountId, next) ? "주문서 인쇄 기본값을 저장했습니다." : "이 브라우저에 인쇄 기본값을 저장하지 못했습니다.");
  }
  return <section className="pricing-no-print maju-section-card space-y-4 p-4" id="order-print-defaults">
    <div><h2 className="font-bold">주문서 인쇄 항목</h2><p className="mt-1 text-sm text-slate-600">이 회사와 내 계정으로 접속한 현재 브라우저의 단건·선택·현재 페이지 주문서에 적용됩니다.</p></div>
    <p className="text-sm text-slate-600">매장명·배송일·품목·수량과 금액 문서의 합계는 항상 포함됩니다. 점주 전화와 주문 번호는 인쇄하지 않습니다.</p>
    <fieldset className="grid gap-2 sm:grid-cols-2"><legend className="sr-only">주문서에 추가할 항목</legend>{FIELDS.map(([key, label]) => <label className="flex min-h-11 items-center gap-3 rounded-lg border border-slate-200 px-3" key={key}><input checked={preferences[key]} onChange={(event) => update(key, event.target.checked)} type="checkbox" />{label}</label>)}</fieldset>
    {message ? <p className="text-sm" role="status">{message}</p> : null}
  </section>;
}
