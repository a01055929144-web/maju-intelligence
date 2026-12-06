"use client";

import { useState } from "react";
import { firstOrderFooterNote, matchesFirstOrderQuery, preorderBadge } from "../../../domains/order/first-order-rules";
import type { DeliveryPolicy } from "../../../domains/order/order-rules";
import { storePriceView } from "../../../domains/order/store-price-display";
import type { ProductCutoffRule } from "../../../domains/order/product-cutoff-label";
import { splitCategory } from "../../../domains/pricing/product-category";

/** R32 FO-1 ① 첫 주문 · 품목 고르기 (390px). FIRST_ORDER_V2 가 켜졌을 때만 storefront-workspace 가 이 화면을 쓴다. */
export type FirstOrderLine = {
  key: string; name: string; spec: string; unit: string; brand?: string; category?: string;
  taxType: "taxable" | "exempt"; unitPrice: number | null; priceIncludesTax: boolean; isMarketPrice: boolean;
  productCutoff?: ProductCutoffRule;
};

const won = (value: number) => value.toLocaleString("ko-KR");
// 받침 있으면 "이", 없으면 "가"
const subject = (name: string) => { const code = name.trim().charCodeAt(name.trim().length - 1) - 0xac00; return code >= 0 && code % 28 !== 0 ? "이" : "가"; };
const CHIP = "h-9 shrink-0 rounded-full px-3.5 text-[13px]";

export function FirstOrderPicker<L extends FirstOrderLine>({ companyName, title, phone, lines, cart, busy, pricesVisible, subtotal, total, estimate, count, policy, deliveryDate, today, onChange, onConfirm, step = 0 }: {
  companyName: string; title: string; phone?: string | null;
  lines: readonly L[]; cart: Readonly<Record<string, number>>;
  busy: boolean; pricesVisible: boolean;
  subtotal: number; total: number; estimate: boolean; count: number;
  policy: DeliveryPolicy; deliveryDate: string; today: string;
  onChange: (line: L, delta: number) => void; onConfirm: () => void; step?: 0 | 1;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("전체");
  const roots = Array.from(new Set(lines.map((line) => splitCategory(line.category ?? "")[0]).filter(Boolean)));
  const shown = lines.filter((line) => matchesFirstOrderQuery(line, query) && (category === "전체" || splitCategory(line.category ?? "")[0] === category));
  const note = pricesVisible ? firstOrderFooterNote({ subtotal, policy, deliveryDate, today }) : null;

  return <section aria-label="첫 주문 품목 고르기" className="min-h-dvh bg-[#f5f7f8] pb-40 text-slate-900" data-testid="first-order-picker">
    <header className="space-y-3 border-b border-slate-200 bg-white px-5 pb-3.5 pt-[18px]">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span aria-hidden="true" className="flex h-9 w-9 flex-none items-center justify-center rounded-[10px] bg-teal-700 text-[15px] font-extrabold text-white">{companyName.slice(0, 1)}</span>
          <div className="min-w-0">
            <p className="truncate text-xs text-slate-600">{companyName}{subject(companyName)} 보낸 단가표</p>
            <h1 className="truncate text-lg font-extrabold tracking-tight">{title}</h1>
          </div>
        </div>
        {phone ? <a aria-label={`${companyName}에 전화`} className="flex h-11 w-11 flex-none items-center justify-center rounded-xl border border-slate-200" href={`tel:${phone}`}>
          <svg aria-hidden="true" fill="none" height="20" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" width="20"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" /></svg></a> : null}
      </div>
      <ol aria-label="주문 단계" className="grid grid-cols-3 gap-1.5">
        {["품목 고르기", "담은 것 확인", "카카오로 주문"].map((label, index) => <li aria-current={index === step ? "step" : undefined} className="flex flex-col gap-1.5" key={label}>
          <span className={`h-1 rounded ${index <= step ? "bg-teal-700" : "bg-slate-300"}`} />
          <span className={`text-[11px] ${index <= step ? "font-bold text-teal-700" : "font-medium text-slate-600"}`}>{index + 1} {label}</span>
        </li>)}
      </ol>
      <label className="flex h-11 items-center gap-2 rounded-xl bg-slate-100 px-3">
        <svg aria-hidden="true" fill="none" height="18" stroke="#64748b" strokeWidth="2" viewBox="0 0 24 24" width="18"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
        <span className="sr-only">품목 검색</span>
        <input className="min-w-0 flex-1 bg-transparent text-[15px] outline-none" onChange={(event) => setQuery(event.target.value)} placeholder="품목 이름·규격 검색" type="search" value={query} />
      </label>
    </header>

    <div aria-label="품목 분류" className="flex items-center gap-2 overflow-x-auto px-5 pt-2.5" role="group">
      {["전체", ...roots].map((name) => <button aria-pressed={category === name} className={`${CHIP} ${category === name ? "bg-slate-900 font-bold text-white" : "border border-slate-200 bg-white text-slate-700"}`}
        key={name} onClick={() => setCategory(name)} type="button">{name}{name === "전체" ? ` ${lines.length}` : ""}</button>)}
      <span className="ml-auto shrink-0 text-[11px] text-slate-600">부가세 포함</span>
    </div>

    <ul aria-label="주문 품목" className="flex flex-col gap-2 px-5 pt-2.5">
      {shown.length === 0 && <li className="rounded-[14px] border border-slate-200 bg-white p-4 text-center text-sm text-slate-600" role="status">찾는 품목이 없어요. 다른 이름으로 검색해 보세요.</li>}
      {shown.map((line) => {
        const quantity = cart[line.key] ?? 0;
        const badge = preorderBadge(line.productCutoff);
        const price = !pricesVisible ? "가격 확인 필요" : line.isMarketPrice ? "시가" : line.unitPrice === null ? "가격 문의" : `${won(storePriceView({ unitPrice: line.unitPrice, taxType: line.taxType, priceIncludesTax: line.priceIncludesTax }).inclusive)}원`;
        return <li className="flex items-center gap-3 rounded-[14px] border border-slate-200 bg-white px-3.5 py-3" key={line.key}>
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-1.5 text-[15px] font-bold">{line.name}
              {badge && <span className="rounded-md bg-orange-100 px-1.5 py-0.5 text-[11px] font-bold text-orange-800">{badge}</span>}
              {line.taxType === "exempt" && <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-bold text-slate-700">면세</span>}
            </p>
            <p className="mt-0.5 text-xs text-slate-600">{[line.spec, line.unit].filter(Boolean).join(" · ")}</p>
            <p className="mt-1 text-[15px] font-extrabold">{price}</p>
          </div>
          <div className="flex items-center gap-1">
            <button aria-label={`${line.name} 빼기`} className="h-11 w-11 rounded-xl border border-slate-200 bg-white text-xl text-slate-700 disabled:opacity-40" disabled={busy || quantity <= 0} onClick={() => onChange(line, -1)} type="button">−</button>
            <span aria-label={`${line.name} 수량`} className="w-[30px] text-center text-base font-extrabold">{quantity}</span>
            <button aria-label={`${line.name} 더하기`} className="h-11 w-11 rounded-xl bg-teal-700 text-xl text-white disabled:opacity-40" disabled={busy || !pricesVisible} onClick={() => onChange(line, 1)} type="button">+</button>
          </div>
        </li>;
      })}
    </ul>

    <div className="fixed inset-x-0 bottom-0 z-30 mx-auto flex max-w-xl flex-col gap-2 border-t border-slate-200 bg-white px-5 pb-5 pt-2.5">
      {note && <p className={`text-center text-[13px] font-bold ${note.kind === "short" ? "text-orange-800" : "text-teal-700"}`} data-testid="first-order-note" role="status">{note.text}</p>}
      <button className="flex h-14 items-center justify-between rounded-[14px] bg-teal-700 px-[18px] text-base font-extrabold text-white disabled:opacity-50" disabled={busy || count === 0} onClick={onConfirm} type="button">
        <span>{count}개 담음 · 확인하기</span><span>{pricesVisible ? `${won(total)}원${estimate ? " + 시가" : ""}` : ""}</span>
      </button>
    </div>
  </section>;
}
