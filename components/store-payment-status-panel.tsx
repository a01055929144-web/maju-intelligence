import { formatWon } from "@/domains/shared/money";
import type { StorePortalOrder } from "@/lib/store/07-store-portal";
import type { readStorePaymentStatus } from "@/lib/store/07-store-payment-status";

type Summary = NonNullable<Awaited<ReturnType<typeof readStorePaymentStatus>>>;

export function StorePaymentStatusPanel({ orders, summary }: { orders: StorePortalOrder[]; summary: Summary }) {
  const byId = new Map(orders.map(order => [order.id, order]));
  return <section aria-label="후결제 현황" className="space-y-3 rounded-lg border bg-white p-4">
    <h3 className="font-semibold">후결제 현황</h3>
    <p className="text-xs text-slate-600">전표에 연결된 입금 기록 기준입니다. 입금 직후 반영이 늦거나 전표에 연결되지 않은 입금은 유통사에 확인해 주세요.</p>
    <dl className="grid grid-cols-2 gap-3 text-sm">
      <div><dt className="text-slate-600">이번 달 주문 합계</dt><dd className="font-semibold tabular-nums">{formatWon(summary.orderTotal)}{summary.amountIncomplete ? " + 시가" : ""}</dd></div>
      <div><dt className="text-slate-600">이번 달 미결제 합계</dt><dd className="font-semibold tabular-nums">{formatWon(summary.unpaidTotal)}{summary.amountIncomplete ? " + 시가" : ""}</dd></div>
    </dl>
    {summary.orders.length ? <ul className="divide-y text-sm" aria-label="주문별 결제 상태">
      {summary.orders.map(payment => {
        const order = byId.get(payment.orderId);
        return <li className="space-y-1 py-3" key={payment.orderId}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>주문 {order?.delivery_date ?? payment.orderId.slice(0, 8)} · {formatWon(payment.amount)}{payment.amountIncomplete ? " + 시가" : ""}</span>
            <strong className={payment.status === "confirmed" ? "text-emerald-800" : "text-amber-800"}>{payment.status === "confirmed" ? "입금 확인" : "결제 대기"}</strong>
          </div>
          {payment.status === "pending" ? <p className="text-slate-600">남은 금액 {formatWon(payment.unpaid)}{payment.amountIncomplete ? " + 시가 확정 전" : ""}</p> : null}
          {order?.document ? <details><summary className="min-h-11 cursor-pointer py-2 font-medium text-teal-800">전표 보기 · {order.document.documentNumber}</summary>
            <div className="rounded-lg bg-slate-50 p-3"><p className="font-semibold">전표{order.document.totalAmount === null ? "" : ` 합계 ${formatWon(order.document.totalAmount)}`}</p>
              <ul className="divide-y">{order.document.lines.map(line => <li className="flex justify-between gap-2 py-2" key={line.id}><span>{line.name} · {line.quantity}{line.unit}</span>{line.lineAmount === null ? null : <span>{formatWon(line.lineAmount)}</span>}</li>)}</ul>
            </div>
          </details> : <p className="text-slate-600">전표가 확정되면 여기에서 볼 수 있습니다.</p>}
        </li>;
      })}
    </ul> : <p className="text-sm text-slate-600">표시할 주문이 없습니다.</p>}
  </section>;
}
