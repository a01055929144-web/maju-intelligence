"use client";

import { useEffect, useState } from "react";
import { MAX_DOCUMENT_LINES, type CatalogChoice } from "@/domains/pricing/document";
import type { PriceItem } from "@/domains/pricing/price-rules";
import { documentRequest } from "@/lib/pricing/document-client";
import { fetchAllPriceItems } from "@/lib/pricing/fetch-all-price-items";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";
import { ErrorState } from "./ui/state";

type Props = { companyId: string; busy: boolean; onStart: (items: CatalogChoice[]) => void };

export function FirstSheetFromProducts({ companyId, busy, onStart }: Props) {
  const [products, setProducts] = useState<PriceItem[]>([]);
  const [open, setOpen] = useState(false);
  const [selling, setSelling] = useState(true);
  const [hidden, setHidden] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    void fetchAllPriceItems(companyId).then(items => {
      if (current) { setProducts(items); setHidden(items.every(item => !item.active)); setSelling(items.some(item => item.active)); }
    }).catch(cause => {
      if (current) setError(cause instanceof Error ? cause.message : "상품을 불러오지 못했습니다.");
    });
    return () => { current = false; };
  }, [companyId]);

  if (!products.length) return error ? <ErrorState message={error} /> : null;
  const selected = products.filter(item => item.active ? selling : hidden);
  const priced = selected.filter(item => item.active && item.price > 0);
  const missing = selected.filter(item => !(item.price > 0));
  const hiddenItems = products.filter(item => !item.active);
  const activeCount = products.length - hiddenItems.length;

  async function start() {
    if (!priced.length) return;
    setReading(true);
    setError("");
    try {
      const items: CatalogChoice[] = [];
      for (let offset = 0; offset < priced.length; offset += 100) {
        const batch = priced.slice(offset, offset + 100);
        const { result } = await documentRequest<{ items: CatalogChoice[] }>(companyId, "catalog", { productIds: batch.map(item => item.id) });
        const byId = new Map(result.items.map(item => [item.id, item]));
        for (const product of batch) {
          const current = byId.get(product.id);
          if (!current || !(current.price > 0)) throw new Error("상품 상태와 판매가를 확인해 주세요. 숨김 상품은 판매중으로 전환한 뒤 담을 수 있습니다.");
          items.push(current);
        }
      }
      setOpen(false);
      onStart(items);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "상품을 다시 확인해 주세요.");
    } finally {
      setReading(false);
    }
  }

  return <div className="flex flex-wrap items-center gap-2">
    <Button type="button" disabled={busy} onClick={() => { setOpen(true); setError(""); }}>상품으로 첫 단가표 만들기</Button>
    {open && <Dialog title="단가표에 담을 상품 선택" onClose={() => { if (!reading) setOpen(false); }}>
      <div className="space-y-3 text-sm">
        <fieldset disabled={reading} className="flex flex-wrap gap-3">
          <legend>상품 상태</legend>
          <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={selling} disabled={!activeCount} onChange={e => { setSelling(e.target.checked); setError(""); }} />판매중 {activeCount}개</label>
          <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={hidden} disabled={!hiddenItems.length} onChange={e => { setHidden(e.target.checked); setError(""); }} />숨김 {hiddenItems.length}개 (확인만)</label>
        </fieldset>
        <p role="status">담을 상품 {priced.length}개 · 판매가 없음 {missing.length}개</p>
        {missing.length > 0 && <details><summary className="cursor-pointer">판매가 없는 상품 확인</summary>
          <ul className="max-h-48 overflow-auto">{missing.map(item => <li key={item.id} className="break-words">{item.name} · 판매가 없음</li>)}</ul>
          <p>판매가 없는 상품은 제외합니다.</p>
        </details>}
        {hidden && hiddenItems.length > 0 && <details open>
          <summary>숨김 상품 확인</summary>
          <ul className="max-h-48 overflow-auto">{hiddenItems.map(item =>
            <li key={item.id} className="break-words">{item.name} · {item.price > 0 ? "숨김" : "판매가 없음"}</li>)}</ul>
          <p>숨김 상품은 초안에 담기지 않습니다. 판매중으로 바꾼 뒤 담을 수 있습니다.</p>
        </details>}
        {selling && activeCount > 0 && !priced.length ? <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
          <p>판매중인 상품의 판매가가 모두 0원입니다. 판매가를 정한 뒤 단가표를 다시 열어 주세요.</p>
          <a className="inline-flex min-h-11 items-center font-semibold underline" href={`/revenue/pricing/catalog?${new URLSearchParams({ companyId, view: "prices" })}`}>판매가 정하기</a>
        </div> : !activeCount && hiddenItems.length > 0 ? <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
          <p>모든 상품이 숨김 상태입니다. 상품 마스터에서 자동 전환 대기로 등록된 상품은 매입가를 먼저 올리면 판매중으로 바뀝니다. 해당 상품과 연결된 매입 내역이 양수 수량으로 저장되어야 합니다.</p>
          <p>직접 숨긴 상품은 상품관리에서 판매중으로 바꿔 주세요. 판매가가 있어야 담을 수 있습니다.</p>
          <a className="mr-4 inline-flex min-h-11 items-center font-semibold underline" href={`/revenue/pricing?${new URLSearchParams({ companyId })}`}>매입가 올리기</a>
          <a className="inline-flex min-h-11 items-center font-semibold underline" href={`/revenue/products?${new URLSearchParams({ companyId })}`}>상품관리로 이동</a>
        </div> : selected.length > 0 && !priced.length && <p>담을 수 있는 판매중 상품이 없습니다. 판매가와 상품 상태를 확인해 주세요.</p>}
        {priced.length > MAX_DOCUMENT_LINES && <p>한 번에 {MAX_DOCUMENT_LINES}개까지 담을 수 있습니다. 선택 범위를 줄여 주세요.</p>}
        {error && <ErrorState message={error} />}
        <Button type="button" disabled={busy || reading || !priced.length || priced.length > MAX_DOCUMENT_LINES} onClick={() => void start()}>
          {reading ? "판매가 확인 중" : "초안 작성 시작"}
        </Button>
      </div>
    </Dialog>}
  </div>;
}
