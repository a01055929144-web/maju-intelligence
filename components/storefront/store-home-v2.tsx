"use client";

import type { ReactNode } from "react";
import { ClipboardList, History, LayoutGrid, Star } from "lucide-react";
import { StoreButton } from "@/components/ui/store/store-button";
import { StatusBadge } from "@/components/ui/status-badge";
import { StoreBenefitSlot, type StoreBenefitPlacement } from "@/components/store/store-benefit-slot";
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
  canOrder: boolean;
  openOrder: StoreHomeOpenOrder | null;
  changedPricesCount: number;
  settlementAccount?: StoreSettlementAccount;
  deliveryAddress: string;
  policyNote: string;
  extra?: ReactNode;
  benefitPlacement?: StoreBenefitPlacement;
  onFavorites: () => void;
  onAll: () => void;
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
  return <section aria-label="매장 홈" className="space-y-3 p-3 text-[15px] md:mx-4 md:my-4 md:p-4" data-testid="store-home-v2">
    <p className={`rounded-lg border px-4 py-3 text-[15px] font-semibold ${stripTone}`} data-testid="store-home-delivery-strip" role="status">{stripText}</p>
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="min-w-0 space-y-3">
        <StoreBenefitSlot placement={props.benefitPlacement} />
        <section aria-label="주문하기" className="space-y-3">
          <StoreButton className="w-full" disabled={!props.canOrder} onClick={primaryFavorites ? props.onFavorites : props.onAll}>
            {primaryFavorites ? <Star aria-hidden="true" className="h-5 w-5" /> : <ClipboardList aria-hidden="true" className="h-5 w-5" />}
            {primaryFavorites ? `즐겨찾기로 주문 (${props.favoritesCount})` : "주문하기"}
          </StoreButton>
          <div className="grid grid-cols-2 gap-2">
            <StoreButton className="flex-col items-start gap-1 px-3 py-3 text-left" onClick={props.onHistory} variant="outline">
              <span className="flex items-center gap-2"><History aria-hidden="true" className="h-4 w-4 text-teal-700" />지난 주문</span>
              <span className="text-[13px] font-normal text-slate-600">최근 주문 확인</span>
            </StoreButton>
            <StoreButton className="flex-col items-start gap-1 px-3 py-3 text-left" onClick={props.onAll} variant="outline">
              <span className="flex items-center gap-2"><LayoutGrid aria-hidden="true" className="h-4 w-4 text-teal-700" />전체 상품 보기</span>
              <span className="text-[13px] font-normal text-slate-600">분류별로 찾기</span>
            </StoreButton>
          </div>
        </section>
        {props.extra}
        {openOrder ? <section aria-label="내 주문" className="space-y-3 rounded-lg border bg-white p-4" data-testid="store-home-open-order">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold">내 주문 <span className="font-normal text-slate-600">{openOrder.dateLabel}</span></h2>
            <StatusBadge tone={storeOrderStatusBadgeTone(openOrder.status)}>
              {storeOrderStatusLabel(openOrder.status)}</StatusBadge>
          </div>
          <ul className="space-y-1 text-[15px]">{openOrder.lineNames.map((name, index) => <li className="break-words" key={`${index}:${name}`}>{name}</li>)}</ul>
          {openOrder.moreCount > 0 ? <p className="text-[13px] text-slate-600">외 {openOrder.moreCount}개</p> : null}
          {openOrder.total ? <p className="flex items-baseline justify-between border-t pt-2 text-[15px]">합계 <strong className="text-lg">{openOrder.total}</strong></p> : null}
          {step >= 0 ? <ol aria-label="주문 진행" className="grid grid-cols-4 gap-1 text-center text-[13px]">{STORE_HOME_STEPS.map((item, index) =>
            <li key={item.key}><span aria-hidden="true" className={`mb-1 block h-1.5 rounded-full ${index <= step ? "bg-teal-700" : "bg-slate-200"}`} />
              <span className={index === step ? "font-semibold text-teal-700" : "text-slate-600"}>{item.label}</span></li>)}</ol> : null}
          {openOrder.progressText ? <p className="text-[15px] text-slate-700">{openOrder.progressText}</p> : null}
          <StoreButton className="w-full sm:w-auto" onClick={props.onHistory} variant="outline">주문 내역 보기</StoreButton>
        </section> : null}
      </div>
      <aside className="min-w-0 space-y-3" aria-label="안내">
        {props.settlementAccount ? <StoreSettlementAccountCard account={props.settlementAccount} /> : null}
        {props.changedPricesCount > 0 ? <section className="flex items-center justify-between gap-2 rounded-lg border bg-white p-4" aria-label="가격 변동">
          <p className="font-semibold">가격 변동 {props.changedPricesCount}품목</p>
          <StoreButton onClick={props.onPriceChanges} variant="outline">변동 품목 보기</StoreButton>
        </section> : null}
        <section className="space-y-1 rounded-lg border bg-white p-4 text-[15px]" aria-label="배송지">
          <div className="flex items-center justify-between gap-2"><h2 className="font-semibold">배송지</h2>
            <StoreButton onClick={props.onInfo} variant="outline">매장 정보</StoreButton></div>
          <p className="break-words">{props.deliveryAddress || "등록된 주소가 없습니다. 거래처 담당자에게 확인해 주세요."}</p>
        </section>
        <section className="space-y-1 rounded-lg border bg-white p-4" aria-label="결제 안내">
          <h2 className="text-[15px] font-semibold">결제 안내</h2>
          <p className="text-[13px] text-slate-600">{props.policyNote}</p>
        </section>
      </aside>
    </div>
  </section>;
}
