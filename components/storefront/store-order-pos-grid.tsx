"use client";

import { useEffect, useState } from "react";
import { Star } from "lucide-react";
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
// 두 보기 모두 수량·장바구니 상태는 갖지 않는다 — 매장 화면(storefront-workspace)이 가진 같은 장바구니를 고친다.

type PosLine = OrderTableProduct & { soldOut?: boolean };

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

export function StoreOrderPosTile<T extends PosLine>({ line, quantity, busy, pricesVisible, favorite, recentLabel, note, stepperEnabled, onAdd, onRemoveOne, onFavorite }: {
  line: T; quantity: number; busy: boolean; pricesVisible: boolean; favorite: boolean; recentLabel: string | null; note?: string;
  stepperEnabled: boolean; onAdd: (line: T) => void; onRemoveOne: (line: T) => void; onFavorite: (line: T) => void;
}) {
  const picked = quantity > 0;
  const detail = [line.spec, line.unit].filter(Boolean).join(" · ");
  return <li className="relative min-w-0" data-testid="store-pos-tile">
    <Button aria-label={`${line.name} 1${line.unit || "개"} 담기${picked ? ` (지금 ${quantity})` : ""}`} disabled={busy || line.soldOut} size="inline" variant="outline"
      className={`h-full min-h-32 w-full flex-col items-start justify-start gap-1 rounded-lg p-3 text-left text-base font-normal active:scale-[0.98] ${picked ? "pb-16 border-teal-600 bg-teal-50 ring-1 ring-teal-600/30 hover:border-teal-600 hover:bg-teal-50" : "hover:border-teal-600 hover:bg-white"}`}
      onClick={() => onAdd(line)} type="button">
      <span className="line-clamp-2 break-words pr-9 font-semibold leading-snug">{line.name}</span>
      {detail && <span className="w-full truncate text-xs text-slate-600">{detail}</span>}
      {line.badge && <Badge>{line.badge}</Badge>}
      {recentLabel && <span className="text-xs text-slate-600" data-testid="store-recent-order-badge">{recentLabel}</span>}
      {note && <span className="text-xs text-amber-800">{note}</span>}
      {line.soldOut && <span className="text-xs font-semibold text-rose-700">품절</span>}
      <span className="mt-auto whitespace-nowrap pt-1 font-bold tabular-nums">{priceText(line, pricesVisible)}</span>
    </Button>
    <FavoriteButton busy={busy} className="absolute right-1 top-1" favorite={favorite} name={line.name} onClick={() => onFavorite(line)} />
    {picked && <div className="absolute bottom-2 right-2 flex items-center gap-1">
      <QuantityStepButton aria-label={`${line.name} 하나 빼기`} className="h-11 rounded-md bg-white" disabled={busy} onStep={() => onRemoveOne(line)} repeatEnabled={stepperEnabled} variant="outline">−</QuantityStepButton>
      <span aria-live="polite" className="grid h-11 min-w-11 place-items-center rounded-md bg-teal-700 px-2 text-base font-bold tabular-nums text-white" data-testid="store-pos-quantity">{quantity}</span>
    </div>}
  </li>;
}

function BoardQuantityInput({ index, name, unit, quantity, busy, onQuantity }: {
  index: number; name: string; unit: string; quantity: number; busy: boolean; onQuantity: (value: number | null) => void;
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
  return <label className="flex items-center justify-end gap-1">
    <span className="sr-only">{name} 수량</span>
    <input aria-invalid={invalid || undefined} className={`h-11 w-24 rounded-md border px-2 text-right text-base tabular-nums ${invalid ? "border-rose-500" : quantity > 0 ? "border-teal-600 bg-teal-50 font-semibold" : "border-slate-300 bg-white"}`}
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
      }} />
    <span className="w-10 truncate text-sm text-slate-600">{unit}</span>
  </label>;
}

/** 주문판: 한 줄에 품목 하나, 오른쪽 칸에 숫자만 넣는다. Enter·↓ = 다음 줄, ↑ = 위 줄. */
export function StoreOrderBoard<T extends PosLine>({ lines, quantities, busy, pricesVisible, isFavorite, recentLabel, onQuantity, onFavorite }: {
  lines: T[]; quantities: Record<string, number>; busy: boolean; pricesVisible: boolean;
  isFavorite: (line: T) => boolean; recentLabel: (line: T) => string | null;
  onQuantity: (line: T, value: number | null) => void; onFavorite: (line: T) => void;
}) {
  return <section aria-label="주문판" className="rounded-lg border bg-white">
    <p className="border-b bg-slate-50 px-3 py-2 text-sm text-slate-600">숫자만 넣고 Enter를 누르면 다음 품목으로 넘어갑니다. ★ 품목과 자주 주문한 품목이 위에 옵니다.</p>
    <ol className="divide-y divide-slate-100">{lines.map((line, index) => {
      const favorite = isFavorite(line);
      const recent = recentLabel(line);
      return <li className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 px-2 py-1.5 sm:grid-cols-[auto_minmax(0,1fr)_8rem_auto]" data-testid="store-order-board-row" key={line.key}>
        <FavoriteButton busy={busy} favorite={favorite} name={line.name} onClick={() => onFavorite(line)} />
        <div className="min-w-0">
          <p className="truncate font-medium">{line.name}{line.soldOut ? <span className="ml-1 text-xs font-semibold text-rose-700">품절</span> : null}</p>
          <p className="truncate text-xs text-slate-600">{[line.spec, line.unit, recent].filter(Boolean).join(" · ")}</p>
        </div>
        <span className="hidden text-right text-sm tabular-nums text-slate-700 sm:block">{priceText(line, pricesVisible)}</span>
        <BoardQuantityInput busy={busy || Boolean(line.soldOut)} index={index} name={line.name} quantity={quantities[line.key] ?? 0} unit={line.unit} onQuantity={value => onQuantity(line, value)} />
      </li>;
    })}</ol>
  </section>;
}
