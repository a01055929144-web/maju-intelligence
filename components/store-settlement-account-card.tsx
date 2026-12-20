"use client";

import { useState } from "react";
import type { StoreSettlementAccount } from "@/lib/store/07-store-settlement-account";
import { copyText } from "@/lib/copy-text";
import { Button } from "./ui/button";

export function StoreSettlementAccountCard({ account, compact = false }: { account?: StoreSettlementAccount; compact?: boolean }) {
  const [copyStatus, setCopyStatus] = useState<"" | "copied" | "failed">("");
  if (!account) return null;
  const copy = async () => {
    if (await copyText(account.number)) {
      setCopyStatus("copied");
      return;
    }
    setCopyStatus("failed");
  };
  return <section aria-label="입금 계좌" className={`rounded-lg border bg-white ${compact ? "p-3" : "p-4"}`}>
    <h3 className="font-semibold">입금 계좌</h3>
    <p className="mt-1 break-all text-sm">{[account.bank, account.number, account.holder].filter(Boolean).join(" · ")}</p>
    <p className="mt-1 text-xs text-slate-600">후불 주문입니다. 당일 또는 미리 입금해도 됩니다.</p>
    <Button className="mt-3 min-h-11" onClick={() => void copy()} type="button" variant="outline">계좌번호 복사</Button>
    <p aria-live="polite" className={`mt-2 min-h-4 text-xs ${copyStatus === "failed" ? "text-rose-700" : "text-emerald-700"}`} role="status">
      {copyStatus === "copied" ? "계좌번호를 복사했습니다." : copyStatus === "failed" ? "복사하지 못했습니다. 계좌번호를 직접 선택해 복사해 주세요." : ""}
    </p>
  </section>;
}
