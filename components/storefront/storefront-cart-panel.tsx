"use client";

import { Button } from "@/components/ui/button";
import type { ReactNode } from "react";
import { Trash2 } from "lucide-react";
import { formatWon } from "@/domains/shared/money";
import { storeLineInclusive, storePriceView } from "../../domains/order/store-price-display";
import { QuantityStepButton } from "../ui/quantity-step-button";

const won = formatWon;

export type CartPanelLine = {
  key: string; name: string; spec: string; unit: string; taxType: "taxable" | "exempt"; unitPrice: number | null;
  priceIncludesTax: boolean; isMarketPrice: boolean;
};

/** 장바구니 품목 줄: 이름·규격·수량 스테퍼·삭제·소계. 데스크톱 패널과 예전 모바일 시트가 같은 줄을 쓴다(수량은 한 상태). */
export function StorefrontCartLines<T extends CartPanelLine>({ lines, quantities, pricesVisible, busy, stepperEnabled, cutoffPassed, onStep, onRemove, extra }: {
  lines: T[];
  quantities: Record<string, number>;
  pricesVisible: boolean;
  busy: boolean;
  stepperEnabled: boolean;
  cutoffPassed: (line: T) => boolean;
  onStep: (line: T, delta: number) => void;
  onRemove: (line: T) => void;
  extra?: (line: T) => ReactNode;
}) {
  if (!lines.length) return <p className="text-sm text-slate-500">담은 품목이 없습니다.</p>;
  return <ul className="max-h-[40vh] divide-y overflow-y-auto text-sm">{lines.map(line => {
    const quantity = quantities[line.key];
    const priced = pricesVisible && line.unitPrice !== null && !line.isMarketPrice;
    const price = { unitPrice: line.unitPrice as number, taxType: line.taxType, priceIncludesTax: line.priceIncludesTax };
    return <li className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 py-3" key={line.key}>
      <div className="min-w-0 break-words"><span className="font-medium">{line.name}<span className="sr-only"> · {quantity}{line.unit}</span></span>
        <span className="block text-xs text-slate-500">규격 {[line.spec, line.unit].filter(Boolean).join(" · ")}</span>
        {priced && <span className="block text-xs text-slate-600" data-testid="cart-line-amount">{won(storePriceView(price).inclusive)} × {quantity} = {won(storeLineInclusive(price, quantity))}</span>}
        {extra?.(line)}</div>
      <span className="flex shrink-0 items-center gap-1"><QuantityStepButton aria-label={`${line.name} 장바구니 수량 덜기`} className="rounded" disabled={busy} onStep={() => onStep(line, -1)} repeatEnabled={stepperEnabled} variant="outline">−</QuantityStepButton>
        <span aria-label={`${line.name} 장바구니 수량`} className="min-w-8 text-center font-semibold">{quantity}</span>
        <QuantityStepButton aria-label={`${line.name} 장바구니 수량 더하기`} className="rounded" disabled={busy || cutoffPassed(line)} onStep={() => onStep(line, 1)} repeatEnabled={stepperEnabled} variant="outline">＋</QuantityStepButton>
        <Button aria-label={`${line.name} 장바구니에서 빼기`} className="min-h-[44px] min-w-[44px] text-rose-700" size="icon" variant="outline" disabled={busy} onClick={() => onRemove(line)} type="button"><Trash2 aria-hidden="true" className="h-4 w-4" /></Button></span>
    </li>;
  })}</ul>;
}

/** 1024px 이상에서 표 오른쪽에 붙는 장바구니 패널. 그보다 좁으면 기존 하단 줄이 그 역할을 한다. */
export function StorefrontCartPanel({ storeName, deliveryLabel, children }: { storeName: string; deliveryLabel: string; children: ReactNode }) {
  return <aside aria-label="장바구니" className="min-w-0 space-y-3 rounded-lg border bg-white p-3 lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:self-start lg:overflow-y-auto" id="store-cart">
    <h3 className="font-semibold">장바구니</h3>
    <p className="text-sm text-slate-600" data-testid="cart-panel-head">{storeName}{deliveryLabel ? ` · ${deliveryLabel}` : ""}</p>
    {children}
  </aside>;
}
