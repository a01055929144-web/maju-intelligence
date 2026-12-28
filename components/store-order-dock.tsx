import type { ReactNode } from "react";
import { MoneyText } from "./ui/mobile";
import { StoreButton } from "./ui/store/store-button";
import { Button } from "@/components/ui/button";

/** F3: 매장 주문 화면 하단 고정 바 — "n품목 · 합계 [장바구니] [주문하기]"(휴대폰 주문 화면은 [장바구니]만). 스크롤해도 항상 보인다. */
export function StoreOrderDock({ count, total, marketCount = 0, onCart, onOrder, orderDisabled, orderLabel = "주문하기", showOrderAction = true, showCartCount = false, className = "" }: {
  readonly count: number; readonly total: number | null; readonly marketCount?: number; readonly onCart: () => void; readonly onOrder: () => void;
  readonly orderDisabled: boolean; readonly orderLabel?: ReactNode; readonly showOrderAction?: boolean; readonly showCartCount?: boolean; readonly className?: string;
}) {
  return <div aria-label="주문 요약" className={`z-20 border-t border-slate-200 bg-white px-4 pb-3 pt-3 ${className}`} role="region">
    <div className={showCartCount ? "mx-auto grid max-w-6xl gap-2" : "mx-auto flex max-w-6xl items-center gap-3"}>
      <p className={showCartCount ? "min-w-0 text-center text-[13px] tabular-nums" : "min-w-0 flex-1 text-sm"} data-testid="order-dock-summary"><strong>{count}품목</strong> · 합계 <strong>{total === null ? "—" : <MoneyText value={total} />}</strong>
        {marketCount > 0 ? <span className="block text-xs text-amber-800">시세 품목 {marketCount}개 제외</span> : null}</p>
      {/* 12/15 대표: 휴대폰 주문은 담기 → 장바구니 → 주문 확인. 주문 버튼이 없으면 장바구니가 주 버튼이다. */}
      {showCartCount ? (
        <StoreButton aria-label="장바구니" className="w-full text-base" disabled={!count} onClick={onCart}>
          {count}개 담음 · 주문 확인
        </StoreButton>
      ) : <Button className="shrink-0 text-[16px]" size="lg" variant={showOrderAction ? "outline" : "default"} disabled={!showOrderAction && count === 0} onClick={onCart} type="button">장바구니</Button>}
      {showOrderAction ? <Button className="shrink-0 text-[16px]" size="lg" disabled={orderDisabled} onClick={onOrder} type="button">{orderLabel}</Button> : null}
    </div>
  </div>;
}
