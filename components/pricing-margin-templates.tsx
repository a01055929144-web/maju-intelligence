"use client";
import { InfoTooltip } from "@/components/info-tooltip";
import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { calculatePrice, PRICE_ROUNDING_UNITS } from "@/domains/pricing/price-rules";
import type { PriceState } from "@/domains/pricing/price-rules";
import { averageDeltaPercent, previewTemplate, suggestTemplateName, type MarginTemplate } from "@/domains/pricing/margin-template";
import { useConfirm } from "./ui/confirm-dialog";
import { Notice } from "./ui/notice";
import { ErrorState } from "./ui/state";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { CardButton } from "@/components/ui/card-button";
import { StatusBadge } from "@/components/ui/status-badge";
import { CommonDataTable } from "@/components/common-data-table";

// CC-19b: 카탈로그(가격 묶음) 선택·만들기·비교. 스위치(MARGIN_TEMPLATES)를 켠 회사에만 보인다.
type Template = { id: string; name: string; storeCount?: number; margin: number; rounding: number; hidePrices?: boolean; categories: { category: string; margin: number }[] };
const field = "h-10 rounded-md border border-slate-300 bg-white px-2 text-sm";
type CatalogRow = { id: string; name: string; margin: number; storeCount: number };
const asTemplate = (t: Template): MarginTemplate => ({ margin: t.margin, rounding: t.rounding, categories: t.categories, items: [] });

export function PricingMarginTemplates({ companyId, state }: { companyId: string; state: PriceState }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { confirm, confirmDialog } = useConfirm();
  const [templates, setTemplates] = useState<Template[]>([]);
  const [defaultStoreCount, setDefaultStoreCount] = useState(0);
  const [selected, setSelected] = useState<string>(""); // "" = 기본(회사 마진 규칙 그대로), "new" = 만드는 중
  const [draft, setDraft] = useState<Template | null>(null);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<"cards" | "table">("cards");
  const [byStores, setByStores] = useState(false); // 정렬: 매장 많은 순
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [priceVisibilityEnabled, setPriceVisibilityEnabled] = useState(false);

  const call = useCallback(async (payload?: Record<string, unknown>) => {
    const response = await fetch(payload ? "/api/margin-templates" : `/api/margin-templates?${new URLSearchParams({ companyId })}`, payload ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ companyId, ...payload }) } : { cache: "no-store" });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.message || "처리하지 못했습니다.");
    return body as { id?: string; defaultStoreCount: number; priceVisibilityEnabled: boolean; templates: Template[] };
  }, [companyId]);
  const applyList = useCallback((result: { defaultStoreCount: number; priceVisibilityEnabled: boolean; templates: Template[] }) => { setTemplates(result.templates); setDefaultStoreCount(result.defaultStoreCount ?? 0); setPriceVisibilityEnabled(result.priceVisibilityEnabled === true); }, []);
  useEffect(() => { void call().then(applyList).catch((e) => setError(e instanceof Error ? e.message : "불러오지 못했습니다.")); }, [applyList, call]);

  const current = templates.find((t) => t.id === selected) ?? null;
  useEffect(() => { setDraft(current ? { ...current, categories: current.categories.map((c) => ({ ...c })) } : null); }, [current]);
  // 카탈로그 추가는 이름만: 지금 기본 마진 규칙을 그대로 복사해 만들고, 분류 마진은 만든 뒤 상세에서 고친다.
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  async function createByName() {
    setBusy(true); setError(""); setMessage("");
    try {
      const categories = state.categories.flatMap((link) => { const group = state.groups.find((g) => g.id === link.groupId); return group ? [{ category: link.category, margin: group.margin }] : []; });
      const result = await call({ action: "save", name: newName.trim(), margin: state.defaultMargin, rounding: state.defaultRounding, categories });
      applyList(result); setSelected(result.id || ""); setAdding(false); setNewName(""); setMessage("카탈로그를 만들었습니다. 아래에서 분류 마진을 고쳐 보세요.");
    } catch (e) { setError(e instanceof Error ? e.message : "만들지 못했습니다."); }
    finally { setBusy(false); }
  }
  async function save() {
    if (!draft) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await call({ action: "save", ...(draft.id ? { id: draft.id } : {}), name: draft.name, margin: draft.margin, rounding: draft.rounding, ...(priceVisibilityEnabled ? { hidePrices: draft.hidePrices === true } : {}), categories: draft.categories });
      applyList(result); setSelected(result.id || ""); setMessage("카탈로그를 저장했습니다.");
    } catch (e) { setError(e instanceof Error ? e.message : "저장하지 못했습니다."); }
    finally { setBusy(false); }
  }
  async function archive() {
    if (!current || !(await confirm({ title: "카탈로그 보관", body: `"${current.name}" 카탈로그를 보관할까요? 이 카탈로그를 쓰는 매장가 있으면 보관되지 않습니다.`, confirmLabel: "보관", tone: "default" }))) return;
    setBusy(true); setError(""); setMessage("");
    try { const result = await call({ action: "archive", id: current.id }); applyList(result); setSelected(""); setMessage("카탈로그를 보관했습니다."); }
    catch (e) { setError(e instanceof Error ? e.message : "보관하지 못했습니다."); }
    finally { setBusy(false); }
  }

  const shown = useMemo(() => (byStores ? [...templates].sort((a, b) => (b.storeCount ?? 0) - (a.storeCount ?? 0)) : templates), [templates, byStores]);
  const avg = useMemo(() => new Map(templates.map((tp) => [tp.id, averageDeltaPercent(asTemplate(tp), state.items)])), [templates, state.items]);
  const avgLabel = (id: string) => { const v = avg.get(id); return v === null || v === undefined ? "-" : `${v > 0 ? "+" : ""}${v}%`; };
  const roundingSample = useMemo(() => { try { return draft ? calculatePrice(1833, draft.margin, draft.rounding) : null; } catch { return null; } }, [draft]);
  const preview = useMemo(() => (draft ? previewTemplate({ margin: draft.margin, rounding: draft.rounding, categories: draft.categories, items: [] }, state.items) : { changed: 0, average: null }), [draft, state.items]);
  const majors = useMemo(() => Array.from(new Set(state.items.map((i) => i.category.split(">")[0].trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, "ko")), [state.items]);
  const showPrices = (catalog: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("view", "prices");
    params.set("catalog", catalog);
    router.push(`${pathname}?${params.toString()}`, { scroll: false });
  };

  return <section aria-label="카탈로그" className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
    {confirmDialog}
    <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
      <div aria-label="보기" className="inline-flex gap-1" role="group">{(["cards", "table"] as const).map((v) => <Chip aria-pressed={view === v} key={v} onClick={() => setView(v)} selected={view === v} type="button">{v === "cards" ? "카드" : "표"}</Chip>)}</div>
      <Chip aria-pressed={byStores} selected={byStores} onClick={() => setByStores(!byStores)} type="button">매장 많은 순</Chip>
    </div>
    {view === "table" ? <div className="rounded-lg border border-slate-200">
      <CommonDataTable<CatalogRow> phoneCards="compact"
        columns={[
          { key: "name", label: "카탈로그", value: (r) => r.name, sortable: true, searchable: true, render: (r) => <span className="inline-flex items-center gap-1.5"><Button aria-pressed={selected === r.id} className={`font-bold ${selected === r.id ? "text-teal-700" : "text-slate-900"}`} onClick={() => setSelected(r.id)} size="inline" type="button" variant="link">{r.name}</Button>{r.id === "" ? <StatusBadge tone="active">기본</StatusBadge> : null}</span> },
          { key: "margin", label: "기본 마진", value: (r) => r.margin, align: "right", sortable: true, render: (r) => `${r.margin}%` },
          { key: "items", label: "품목", value: () => state.items.length, align: "right", render: () => state.items.length.toLocaleString("ko-KR") },
          { key: "stores", label: "매장", value: (r) => r.storeCount, align: "right", sortable: true, render: (r) => r.storeCount.toLocaleString("ko-KR") },
          { key: "delta", label: "기본 대비", value: (r) => (r.id ? avgLabel(r.id) : "-"), align: "right" }
        ]}
        emptyMessage="카탈로그가 없습니다."
        filename="카탈로그.csv"
        rowKey={(r) => r.id || "default"}
        rows={[{ id: "", name: "기본 카탈로그", margin: state.defaultMargin, storeCount: defaultStoreCount }, ...shown.map((tp) => ({ id: tp.id, name: tp.name, margin: tp.margin, storeCount: tp.storeCount ?? 0 }))]}
        selectable={false}
        settingsKey="pricing-margin-templates"
      />
    </div> : null}
    <div className={`grid gap-2 sm:grid-cols-2 xl:grid-cols-4 ${view === "table" ? "hidden" : ""}`} role="group" aria-label="카탈로그 선택">
      <CardButton aria-pressed={selected === ""}  onClick={() => setSelected("")} type="button">
        <span className="flex items-center gap-2"><b className="text-sm">기본 카탈로그</b><span className="rounded bg-teal-700 px-1.5 py-0.5 text-xs font-bold text-white">기본</span></span>
        <span className="mt-1 block text-xs text-slate-500">품목 {state.items.length.toLocaleString("ko-KR")}개 · 매장 {defaultStoreCount.toLocaleString("ko-KR")}곳</span>
        <span className="mt-1 block text-xs font-semibold text-teal-800">새 매장은 항상 기본 카탈로그로 시작합니다.</span>
      </CardButton>
      {shown.map((t) => <div className={`rounded-lg border p-3 ${selected === t.id ? "border-teal-700 bg-teal-50 ring-1 ring-teal-700" : "border-slate-200"}`} key={t.id}>
        <button aria-pressed={selected === t.id} className="w-full text-left" onClick={() => setSelected(t.id)} type="button">
          <span className="flex items-center gap-1.5"><b className="block min-w-0 flex-1 truncate text-sm">{t.name}</b>{priceVisibilityEnabled && t.hidePrices ? <StatusBadge tone="neutral">단가 숨김</StatusBadge> : null}</span>
          <span className="mt-1 flex flex-wrap gap-1 text-xs font-bold text-slate-700"><span className="rounded bg-slate-100 px-1.5 py-0.5">기본 {t.margin}%</span>{t.categories.slice(0, 3).map((c) => <span className="rounded bg-slate-100 px-1.5 py-0.5" key={c.category}>{c.category.split(">").pop()?.trim()} {c.margin}%</span>)}{t.categories.length > 3 ? <span className="px-1 py-0.5 text-slate-500">+{t.categories.length - 3}</span> : null}</span>
          <span className="mt-1 block text-xs text-slate-500">품목 {state.items.length.toLocaleString("ko-KR")}개 · 매장 {(t.storeCount ?? 0).toLocaleString("ko-KR")}곳 · 기본 대비 {avgLabel(t.id)}</span>
        </button>
        <Button className="mt-2 min-h-11 text-xs" size="inline" variant="link" onClick={() => showPrices(t.id)} type="button">판매가 보기</Button>
      </div>)}
      {adding ? <form className="flex min-h-[44px] items-center gap-1 rounded-lg border border-dashed border-teal-700 px-2" onSubmit={(e) => { e.preventDefault(); void createByName(); }}>
        <input aria-label="새 카탈로그 이름" autoFocus className="h-9 min-w-0 flex-1 rounded border border-slate-300 px-2 text-sm" maxLength={60} onChange={(e) => setNewName(e.target.value)} placeholder="카탈로그 이름" value={newName} />
        <button className="maju-button-primary h-9 px-3 text-sm" disabled={busy || !newName.trim()} type="submit">만들기</button>
        <Button size="sm" variant="ghost" onClick={() => { setAdding(false); setNewName(""); }} type="button">취소</Button>
      </form> : <button className="min-h-[44px] rounded-full border border-dashed border-teal-700 px-4 text-sm font-bold text-teal-800" onClick={() => setAdding(true)} type="button">+ 새 카탈로그</button>}
    </div>
    {error ? <ErrorState message={error} /> : null}
    {message ? <Notice kind="success">{message}</Notice> : null}
    {selected === "" ? <p className="flex items-center gap-1 text-sm font-bold text-slate-700">기본 카탈로그 <InfoTooltip size="sm" text="기본은 지금 쓰는 회사 마진 규칙(아래 탭)입니다. 도매·VIP처럼 매장마다 다른 마진이 필요하면 새 카탈로그를 만드세요. 카탈로그에 없는 값은 그 카탈로그의 기본 마진으로 계산합니다." /></p> : null}
    {draft ? <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="text-sm font-bold">이름<input aria-label="카탈로그 이름" className={`${field} mt-1 w-full`} maxLength={60} onChange={(e) => setDraft({ ...draft, name: e.target.value })} required value={draft.name} /></label>
        <label className="text-sm font-bold">기본 마진(%)<input aria-label="카탈로그 기본 마진" className={`${field} mt-1 w-full text-right`} max="1000" min="0" onChange={(e) => setDraft({ ...draft, margin: Number(e.target.value) })} required step="0.01" type="number" value={draft.margin} /></label>
        <label className="text-sm font-bold">끝자리 올림<select className={`${field} mt-1 w-full`} onChange={(e) => setDraft({ ...draft, rounding: Number(e.target.value) })} value={draft.rounding}>{PRICE_ROUNDING_UNITS.map((v) => <option key={v} value={v}>{v}원 단위 올림</option>)}</select></label>
        {roundingSample !== null && <p className="text-sm">예시: 매입가 1,833원 → {roundingSample.toLocaleString("ko-KR")}원</p>}
      </div>
      {priceVisibilityEnabled ? <label className="flex min-h-11 items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm font-bold">
        <input checked={draft.hidePrices === true} className="h-5 w-5" onChange={(event) => setDraft({ ...draft, hidePrices: event.target.checked })} type="checkbox" />
        <span>이 카탈로그 매장에 단가 숨김<span className="mt-0.5 block text-xs font-normal text-slate-600">이 카탈로그 매장은 모든 화면에서 단가·주문 금액을 보지 않습니다(이미 보낸 문서 포함, 즉시 적용).</span></span>
      </label> : null}
      <div className="space-y-1" aria-label="분류별 마진">
        <p className="flex items-center gap-1 text-sm font-bold">대분류 마진 <InfoTooltip size="sm" text="가격은 이 순서로 정해집니다: 행사 → 매장 개별·견적 수락 가격 → 고정 가격·품목 마진 → 카탈로그 대분류 → 분류 → 기본 마진. 비워 두면 기본 마진을 따라갑니다." /></p>
        <div aria-label="대분류 마진" className="grid gap-1.5 sm:grid-cols-2 xl:grid-cols-3">{majors.map((major) => { const entry = draft.categories.find((c) => c.category === major); return <label className="flex items-center gap-2 rounded border border-slate-200 px-2 py-1 text-sm" key={major}><span className="min-w-0 flex-1 truncate font-semibold">{major}</span>
          <input aria-label={`${major} 대분류 마진`} className={`${field} h-8 w-20 text-right`} max="1000" min="0" onChange={(e) => setDraft({ ...draft, categories: e.target.value === "" ? draft.categories.filter((c) => c.category !== major) : entry ? draft.categories.map((c) => (c.category === major ? { ...c, margin: Number(e.target.value) } : c)) : [...draft.categories, { category: major, margin: Number(e.target.value) }] })} placeholder={`기본 ${draft.margin}`} step="0.01" type="number" value={entry ? entry.margin : ""} />%</label>; })}</div>
        <p className="text-sm font-bold">분류별 마진 {draft.categories.length}개</p>
        <p aria-live="polite" className="rounded bg-slate-50 px-2 py-1 text-xs text-slate-700" role="status">미리보기: 기본 판매가와 달라지는 품목 {preview.changed.toLocaleString("ko-KR")}개{preview.average === null ? "" : ` · 평균 ${preview.average > 0 ? "+" : ""}${preview.average}%`}{!draft.name.trim() && suggestTemplateName(draft.categories) ? <> · <Button size="inline" variant="link" onClick={() => setDraft({ ...draft, name: suggestTemplateName(draft.categories) })} type="button">이름 제안 &quot;{suggestTemplateName(draft.categories)}&quot; 쓰기</Button></> : null}</p>
        {draft.categories.map((c, index) => <div className="flex items-center gap-2" key={c.category}>
          <span className="min-w-0 flex-1 break-words text-sm">{c.category}<span className="ml-2 text-xs text-slate-500">기본 {state.defaultMargin}% → {c.margin - state.defaultMargin > 0 ? "+" : ""}{Math.round((c.margin - state.defaultMargin) * 100) / 100}%p</span></span>
          <input aria-label={`${c.category} 마진`} className={`${field} w-24 text-right`} max="1000" min="0" onChange={(e) => setDraft({ ...draft, categories: draft.categories.map((x, i) => (i === index ? { ...x, margin: Number(e.target.value) } : x)) })} step="0.01" type="number" value={c.margin} />%
          <Button aria-label={`${c.category} 빼기`} className="text-rose-700" size="touch" variant="ghost" onClick={() => setDraft({ ...draft, categories: draft.categories.filter((_, i) => i !== index) })} type="button">빼기</Button>
        </div>)}
        <AddCategory known={Array.from(new Set(state.items.map((i) => i.category).filter(Boolean)))} taken={draft.categories.map((c) => c.category)} onAdd={(category) => setDraft({ ...draft, categories: [...draft.categories, { category, margin: draft.margin }] })} />
      </div>
      <div className="flex flex-wrap gap-2">
        <button className="maju-button-primary min-h-[44px] px-4" disabled={busy || !draft.name.trim()} type="submit">카탈로그 저장</button>
        {current ? <Button size="touch" variant="danger" disabled={busy} onClick={() => void archive()} type="button">보관</Button> : null}
      </div>
    </form> : null}
  </section>;
}

function AddCategory({ known, taken, onAdd }: { known: string[]; taken: string[]; onAdd: (category: string) => void }) {
  const [value, setValue] = useState("");
  const options = known.filter((c) => !taken.includes(c)).sort((a, b) => a.localeCompare(b, "ko"));
  return <div className="flex items-center gap-2"><select aria-label="분류 추가" className={`${field} min-w-0 flex-1`} onChange={(e) => setValue(e.target.value)} value={value}><option value="">분류 추가…</option>{options.map((c) => <option key={c} value={c}>{c}</option>)}</select>
    <Button variant="outline" disabled={!value} onClick={() => { onAdd(value); setValue(""); }} type="button">추가</Button></div>;
}
