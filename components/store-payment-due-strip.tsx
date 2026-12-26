"use client";

import { useState } from "react";
import { formatWon } from "@/domains/shared/money";
import type { StorePaymentDueBanner } from "@/domains/order/store-payment-due-banner";
import type { StoreSettlementAccount } from "@/lib/store/07-store-settlement-account";
import { copyText } from "@/lib/copy-text";
import { Button } from "./ui/button";

const dateLabel = (value: string) => {
  const date = new Date(`${value}T00:00:00+09:00`);
  return new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", weekday: "short" }).format(date);
};

export function StorePaymentDueStrip({ banner, account }: { banner: StorePaymentDueBanner; account?: StoreSettlementAccount }) {
  const [copyStatus, setCopyStatus] = useState<"" | "copied" | "failed">("");
  const tone = banner.tone === "overdue" ? "border-rose-300 bg-rose-50 text-rose-900"
    : banner.tone === "warning" ? "border-amber-300 bg-amber-50 text-amber-950" : "border-slate-300 bg-slate-50 text-slate-900";
  const copy = async () => setCopyStatus(await copyText(account!.number) ? "copied" : "failed");
  return <section aria-label="결제일 안내" className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border px-4 py-3 text-sm ${tone}`} role="status">
    <strong>결제일 {dateLabel(banner.date)}</strong><span>{banner.label}</span>
    <span>미결제 <b className="tabular-nums">{formatWon(banner.unpaidTotal)}</b>{banner.amountIncomplete ? " + 시가 확정 전" : ""}</span>
    {account ? <><span className="break-all text-base font-bold">{account.bank} {account.number}</span>
      <Button className="min-h-11" onClick={() => void copy()} type="button" variant="outline">계좌 복사</Button></> : null}
    <span aria-live="polite" className={copyStatus === "failed" ? "text-rose-700" : "text-emerald-700"}>
      {copyStatus === "copied" ? "계좌번호를 복사했습니다." : copyStatus === "failed" ? "복사하지 못했습니다. 계좌번호를 직접 선택해 주세요." : ""}
    </span>
  </section>;
}
