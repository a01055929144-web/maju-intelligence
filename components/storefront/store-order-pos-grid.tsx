"use client";

import { useEffect, useState } from "react";
import { Check, Flame, History, Star } from "lucide-react";
import { formatWon } from "@/domains/shared/money";
import { storePriceView } from "@/domains/order/store-price-display";
import { parseEditorNumber } from "@/lib/common-data-table";
import { QuantityStepButton } from "../ui/quantity-step-button";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { storeOrderQuantityRule } from "./store-order-grid-card";
import type { OrderTableProduct } from "./store-order-table";

// 12/21 대표: "격자형은 포스 화면처럼 터치로 간단히 주문" — 칸을 누를 때마다 1개씩 담기고, 담긴 수는 칸 위에 크게 보인다.
// "주문판"은 숫자만 입력하고 Enter로 다음 줄로 넘어가는 빠른 주문(발주판) 보기다.
// 스티치 시안 store-order-v2(#2202): 최근 주문 뱃지를 누르면 그 수량이 들어가고, 단가를 끄면 주문판이 3단으로 촘촘해진다.
// 두 보기 모두 수량·장바구니 상태는 갖지 않는다 — 매장 화면(storefront-workspace)이 가진 같은 장바구니를 고친다.

type PosLine = OrderTableProduct & { soldOut?: boolean };
export type StoreRecentOrder = { label: string; quantity: number } | null;

function priceText(line: PosLine, pricesVisible: boolean) {
  if (!pricesVisible) return "가격 확인 필요";
  if (line.isMarketPrice) return "시세";
  if (line.unitPrice === null) return "가격 문의";
  return formatWon(storePriceView({ unitPrice: line.unitPrice, taxType: line.taxType, priceIncludesTax: line.priceIncludesTax }).inclusive);
}

function FavoriteButton({ name, favorite, busy, className = "", onClick }: { name: string; favorite: boolean; busy: boolean; className?: string; onClick: () => void }) {
  return <Button aria-label={favorite ? `${name} 즐겨찾기 해제` : `${name} 즐겨찾기`} aria-pressed={favorite} disabled={busy} size="icon" variant="ghost"
    className={`${className} h-11 w-11 sm:h-11 sm:w-11 ${favorite ? "text-amber-500" : "text-slate-400"}`} onClick={onClick} type="button">
    <Star aria-hidden="true" className="h-5 w-5" fill={favorite ? "currentColor" : "none"} /></Button>;
}

/** 행사 알약(호박색). 행사 품목이 아니면 원래 뱃지 그대로. */
function LineBadge({ line }: { line: PosLine }) {
  if (line.promotionId) return <Badge className="shrink-0 gap-1 whitespace-nowrap rounded-full border-amber-200 bg-amber-100 font-semibold text-amber-800"><Flame aria-hidden="true" className="h-3.5 w-3.5" />{line.badge || "행사"}</Badge>;
  return line.badge ? <Badge>{line.badge}</Badge> : null;
}

/** "최근 12/18 · 3팩" 버튼 — 누르면 그 수량을 넣는다. 지금 수량과 같으면 청록으로 채운다. 처음이면 글자만. */
function RecentOrderButton({ name, recent, quantity, busy, onApply, compact = false }: {
  name: string; recent: StoreRecentOrder; quantity: number; busy: boolean; onApply: (value: number) => void; compact?: boolean;
}) {
  if (!recent) return <span className="text-xs text-slate-500" data-testid="store-recent-order-badge" aria-hidden="true" />;
  const applied = quantity === recent.quantity;
  const label = compact ? recent.label.replace(/^최근 /, "") : recent.label;
  return <Button aria-label={`${name} ${recent.label} 수량 넣기`} aria-pressed={applied} data-testid="store-recent-order-badge" disabled={busy} size="inline" variant="outline"
    className={`min-h-[44px] gap-1 rounded-md px-2 text-xs ${applied ? "border-teal-700 bg-teal-700 text-white hover:border-teal-700 hover:bg-teal-700 aria-pressed:border-teal-700 aria-pressed:bg-teal-700 aria-pressed:text-white" : "border-teal-200 text-teal-800"}`}
    onClick={() => onApply(recent.quantity)} type="button">
    {applied ? <Check aria-hidden="true" className="h-3.5 w-3.5" /> : <History aria-hidden="true" className="h-3.5 w-3.5" />}{label}</Button>;
}

export function StoreOrderPosTile<T extends PosLine>({ line, quantity, busy, pricesVisible, showPrice, favorite, recent, note, stepperEnabled, onAdd, onRemoveOne, onSet, onFavorite }: {
  line: T; quantity: number; busy: boolean; pricesVisible: boolean; showPrice: boolean; favorite: boolean; recent: StoreRecentOrder; note?: string;
  stepperEnabled: boolean; onAdd: (line: T) => void; onRemoveOne: (line: T) => void; onSet: (line: T, value: number) => void; onFavorite: (line: T) => void;
}) {
  const picked = quantity > 0;
  const detail = [line.spec, line.unit].filter(Boolean).join(" · ");
  // 칸 전체가 "1개 담기" 버튼(뒤에 깔림)이고, 그 위의 ★·최근 주문·[−]만 따로 누른다(버튼 안에 버튼을 넣지 않기 위해).
  return <li className={`relative flex flex-col min-h-36 min-w-0 rounded-lg border transition ${line.promotionId ? "order-first" : ""} ${picked ? "border-teal-600 bg-teal-50 ring-1 ring-teal-600/30" : "border-slate-200 bg-white hover:border-teal-600"} ${line.soldOut ? "opacity-60" : ""}`} data-testid="store-pos-tile">
    <Button aria-label={`${line.name} 1${line.unit || "개"} 담기${picked ? ` (지금 ${quantity})` : ""}`} className="absolute inset-0 h-full w-full rounded-lg bg-transparent hover:bg-transparent active:bg-teal-600/5"
      disabled={busy || line.soldOut} onClick={() => onAdd(line)} size="inline" type="button" variant="ghost" />
    <div className="pointer-events-none relative flex flex-1 flex-col items-start gap-1 px-3 pt-3">
      <div className="h-6 w-full truncate pr-9"><LineBadge line={line} /></div>
      <span className="w-full truncate text-[15px] font-semibold leading-snug">{line.name}</span>
      <span className="h-5 w-full truncate text-[13px] text-slate-600">{detail}</span>
      <span className="pointer-events-auto flex h-11 max-w-full items-center"><RecentOrderButton busy={busy || Boolean(line.soldOut)} name={line.name} quantity={quantity} recent={recent} onApply={value => onSet(line, value)} /></span>
      {note && <span className="text-xs text-amber-800">{note}</span>}
      {line.soldOut && <span className="text-xs font-semibold text-rose-700">품절</span>}
    </div>
    <FavoriteButton busy={busy} className="absolute right-1 top-1" favorite={favorite} name={line.name} onClick={() => onFavorite(line)} />
    <div className="pointer-events-none relative flex min-h-11 flex-wrap items-center justify-between gap-1 m-2">
      {showPrice && <span className="break-all text-sm font-bold tabular-nums">{priceText(line, pricesVisible)}</span>}
      {picked && <div className="pointer-events-auto ml-auto flex items-center gap-1">
      <QuantityStepButton aria-label={`${line.name} 하나 빼기`} className="h-11 rounded-md bg-white" disabled={busy} onStep={() => onRemoveOne(line)} repeatEnabled={stepperEnabled} variant="outline">−</QuantityStepButton>
      <span aria-live="polite" className="grid h-11 min-w-11 place-items-center rounded-md bg-teal-700 px-2 text-base font-bold tabular-nums text-white" data-testid="store-pos-quantity">{quantity}</span>
      </div>}
    </div>
  </li>;
}

function BoardQuantityInput({ index, name, quantity, busy, onQuantity }: {
  index: number; name: string; quantity: number; busy: boolean; onQuantity: (value: number | null) => void;
}) {
  const shown = quantity > 0 ? String(quantity) : "";
  const [draft, setDraft] = useState(shown);
  const [invalid, setInvalid] = useState(false);
  useEffect(() => { setDraft(shown); setInvalid(false); }, [shown]);
  const apply = (text: string) => {
    const parsed = parseEditorNumber(text, storeOrderQuantityRule);
    if (!parsed.ok) { setInvalid(true); return false; }
    setInvalid(false);
    if ((parsed.value ?? 0) !== quantity) onQuantity(parsed.value ?? 0);
    return true;
  };
  return <input aria-invalid={invalid || undefined} aria-label={`${name} 수량`}
    className={`h-11 w-16 rounded-md border px-2 text-right text-base tabular-nums ${invalid ? "border-rose-500" : quantity > 0 ? "border-teal-600 bg-teal-50 font-semibold" : "border-slate-300 bg-white"}`}
    data-order-board-input={index} disabled={busy} enterKeyHint="next" inputMode="decimal" placeholder="0" type="text" value={draft}
    onBlur={() => { if (!apply(draft)) setDraft(shown); }}
    onChange={event => { setDraft(event.target.value); apply(event.target.value); }}
    onFocus={event => event.currentTarget.select()}
    onKeyDown={event => {
      if (event.key === "Escape") { setDraft(shown); setInvalid(false); return; }
      if (event.key !== "Enter" && event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      if (!apply(draft)) return;
      const next = index + (event.key === "ArrowUp" ? -1 : 1);
      document.querySelector<HTMLInputElement>(`[data-order-board-input="${next}"]`)?.focus();
    }} />;
}

/** 주문판: 한 줄에 품목 하나 [★ | 품목·규격 | 최근 주문 | (단가) | − 수량 + 단위]. Enter·↓ = 다음 줄, ↑ = 위 줄.
 *  단가를 끄면(showPrice=false) 넓은 화면에서 3단으로 촘촘하게 보인다. */
export function StoreOrderBoard<T extends PosLine>({ lines, quantities, busy, pricesVisible, showPrice, stepperEnabled, isFavorite, recentOf, onQuantity, onStep, onFavorite }: {
  lines: T[]; quantities: Record<string, number>; busy: boolean; pricesVisible: boolean; showPrice: boolean; stepperEnabled: boolean;
  isFavorite: (line: T) => boolean; recentOf: (line: T) => StoreRecentOrder;
  onQuantity: (line: T, value: number | null) => void; onStep: (line: T, delta: number) => void; onFavorite: (line: T) => void;
}) {
  return <section aria-label="주문판" className="rounded-lg border bg-white">
    <div className="flex flex-wrap items-center gap-2 border-b bg-slate-50 px-3 py-2">
      <p className="min-w-0 flex-1 text-sm text-slate-600">숫자만 넣고 Enter를 누르면 다음 품목으로 넘어갑니다 · 0.5처럼 소수도 됩니다 · 최근 주문을 누르면 그 수량이 들어갑니다.</p>
    </div>
    <ol className={showPrice ? "" : "lg:grid lg:grid-cols-2 lg:gap-x-4 lg:px-2 2xl:grid-cols-3"}>{[...lines].sort((a, b) => Number(Boolean(b.promotionId)) - Number(Boolean(a.promotionId))).map((line, index) => {
      const favorite = isFavorite(line);
      const quantity = quantities[line.key] ?? 0;
      const lineBusy = busy || Boolean(line.soldOut);
      return <li className={`grid items-center gap-1.5 border-b border-slate-100 px-2 py-1 ${showPrice ? "grid-cols-[auto_minmax(0,1fr)_auto] sm:grid-cols-[auto_minmax(0,1fr)_auto_7rem_auto]" : "grid-cols-[auto_minmax(0,1fr)_auto]"} ${quantity > 0 ? "bg-teal-50/60" : ""}`}
        data-testid="store-order-board-row" key={line.key}>
        <FavoriteButton busy={busy} favorite={favorite} name={line.name} onClick={() => onFavorite(line)} />
        <div className="min-w-0">
          <p className="flex min-w-0 items-center gap-1"><span className="truncate font-medium">{line.name}</span>{line.promotionId ? <LineBadge line={line} /> : null}
            {line.soldOut ? <span className="shrink-0 text-xs font-semibold text-rose-700">품절</span> : null}</p>
          <p className="truncate text-xs text-slate-600">{[line.spec, line.unit].filter(Boolean).join(" · ")}</p>
          {!showPrice && <span className="mt-0.5 block"><RecentOrderButton busy={lineBusy} compact name={line.name} quantity={quantity} recent={recentOf(line)} onApply={value => onQuantity(line, value)} /></span>}
        </div>
        {showPrice && <span className="hidden sm:block"><RecentOrderButton busy={lineBusy} compact name={line.name} quantity={quantity} recent={recentOf(line)} onApply={value => onQuantity(line, value)} /></span>}
        {showPrice && <span className="hidden text-right text-sm tabular-nums text-slate-700 sm:block">{priceText(line, pricesVisible)}</span>}
        <div className="flex items-center gap-1">
          <QuantityStepButton aria-label={`${line.name} 하나 빼기`} className="h-11 w-10 px-0" disabled={lineBusy || quantity <= 0} onStep={() => onStep(line, -1)} repeatEnabled={stepperEnabled} variant="outline">−</QuantityStepButton>
          <BoardQuantityInput busy={lineBusy} index={index} name={line.name} quantity={quantity} onQuantity={value => onQuantity(line, value)} />
          <QuantityStepButton aria-label={`${line.name} 하나 더`} className="h-11 w-10 px-0" disabled={lineBusy} onStep={() => onStep(line, 1)} repeatEnabled={stepperEnabled}>+</QuantityStepButton>
          <span className="w-8 truncate text-xs text-slate-600">{line.unit}</span>
        </div>
      </li>;
    })}</ol>
  </section>;
}
