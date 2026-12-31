"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2, X } from "lucide-react";
import { moveItem, storeBundlesProblem, STORE_BUNDLE_LIMIT, STORE_BUNDLE_NAME_MAX, type StoreOrderBundle } from "@/domains/order/store-order-bundles";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { SearchInput } from "../ui/search-input";

// 12/21 스티치 store-order-v2 "위치 편집": 묶음 추가·이름 바꾸기·삭제, 묶음 순서와 묶음 안 품목 순서(↑↓), 품목 추가·빼기.
// [완료]를 누를 때 한 번에 저장한다(save_store_order_bundles_v1). 끌어서 옮기기 대신 ↑↓ 버튼(휴대폰·키보드에서도 같은 동작).

type EditorProduct = { productId: string; name: string; spec: string; unit: string };
type DraftBundle = StoreOrderBundle & { key: string };

let draftSeq = 0;
const draftKey = () => `draft-${++draftSeq}`;

export function StoreBundleSection({ bundles, busy, onAdd, onEdit }: {
  bundles: StoreOrderBundle[]; busy: boolean; onAdd: (ids: string[]) => void; onEdit: () => void;
}) {
  return <section aria-label="내 묶음" className="space-y-2">
    <div className="flex items-center justify-between gap-2">
      <p className="text-sm text-slate-600">{bundles.length ? "한 번 누르면 각 품목을 하나씩 담아요." : "내 묶음이 없습니다."}</p>
      <Button disabled={busy} onClick={onEdit} size="touch" type="button" variant="link">편집</Button>
    </div>
    <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{bundles.map(bundle => <li className="min-w-0" key={bundle.name}>
      <Button aria-label={bundle.name + " 담기"} className="h-auto w-full justify-between gap-2 whitespace-normal py-2 text-left" disabled={busy || !bundle.productIds.length}
        onClick={() => onAdd(bundle.productIds)} size="touch" type="button" variant="outline">
        <span className="min-w-0 break-words">{bundle.name}<span className="block text-sm font-normal">{bundle.productIds.length}품목</span></span>
        <span className="shrink-0">담기</span>
      </Button>
    </li>)}</ul>
  </section>;
}

export function StoreOrderBundleEditor({ bundles, products, startWithNew, busy, onClose, onSave }: {
  bundles: StoreOrderBundle[]; products: EditorProduct[]; startWithNew: boolean; busy: boolean;
  onClose: () => void; onSave: (bundles: StoreOrderBundle[]) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<DraftBundle[]>(() => {
    const current = bundles.map(bundle => ({ ...bundle, productIds: [...bundle.productIds], key: bundle.id ?? draftKey() }));
    return startWithNew || current.length === 0 ? [...current, { key: draftKey(), name: current.length ? "" : "냉장고", productIds: [] }] : current;
  });
  const [openKey, setOpenKey] = useState<string | null>(() => (startWithNew || bundles.length === 0) ? null : bundles[0]?.id ?? null);
  const [query, setQuery] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const byId = new Map(products.map(product => [product.productId, product]));
  const update = (key: string, change: (bundle: DraftBundle) => DraftBundle) => setDraft(current => current.map(bundle => bundle.key === key ? change(bundle) : bundle));
  const activeKey = openKey ?? draft.at(-1)?.key ?? null;
  const active = draft.find(bundle => bundle.key === activeKey) ?? null;
  const search = query.trim().toLocaleLowerCase("ko-KR");
  const candidates = active ? products.filter(product => !active.productIds.includes(product.productId) &&
    (!search || [product.name, product.spec].some(value => value.toLocaleLowerCase("ko-KR").includes(search)))).slice(0, 8) : [];

  async function save() {
    const cleaned = draft.map(({ name, productIds }) => ({ name: name.trim(), productIds }));
    const issue = storeBundlesProblem(cleaned);
    if (issue) { setProblem(issue); return; }
    setProblem(null);
    if (await onSave(cleaned)) onClose();
  }

  return <Dialog fullScreenOnMobile onClose={onClose} size="lg" title="내 묶음 · 위치 편집">
    <div className="space-y-4">
      <p className="text-sm text-slate-600">냉장고·냉동고처럼 이름을 붙여 품목을 모아 두면 그 묶음만 보며 주문할 수 있습니다. 한 품목이 여러 묶음에 들어가도 됩니다. ↑↓로 순서를 바꾸고 [완료]를 누르면 저장됩니다.</p>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
        <section aria-label="묶음 목록" className="space-y-2">
          <ol className="space-y-1">{draft.map((bundle, index) => <li className="flex items-center gap-1" key={bundle.key}>
            <Button aria-current={bundle.key === activeKey} className="min-w-0 flex-1 justify-start truncate" onClick={() => { setOpenKey(bundle.key); setQuery(""); }} size="touch" type="button" variant="outline">
              <span className="truncate">{bundle.name.trim() || "(이름 없음)"}</span><span className="ml-auto shrink-0 text-xs font-normal text-slate-500">{bundle.productIds.length}</span></Button>
            <Button aria-label={`${bundle.name || "묶음"} 위로`} disabled={index === 0} onClick={() => setDraft(current => moveItem(current, index, -1))} size="icon" type="button" variant="ghost"><ArrowUp aria-hidden="true" className="h-4 w-4" /></Button>
            <Button aria-label={`${bundle.name || "묶음"} 아래로`} disabled={index === draft.length - 1} onClick={() => setDraft(current => moveItem(current, index, 1))} size="icon" type="button" variant="ghost"><ArrowDown aria-hidden="true" className="h-4 w-4" /></Button>
          </li>)}</ol>
          <Button className="w-full" disabled={draft.length >= STORE_BUNDLE_LIMIT} onClick={() => { const key = draftKey(); setDraft(current => [...current, { key, name: "", productIds: [] }]); setOpenKey(key); setQuery(""); }} size="touch" type="button" variant="outline">
            <Plus aria-hidden="true" className="h-4 w-4" />묶음 추가</Button>
        </section>
        {active ? <section aria-label="묶음 내용" className="min-w-0 space-y-3 rounded-lg border p-3">
          <div className="flex items-end gap-2">
            <label className="min-w-0 flex-1 text-sm font-semibold">묶음 이름
              <input autoFocus={!active.name} className="mt-1 block h-11 w-full rounded-md border border-slate-300 px-3 text-base font-normal" maxLength={STORE_BUNDLE_NAME_MAX}
                onChange={event => update(active.key, bundle => ({ ...bundle, name: event.target.value }))} placeholder="예: 냉장고" value={active.name} /></label>
            <Button className="text-rose-700" onClick={() => { setDraft(current => current.filter(bundle => bundle.key !== active.key)); setOpenKey(null); }} size="touch" type="button" variant="outline">
              <Trash2 aria-hidden="true" className="h-4 w-4" />묶음 삭제</Button>
          </div>
          {active.productIds.length ? <ol aria-label={`${active.name || "묶음"} 품목`} className="divide-y rounded-md border">{active.productIds.map((productId, index) => {
            const product = byId.get(productId);
            return <li className="flex items-center gap-1 px-2 py-1" key={productId}>
              <span className="w-6 shrink-0 text-right text-xs tabular-nums text-slate-500">{index + 1}</span>
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{product?.name ?? "지금 주문할 수 없는 품목"}</span>
                {product && <span className="block truncate text-xs text-slate-600">{[product.spec, product.unit].filter(Boolean).join(" · ")}</span>}</span>
              <Button aria-label={`${product?.name ?? "품목"} 위로`} disabled={index === 0} onClick={() => update(active.key, bundle => ({ ...bundle, productIds: moveItem(bundle.productIds, index, -1) }))} size="icon" type="button" variant="ghost"><ArrowUp aria-hidden="true" className="h-4 w-4" /></Button>
              <Button aria-label={`${product?.name ?? "품목"} 아래로`} disabled={index === active.productIds.length - 1} onClick={() => update(active.key, bundle => ({ ...bundle, productIds: moveItem(bundle.productIds, index, 1) }))} size="icon" type="button" variant="ghost"><ArrowDown aria-hidden="true" className="h-4 w-4" /></Button>
              <Button aria-label={`${product?.name ?? "품목"} 빼기`} onClick={() => update(active.key, bundle => ({ ...bundle, productIds: bundle.productIds.filter(id => id !== productId) }))} size="icon" type="button" variant="ghost"><X aria-hidden="true" className="h-4 w-4" /></Button>
            </li>;
          })}</ol> : <p className="rounded-md border border-dashed p-3 text-sm text-slate-600">아래에서 품목을 찾아 넣어 주세요.</p>}
          <div className="space-y-2">
            <SearchInput aria-label="묶음에 넣을 품목 찾기" className="w-full" onChange={setQuery} placeholder="넣을 품목 이름·규격 찾기" value={query} />
            {candidates.length > 0 && <ul className="grid gap-1 sm:grid-cols-2">{candidates.map(product => <li key={product.productId}>
              <Button className="w-full justify-start" onClick={() => update(active.key, bundle => ({ ...bundle, productIds: [...bundle.productIds, product.productId] }))} size="touch" type="button" variant="outline">
                <Plus aria-hidden="true" className="h-4 w-4 shrink-0" /><span className="truncate">{product.name}</span><span className="truncate text-xs font-normal text-slate-500">{product.spec}</span></Button>
            </li>)}</ul>}
          </div>
        </section> : <p className="rounded-lg border border-dashed p-4 text-sm text-slate-600">왼쪽에서 묶음을 고르거나 [묶음 추가]를 눌러 주세요.</p>}
      </div>
      {problem && <p className="text-sm font-semibold text-rose-700" role="alert">{problem}</p>}
      <div className="flex justify-end gap-2 border-t pt-3">
        <Button disabled={busy} onClick={onClose} size="touch" type="button" variant="outline">취소</Button>
        <Button disabled={busy} onClick={() => void save()} size="touch" type="button">{busy ? "저장 중" : "완료"}</Button>
      </div>
    </div>
  </Dialog>;
}
