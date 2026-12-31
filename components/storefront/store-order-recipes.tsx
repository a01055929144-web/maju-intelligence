"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2, X } from "lucide-react";
import { formatWon } from "@/domains/shared/money";
import { moveItem } from "@/domains/order/store-order-bundles";
import { recipeCategories, recipeOrderLines, storeRecipesProblem, STORE_RECIPE_CATEGORY_MAX, STORE_RECIPE_LIMIT, STORE_RECIPE_MULTIPLIERS,
  STORE_RECIPE_NAME_MAX, type StoreOrderRecipe } from "@/domains/order/store-order-recipes";
import { parseEditorNumber } from "@/lib/common-data-table";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { EmptyState } from "../ui/state";
import { SearchInput } from "../ui/search-input";
import { StoreChip } from "../ui/store/store-button";
import { storeOrderQuantityRule } from "./store-order-grid-card";

// 주문 탭에서는 한 번에 담고 편집을 눌러야 배수 조정과 원본 편집을 보여 준다.
// 장바구니에 담을 때 배수·재료별 수량은 이번 주문에만 들어가고 레시피 원본은 바뀌지 않는다.

export type RecipeProduct = { productId: string; name: string; spec: string; unit: string; unitPrice: number | null };

function QuantityField({ label, value, disabled, onChange }: { label: string; value: number; disabled?: boolean; onChange: (value: number) => void }) {
  const [draft, setDraft] = useState(String(value));
  const [shown, setShown] = useState(value);
  if (shown !== value) { setShown(value); setDraft(String(value)); }
  const [invalid, setInvalid] = useState(false);
  return <input aria-invalid={invalid || undefined} aria-label={label} disabled={disabled} inputMode="decimal" type="text" value={draft}
    className={`h-11 w-20 rounded-md border px-2 text-right text-base tabular-nums ${invalid ? "border-rose-500" : "border-slate-300"}`}
    onChange={event => {
      setDraft(event.target.value);
      const parsed = parseEditorNumber(event.target.value, storeOrderQuantityRule);
      setInvalid(!parsed.ok || !parsed.value);
      if (parsed.ok && parsed.value) onChange(parsed.value);
    }}
    onFocus={event => event.currentTarget.select()} />;
}

function recipeTotal(recipe: StoreOrderRecipe, byId: Map<string, RecipeProduct>) {
  let total = 0;
  for (const item of recipe.items) {
    const price = byId.get(item.productId)?.unitPrice;
    if (price == null) return null;
    total += price * item.quantity;
  }
  return Math.round(total);
}

export function StoreRecipeSection({ recipes, products, pricesVisible, busy, onAdd, onEdit }: {
  recipes: StoreOrderRecipe[]; products: RecipeProduct[]; pricesVisible: boolean; busy: boolean;
  onAdd: (lines: Array<{ productId: string; quantity: number }>) => void; onEdit: (recipeName: string | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [category, setCategory] = useState<string | null>(null);
  const [adjusting, setAdjusting] = useState<StoreOrderRecipe | null>(null);
  const byId = new Map(products.map(product => [product.productId, product]));
  const categories = recipeCategories(recipes);
  const shown = recipes.filter(recipe => category === null || recipe.category === category);
  if (!recipes.length) return <EmptyState message="아직 만든 레시피가 없습니다." description="김치찌개 세트처럼 메뉴 한 번 만들 때 쓰는 재료를 묶어 두면, 1배·2배로 한 번에 담을 수 있습니다."
    action={<Button onClick={() => onEdit(null)} type="button"><Plus aria-hidden="true" className="h-4 w-4" />레시피 만들기</Button>} />;
  return <section aria-label="레시피" className="space-y-3">
    <div className="flex items-center justify-between gap-2">
      <p className="text-sm text-slate-600">{editing ? "수량을 조정하거나 레시피를 고치세요." : "한 번 누르면 1배 분량을 담아요."}</p>
      <Button aria-expanded={editing} disabled={busy} onClick={() => setEditing(!editing)} size="touch" type="button" variant="link">{editing ? "완료" : "편집"}</Button>
    </div>
    {!editing ? <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{recipes.map(recipe => {
      const usable = recipe.items.filter(item => byId.has(item.productId));
      const total = pricesVisible ? recipeTotal(recipe, byId) : null;
      return <li className="min-w-0" key={recipe.name}>
        <Button aria-label={recipe.name + " 담기"} className="h-auto w-full justify-between gap-2 whitespace-normal py-2 text-left" disabled={busy || !usable.length}
          onClick={() => onAdd(recipeOrderLines({ ...recipe, items: usable }, 1))} size="touch" type="button" variant="outline">
          <span className="min-w-0 break-words">{recipe.name}<span className="block text-sm font-normal">{usable.length}/{recipe.items.length}품목{total !== null && " · " + formatWon(total)}</span></span>
          <span className="shrink-0">{usable.length ? "담기" : "담기 불가"}</span>
        </Button>
      </li>;
    })}</ul> : <>
    <div className="flex items-center gap-2 overflow-x-auto pb-1 text-sm md:flex-wrap md:overflow-visible">
      <StoreChip selected={category === null} onClick={() => setCategory(null)}>전체 {recipes.length}</StoreChip>
      {categories.map(name => <StoreChip key={name} selected={category === name} onClick={() => setCategory(name)}>{name}</StoreChip>)}
      <Button className="shrink-0" disabled={busy} onClick={() => onEdit(null)} size="touch" type="button" variant="outline"><Plus aria-hidden="true" className="h-4 w-4" />레시피 만들기</Button>
    </div>
    <p className="text-sm text-slate-600">1배 = 한 번 만들 때 쓰는 재료 분량(사장님이 정함). 배수·재료를 바꿔도 이번 주문에만 적용됩니다.</p>
    <ul className="grid gap-3 xl:grid-cols-2">{shown.map(recipe => {
      const total = pricesVisible ? recipeTotal(recipe, byId) : null;
      const usable = recipe.items.filter(item => byId.has(item.productId));
      return <li className="flex flex-col gap-3 rounded-lg border bg-white p-4" data-testid="store-recipe-card" key={recipe.name}>
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1"><h3 className="truncate text-base font-semibold">{recipe.name}</h3>
            <p className="text-sm text-slate-600">{[recipe.category, `구성 ${recipe.items.length}품목`, total !== null ? `1배 ${formatWon(total)}` : null].filter(Boolean).join(" · ")}</p></div>
          <Button aria-label={`${recipe.name} 고치기`} disabled={busy} onClick={() => onEdit(recipe.name)} size="icon" type="button" variant="ghost"><Pencil aria-hidden="true" className="h-4 w-4" /></Button>
        </div>
        <ul className="space-y-1 text-sm">{recipe.items.map(item => {
          const product = byId.get(item.productId);
          return <li className="flex justify-between gap-2" key={item.productId}>
            <span className="min-w-0 truncate">{product ? <>{product.name} <span className="text-slate-500">{product.spec}</span></> : <span className="text-slate-500">지금 주문할 수 없는 품목</span>}</span>
            <span className="shrink-0 tabular-nums">×{item.quantity}{product?.unit ?? ""}</span></li>;
        })}</ul>
        <div className="mt-auto grid grid-cols-2 gap-2">
          <Button disabled={busy || !usable.length} onClick={() => onAdd(recipeOrderLines({ ...recipe, items: usable }, 1))} size="touch" type="button" variant="outline">1배 담기</Button>
          <Button disabled={busy || !usable.length} onClick={() => setAdjusting({ ...recipe, items: usable })} size="touch" type="button" variant="accent">배수·재료 조정</Button>
        </div>
      </li>;
    })}</ul>
    </>}
    {adjusting && <RecipeAddDialog byId={byId} onAdd={lines => { onAdd(lines); setAdjusting(null); }} onClose={() => setAdjusting(null)} recipe={adjusting} />}
  </section>;
}

function RecipeAddDialog({ recipe, byId, onAdd, onClose }: {
  recipe: StoreOrderRecipe; byId: Map<string, RecipeProduct>; onAdd: (lines: Array<{ productId: string; quantity: number }>) => void; onClose: () => void;
}) {
  const [multiplier, setMultiplier] = useState(1);
  const [overrides, setOverrides] = useState<Record<string, number>>({});
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const lines = recipeOrderLines(recipe, multiplier, overrides, excluded);
  const edited = new Map(lines.map(line => [line.productId, line.edited]));
  return <Dialog fullScreenOnMobile onClose={onClose} title={`${recipe.name} 담기`}>
    <div className="space-y-4">
      <div><p className="text-sm font-semibold">배수</p>
        <div aria-label="배수" className="mt-1 flex flex-wrap gap-2" role="group">{STORE_RECIPE_MULTIPLIERS.map(value =>
          <StoreChip key={value} selected={multiplier === value} onClick={() => { setMultiplier(value); setOverrides({}); }}>{value}배</StoreChip>)}</div></div>
      <ul className="divide-y rounded-md border">{recipe.items.map(item => {
        const product = byId.get(item.productId);
        const off = excluded.has(item.productId);
        const quantity = overrides[item.productId] ?? Math.round(item.quantity * multiplier * 1000) / 1000;
        return <li className={`flex items-center gap-2 px-3 py-2 ${off ? "bg-slate-50 text-slate-400" : ""}`} key={item.productId}>
          <label className="flex min-h-11 min-w-0 flex-1 items-center gap-2">
            <input checked={!off} className="h-5 w-5 accent-teal-700" onChange={() => setExcluded(current => { const next = new Set(current); if (next.has(item.productId)) next.delete(item.productId); else next.add(item.productId); return next; })} type="checkbox" />
            <span className="min-w-0"><span className="block truncate font-medium">{product?.name}</span>
              <span className="block text-xs text-slate-500">{off ? "이번엔 뺌" : edited.get(item.productId) ? "수정됨" : `1배 ${item.quantity}${product?.unit ?? ""}`}</span></span>
          </label>
          <QuantityField disabled={off} label={`${product?.name ?? "재료"} 수량`} onChange={value => setOverrides(current => ({ ...current, [item.productId]: value }))} value={quantity} />
          <span className="w-8 truncate text-sm text-slate-600">{product?.unit}</span>
        </li>;
      })}</ul>
      <div className="flex justify-end gap-2 border-t pt-3">
        <Button onClick={onClose} size="touch" type="button" variant="outline">취소</Button>
        <Button disabled={!lines.length} onClick={() => onAdd(lines)} size="touch" type="button">장바구니에 담기 ({lines.length}품목)</Button>
      </div>
    </div>
  </Dialog>;
}

type DraftRecipe = StoreOrderRecipe & { key: string };
let draftSeq = 0;
const draftKey = () => `recipe-${++draftSeq}`;

/** 레시피 고치기: 이름·분류·재료(1배 수량)·순서, 레시피 삭제. [완료] = 매장의 레시피 전체를 한 번에 저장. */
export function StoreRecipeEditor({ recipes, products, focusName, busy, onClose, onSave }: {
  recipes: StoreOrderRecipe[]; products: RecipeProduct[]; focusName: string | null; busy: boolean;
  onClose: () => void; onSave: (recipes: StoreOrderRecipe[]) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<DraftRecipe[]>(() => {
    const current = recipes.map(recipe => ({ ...recipe, items: recipe.items.map(item => ({ ...item })), key: recipe.id ?? draftKey() }));
    return focusName === null ? [...current, { key: draftKey(), name: "", category: null, items: [] }] : current;
  });
  const [activeKey, setActiveKey] = useState<string | null>(() => focusName === null ? null : recipes.find(recipe => recipe.name === focusName)?.id ?? null);
  const [query, setQuery] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const byId = new Map(products.map(product => [product.productId, product]));
  const key = activeKey ?? draft.at(-1)?.key ?? null;
  const active = draft.find(recipe => recipe.key === key) ?? null;
  const update = (change: (recipe: DraftRecipe) => DraftRecipe) => setDraft(current => current.map(recipe => recipe.key === key ? change(recipe) : recipe));
  const search = query.trim().toLocaleLowerCase("ko-KR");
  const candidates = active && search ? products.filter(product => !active.items.some(item => item.productId === product.productId) &&
    [product.name, product.spec].some(value => value.toLocaleLowerCase("ko-KR").includes(search))).slice(0, 8) : [];
  async function save() {
    const cleaned = draft.map(({ name, category, items }) => ({ name: name.trim(), category: category?.trim() || null, items }));
    const issue = storeRecipesProblem(cleaned);
    if (issue) { setProblem(issue); return; }
    setProblem(null);
    if (await onSave(cleaned)) onClose();
  }
  return <Dialog fullScreenOnMobile onClose={onClose} size="lg" title="레시피 고치기">
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
        <section aria-label="레시피 목록" className="space-y-2">
          <ol className="space-y-1">{draft.map((recipe, index) => <li className="flex items-center gap-1" key={recipe.key}>
            <Button aria-current={recipe.key === key} className="min-w-0 flex-1 justify-start" onClick={() => { setActiveKey(recipe.key); setQuery(""); }} size="touch" type="button" variant="outline">
              <span className="truncate">{recipe.name.trim() || "(이름 없음)"}</span></Button>
            <Button aria-label={`${recipe.name || "레시피"} 위로`} disabled={index === 0} onClick={() => setDraft(current => moveItem(current, index, -1))} size="icon" type="button" variant="ghost"><ArrowUp aria-hidden="true" className="h-4 w-4" /></Button>
            <Button aria-label={`${recipe.name || "레시피"} 아래로`} disabled={index === draft.length - 1} onClick={() => setDraft(current => moveItem(current, index, 1))} size="icon" type="button" variant="ghost"><ArrowDown aria-hidden="true" className="h-4 w-4" /></Button>
          </li>)}</ol>
          <Button className="w-full" disabled={draft.length >= STORE_RECIPE_LIMIT} onClick={() => { const next = draftKey(); setDraft(current => [...current, { key: next, name: "", category: null, items: [] }]); setActiveKey(next); setQuery(""); }} size="touch" type="button" variant="outline">
            <Plus aria-hidden="true" className="h-4 w-4" />레시피 추가</Button>
        </section>
        {active ? <section aria-label="레시피 내용" className="min-w-0 space-y-3 rounded-lg border p-3">
          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_10rem_auto] sm:items-end">
            <label className="text-sm font-semibold">레시피 이름
              <input autoFocus={!active.name} className="mt-1 block h-11 w-full rounded-md border border-slate-300 px-3 text-base font-normal" maxLength={STORE_RECIPE_NAME_MAX}
                onChange={event => update(recipe => ({ ...recipe, name: event.target.value }))} placeholder="예: 김치찌개 세트" value={active.name} /></label>
            <label className="text-sm font-semibold">분류(선택)
              <input className="mt-1 block h-11 w-full rounded-md border border-slate-300 px-3 text-base font-normal" maxLength={STORE_RECIPE_CATEGORY_MAX}
                onChange={event => update(recipe => ({ ...recipe, category: event.target.value }))} placeholder="예: 찌개·국" value={active.category ?? ""} /></label>
            <Button className="text-rose-700" onClick={() => { setDraft(current => current.filter(recipe => recipe.key !== key)); setActiveKey(null); }} size="touch" type="button" variant="outline">
              <Trash2 aria-hidden="true" className="h-4 w-4" />삭제</Button>
          </div>
          {active.items.length ? <ol aria-label="재료(1배)" className="divide-y rounded-md border">{active.items.map((item, index) => {
            const product = byId.get(item.productId);
            return <li className="flex items-center gap-1 px-2 py-1" key={item.productId}>
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{product?.name ?? "지금 주문할 수 없는 품목"}</span>
                {product && <span className="block truncate text-xs text-slate-600">{product.spec}</span>}</span>
              <QuantityField label={`${product?.name ?? "재료"} 1배 수량`} onChange={value => update(recipe => ({ ...recipe, items: recipe.items.map(line => line.productId === item.productId ? { ...line, quantity: value } : line) }))} value={item.quantity} />
              <span className="w-8 truncate text-xs text-slate-600">{product?.unit}</span>
              <Button aria-label={`${product?.name ?? "재료"} 위로`} disabled={index === 0} onClick={() => update(recipe => ({ ...recipe, items: moveItem(recipe.items, index, -1) }))} size="icon" type="button" variant="ghost"><ArrowUp aria-hidden="true" className="h-4 w-4" /></Button>
              <Button aria-label={`${product?.name ?? "재료"} 빼기`} onClick={() => update(recipe => ({ ...recipe, items: recipe.items.filter(line => line.productId !== item.productId) }))} size="icon" type="button" variant="ghost"><X aria-hidden="true" className="h-4 w-4" /></Button>
            </li>;
          })}</ol> : <p className="rounded-md border border-dashed p-3 text-sm text-slate-600">아래에서 재료를 찾아 넣어 주세요. 수량은 1배(한 번 만들 때) 기준입니다.</p>}
          <SearchInput aria-label="레시피에 넣을 재료 찾기" className="w-full" onChange={setQuery} placeholder="재료 이름·규격 찾기" value={query} />
          {candidates.length > 0 && <ul className="grid gap-1 sm:grid-cols-2">{candidates.map(product => <li key={product.productId}>
            <Button className="w-full justify-start" onClick={() => update(recipe => ({ ...recipe, items: [...recipe.items, { productId: product.productId, quantity: 1 }] }))} size="touch" type="button" variant="outline">
              <Plus aria-hidden="true" className="h-4 w-4 shrink-0" /><span className="truncate">{product.name}</span><span className="truncate text-xs font-normal text-slate-500">{product.spec}</span></Button>
          </li>)}</ul>}
        </section> : <p className="rounded-lg border border-dashed p-4 text-sm text-slate-600">왼쪽에서 레시피를 고르거나 [레시피 추가]를 눌러 주세요.</p>}
      </div>
      {problem && <p className="text-sm font-semibold text-rose-700" role="alert">{problem}</p>}
      <div className="flex justify-end gap-2 border-t pt-3">
        <Button disabled={busy} onClick={onClose} size="touch" type="button" variant="outline">취소</Button>
        <Button disabled={busy} onClick={() => void save()} size="touch" type="button">{busy ? "저장 중" : "완료"}</Button>
      </div>
    </div>
  </Dialog>;
}
