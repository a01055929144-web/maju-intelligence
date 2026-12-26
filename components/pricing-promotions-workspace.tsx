"use client";
import { IconActionButton } from "@/components/ui/icon-action-button";
import { ListRowButton } from "@/components/ui/list-row-button";
import { Notice } from "@/components/ui/notice";
import { useCallback, useEffect, useMemo, useState } from "react";
import { documentRequest } from "@/lib/pricing/document-client";
import { koreaDay, type CatalogChoice, type Promotion } from "@/domains/pricing/document";
import { CommonDataTable, type CommonTableColumn } from "./common-data-table";
import { discountPercent, regularPrice } from "@/domains/pricing/promotion-display";
import { Tabs } from "./ui/tabs";
import { PricingPromotionBasket } from "./pricing-promotion-basket";
import { filterIndex, type IndexItem } from "@/domains/pricing/catalog-filter";
import { buildFolderTree, toFolderOrder, type FolderOrder } from "@/domains/pricing/category-tree";
import { inFolder } from "@/domains/pricing/margin-tree";
import { audienceLabel, type Audience, type AudienceSummary, type AudienceTarget } from "@/domains/pricing/promotion-audience";
import { formatWon } from "@/domains/shared/money";
import { useConfirm } from "./ui/confirm-dialog";
import { SearchInput } from "./ui/search-input";
import { Button } from "./ui/button";
import { Chip } from "@/components/ui/chip";

// CC-20: 행사·임박 독립 화면. 데이터·명령은 기존 pricing_promotions API(documentRequest) 그대로, DB 변경 없음.
type Kind = "행사" | "임박";
type Status = "active" | "upcoming" | "ended";
type AudienceCustomer = { id: string; name: string; manager?: string; vehicle?: string };
const field = "h-10 w-full rounded-md border border-slate-300 bg-white px-2 text-sm";

function statusOf(x: Promotion, today: string): Status {
  if (today > x.endsOn || x.stock === 0) return "ended";
  return today < x.startsOn ? "upcoming" : "active";
}

// CC-30c: audienceEnabled(PROMOTION_AUDIENCE, 기본 OFF)일 때만 "대상" 열과 서랍의 노출 대상 고르기가 보인다. 29b SQL 적용 뒤에 켠다.
export function PricingPromotionsWorkspace({ companyId, manager, userKey, audienceEnabled = false }: { companyId: string; manager: boolean; userKey: string; audienceEnabled?: boolean }) {
  const [rows, setRows] = useState<Promotion[]>([]);
  const [kind, setKind] = useState<Kind>("행사");
  const [status, setStatus] = useState<Status | "all">("active");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [drawer, setDrawer] = useState<{ promo: Promotion | null } | null>(null);
  const [basketOpen, setBasketOpen] = useState(false);
  const [audiences, setAudiences] = useState<Record<string, AudienceSummary>>({});
  const [bulkDates, setBulkDates] = useState<{ ids: string[]; total: number; startsOn: string; endsOn: string; busy: boolean; error: string } | null>(null);
  const today = koreaDay();

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      setRows((await documentRequest<Promotion[]>(companyId, "promotions")).result);
      if (audienceEnabled) {
        const res = await fetch(`/api/promotion-audience?${new URLSearchParams({ companyId })}`, { cache: "no-store" });
        if (res.ok) setAudiences(Object.fromEntries(((await res.json()) as { summary: AudienceSummary[] }).summary.map((x) => [x.promotionId, x])));
      }
    }
    catch (e) { setError(e instanceof Error ? e.message : "불러오지 못했습니다."); }
    finally { setLoading(false); }
  }, [companyId, audienceEnabled]);
  useEffect(() => { void load(); }, [load]);

  // 상품관리 줄 메뉴에서 오는 주소: ?new=행사|임박&productId=… → 서랍을 상품 채운 상태로 연다.
  const [presetProduct, setPresetProduct] = useState("");
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const wanted = query.get("new");
    // CC-35-2: 견적서·단가표의 "행사·임박 상품 등록"이 ?add=1로 열면 등록 서랍을 바로 연다.
    if (manager && query.get("add") === "1") { setBasketOpen(true); return; }
    if (manager && (wanted === "행사" || wanted === "임박")) { setKind(wanted); setPresetProduct(query.get("productId") || ""); setDrawer({ promo: null }); }
  }, [manager]);

  const ofKind = useMemo(() => rows.filter((x) => x.badge === kind), [rows, kind]);
  const count = (s: Status) => ofKind.filter((x) => statusOf(x, today) === s).length;
  const visible = ofKind.filter((x) => status === "all" || statusOf(x, today) === status);
  const dateLabel = kind === "임박" ? "유통기한" : "기간";

  async function saveBulkDates() {
    if (!bulkDates || bulkDates.busy) return;
    if (!bulkDates.startsOn || !bulkDates.endsOn || bulkDates.startsOn > bulkDates.endsOn) {
      setBulkDates({ ...bulkDates, error: "시작일과 종료일을 올바르게 입력해 주세요." }); return;
    }
    setBulkDates({ ...bulkDates, busy: true, error: "" });
    const failed: string[] = [];
    for (const id of bulkDates.ids) {
      const promo = rows.find((row) => row.id === id);
      if (!promo || promo.cost === undefined || promo.margin === undefined) { failed.push(id); continue; }
      try {
        await documentRequest(companyId, "save-promotion", {
          id: promo.id, expected: promo.revision,
          content: { productId: promo.productId, name: promo.name, displayName: promo.displayName,
            startsOn: bulkDates.startsOn, endsOn: bulkDates.endsOn, cost: promo.cost, margin: promo.margin,
            stock: promo.stock, perStoreLimit: promo.perStoreLimit, allowSheet: promo.allowSheet, badge: promo.badge, taxType: promo.taxType },
        }, true);
      } catch { failed.push(id); }
    }
    await load();
    if (failed.length) {
      setBulkDates({ ...bulkDates, ids: failed, busy: false, error: `${bulkDates.ids.length - failed.length}개 반영 · ${failed.length}개 실패. 실패한 항목만 다시 시도할 수 있습니다.` });
    } else {
      setBulkDates(null); setMessage(`${bulkDates.total}개 ${kind} 기간을 변경했습니다.`);
    }
  }

  if (basketOpen) return <PricingPromotionBasket audienceEnabled={audienceEnabled} companyId={companyId} kind={kind}
    onClose={() => setBasketOpen(false)} onSaved={(text) => { setBasketOpen(false); setMessage(text); void load(); }} />;
  if (drawer) return <PromotionDrawer audienceEnabled={audienceEnabled} companyId={companyId} initialAudience={drawer.promo ? audiences[drawer.promo.id]?.audience ?? "all" : "all"} kind={kind}
    onClose={() => setDrawer(null)} onSaved={(text) => { setDrawer(null); setMessage(text); void load(); }} preset={presetProduct} promo={drawer.promo} />;

  const columns: CommonTableColumn<Promotion>[] = [
    { key: "name", label: "상품", value: (x) => x.displayName || x.name, sortable: true },
    { key: "regular", label: "정상가", value: (x) => regularPrice(x), align: "right", render: (x) => { const r = regularPrice(x); return r === null ? "-" : formatWon(r); } },
    { key: "price", label: kind === "임박" ? "처분가" : "행사가", value: (x) => x.price, align: "right", sortable: true, render: (x) => formatWon(x.price) },
    { key: "discount", label: "할인율", value: (x) => discountPercent(x), align: "right", sortable: true, render: (x) => { const d = discountPercent(x); return d === null ? "-" : `${d}%`; } },
    { key: "period", label: dateLabel, value: (x) => (kind === "임박" ? x.endsOn : `${x.startsOn} ~ ${x.endsOn}`), sortable: true },
    { key: "stock", label: "남은 수량", value: (x) => x.stock ?? "제한 없음", align: "right" },
    ...(audienceEnabled ? [{ key: "audience", label: "대상", value: (x: Promotion) => audienceLabel(audiences[x.id]) }] : []),
    { key: "status", label: "상태", value: (x) => ({ active: "진행 중", upcoming: "예정", ended: "끝남" })[statusOf(x, today)] },
    ...(manager ? [{ key: "edit", label: "관리", value: () => "", render: (x: Promotion) => <IconActionButton action="edit" label={`${x.name || "행사"} 수정`} onClick={() => { setPresetProduct(""); setDrawer({ promo: x }); }} /> }] : []),
  ];

  return <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <Tabs ariaLabel="행사·임박" items={[{ id: "행사", label: "행사" }, { id: "임박", label: "임박" }]} onChange={(id) => { setBulkDates(null); setKind(id as Kind); }} value={kind} />
      {manager ? <button className="maju-button-primary min-h-[44px] px-4" onClick={() => setBasketOpen(true)} type="button">+ {kind} 상품 담기</button> : null}
    </div>
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="상태">
      {([["active", "진행 중"], ["upcoming", "예정"], ["ended", "끝남"], ["all", "전체"]] as const).map(([id, label]) =>
        <Chip aria-pressed={status === id} selected={status === id} key={id} onClick={() => setStatus(id)} type="button">{label}{id === "all" ? ` ${ofKind.length}` : ` ${count(id)}`}</Chip>)}
    </div>
    {message ? <Notice kind="success">{message}</Notice> : null}
    {bulkDates ? <section aria-label={`${kind} 기간 일괄 변경`} className="space-y-3 rounded-lg border border-teal-200 bg-teal-50 p-4">
      <div><h2 className="font-black">선택 {bulkDates.ids.length}개 기간 변경</h2><p className="text-sm text-slate-600">가격·대상·재고는 그대로 두고 시작일과 종료일만 변경합니다.</p></div>
      {bulkDates.error ? <Notice kind="error">{bulkDates.error}</Notice> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-bold">시작일<input className={`${field} mt-1`} onChange={(event) => setBulkDates({ ...bulkDates, startsOn: event.target.value, error: "" })} type="date" value={bulkDates.startsOn} /></label>
        <label className="text-sm font-bold">{kind === "임박" ? "유통기한(그날 종료)" : "종료일"}<input className={`${field} mt-1`} onChange={(event) => setBulkDates({ ...bulkDates, endsOn: event.target.value, error: "" })} type="date" value={bulkDates.endsOn} /></label>
      </div>
      <div className="flex flex-wrap gap-2"><Button disabled={bulkDates.busy} onClick={() => void saveBulkDates()} type="button">{bulkDates.error.includes("실패") ? "실패 항목 다시 시도" : "기간 변경"}</Button><Button disabled={bulkDates.busy} onClick={() => setBulkDates(null)} type="button" variant="outline">취소</Button></div>
    </section> : null}
    <CommonDataTable bulkActions={manager ? [{ label: "선택 기간 변경", onClick: (ids) => setBulkDates({ ids, total: ids.length, startsOn: "", endsOn: "", busy: false, error: "" }) }] : undefined} columns={columns} emptyMessage={`${status === "all" ? "" : "해당 상태의 "}${kind} 상품이 없습니다.`} error={error || null} filename={`${kind}.csv`} key={`${kind}:${status}`} loading={loading} phoneCards rowKey={(x) => x.id} rows={visible} settingsKey={`promotions-${kind}:${userKey}`} />
  </div>;
}

function PromotionDrawer({ audienceEnabled, companyId, initialAudience, kind, onClose, onSaved, preset, promo }: { audienceEnabled: boolean; companyId: string; initialAudience: Audience; kind: Kind; onClose: () => void; onSaved: (text: string) => void; preset: string; promo: Promotion | null }) {
  const { confirm, confirmDialog } = useConfirm();
  const today = koreaDay();
  const [choices, setChoices] = useState<CatalogChoice[]>([]);
  // CC-26: 상품 고르기에 분류 폴더 필터(상품관리와 같은 폴더·순서). 폴더 목록을 못 읽으면 폴더 칸만 숨기고 검색은 그대로 쓴다.
  const [index, setIndex] = useState<IndexItem[]>([]);
  const [folderOrder, setFolderOrder] = useState<FolderOrder>(new Map());
  const [folder, setFolder] = useState("");
  const [query, setQuery] = useState("");
  const [productId, setProductId] = useState(promo?.productId || preset);
  const [productTax, setProductTax] = useState<CatalogChoice["taxType"] | null>(null);
  const [taxType, setTaxType] = useState<CatalogChoice["taxType"]>(promo?.taxType || "unknown");
  const [taxLoading, setTaxLoading] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setProductTax(null);
    setTaxLoading(false);
    if (!promo) setTaxType("unknown");
    if (!productId) return;
    setTaxLoading(true);
    void documentRequest<{ items: CatalogChoice[] }>(companyId, "catalog", { productIds: [productId] }).then(({ result }) => {
      if (cancelled) return;
      const item = result.items.find(item => item.id === productId);
      setProductTax(item?.taxType || "unknown");
      if (!promo) setTaxType(item?.taxType || "unknown");
    }).catch(() => { if (!cancelled) setError("원상품 세금 구분을 불러오지 못했습니다. 창을 닫고 다시 열어 주세요."); })
      .finally(() => { if (!cancelled) setTaxLoading(false); });
    return () => { cancelled = true; };
  }, [companyId, productId, promo]);
  // 고른 상품 이름을 기억한다: 고른 뒤 폴더·검색어를 바꾸면 목록에서 사라져 이름이 빈 값으로 저장되던 문제.
  const [pickedName, setPickedName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [more, setMore] = useState(false);
  const [aud, setAud] = useState<Audience>(initialAudience);
  const [customers, setCustomers] = useState<AudienceCustomer[]>([]);
  const [templateIds, setTemplateIds] = useState<string[]>([]);
  const [templates, setTemplates] = useState<Array<{ id: string; name: string }>>([]);
  const [gradeIds, setGradeIds] = useState<string[]>([]);
  const [grades, setGrades] = useState<Array<{ id: string; name: string }>>([]);
  const [found, setFound] = useState<AudienceCustomer[]>([]);
  const [storeQuery, setStoreQuery] = useState("");
  const [managerFilter, setManagerFilter] = useState("");
  const [vehicleFilter, setVehicleFilter] = useState("");
  const [audienceFilters, setAudienceFilters] = useState<{ managers: string[]; vehicles: string[] }>({ managers: [], vehicles: [] });
  const audienceCall = async (query: Record<string, string>) => {
    const res = await fetch(`/api/promotion-audience?${new URLSearchParams({ companyId, ...query })}`, { cache: "no-store" });
    const data = await res.json().catch(() => ({})) as { message?: string; templates?: Array<{ id: string; name: string }>; grades?: Array<{ id: string; name: string }>; customers?: AudienceCustomer[]; filters?: { managers: string[]; vehicles: string[] }; selected?: { customers: AudienceCustomer[]; templateIds: string[]; gradeIds?: string[] } | null };
    if (!res.ok) throw new Error(data.message || "노출 대상을 불러오지 못했습니다.");
    return data;
  };
  useEffect(() => {
    if (!audienceEnabled) return;
    audienceCall({ filters: "1", ...(promo && initialAudience !== "all" ? { promotionId: promo.id } : {}) }).then((data) => {
      setTemplates(data.templates ?? []); setGrades(data.grades ?? []);
      setAudienceFilters(data.filters ?? { managers: [], vehicles: [] });
      if (data.selected) { setCustomers(data.selected.customers); setTemplateIds(data.selected.templateIds); setGradeIds(data.selected.gradeIds ?? []); }
    }).catch((e) => setError(e instanceof Error ? e.message : "노출 대상을 불러오지 못했습니다."));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const searchStores = async (q: string, manager = managerFilter, vehicle = vehicleFilter) => {
    setStoreQuery(q);
    if (!q.trim() && !manager && !vehicle) return setFound([]);
    try { setFound((await audienceCall({ ...(q.trim() ? { q } : {}), ...(manager ? { manager } : {}), ...(vehicle ? { vehicle } : {}) })).customers ?? []); }
    catch (e) { setError(e instanceof Error ? e.message : "매장을 찾지 못했습니다."); }
  };
  const search = async (q: string) => {
    try { setChoices((await documentRequest<{ items: CatalogChoice[] }>(companyId, "catalog", { search: q })).result.items); }
    catch (e) { setError(e instanceof Error ? e.message : "상품을 찾지 못했습니다."); }
  };
  useEffect(() => { void search(""); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const q = new URLSearchParams({ companyId });
    void fetch(`/api/pricing-documents/catalog-index?${q}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : { items: [] })).then((b: { items?: IndexItem[] }) => setIndex(b.items ?? [])).catch(() => setIndex([]));
    void fetch(`/api/price-sheets/folder-order?${q}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : { folders: [] })).then((b: { folders?: Array<{ path: string; sortOrder: number }> }) => setFolderOrder(toFolderOrder(b.folders ?? []))).catch(() => setFolderOrder(new Map()));
  }, [companyId]);
  const tree = useMemo(() => buildFolderTree(index.flatMap((item) => (item.category ? [item.category] : [])), folderOrder), [index, folderOrder]);
  // 폴더를 고르면 그 폴더(하위 포함) 상품 중 검색어에 맞는 것을 보여 준다(한 번에 300개까지).
  const options = useMemo<Array<{ id: string; name: string }>>(() => folder
    ? filterIndex(index.filter((item) => inFolder(item.category || "", folder)), { all: query, code: "", name: "", spec: "", unit: "" }).slice(0, 300).map((item) => ({ id: item.id, name: item.displayName || item.name }))
    : choices, [folder, index, query, choices]);

  async function save(form: FormData) {
    const audienceTargetCount = customers.length + templateIds.length + gradeIds.length;
    if (audienceEnabled && aud === "except" && !(await confirm({ title: `제외 대상 ${audienceTargetCount}개 확인`, body: `선택한 거래처 ${customers.length}곳${audienceTargetCount > customers.length ? `과 묶음·등급 ${audienceTargetCount - customers.length}개` : ""}을 제외하고 나머지 매장에 노출합니다.`, confirmLabel: "확인하고 저장" }))) return;
    setBusy(true); setError("");
    try {
      if (taxLoading || (taxType !== "taxable" && taxType !== "exempt")) throw new Error("원상품 과세·면세를 확인한 뒤 다시 저장해 주세요.");
      const num = (key: string) => (form.get(key) === "" ? null : Number(form.get(key)));
      const product = options.find((c) => c.id === productId) || choices.find((c) => c.id === productId);
      const savedId = promo?.id || crypto.randomUUID();
      await documentRequest(companyId, "save-promotion", {
        id: savedId, expected: promo?.revision || 0,
        content: {
          productId, name: promo?.name || product?.name || pickedName, displayName: String(form.get("displayName") || ""),
          startsOn: String(form.get("startsOn")), endsOn: String(form.get("endsOn")),
          cost: Number(form.get("cost")), margin: Number(form.get("margin")), stock: num("stock"), perStoreLimit: num("perStoreLimit"),
          allowSheet: form.get("allowSheet") === "on", badge: kind, taxType,
        },
      }, true);
      if (audienceEnabled && (aud !== "all" || initialAudience !== "all")) {
        // 저장이 revision을 올리므로 최신 revision을 다시 읽어 대상을 한 번에 교체한다(실패하면 행사는 저장된 상태로 알린다).
        const latest = (await documentRequest<Promotion[]>(companyId, "promotions")).result.find((x) => x.id === savedId);
        const targets: AudienceTarget[] = aud === "all" ? [] : [...customers.map((c) => ({ kind: "customer" as const, id: c.id })), ...templateIds.map((t) => ({ kind: "template" as const, id: t })), ...gradeIds.map((t) => ({ kind: "store_grade" as const, id: t }))];
        const res = await fetch("/api/promotion-audience", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ companyId, promotionId: savedId, expected: latest?.revision ?? 0, audience: aud, targets }) });
        if (!res.ok) throw new Error(`${kind}은 저장했지만 노출 대상은 저장하지 못했습니다: ${((await res.json().catch(() => ({}))) as { message?: string }).message || "다시 시도해 주세요."} (대상 저장 전까지 전체 매장에 노출될 수 있습니다.)`);
      }
      onSaved(`${kind}을 저장했습니다.`);
    } catch (e) { setError(e instanceof Error ? e.message : "저장하지 못했습니다."); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (!promo || !(await confirm({ title: `${kind} 삭제`, body: `이 ${kind}을 삭제합니다. 이미 발행한 문서는 그대로입니다.`, confirmLabel: "삭제", tone: "danger" }))) return;
    setBusy(true); setError("");
    try { await documentRequest(companyId, "delete-promotion", { id: promo.id, expected: promo.revision }, true); onSaved(`${kind}을 삭제했습니다.`); }
    catch (e) { setError(e instanceof Error ? e.message : "삭제하지 못했습니다."); }
    finally { setBusy(false); }
  }

  return <section aria-label={`${kind} ${promo ? "수정" : "등록"}`} className="w-full space-y-3" role="region">
    {confirmDialog}
    <form className="mx-auto w-full max-w-3xl space-y-3" onSubmit={(e) => { e.preventDefault(); void save(new FormData(e.currentTarget)); }}>
      <div className="flex flex-wrap items-center justify-between gap-2"><div><h1 className="text-xl font-black">{kind} {promo ? "수정" : "등록"}</h1><p className="text-sm text-slate-600">상품과 가격·기간·노출 대상을 확인한 뒤 저장하세요.</p></div><Button variant="outline" onClick={onClose} type="button">목록으로</Button></div>
      {error ? <Notice kind="error">{error}</Notice> : null}
      <label className="block text-sm font-bold">상품 검색
        <input aria-label="상품 검색" className={`${field} mt-1`} onChange={(e) => { setQuery(e.target.value); void search(e.target.value); }} placeholder="상품명·분류" />
      </label>
      {tree.length ? <label className="block text-sm font-bold">분류 폴더
        <select aria-label="분류 폴더" className={`${field} mt-1`} disabled={Boolean(promo)} onChange={(e) => setFolder(e.target.value)} value={folder}>
          <option value="">분류 전체</option>
          {tree.map((node) => <option key={node.path} value={node.path}>{"  ".repeat(node.depth)}{node.name} ({node.count})</option>)}
        </select>
      </label> : null}
      <label className="block text-sm font-bold">상품
        <select className={`${field} mt-1`} disabled={Boolean(promo)} onChange={(e) => { setProductId(e.target.value); setPickedName(e.target.selectedOptions[0]?.text ?? ""); }} required value={productId}>
          <option value="">상품 선택</option>
          {productId && !options.some((c) => c.id === productId) ? <option value={productId}>{promo?.name || "선택한 상품"}</option> : null}
          {options.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <div className="col-span-2 space-y-2">
          <label className="block text-sm font-bold">과세·면세
            <select aria-label="행사 과세·면세" className={`${field} mt-1 min-h-[44px]`} disabled={!promo || taxLoading} onChange={e => setTaxType(e.target.value as CatalogChoice["taxType"])} value={taxType}>
              <option value="unknown">확인 필요</option><option value="taxable">과세</option><option value="exempt">면세</option>
            </select>
          </label>
          <p className="text-sm">원상품: {taxLoading ? "확인 중" : productTax === "exempt" ? "면세" : productTax === "taxable" ? "과세" : "확인 필요"}. 새 행사는 원상품 값을 사용합니다.</p>
          {promo && productTax && productTax !== "unknown" && taxType !== productTax ? <Notice kind="error">원상품과 행사 세금 구분이 다릅니다. 반영 후 저장하면 행사 원본만 바뀌며 기존 발행본은 유지됩니다.<Button className="min-h-[44px]" onClick={() => setTaxType(productTax)} type="button" variant="outline">원상품 세금 구분 반영</Button></Notice> : null}
          {!taxLoading && taxType === "unknown" ? <p role="status" className="text-sm">상품관리에서 과세·면세를 확인한 뒤 창을 다시 열어 주세요.</p> : null}
        </div>
        <label className="block text-sm font-bold">{kind === "임박" ? "처분 매입가" : "행사 매입가"}<input className={`${field} mt-1 text-right`} defaultValue={promo?.cost ?? ""} min="0" name="cost" required step="0.01" type="number" /></label>
        <label className="block text-sm font-bold">마진(%)<input className={`${field} mt-1 text-right`} defaultValue={promo?.margin ?? ""} min="0" name="margin" required step="0.01" type="number" /></label>
        <label className="block text-sm font-bold">{kind === "임박" ? "시작일" : "시작일"}<input className={`${field} mt-1`} defaultValue={promo?.startsOn || today} name="startsOn" required type="date" /></label>
        <label className="block text-sm font-bold">{kind === "임박" ? "유통기한(그날 종료)" : "종료일"}<input className={`${field} mt-1`} defaultValue={promo?.endsOn || ""} name="endsOn" required type="date" /></label>
        <label className="col-span-2 block text-sm font-bold">{kind === "임박" ? "남은 수량" : "행사 재고(선택)"}<input className={`${field} mt-1 text-right`} defaultValue={promo?.stock ?? ""} min="0" name="stock" required={kind === "임박"} step="1" type="number" /></label>
      </div>
      {audienceEnabled ? <fieldset className="space-y-2 rounded border border-slate-200 p-3">
        <legend className="px-1 text-sm font-bold">노출 대상</legend>
        <label className="flex items-center gap-2 text-sm"><input checked={aud === "all"} name="audience" onChange={() => setAud("all")} type="radio" />전체 매장</label>
        <label className="flex items-center gap-2 text-sm"><input checked={aud === "only"} name="audience" onChange={() => setAud("only")} type="radio" />선택 매장만</label>
        <label className="flex items-center gap-2 text-sm"><input checked={aud === "except"} name="audience" onChange={() => setAud("except")} type="radio" />선택 매장 제외</label>
        {aud !== "all" ? <div className="space-y-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-sm font-bold">담당자
              <select aria-label="담당자 필터" className={`${field} mt-1`} onChange={(e) => { setManagerFilter(e.target.value); void searchStores(storeQuery, e.target.value, vehicleFilter); }} value={managerFilter}>
                <option value="">담당자 전체</option>{audienceFilters.managers.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>
            <label className="text-sm font-bold">호차
              <select aria-label="호차 필터" className={`${field} mt-1`} onChange={(e) => { setVehicleFilter(e.target.value); void searchStores(storeQuery, managerFilter, e.target.value); }} value={vehicleFilter}>
                <option value="">호차 전체</option>{audienceFilters.vehicles.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>
          </div>
          <SearchInput aria-label="매장 찾기" onChange={(value) => void searchStores(value)} placeholder="매장 이름 검색" value={storeQuery} />
          {found.length ? <ul className="max-h-32 divide-y overflow-y-auto rounded border text-sm">{found.map((c) => <li key={c.id}><ListRowButton className="px-2 disabled:text-slate-400" disabled={customers.some((x) => x.id === c.id)} onClick={() => setCustomers([...customers, c])} type="button"><span>{c.name}</span>{c.manager || c.vehicle ? <span className="ml-2 text-xs text-slate-500">{[c.manager, c.vehicle].filter(Boolean).join(" · ")}</span> : null}</ListRowButton></li>)}</ul> : null}
          <div className="flex flex-wrap gap-1.5">{customers.map((c) => <button aria-label={`${c.name} 빼기`} className="min-h-[32px] rounded-full border border-teal-700 px-2 text-xs font-bold text-teal-800" key={c.id} onClick={() => setCustomers(customers.filter((x) => x.id !== c.id))} type="button">{c.name} ✕</button>)}</div>
          {more && templates.length ? <div aria-label="카탈로그" className="flex flex-wrap gap-1.5" role="group">{templates.map((t) => <Chip aria-pressed={templateIds.includes(t.id)} selected={templateIds.includes(t.id)} key={t.id} onClick={() => setTemplateIds(templateIds.includes(t.id) ? templateIds.filter((x) => x !== t.id) : [...templateIds, t.id])} type="button">카탈로그 {t.name}</Chip>)}</div> : null}
          {more && grades.length ? <div aria-label="매장 등급" className="flex flex-wrap gap-1.5" role="group">{grades.map((t) => <Chip aria-pressed={gradeIds.includes(t.id)} selected={gradeIds.includes(t.id)} key={t.id} onClick={() => setGradeIds(gradeIds.includes(t.id) ? gradeIds.filter((x) => x !== t.id) : [...gradeIds, t.id])} type="button">등급 {t.name}</Chip>)}</div> : null}
          {customers.length + templateIds.length + gradeIds.length === 0 ? <p className="text-xs text-rose-700">대상을 하나 이상 골라 주세요.</p> : null}
          {aud === "except" && customers.length + templateIds.length + gradeIds.length > 0 ? <p className="text-xs text-slate-600" role="status">저장 전 제외 대상 {customers.length + templateIds.length + gradeIds.length}개를 확인합니다. 담당자·호차는 찾기 필터일 뿐, 이후 배정 변경으로 제외 대상이 자동으로 바뀌지 않습니다.</p> : null}
        </div> : null}
      </fieldset> : null}
      <Button aria-expanded={more} className="min-h-[44px] text-sm text-slate-600" size="inline" variant="link" onClick={() => setMore(!more)} type="button">더보기</Button>
      <div className={more ? "space-y-2" : "hidden"}>
        <label className="block text-sm font-bold">노출 이름<input className={`${field} mt-1`} defaultValue={promo?.displayName || ""} maxLength={80} name="displayName" /></label>
        <label className="block text-sm font-bold">매장당 한도<input className={`${field} mt-1 text-right`} defaultValue={promo?.perStoreLimit ?? ""} min="1" name="perStoreLimit" step="1" type="number" /></label>
        <label className="flex items-center gap-2 text-sm font-bold"><input defaultChecked={promo?.allowSheet ?? true} name="allowSheet" type="checkbox" />단가표에도 넣기</label>
      </div>
      <div className="flex flex-wrap gap-2 border-t pt-3">
        <button className="maju-button-primary min-h-[44px] px-4" disabled={busy || taxLoading || taxType === "unknown" || !productId || (audienceEnabled && aud !== "all" && customers.length + templateIds.length + gradeIds.length === 0)} type="submit">저장</button>
        {promo ? <button className="ml-auto min-h-[44px] px-3 text-sm font-bold text-rose-700" disabled={busy} onClick={() => void remove()} type="button">삭제</button> : null}
      </div>
    </form>
  </section>;
}
