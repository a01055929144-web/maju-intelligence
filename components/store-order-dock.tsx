import type { ReactNode } from "react";
import { MoneyText } from "./ui/mobile";

/** F3: 매장 주문 화면 하단 고정 바 — "n품목 · 합계 [장바구니] [주문하기]". PC·모바일 같은 모양, 스크롤해도 항상 보인다. */
export function StoreOrderDock({ count, total, marketCount = 0, onCart, onOrder, orderDisabled, orderLabel = "주문하기", showOrderAction = true, className = "" }: {
  readonly count: number; readonly total: number | null; readonly marketCount?: number; readonly onCart: () => void; readonly onOrder: () => void;
  readonly orderDisabled: boolean; readonly orderLabel?: ReactNode; readonly showOrderAction?: boolean; readonly className?: string;
}) {
  return <div aria-label="주문 요약" className={`z-20 border-t border-slate-200 bg-white px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 ${className}`} role="region">
    <div className="mx-auto flex max-w-6xl items-center gap-3">
      <p className="min-w-0 flex-1 text-sm" data-testid="order-dock-summary"><strong>{count}품목</strong> · 합계 <strong>{total === null ? "—" : <MoneyText value={total} />}</strong>
        {marketCount > 0 ? <span className="block text-xs text-amber-800">시세 품목 {marketCount}개 제외</span> : null}</p>
      <button className="min-h-12 shrink-0 rounded-lg border border-slate-300 px-4 text-[16px] font-bold" onClick={onCart} type="button">장바구니</button>
      {showOrderAction ? <button className="min-h-12 shrink-0 rounded-lg bg-teal-700 px-5 text-[16px] font-bold text-white disabled:opacity-50" disabled={orderDisabled} onClick={onOrder} type="button">{orderLabel}</button> : null}
    </div>
  </div>;
}
