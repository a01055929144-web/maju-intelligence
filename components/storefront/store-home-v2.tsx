"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { StoreSettlementAccountCard } from "@/components/store-settlement-account-card";
import type { StoreSettlementAccount } from "@/lib/store/07-store-settlement-account";
import { storeOrderStatusBadgeTone, storeOrderStatusLabel } from "@/domains/order/store-order-status";

/** 진행 막대 4단계(취소는 막대 없음). */
export const STORE_HOME_STEPS = [
  { key: "submitted", label: "접수" },
  { key: "received", label: "확인" },
  { key: "in_delivery", label: "배송 중" },
  { key: "delivered", label: "완료" },
] as const;

export function storeHomeStepIndex(status: string) {
  return STORE_HOME_STEPS.findIndex((step) => step.key === status);
}

export type StoreHomeOpenOrder = {
  dateLabel: string;
  status: string;
  lineNames: string[];
  moreCount: number;
  total: string | null;
  progressText: string | null;
};

export type StoreHomeV2Props = {
  deliveryLabel: string | null;
  cutoff: { open: boolean; minutes: number; remaining: string } | null;
  deliveryBlocked: string | null;
  favoritesCount: number;
  canRepeat: boolean;
  canOrder: boolean;
  openOrder: StoreHomeOpenOrder | null;
  changedPricesCount: number;
  settlementAccount?: StoreSettlementAccount;
  deliveryAddress: string;
  policyNote: string;
  extra?: ReactNode;
  onFavorites: () => void;
  onAll: () => void;
  onRepeat: () => void;
  onPriceChanges: () => void;
  onHistory: () => void;
  onInfo: () => void;
};

/**
 * 12/20 대표 결정: 매장 홈은 스티치 시안(docs/design/stitch/store-home, #2183)대로.
 * 머리 한 줄 · 배송·마감 띠 · 주 행동 하나(★ 즐겨찾기로 주문) · 진행 중 주문만 카드 · PC 2단(오른쪽 입금·안내·배송지).
 * 제휴 광고 자리는 기능 플래그 OFF라 그리지 않는다.
 */
export function StoreHomeV2(props: StoreHomeV2Props) {
  const { cutoff, openOrder } = props;
  const stripTone = !cutoff ? "border-slate-200 bg-slate-50 text-slate-700"
    : !cutoff.open ? "border-rose-200 bg-rose-50 text-rose-700"
    : "border-amber-200 bg-amber-50 text-amber-900";
  const stripText = props.deliveryBlocked
    ? props.deliveryBlocked
    : !props.deliveryLabel ? "배송 가능일 확인 필요"
    : !cutoff ? `${props.deliveryLabel} 배송`
    : cutoff.open ? `${props.deliveryLabel} 배송 · 주문 마감까지 ${cutoff.remaining}` : `${props.deliveryLabel} 주문 마감 — 다른 배송일을 골라 주세요`;
  const primaryFavorites = props.favoritesCount > 0;
  const step = openOrder ? storeHomeStepIndex(openOrder.status) : -1;
  return <section aria-label="매장 홈" className="space-y-4 p-4 md:mx-4 md:my-4" data-testid="store-home-v2">
    <p className={`rounded-lg border px-4 py-3 text-sm font-semibold ${stripTone}`} data-testid="store-home-delivery-strip" role="status">{stripText}</p>
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="min-w-0 space-y-4">
        <section aria-label="주문하기" className="space-y-3 rounded-lg border bg-white p-4">
          <div className="grid gap-2 md:flex md:flex-wrap md:items-center">
            <Button className="min-h-12 md:min-h-10" disabled={!props.canOrder} onClick={primaryFavorites ? props.onFavorites : props.onAll} type="button">
              {primaryFavorites ? `★ 즐겨찾기로 주문 (${props.favoritesCount})` : "주문하기"}</Button>
            <Button className="min-h-12 md:min-h-10" disabled={!props.canRepeat || !props.canOrder} onClick={props.onRepeat} type="button" variant="outline">지난 주문 그대로</Button>
            {primaryFavorites ? <Button className="min-h-11 md:min-h-10" onClick={props.onAll} size="inline" type="button" variant="link">전체 상품 보기</Button> : null}
          </div>
          {!primaryFavorites ? <p className="text-xs text-slate-600">자주 시키는 품목에 ★을 누르면 다음부터 한 번에 주문할 수 있습니다.</p> : null}
        </section>
        {props.extra}
        {openOrder ? <section aria-label="내 주문" className="space-y-3 rounded-lg border bg-white p-4" data-testid="store-home-open-order">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold">내 주문 <span className="font-normal text-slate-600">{openOrder.dateLabel}</span></h2>
            <StatusBadge tone={storeOrderStatusBadgeTone(openOrder.status)}>
              {storeOrderStatusLabel(openOrder.status)}</StatusBadge>
          </div>
          <ul className="space-y-1 text-sm">{openOrder.lineNames.map((name, index) => <li className="truncate" key={`${index}:${name}`}>{name}</li>)}</ul>
          {openOrder.moreCount > 0 ? <p className="text-xs text-slate-600">외 {openOrder.moreCount}개</p> : null}
          {openOrder.total ? <p className="flex items-baseline justify-between border-t pt-2 text-sm">합계 <strong className="text-lg">{openOrder.total}</strong></p> : null}
          {step >= 0 ? <ol aria-label="주문 진행" className="grid grid-cols-4 gap-1 text-center text-xs">{STORE_HOME_STEPS.map((item, index) =>
            <li key={item.key}><span aria-hidden="true" className={`mb-1 block h-1.5 rounded-full ${index <= step ? "bg-teal-700" : "bg-slate-200"}`} />
              <span className={index === step ? "font-semibold text-teal-700" : "text-slate-600"}>{item.label}</span></li>)}</ol> : null}
          {openOrder.progressText ? <p className="text-sm text-slate-700">{openOrder.progressText}</p> : null}
          <Button className="min-h-11 md:min-h-10" onClick={props.onHistory} type="button" variant="outline">주문 내역 보기</Button>
        </section> : null}
      </div>
      <aside className="space-y-4" aria-label="안내">
        {props.settlementAccount ? <StoreSettlementAccountCard account={props.settlementAccount} /> : null}
        {props.changedPricesCount > 0 ? <section className="flex items-center justify-between gap-2 rounded-lg border bg-white p-4" aria-label="가격 변동">
          <p className="font-semibold">가격 변동 {props.changedPricesCount}품목</p>
          <Button className="min-h-11 md:min-h-10" onClick={props.onPriceChanges} size="inline" type="button" variant="link">변동 품목 보기</Button>
        </section> : null}
        <section className="space-y-1 rounded-lg border bg-white p-4 text-sm" aria-label="배송지">
          <div className="flex items-center justify-between gap-2"><h2 className="font-semibold">배송지</h2>
            <Button className="min-h-11 md:min-h-10" onClick={props.onInfo} size="inline" type="button" variant="link">매장 정보</Button></div>
          <p className="break-words">{props.deliveryAddress || "등록된 주소가 없습니다. 거래처 담당자에게 확인해 주세요."}</p>
        </section>
        <p className="px-1 text-xs text-slate-600">{props.policyNote}</p>
      </aside>
    </div>
  </section>;
}
