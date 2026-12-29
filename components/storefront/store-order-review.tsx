import { CheckCircle2 } from "lucide-react";
import { storeCardClass } from "@/components/ui/store/store-button";

export function StoreOrderSteps({ complete = false }: { complete?: boolean }) {
  return <ol aria-label="주문 단계" className="grid grid-cols-3 gap-2 text-center text-[13px] font-semibold">
    {["품목 고르기", "담은 것 확인", "주문 접수"].map((label, index) => {
      const current = index === (complete ? 2 : 1);
      return <li key={label} aria-current={current ? "step" : undefined}
        className={`flex min-h-9 items-center justify-center gap-1 rounded-md border ${current ? "border-teal-700 bg-teal-50 text-teal-800" : "border-slate-200 bg-white text-slate-600"}`}>
        {index === 0 || (index === 1 && complete) ? <CheckCircle2 aria-label="완료" className="h-4 w-4 shrink-0 text-teal-700" /> : index + 1} {label}
      </li>;
    })}
  </ol>;
}

type ReviewLine = { key: string; name: string; quantity: number; unit: string; amount: string };

export function StoreOrderReview({ lines, pricesVisible }: { lines: ReviewLine[]; pricesVisible: boolean }) {
  return <section aria-label="주문 품목 확인" className="min-w-0">
    <div className="mb-2 flex items-center justify-between gap-2">
      <h3 className="text-base font-semibold">담은 품목 {lines.length}건</h3>
      {pricesVisible && <span className="text-[13px] text-slate-600">부가세 포함</span>}
    </div>
    <ul className={`${storeCardClass} divide-y divide-slate-200 py-0`}>
      {lines.map(line => <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-4" key={line.key}>
        <span className="min-w-0 flex-auto basis-36 break-words text-[15px] font-semibold">
          {line.name} · <span className="whitespace-nowrap tabular-nums text-teal-700">{line.quantity}{line.unit}</span>
        </span>
        <strong className="ml-auto max-w-full break-words text-right text-[15px] tabular-nums">
          {pricesVisible ? line.amount : "가격 확인 필요"}
        </strong>
      </li>)}
    </ul>
  </section>;
}
