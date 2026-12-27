"use client";

import { Fragment, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatWon } from "@/domains/shared/money";
import { storeOrderStatusBadgeTone, storeOrderStatusLabel } from "@/domains/order/store-order-status";
import { Button } from "../ui/button";
import { EmptyState } from "../ui/state";
import { StoreChip } from "../ui/store/store-button";

// 12/21 스티치 store-history-v2(운영 화면 캡처 기준): 첫 품목 + "외 n개"(누르면 펼침), 상태 칩, 행마다 주 버튼 1개만 청록
// (진행 중 = [마감 전 수정], 그 밖 = [다시 담기]), 전체·진행 중·배송 완료 필터. 동작(배송 현황·다시 담기·수정)은 매장 화면 것을 그대로 부른다.

type HistoryLine = { product_name: string; quantity: number; sales_unit?: string | null; specification?: string | null };
export type StoreHistoryOrder = { id: string; status: string; deliveryDate: string | null; submittedAt: string; knownTotal: number | null;
  marketPricePending: boolean; authorLabel?: string; needsReconfirm?: boolean; overduePayment?: boolean; lines: HistoryLine[] };

const OPEN = new Set(["submitted", "received", "in_delivery"]);
const monthDay = (value: string) => { const [, m, d] = value.slice(0, 10).split("-"); return `${Number(m)}.${Number(d)}`; };
const kstDate = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" });
const lineText = (line: HistoryLine) => `${line.product_name} ${line.quantity}${line.sales_unit || "개"}`;

export function StoreHistoryV2<T extends StoreHistoryOrder>({ orders, pricesVisible, busy, canOrder, canEdit, onDelivery, onReorder, onEdit, renderDetail }: {
  orders: T[]; pricesVisible: boolean; busy: boolean; canOrder: boolean; canEdit?: (order: T) => boolean;
  onDelivery?: (order: T) => void; onReorder?: (order: T) => void; onEdit?: (order: T) => void; renderDetail: (order: T) => ReactNode;
}) {
  const [filter, setFilter] = useState<"all" | "open" | "done">("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const openCount = orders.filter(order => OPEN.has(order.status)).length;
  const shown = orders.filter(order => filter === "all" || (filter === "open" ? OPEN.has(order.status) : order.status === "delivered"));
  const statusText = (order: T) => order.deliveryDate === null ? order.status === "cancelled" ? "취소됨" : "배송일 확인 대기" : storeOrderStatusLabel(order.status);
  const total = (order: T) => !pricesVisible || order.knownTotal === null ? "가격 비공개" : `${formatWon(order.knownTotal)}${order.marketPricePending ? " + 시세" : ""}`;
  return <section aria-label="주문 내역 목록" className="rounded-lg border bg-white">
    <div className="flex flex-wrap items-center gap-2 border-b p-3">
      <StoreChip selected={filter === "all"} onClick={() => setFilter("all")}>전체</StoreChip>
      <StoreChip selected={filter === "open"} onClick={() => setFilter("open")}>진행 중 {openCount}</StoreChip>
      <StoreChip selected={filter === "done"} onClick={() => setFilter("done")}>배송 완료</StoreChip>
      <span className="ml-auto text-xs text-slate-500">최근 순 · {orders.length}건</span>
    </div>
    {shown.length === 0 ? <EmptyState bare message={filter === "open" ? "진행 중인 주문이 없습니다." : "배송 완료된 주문이 없습니다."} /> :
    <ul className="divide-y">{shown.map(order => {
      const expanded = openId === order.id;
      const editable = canEdit?.(order) === true;
      const first = order.lines[0];
      const rest = order.lines.length - 1;
      return <Fragment key={order.id}><li className="grid gap-2 p-3 md:grid-cols-[9rem_7rem_minmax(0,1fr)_8rem_auto] md:items-center" data-store-order-id={order.id} data-testid="store-history-v2-row">
        <div className="flex items-start justify-between gap-2 md:block">
          <div><p className="font-semibold">{order.deliveryDate ? `${monthDay(order.deliveryDate)} 배송` : "배송일 확인 대기"}</p>
            <p className="text-xs text-slate-500">주문 {monthDay(kstDate(order.submittedAt))}{order.authorLabel ? ` · ${order.authorLabel}` : ""}</p></div>
          <span className="md:hidden"><StatusBadge tone={order.status === "cancelled" ? "danger" : storeOrderStatusBadgeTone(order.status)}>{statusText(order)}</StatusBadge></span>
        </div>
        <div className="hidden md:block"><StatusBadge tone={order.status === "cancelled" ? "danger" : storeOrderStatusBadgeTone(order.status)}>{statusText(order)}</StatusBadge>
          {order.needsReconfirm && <span className="mt-1 block text-xs text-amber-800" data-testid="reconfirm-badge">추가됨 · 재확인 대기</span>}</div>
        <Button aria-expanded={expanded} className="h-auto min-h-11 justify-start px-0 text-left font-normal" onClick={() => setOpenId(expanded ? null : order.id)} size="inline" type="button" variant="ghost">
          <span className="min-w-0 truncate">{first ? lineText(first) : "품목 없음"}{rest > 0 && <span className="text-slate-500"> 외 {rest}개</span>}</span>
          {expanded ? <ChevronUp aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-500" /> : <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-500" />}</Button>
        <p className="flex flex-wrap justify-between gap-1 font-semibold tabular-nums md:block md:text-right"><span className="text-sm font-normal text-slate-500 md:hidden">합계</span>{total(order)}
          {order.overduePayment ? <span className="block text-xs font-semibold text-rose-700">미결제</span> : null}</p>
        {onDelivery || onReorder || (editable && onEdit) ? <div className="grid grid-cols-3 gap-2 md:flex md:justify-end">
          {onDelivery ? <Button onClick={() => onDelivery(order)} size="touch" type="button" variant="outline">배송 현황</Button> : null}
          {onReorder ? <Button disabled={busy || !canOrder} onClick={() => onReorder(order)} size="touch" type="button" variant={editable ? "outline" : "default"}>주문 링크에서 다시 담기</Button> : null}
          {editable && onEdit ? <Button disabled={busy || !canOrder} onClick={() => onEdit(order)} size="touch" type="button">마감 전 수정</Button> : null}
        </div> : null}
      </li>
      {expanded && <li className="bg-slate-50 px-3 pb-3 pt-2">
        <ul aria-label="주문 품목 전체" className="space-y-1 text-sm">{order.lines.map((line, index) => <li key={index}>{lineText(line)}{line.specification ? <span className="text-slate-500"> · {line.specification}</span> : null}</li>)}</ul>
        <div className="mt-2">{renderDetail(order)}</div>
      </li>}</Fragment>;
    })}</ul>}
    <p className="border-t p-3 text-xs text-slate-500">품목이 많으면 첫 품목과 &lsquo;외 n개&rsquo;로 줄였습니다. 줄을 누르면 전체 품목을 봅니다. 기존 주문 링크가 있으면 그 링크에서 다시 담을 수 있습니다.</p>
  </section>;
}
