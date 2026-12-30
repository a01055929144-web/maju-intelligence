"use client";

import { Fragment, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp, ShoppingBag, Truck } from "lucide-react";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatWon } from "@/domains/shared/money";
import { storeOrderStatusBadgeTone, storeOrderStatusLabel } from "@/domains/order/store-order-status";
import { EmptyState } from "../ui/state";
import { StoreButton, StoreChip, storeCardClass } from "../ui/store/store-button";

type HistoryLine = { product_name: string; quantity: number; sales_unit?: string | null; specification?: string | null };
export type StoreHistoryOrder = { id: string; status: string; deliveryDate: string | null; submittedAt: string; knownTotal: number | null;
  hasStatement?: boolean; marketPricePending: boolean; authorLabel?: string; needsReconfirm?: boolean; overduePayment?: boolean; lines: HistoryLine[] };

const OPEN = new Set(["submitted", "received", "in_delivery"]);
const monthDay = (value: string) => { const [, m, d] = value.slice(0, 10).split("-"); return `${Number(m)}.${Number(d)}`; };
const kstDate = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" });
const lineText = (line: HistoryLine) => `${line.product_name} ${line.quantity}${line.sales_unit || "개"}`;

export function StoreHistoryV2<T extends StoreHistoryOrder>({ orders, pricesVisible, busy, canOrder, canEdit, onDelivery, onReorder, onEdit, detailIncludesLines = false, renderDetail }: {
  detailIncludesLines?: boolean;
  orders: T[]; pricesVisible: boolean; busy: boolean; canOrder: boolean; canEdit?: (order: T) => boolean;
  onDelivery?: (order: T) => void; onReorder?: (order: T) => void; onEdit?: (order: T) => void; renderDetail: (order: T) => ReactNode;
}) {
  const [filter, setFilter] = useState<"all" | "open" | "done">("all");
  const statementTarget = useRef<HTMLDivElement>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const openCount = orders.filter(order => OPEN.has(order.status)).length;
  const shown = orders.filter(order => filter === "all" || (filter === "open" ? OPEN.has(order.status) : order.status === "delivered"));
  const statusText = (order: T) => order.deliveryDate === null ? order.status === "cancelled" ? "취소됨" : "배송일 확인 대기" : storeOrderStatusLabel(order.status);
  const total = (order: T) => !pricesVisible || order.knownTotal === null ? "가격 비공개" : `${formatWon(order.knownTotal)}${order.marketPricePending ? " + 시세" : ""}`;
  return <section aria-label="주문 내역 목록" className="min-w-0 space-y-3 text-[15px]">
    <div aria-label="주문 상태" className="flex flex-wrap items-center gap-2" role="group">
      <StoreChip selected={filter === "all"} onClick={() => setFilter("all")}>전체</StoreChip>
      <StoreChip selected={filter === "open"} onClick={() => setFilter("open")}>진행 중 {openCount}</StoreChip>
      <StoreChip selected={filter === "done"} onClick={() => setFilter("done")}>배송 완료</StoreChip>
      <span className="ml-auto text-[13px] text-slate-600" role="status">최근 순 · {shown.length}건</span>
    </div>
    {shown.length === 0 ? <EmptyState bare message={filter === "open" ? "진행 중인 주문이 없습니다." : "배송 완료된 주문이 없습니다."} /> :
    <ul>{shown.map(order => {
      const expanded = openId === order.id;
      const editable = canEdit?.(order) === true && Boolean(onEdit);
      const first = order.lines[0];
      const rest = order.lines.length - 1;
      const delivered = order.status === "delivered";
      const toggle = () => setOpenId(expanded ? null : order.id);
      return <Fragment key={order.id}>
        <li className={`${storeCardClass} mt-3 grid min-w-0 gap-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,2fr)] lg:items-center first:mt-0 ${expanded ? "rounded-b-none border-b-0" : ""}`}
          data-store-order-id={order.id} data-testid="store-history-v2-row">
          <div className="flex min-w-0 items-start justify-between gap-2 lg:block">
            <div className="min-w-0">
              <h3 className="font-bold">{order.deliveryDate ? `${monthDay(order.deliveryDate)} 배송` : "배송일 확인 대기"}</h3>
              <p className="break-words text-[13px] text-slate-600">주문 {monthDay(kstDate(order.submittedAt))}{order.authorLabel ? ` · ${order.authorLabel}` : ""}</p>
            </div>
            <div className="shrink-0 text-right lg:mt-1 lg:text-left">
              <StatusBadge className="text-[13px]" tone={order.status === "cancelled" ? "danger" : storeOrderStatusBadgeTone(order.status)}>{statusText(order)}</StatusBadge>
              {order.needsReconfirm && <span className="mt-1 block text-[13px] text-amber-800" data-testid="reconfirm-badge">추가됨 · 재확인 대기</span>}
            </div>
          </div>
          <div className="min-w-0">
            <p className="flex gap-2">
              <span className="min-w-0 break-words font-semibold">{first ? lineText(first) : "품목 없음"}</span>
              {rest > 0 && <span className="shrink-0 text-slate-600">외 {rest}개</span>}
            </p>
            <p className="mt-1 flex flex-wrap justify-between gap-1 font-bold tabular-nums lg:justify-start lg:gap-3">
              <span className="text-[13px] font-normal text-slate-600">합계</span>{total(order)}
              {order.overduePayment ? <span className="block text-[13px] font-semibold text-rose-700">미결제</span> : null}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 lg:justify-end">
            <StoreButton aria-expanded={expanded} aria-label={first ? `${expanded ? "주문 상세 닫기" : "주문 상세"} · ${lineText(first)}` : "품목 없음"}
              className="flex-1 whitespace-nowrap px-3 lg:flex-none" onClick={toggle} variant={delivered && onReorder || editable ? "outline" : "primary"}>
              {expanded ? "접기" : "주문 상세"}
              {expanded ? <ChevronUp aria-hidden="true" className="h-4 w-4" /> : <ChevronDown aria-hidden="true" className="h-4 w-4" />}
            </StoreButton>
            {onDelivery && <StoreButton className="flex-1 whitespace-nowrap px-3 lg:flex-none" onClick={() => onDelivery(order)} variant="outline">
              <Truck aria-hidden="true" className="h-4 w-4" />배송 현황
            </StoreButton>}
            {delivered && order.hasStatement && <StoreButton className="min-h-12 px-3" variant="outline" onClick={() => {
              setOpenId(order.id);
              requestAnimationFrame(() => {
                const paper = statementTarget.current?.querySelector<HTMLElement>('[role="region"][aria-label="거래명세서"]');
                if (paper) {
                  paper.tabIndex = -1;
                  paper.focus({ preventScroll: true });
                  paper.scrollIntoView({ block: "center" });
                }
              });
            }}>거래명세서</StoreButton>}
            {onReorder && <StoreButton className="flex-1 whitespace-nowrap px-3 lg:flex-none" disabled={busy || !canOrder} onClick={() => onReorder(order)} variant={delivered ? "primary" : "outline"}>
              <ShoppingBag aria-hidden="true" className="h-4 w-4" />다시 담기
            </StoreButton>}
            {editable && onEdit && <StoreButton className="w-full lg:w-auto" disabled={busy || !canOrder} onClick={() => onEdit(order)}>마감 전 수정</StoreButton>}
          </div>
        </li>
        {expanded && <li className={`${storeCardClass} min-w-0 rounded-t-none border-t-0 pt-0`}>
          {!detailIncludesLines && <ul aria-label="주문 품목 전체" className="space-y-1 break-words text-[15px]">{order.lines.map((line, index) => <li key={index}>{lineText(line)}{line.specification ? <span className="text-slate-500"> · {line.specification}</span> : null}</li>)}</ul>}
          <div ref={statementTarget} className="mt-2">{renderDetail(order)}</div>
        </li>}
      </Fragment>;
    })}</ul>}
  </section>;
}
