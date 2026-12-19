import { storeOrderHistoryV2Enabled } from "@/lib/order-notification-count";
import { StoreHistoryCards } from "./orders/order-list-detail";
import { StoreOrderDetail } from "./orders/store-order-detail";
import Link from "next/link";
import { formatWon } from "@/domains/shared/money";
import { storeOrderStatusLabel } from "@/domains/order/store-order-status";
import type { StorePortalOrder } from "@/lib/store/07-store-portal";
import type { StoreSettlementAccount } from "@/lib/store/07-store-settlement-account";
import { StoreSettlementAccountCard } from "./store-settlement-account-card";
import { Badge } from "./ui/badge";

const dateFormat = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium" });
const dateTimeFormat = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "short", timeStyle: "short" });


export function StoreOrderHistory({ companyId, deliveryPhotosEnabled = false, orders, reorderHref, settlementAccount, storeAccountId }: { companyId: string; deliveryPhotosEnabled?: boolean; orders: StorePortalOrder[]; reorderHref?: string; settlementAccount?: StoreSettlementAccount; storeAccountId: string }) {
  const historyV2 = storeOrderHistoryV2Enabled(companyId);
  return (
    <div className="space-y-3">
      <StoreSettlementAccountCard account={settlementAccount} compact />
      {reorderHref && (
        <Link href={reorderHref} className="inline-flex min-h-11 items-center rounded-lg border px-3 text-sm font-medium">
          주문 링크에서 다시 담기
        </Link>
      )}
      {historyV2 ? <StoreHistoryCards items={orders.map(order => ({
        id: order.id,
        summary: <dl className="grid min-w-0 grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <div className="col-span-2 flex min-w-0 items-center justify-between gap-3">
            <div className="min-w-0"><dt className="text-xs font-medium text-slate-500">배송일</dt><dd className="mt-0.5 truncate font-bold text-slate-900">{order.delivery_date ? dateFormat.format(new Date(order.delivery_date)) : "배송일 미정"}</dd></div>
            <Badge className="shrink-0 border-teal-200 bg-teal-50 text-teal-800">{storeOrderStatusLabel(order.status)}{order.document?.receipt && order.document.receipt.revision !== order.document.revision ? " · 변경됨" : ""}</Badge>
          </div>
          <div><dt className="text-xs font-medium text-slate-500">품목</dt><dd className="mt-0.5 font-semibold tabular-nums">{order.lines?.length ?? 0}개</dd></div>
          {order.known_total !== null ? <div><dt className="text-xs font-medium text-slate-500">주문 금액</dt><dd className="mt-0.5 font-semibold tabular-nums">{formatWon(order.known_total)}{order.has_market_price ? " + 시가" : ""}</dd></div> : null}
          <div className={order.known_total === null ? "" : "col-span-2"}><dt className="text-xs font-medium text-slate-500">주문일</dt><dd className="mt-0.5 text-slate-700">{dateFormat.format(new Date(order.submitted_at))}</dd></div>
        </dl>,
        detail: <StoreOrderDetail companyId={companyId} deliveryPhotosEnabled={deliveryPhotosEnabled} order={order} storeAccountId={storeAccountId} />,
      }))} /> : <table className="block w-full text-sm md:table">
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
                  {order.known_total === null ? "비공개" : <>{formatWon(order.known_total)}{order.has_market_price ? " + 시가" : ""}</>}</td>
                <td className="font-medium md:py-2"><span className="mb-1 block font-normal text-slate-600 md:hidden">상태</span>
                  <Badge className="border-teal-200 bg-teal-50 text-teal-800">{storeOrderStatusLabel(order.status)}</Badge>
                  {order.updated_at ? <span className="mt-1 block text-xs font-normal text-slate-500">{dateTimeFormat.format(new Date(order.updated_at))}</span> : null}</td>
              </tr>
              <tr className="block md:table-row">
                <td colSpan={5} className="block pb-2 md:table-cell">
                  <details>
                    <summary className="min-h-11 cursor-pointer py-3 font-medium text-teal-800">주문 상세</summary>
                    <StoreOrderDetail companyId={companyId} deliveryPhotosEnabled={deliveryPhotosEnabled} order={order} storeAccountId={storeAccountId} />
                  </details>
                </td>
              </tr>
            </tbody>
          );
        })}
      </table>}
    </div>
  );
}
