import { Card } from "@/components/ui/card";
import { formatWon } from "@/domains/shared/money";
import { storeOrderStatusLabel, type StoreOrderStatus } from "@/domains/order/store-order-status";
import type { StorePortalOrder } from "@/lib/store/07-store-portal";
import { StoreOrderReceiptAction } from "../store-order-receipt-action";
import { OrderDeliveryPhotos } from "../order-delivery-photos";
import { StoreOrderPaymentDue } from "../store-order-payment-due";
import { OrderStatusBadge } from "./order-status-badge";

const dateTimeFormat = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "short", timeStyle: "short" });
const steps: StoreOrderStatus[] = ["submitted", "received", "in_delivery", "delivered"];


function StoreStatement({ voucher }: { voucher: NonNullable<StorePortalOrder["document"]> }) {
  return (
    <Card aria-label="거래명세서" role="region" className="min-w-0 p-4">
      <h4 className="text-base font-bold">거래명세서</h4>
      <p className="mt-1 break-all text-sm text-slate-600">전표 {voucher.documentNumber}{voucher.totalAmount === null ? "" : ` · ${formatWon(voucher.totalAmount)}`}</p>
      <ul aria-label="전표 품목" className="mt-3 divide-y border-y border-slate-200">
        {voucher.lines.map(line => (
          <li key={line.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-3">
            <div className="min-w-0 break-words">
              <p className="font-semibold">{line.name}</p>
              <p className="text-sm text-slate-600">{line.specification ? `${line.specification} · ` : ""}{line.quantity} {line.unit}</p>
            </div>
            {voucher.totalAmount !== null && line.lineAmount !== null && (
              <span className="font-semibold tabular-nums">{formatWon(line.lineAmount)}</span>
            )}
          </li>
        ))}
      </ul>
      {voucher.totalAmount !== null && (
        <p className="mt-3 flex flex-wrap items-baseline justify-between gap-2 font-semibold">
          전표 합계 <strong className="text-lg tabular-nums text-slate-900">{formatWon(voucher.totalAmount)}</strong>
        </p>
      )}
    </Card>
  );
}

export function StoreOrderDetail({ order, companyId, storeAccountId, deliveryPhotosEnabled }: { order: StorePortalOrder; companyId: string; storeAccountId: string; deliveryPhotosEnabled: boolean }) {
  const current = steps.findIndex(step => step === order.status);
  const lines = order.lines ?? [];
  return (<div className="space-y-3 rounded-lg border bg-slate-50 p-3">
  {order.changeNotice?.type === "item_added" ? <section aria-label="품목 추가 안내" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
    <p className="font-semibold">유통사가 주문에 품목을 추가했습니다.</p>
    <p><time dateTime={order.changeNotice.occurredAt}>{dateTimeFormat.format(new Date(order.changeNotice.occurredAt))}</time> · 아래 품목과 수량을 확인해 주세요.</p>
  </section> : null}
  {current >= 0 && (
    <section aria-label="배송 현황" className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-medium">배송 현황</h3>
        <OrderStatusBadge status={order.status} />
      </div>
      <ol aria-label="배송 단계" className="flex items-start">
        {steps.map((step, index) => (
          <li key={step} aria-current={index === current ? "step" : undefined}
            className={`relative flex-1 border-t-4 pt-2 text-center text-xs ${index <= current ? "border-teal-600 text-teal-800" : "border-slate-300 text-slate-500"} ${index === current ? "font-semibold" : ""}`}>
            {storeOrderStatusLabel(step)}{index === current ? <span className="sr-only"> (현재)</span> : null}
          </li>
        ))}
      </ol>
      {order.status === "delivered" && order.deliveryStatus ? <dl className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <div><dt className="font-medium">배송 완료 시각</dt><dd>{dateTimeFormat.format(new Date(order.deliveryStatus.completedAt))}</dd></div>
        {order.deliveryStatus.confirmedVehicle ? <div><dt className="font-medium">확정 호차</dt><dd>{order.deliveryStatus.confirmedVehicle}</dd></div> : null}
      </dl> : null}
    </section>
  )}
  {order.known_total !== null ? <p className="flex items-end justify-between gap-3 border-y py-3">
    <span className="text-slate-600">주문 합계</span>
    <strong className="text-xl tabular-nums">{formatWon(order.known_total)}{order.has_market_price ? " + 시가" : ""}</strong>
  </p> : null}
  {order.document ? <StoreOrderPaymentDue companyId={companyId} key={`${companyId}:${storeAccountId}:${order.id}`} storeAccountId={storeAccountId} orderId={order.id} /> : null}
  {order.request_memo?.trim() ? <section aria-label="요청 사항" className="rounded-lg border border-slate-200 bg-white p-3">
    <h3 className="text-sm font-semibold text-slate-700">요청 사항</h3>
    <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-900">{order.request_memo}</p>
  </section> : null}
  {lines.length ? (
    <section aria-label={`주문 품목 ${lines.length}개`}>
      <h3 className="py-2 font-semibold text-slate-800">주문 품목 <span className="tabular-nums">{lines.length}개</span></h3>
      <ul className="divide-y border-y border-slate-200">
        {lines.map(line => (
          <li key={line.id} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 py-3">
            <span className="min-w-0 break-words font-medium text-slate-900">{line.product_name}</span>
            <span className="row-span-2 shrink-0 self-center whitespace-nowrap font-semibold tabular-nums">{line.quantity} {line.sales_unit}</span>
            <span className="min-w-0 break-words text-sm text-slate-600">{line.specification || "규격 미등록"}{line.total_amount === null ? "" : ` · ${formatWon(line.total_amount)}`}</span>
          </li>
        ))}
      </ul>
    </section>
  ) : <p className="text-slate-600">표시할 품목이 없습니다.</p>}
  {deliveryPhotosEnabled ? <OrderDeliveryPhotos audience="store" companyId={companyId} orderId={order.id} storeAccountId={storeAccountId} /> : null}
  {order.status === "delivered" && (
    <section aria-label="수령 확인" id={`receipt-${order.id}`} className="space-y-1 border-t pt-3 max-sm:[&_button]:scroll-mb-[calc(5rem+env(safe-area-inset-bottom))]">
      <p className="rounded-lg bg-emerald-50 px-3 py-2 font-semibold text-emerald-900">배송이 완료되었습니다. 사진과 받은 수량을 확인해 주세요.</p>
      <h3 className="pt-2 font-medium">받은 수량 확인</h3>
      {order.document ? <>
        <StoreStatement voucher={order.document} />
        {order.document.receipt?.revision === order.document.revision ? <p className={`rounded-lg px-3 py-2 font-semibold ${order.document.receipt.status === "confirmed" ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800"}`}>{order.document.receipt.status === "confirmed" ? "수량 맞음 확인됨" : "수량 다름 신고됨"} · {order.document.receipt.memberName} · {dateTimeFormat.format(new Date(order.document.receipt.confirmedAt))}{order.document.receipt.memo ? ` · ${order.document.receipt.memo}` : ""}</p> : <>
          {order.document.receipt ? <p className="rounded-lg bg-amber-50 px-3 py-2 font-semibold text-amber-900">전표가 수정되어 다시 확인이 필요합니다.</p> : null}
          <StoreOrderReceiptAction companyId={companyId} documentId={order.document.id} orderId={order.id} revision={order.document.revision} storeAccountId={storeAccountId} />
        </>}
      </> : <p className="text-slate-600">빠진 품목이 있으면 유통사에 문의해 주세요.</p>}
    </section>
  )}
                    </div>);
}
