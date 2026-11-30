import Link from "next/link";
import { formatWon } from "@/domains/shared/money";
import { storeOrderStatusLabel, type StoreOrderStatus } from "@/domains/order/store-order-status";
import type { StorePortalOrder } from "@/lib/store/07-store-portal";
import { StoreOrderReceiptAction } from "./store-order-receipt-action";
import { OrderDeliveryPhotos } from "./order-delivery-photos";
import type { StoreSettlementAccount } from "@/lib/store/07-store-settlement-account";
import { StoreSettlementAccountCard } from "./store-settlement-account-card";

const dateFormat = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium" });
const dateTimeFormat = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "short", timeStyle: "short" });
const steps: StoreOrderStatus[] = ["submitted", "received", "in_delivery", "delivered"];

export function StoreOrderHistory({ companyId, deliveryPhotosEnabled = false, orders, reorderHref, settlementAccount, storeAccountId }: { companyId: string; deliveryPhotosEnabled?: boolean; orders: StorePortalOrder[]; reorderHref?: string; settlementAccount?: StoreSettlementAccount; storeAccountId: string }) {
  return (
    <div className="space-y-3">
      <StoreSettlementAccountCard account={settlementAccount} compact />
      {reorderHref && (
        <Link href={reorderHref} className="inline-flex min-h-11 items-center rounded-lg border px-3 text-sm font-medium">
          주문 링크에서 다시 담기
        </Link>
      )}
      <table className="block w-full text-sm md:table">
        <thead className="sr-only md:not-sr-only">
          <tr className="border-b text-left text-slate-600">
            <th scope="col" className="py-2 pr-3">주문일</th>
            <th scope="col" className="py-2 pr-3">배송일</th>
            <th scope="col" className="py-2 pr-3">품목 수</th>
            <th scope="col" className="py-2 pr-3">금액</th>
            <th scope="col" className="py-2">상태</th>
          </tr>
        </thead>
        {orders.map(order => {
          const current = steps.findIndex(step => step === order.status);
          const lines = order.lines ?? [];
          return (
            <tbody className="block border-b last:border-b-0 md:table-row-group" key={order.id}>
              <tr className="grid grid-cols-2 gap-x-3 gap-y-2 pt-3 md:table-row">
                <td className="md:py-2 md:pr-3"><span className="block text-slate-600 md:hidden">주문일</span>
                  {dateFormat.format(new Date(order.submitted_at))}</td>
                <td className="md:py-2 md:pr-3"><span className="block text-slate-600 md:hidden">배송일</span>
                  {order.delivery_date ? dateFormat.format(new Date(order.delivery_date)) : "미정"}</td>
                <td className="tabular-nums md:py-2 md:pr-3"><span className="block text-slate-600 md:hidden">품목 수</span><span>{lines.length}개</span></td>
                <td className="tabular-nums md:py-2 md:pr-3"><span className="block text-slate-600 md:hidden">금액</span>
                  {formatWon(order.known_total)}{order.has_market_price ? " + 시가" : ""}</td>
                <td className="font-medium md:py-2"><span className="block font-normal text-slate-600 md:hidden">상태</span>
                  {storeOrderStatusLabel(order.status)}{order.updated_at ? ` · ${dateTimeFormat.format(new Date(order.updated_at))}` : ""}</td>
              </tr>
              <tr className="block md:table-row">
                <td colSpan={5} className="block pb-2 md:table-cell">
                  <details>
                    <summary className="min-h-11 cursor-pointer py-3 font-medium text-teal-800">주문 상세</summary>
                    <div className="space-y-3 rounded-lg border bg-slate-50 p-3">
                      {current >= 0 && (
                        <section aria-label="배송 현황" className="space-y-2">
                          <div className="flex items-center justify-between gap-3">
                            <h3 className="font-medium">배송 현황</h3>
                            <span className="font-semibold text-teal-800">{storeOrderStatusLabel(order.status)}</span>
                          </div>
                          <ol aria-label="배송 단계" className="flex items-start">
                            {steps.map((step, index) => (
                              <li key={step} aria-current={index === current ? "step" : undefined}
                                className={`relative flex-1 border-t-4 pt-2 text-center text-xs ${index <= current ? "border-teal-600 text-teal-800" : "border-slate-300 text-slate-500"} ${index === current ? "font-semibold" : ""}`}>
                                {storeOrderStatusLabel(step)}{index === current ? <span className="sr-only"> (현재)</span> : null}
                              </li>
                            ))}
                          </ol>
                        </section>
                      )}
                      <p className="flex items-end justify-between gap-3 border-y py-3">
                        <span className="text-slate-600">주문 합계</span>
                        <strong className="text-xl tabular-nums">{formatWon(order.known_total)}{order.has_market_price ? " + 시가" : ""}</strong>
                      </p>
                      {lines.length ? (
                        <details>
                          <summary className="min-h-11 cursor-pointer py-3 font-medium text-teal-800">품목 {lines.length}개 보기</summary>
                          <ul className="divide-y border-t">
                            {lines.map(line => (
                              <li key={line.id} className="flex flex-wrap justify-between gap-x-2 gap-y-1 py-2">
                                <span><span className="font-medium">{line.product_name}</span>
                                  {line.specification ? <span className="ml-2 text-slate-600">{line.specification}</span> : null}
                                </span>
                                <span className="tabular-nums">{line.quantity} {line.sales_unit} · {line.total_amount === null ? "시가" : formatWon(line.total_amount)}</span>
                              </li>
                            ))}
                          </ul>
                        </details>
                      ) : <p className="text-slate-600">표시할 품목이 없습니다.</p>}
                      {deliveryPhotosEnabled ? <OrderDeliveryPhotos audience="store" companyId={companyId} orderId={order.id} storeAccountId={storeAccountId} /> : null}
                      {order.status === "delivered" && (
                        <section aria-label="수령 확인" id={`receipt-${order.id}`} className="space-y-1 border-t pt-3">
                          <p className="rounded-lg bg-emerald-50 px-3 py-2 font-semibold text-emerald-900">배송이 완료되었습니다. 사진과 받은 수량을 확인해 주세요.</p>
                          <h3 className="pt-2 font-medium">받은 수량 확인</h3>
                          {order.document ? <>
                            <p className="font-medium">전표 {order.document.documentNumber} · {formatWon(order.document.totalAmount)}</p>
                            <ul className="divide-y">{order.document.lines.map(line => <li className="flex flex-wrap justify-between gap-2 py-2" key={line.id}><span>{line.name}{line.specification ? ` · ${line.specification}` : ""} · {line.quantity}{line.unit}</span><span>{formatWon(line.lineAmount)}</span></li>)}</ul>
                            {order.document.receipt?.revision === order.document.revision ? <p className={`rounded-lg px-3 py-2 font-semibold ${order.document.receipt.status === "confirmed" ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800"}`}>{order.document.receipt.status === "confirmed" ? "수량 맞음 확인됨" : "수량 다름 신고됨"} · {order.document.receipt.memberName} · {dateTimeFormat.format(new Date(order.document.receipt.confirmedAt))}{order.document.receipt.memo ? ` · ${order.document.receipt.memo}` : ""}</p> : <>
                              {order.document.receipt ? <p className="rounded-lg bg-amber-50 px-3 py-2 font-semibold text-amber-900">전표가 수정되어 다시 확인이 필요합니다.</p> : null}
                              <StoreOrderReceiptAction companyId={companyId} documentId={order.document.id} orderId={order.id} revision={order.document.revision} storeAccountId={storeAccountId} />
                            </>}
                          </> : <p className="text-slate-600">빠진 품목이 있으면 유통사에 문의해 주세요.</p>}
                        </section>
                      )}
                    </div>
                  </details>
                </td>
              </tr>
            </tbody>
          );
        })}
      </table>
    </div>
  );
}
