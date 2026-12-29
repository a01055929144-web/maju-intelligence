import { CircleCheck } from "lucide-react";
import type { StoreSettlementAccount } from "@/lib/store/07-store-settlement-account";
import { StoreSettlementAccountCard } from "@/components/store-settlement-account-card";
import { StoreOrderSteps } from "./store-order-review";
import type { ReactNode } from "react";
import { StoreButton, storeCardClass } from "@/components/ui/store/store-button";

export function StoreOrderReceipt({ title, deliveryDate, total, children, onHistory, onContinue, onHome, account }: {
  title: string;
  deliveryDate: string;
  total: string;
  children: ReactNode;
  onHistory: () => void;
  onContinue: () => void;
  onHome?: () => void;
  account?: StoreSettlementAccount;
}) {
  return <section aria-label="접수 완료" className="mx-auto max-w-xl space-y-5 bg-slate-50 p-4 text-[15px] [&_button]:min-h-[44px]">
    <StoreOrderSteps complete />
    <div className={`${storeCardClass} space-y-2 py-5 text-center`} role="status">
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-teal-50 text-teal-700">
        <CircleCheck aria-hidden="true" className="h-7 w-7" />
      </span>
      <h2 className="text-xl font-bold">{title}</h2>
      {children}
    </div>
    <dl className={`${storeCardClass} space-y-3`}>
      <div className="flex flex-wrap justify-between gap-2">
        <dt className="text-slate-600">배송일</dt>
        <dd className="font-semibold">{deliveryDate}</dd>
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-t border-slate-200 pt-3">
        <dt className="text-slate-600">주문 합계</dt>
        <dd className="text-lg font-bold tabular-nums text-teal-700">{total}</dd>
      </div>
    </dl>
    {account && <StoreSettlementAccountCard account={account} compact />}
    <div className="grid grid-cols-2 gap-2">
      <StoreButton className="px-2" variant="outline" onClick={onContinue}>계속 주문</StoreButton>
      <StoreButton className="px-2" onClick={onHistory}>배송 현황 보기</StoreButton>
    </div>
    {onHome && <StoreButton variant="soft" className="w-full" onClick={onHome}>매장 홈으로</StoreButton>}
  </section>;
}
