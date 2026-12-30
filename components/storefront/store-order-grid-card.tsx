"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { formatWon } from "@/domains/shared/money";
import { storePriceView } from "@/domains/order/store-price-display";
import { hasOrderQuantityPrecision, stepOrderQuantity } from "@/domains/order/quantity-step";
import { publicSalesPriceDirection } from "@/domains/pricing/storefront-price-direction";
import { parseEditorNumber } from "@/lib/common-data-table";
import { Badge } from "../ui/badge";
import { QuantityStepButton } from "../ui/quantity-step-button";
import type { OrderTableProduct, OrderTablePreference } from "./store-order-table";
import { Button } from "@/components/ui/button";

export const storeOrderQuantityRule = { min: 0, max: 100000, validate: hasOrderQuantityPrecision };
const quantityRule = storeOrderQuantityRule;

export function StoreOrderQuantityInput({ name, quantity, busy, stepperEnabled, increaseDisabled, onQuantity }: {
  name: string; quantity: number; busy: boolean; stepperEnabled: boolean; increaseDisabled: boolean;
  onQuantity: (value: number | null) => void;
}) {
  const shown = String(quantity);
  const [draft, setDraft] = useState(shown);
  const [invalid, setInvalid] = useState(false);
  const errorId = useId();
  useEffect(() => { setDraft(shown); setInvalid(false); }, [shown]);
  const parsed = parseEditorNumber(draft, quantityRule);
  const commit = () => {
    if (!parsed.ok) { setDraft(shown); setInvalid(true); return; }
    if (String(parsed.value ?? "") !== shown) onQuantity(parsed.value);
  };
  const step = (direction: -1 | 1) => {
    if (!parsed.ok) return;
    const next = stepOrderQuantity(parsed.value, direction);
    if (next === null || next === parsed.value || (direction > 0 && increaseDisabled)) return;
    setDraft(shown);
    onQuantity(next);
  };
  return <div className="flex min-w-0 items-center gap-1">
    <QuantityStepButton aria-label={`${name} 수량 줄이기`} disabled={busy || !parsed.ok || Number(draft) <= 0} onStep={() => step(-1)} repeatEnabled={stepperEnabled} variant="outline">−</QuantityStepButton>
    <div className="min-w-0 flex-1">
      <input aria-describedby={invalid ? errorId : undefined} aria-invalid={invalid || undefined} aria-label={`${name} 수량`} className="h-11 w-full min-w-0 rounded border border-slate-300 bg-white px-2 text-center tabular-nums" disabled={busy} inputMode="decimal" onBlur={commit}
        onChange={event => {
          const next = event.target.value;
          setDraft(next); setInvalid(false);
          const value = parseEditorNumber(next, quantityRule);
          if (value.ok && value.value !== null && String(value.value) !== shown) onQuantity(value.value);
        }} onKeyDown={event => { if (event.key === "Escape") { setDraft(shown); setInvalid(false); } }} type="text" value={draft} />
    </div>
    <QuantityStepButton aria-label={`${name} 수량 늘리기`} disabled={busy || increaseDisabled || !parsed.ok || Number(draft) >= 100000} onStep={() => step(1)} repeatEnabled={stepperEnabled} variant="outline">＋</QuantityStepButton>
    {invalid && <span className="sr-only" id={errorId} role="alert">수량은 소수 셋째 자리까지 입력해 주세요.</span>}
  </div>;
}

/** The storefront owns quantity/cart updates; this card only edits and displays one line. */
export function StoreOrderGridCard<T extends OrderTableProduct>({ line, quantity, busy, pricesVisible, catalogMode, marketNotice, preference, stepperEnabled, cutoffPassed, promotionLimitReached, cutoffLabel, promotionInfo, recentOrderDate, onQuantity, onPreference }: {
  line: T; quantity: number; busy: boolean; pricesVisible: boolean; catalogMode: boolean; marketNotice: string;
  preference?: OrderTablePreference; stepperEnabled: boolean; cutoffPassed: boolean; promotionLimitReached: boolean;
  cutoffLabel: string; promotionInfo?: ReactNode; recentOrderDate?: string | null; onQuantity: (line: T, value: number | null) => void;
  onPreference: (id: string, key: "isFavorite" | "isHidden") => Promise<void>;
}) {
  const price = line.unitPrice === null ? null : storePriceView({ unitPrice: line.unitPrice, taxType: line.taxType, priceIncludesTax: line.priceIncludesTax });
  return <li className={`flex h-full flex-col ${line.promotionId ? "order-first" : ""} min-w-0 rounded border p-3`}>
    <div className="flex min-w-0 items-start gap-2">
      <div className="min-w-0 flex-1">
        <div className="flex min-h-6 flex-wrap gap-1">
        {(line.badge || line.promotionId) && <Badge className="ml-1">{line.badge || "행사"}</Badge>}
        {line.documentKind && <Badge className="ml-1">{line.documentKind === "quote" ? "견적서" : "단가표"}</Badge>}
        {Boolean(line.productCutoff) && <Badge className="ml-1">{cutoffLabel}</Badge>}

        {pricesVisible && publicSalesPriceDirection(line.salesPriceDirection) && <Badge className="ml-1">판매가 {line.salesPriceDirection === "up" ? "상승" : line.salesPriceDirection === "down" ? "하락" : "보합"}</Badge>}
        </div>
        <strong className="block break-words truncate">{line.name}</strong>
        <p className="h-5 truncate text-sm text-slate-600">{[line.brand, line.spec, line.unit].filter(Boolean).join(" · ")}</p>
        <div className="h-6 truncate">{recentOrderDate && <Badge className="ml-1">최근 주문 {recentOrderDate}</Badge>}</div>
      </div>
      <Button aria-label={`${line.name} 즐겨찾기`} aria-pressed={preference?.isFavorite === true} className="min-w-11 shrink-0 text-lg" size="touch" variant="outline" disabled={busy} onClick={() => void onPreference(line.productId, "isFavorite")} type="button">{preference?.isFavorite ? "★" : "☆"}</Button>
    </div>
    <div className="mt-2 text-sm">
      <strong className="text-base">{!pricesVisible ? "배송일 가격 확인 필요" : line.isMarketPrice ? "시세 · 가격 미정" : price ? formatWon(price.inclusive) : "가격 문의"}</strong>
      {pricesVisible && price && !line.isMarketPrice && line.priceEffectiveDate && <span className="ml-2 text-xs text-slate-600">적용일 {line.priceEffectiveDate.replaceAll("-", ".")}</span>}
      {pricesVisible && <span className="ml-2 text-xs text-slate-600">{line.taxType === "exempt" ? "면세" : line.priceIncludesTax ? "과세 · 부가세 포함" : "과세 · 부가세 별도"}</span>}
      {pricesVisible && price && !line.isMarketPrice && line.taxType === "taxable" && <p className="text-xs text-slate-600" data-testid="price-basis">{price.note}</p>}
      {line.isMarketPrice && <p className="text-xs text-amber-800">{marketNotice}{pricesVisible && line.recentDispatchPrice !== null && line.recentDispatchDate ? ` 최근 출고 ${line.recentDispatchDate.slice(5)} ${formatWon(line.recentDispatchPrice)} (참고)` : ""}</p>}
    </div>
    {promotionInfo}
    <div className="mt-auto flex items-center justify-between gap-2 pt-2">
      {!catalogMode && <button className="min-h-11 text-xs underline" disabled={busy} onClick={() => void onPreference(line.productId, "isHidden")} type="button">{preference?.isHidden ? "다시 표시" : "품목 숨기기"}</button>}
      <div className="ml-auto w-44 max-w-full"><StoreOrderQuantityInput name={line.name} quantity={quantity} busy={busy} stepperEnabled={stepperEnabled} increaseDisabled={cutoffPassed || promotionLimitReached} onQuantity={value => onQuantity(line, value)} /></div>
    </div>
  </li>;
}
