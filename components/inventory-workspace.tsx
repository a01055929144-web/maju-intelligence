"use client";
import { isSameDayPurchase, stockLabels, type StockLevel } from "@/domains/inventory/availability";
import { previewStocktake, type CountRow } from "@/domains/inventory/stocktake-import";
import Link from "next/link";
import type { InventoryMovement } from "@/lib/inventory";
import { formatWon } from "@/domains/shared/money";
import { isStocktakeQuantity, STOCKTAKE_QUANTITY_ERROR } from "@/domains/inventory/stocktake-quantity";
import { kstToday } from "@/domains/shared/kst-date";
import { useCallback, useEffect, useState } from "react";
import { SearchInput } from "@/components/ui/search-input";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { AlertTriangle, BookOpen, Boxes, ClipboardCheck, Link2Off, RefreshCw, Scale } from "lucide-react";
import { Chip } from "@/components/ui/chip";
import { TabButton } from "@/components/ui/tab-button";
import { CommonDataTable, type CommonTableColumn } from "@/components/common-data-table";
import { Button } from "@/components/ui/button";
import { unitKey, validConversionQuantity } from "@/domains/inventory/purchase-conversion";

type Item = {
  id: string;
  code?: string;
  name: string;
  baseUnit: string;
  category?: string | null;
  onHand: number;
  inventoryValue: number;
  averageUnitCost: number | null;
  safetyStock: number;
  stockLevel?: StockLevel | null;
  trackingEnabled: boolean;
};
type Product = { id: string; code?: string; name: string; salesUnit?: string };
type Conversion = {
  id: string;
  product_catalog_id: string;
  unit_name: string;
  base_quantity: number;
  is_base: boolean;
  is_confirmed: boolean;
};
const movementLabels: Record<string, string> = {
  purchase_in: "매입 입고",
  sale_out: "매출 출고",
  sale_return_in: "매출 반품",
  purchase_return_out: "매입 반품",
  adjustment: "재고 조정",
  revision: "전표 수정",
};
const money = (n: number) => formatWon(Math.round(n));
const today = () => kstToday();
async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
  });
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(b.message || "요청을 처리하지 못했습니다.");
  return b as T;
}

export function InventoryWorkspace({ companyId = "", valuationEnabled = false }: { companyId?: string; valuationEnabled?: boolean }) {
  const suffix = companyId ? `&companyId=${encodeURIComponent(companyId)}` : "";
  const [tab, setTab] = useState<"valuation" | "ledger" | "balances" | "issues" | "conversions" | "stocktake" | "settings">("balances");
  const [items, setItems] = useState<Item[]>([]);
  const [filter, setFilter] = useState<"all" | "negative" | "in_stock" | "tracked">("all");
  const [search, setSearch] = useState("");
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [selected, setSelected] = useState<Item | null>(null);
  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [issues, setIssues] = useState<
    Array<{
      id: string;
      document_number: string;
      document_date: string;
      partner_name_snapshot: string;
      resolveStatus: string;
      lineCount: number;
    }>
  >([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [conversions, setConversions] = useState<Conversion[]>([]);
  const [issuePage, setIssuePage] = useState<number | null>(0);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const handleConversionData = useCallback((data: { products: Product[]; conversions: Conversion[] }) => {
    setProducts(data.products);
    setConversions(data.conversions);
  }, []);
  const load = async (cursor?: string, append = false) => {
    const r = await api<{ items: Item[]; nextCursor: string | null }>(`/api/inventory?mode=balances&filter=${filter}&search=${encodeURIComponent(search)}${cursor ? `&cursor=${cursor}` : ""}${suffix}`);
    setItems((current) => (append ? [...current, ...r.items] : r.items));
    setNextCursor(r.nextCursor);
  };
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load().catch((e) => setMessage(e.message));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [filter, search, suffix]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (tab === "issues")
      void api<{ items: typeof issues; nextPage: number | null }>(`/api/inventory?mode=issues&page=0${suffix}`)
        .then((r) => {
          setIssues(r.items);
          setIssuePage(r.nextPage);
        })
        .catch((e) => setMessage(e.message));
    if (tab === "stocktake")
      void api<{ products: Product[]; conversions: Conversion[] }>(`/api/inventory?mode=conversions${suffix}`)
        .then((r) => {
          setProducts(r.products);
          setConversions(r.conversions);
        })
        .catch((e) => setMessage(e.message));
  }, [tab, suffix]);
  const openItem = useCallback(async (item: Item) => {
    setSelected(item);
    setMovements([]);
    const r = await api<{ movements: InventoryMovement[] }>(`/api/inventory?mode=movements&productId=${encodeURIComponent(item.id)}${suffix}`);
    setMovements(r.movements);
  }, [suffix]);
  useEffect(() => {
    const saved = window.history.state?.inventoryMovementReturn as {
      companyId: string; item: Item; search: string; filter: typeof filter;
    } | undefined;
    if (!saved || saved.companyId !== companyId) return;
    setSearch(saved.search);
    setFilter(saved.filter);
    void openItem(saved.item).catch((e) => setMessage(e.message));
  }, [companyId, openItem]);
  const closeItem = () => {
    setSelected(null);
    if (window.history.state?.inventoryMovementReturn) {
      window.history.replaceState({ ...window.history.state, inventoryMovementReturn: null }, "");
    }
  };
  const reapply = async (id: string) => {
    setBusy(true);
    try {
      await api(`/api/inventory/documents/${id}${companyId ? `?companyId=${companyId}` : ""}`, { method: "POST", body: JSON.stringify({ companyId }) });
      setMessage("재고를 다시 반영했습니다.");
      setIssues((x) => x.filter((i) => i.id !== id));
      await load();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "재반영하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-4">
      {/* 12/15 D-M4: 하위 메뉴는 밑줄 탭 한 줄(휴대폰 가로 밀기) — 칩 2줄 줄바꿈 없앰. */}
      <div className="flex overflow-x-auto border-b border-slate-200 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {(
          [
            ["balances", "현재고", Boxes],
            ["settings", "품목 설정", Boxes],
            ["valuation", "월말 재고 평가", BookOpen],
            ["ledger", "재고 수불부", BookOpen],
            ["issues", "미연결", Link2Off],
            ["conversions", "단위 환산", Scale],
            ["stocktake", "재고 실사", ClipboardCheck],
          ] as const
        ).filter(([id]) => id !== "valuation" || valuationEnabled).map(([id, label, Icon]) => (
          <TabButton key={id} onClick={() => { setTab(id); setMessage(""); if (id === "balances") void load().catch(e => setMessage(e.message)); }} role="button" selected={tab === id} variant="underline">
            <Icon className="h-4 w-4" />
            {label}
          </TabButton>
        ))}
      </div>
      {message && <div className="rounded-lg border border-teal-200 bg-teal-50 p-3 text-sm text-teal-900">{message}</div>}
      {tab === "balances" && (
        <>
          <div className="flex flex-wrap gap-2 rounded-lg border bg-white p-3">
            <SearchInput className="min-w-[240px] flex-1" onChange={setSearch} placeholder="품목명·품목코드·구분 검색" value={search} />
            {(
              [
                ["all", "전체"],
                ["negative", "마이너스"],
                ["in_stock", "재고 있음"],
                ["tracked", "추적 중"],
              ] as const
            ).map(([id, label]) => (
              <Chip key={id} selected={filter === id} onClick={() => setFilter(id)}>
                {label}
              </Chip>
            ))}
          </div>
          <div className="overflow-hidden rounded-lg border bg-white">
            {items.some(item => item.stockLevel === "low" || item.stockLevel === "sold_out") && (
            <p role="status" className="p-3 text-sm text-amber-800">
              불러온 품목 중 품절 {items.filter(item => item.stockLevel === "sold_out").length}건 · 재고 적음 {items.filter(item => item.stockLevel === "low").length}건
            </p>
          )}
          <CommonDataTable phoneCards="compact"
              columns={[
                { key: "name", label: "상품", value: (x: Item) => x.name, sortable: true, searchable: true, render: (x: Item) => <div><Button className="font-semibold text-slate-900" size="inline" variant="link" onClick={() => void openItem(x)} type="button">{x.name}</Button><div className="text-xs text-slate-500">{x.code || "코드 없음"}</div></div> },
                { key: "onHand", label: "현재고", value: (x: Item) => x.onHand, align: "right", sortable: true, render: (x: Item) => <span className={`tabular-nums ${x.onHand < 0 ? "font-semibold text-rose-600" : "font-semibold"}`}>{x.onHand.toLocaleString()} {x.baseUnit}</span> },
                { key: "category", label: "구분", value: (x: Item) => x.category || "미구분", sortable: true, searchable: true },
                { key: "avg", label: "평균원가", value: (x: Item) => x.averageUnitCost ?? null, align: "right", sortable: true, render: (x: Item) => x.averageUnitCost == null ? "—" : money(x.averageUnitCost) },
                { key: "value", label: "재고금액", value: (x: Item) => x.inventoryValue, align: "right", sortable: true, total: true, render: (x: Item) => money(x.inventoryValue), totalFormat: (total) => money(total) },
                { key: "availability", label: "재고 상태", value: (x: Item) => x.stockLevel ? stockLabels[x.stockLevel] : "—", sortable: true },
                { key: "safety", label: "안전재고", value: (x: Item) => x.safetyStock, align: "right", sortable: true, render: (x: Item) => `${x.safetyStock.toLocaleString()} ${x.baseUnit}` }
              ] satisfies CommonTableColumn<Item>[]}
              filename="재고.csv"
              rowKey={(x) => x.id}
              rows={items}
              selectable={false}
              settingsKey="inventory-stock"
            />
            {nextCursor && (
              <Button className="w-full rounded-none border-0 border-t" onClick={() => void load(nextCursor, true)} type="button" variant="ghost">
                상품 더 보기
              </Button>
            )}
          </div>
        </>
      )}
      {tab === "valuation" && valuationEnabled && <MonthValuation key={companyId} companyId={companyId} />}
      {tab === "ledger" && <InventoryLedger key={companyId} companyId={companyId} />}
      {tab === "issues" && (
        <div className="space-y-2">
          {issues.map((x) => (
            <div key={`${x.id}-${x.resolveStatus}`} className="flex flex-wrap items-center gap-3 rounded-lg border bg-white p-4">
              <AlertTriangle className="h-5 w-5 text-amber-500" />
              <div className="min-w-0 flex-1">
                <b>
                  <InventoryDocumentLink companyId={companyId} documentId={x.id} documentNumber={x.document_number} /> · {x.partner_name_snapshot}
                </b>
                <div className="text-sm text-slate-500">
                  {x.document_date} · {x.resolveStatus === "no_conversion" ? "단위 환산 없음" : x.resolveStatus} {x.lineCount}줄
                </div>
              </div>
              {x.resolveStatus === "no_conversion" ? (
                <Button type="button" variant="outline" onClick={() => setTab("conversions")}>환산 등록</Button>
              ) : <a className="maju-button-secondary" href="/revenue/products">상품 매핑</a>}
              <button className="maju-button-primary" disabled={busy} onClick={() => void reapply(x.id)}>
                <RefreshCw className="h-4 w-4" />
                재고 재반영
              </button>
            </div>
          ))}
          {!issues.length && <div className="rounded-lg border bg-white p-10 text-center text-slate-500">최근 30일 재고 미연결 전표가 없습니다.</div>}
          {issuePage !== null && (
            <button
              className="maju-button-secondary w-full"
              onClick={() =>
                void api<{ items: typeof issues; nextPage: number | null }>(`/api/inventory?mode=issues&page=${issuePage}${suffix}`).then((r) => {
                  setIssues((current) => [...current, ...r.items]);
                  setIssuePage(r.nextPage);
                })
              }
            >
              더 보기
            </button>
          )}
        </div>
      )}
      {tab === "settings" && <TrackingPanel key={companyId} companyId={companyId} />}
      {tab === "conversions" && <ConversionPanel companyId={companyId} conversions={conversions} products={products} onData={handleConversionData} />}
      {tab === "stocktake" && (
        <StocktakePanel
          companyId={companyId}
          items={items}
          onDone={async () => {
            await load();
            setTab("balances");
            setMessage("재고 실사를 게시했습니다.");
          }}
        />
      )}
      {selected && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40" onClick={closeItem}>
          <div className="h-full w-full max-w-2xl overflow-y-auto bg-white p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-xl font-bold">{selected.name}</h2>
                <p className="text-sm text-slate-500">
                  현재고 {selected.onHand.toLocaleString()} {selected.baseUnit}
                </p>
              </div>
              <Button variant="ghost" onClick={closeItem}>닫기</Button>
            </div>
            <div className="mt-5 space-y-2">
              <p className="text-sm">재고금액 {money(selected.inventoryValue)} · 최근 입출고 이력 (최대 200건)</p>
              {movements.map((m) => (
                <div key={String(m.id)} className="grid grid-cols-2 gap-2 break-words sm:grid-cols-[110px_minmax(0,1fr)_auto] rounded-lg border p-3 text-sm">
                  <span>{String(m.business_date)}</span>
                  <span className="col-span-2 row-start-2 min-w-0 sm:col-span-1 sm:row-start-auto">
                    {movementLabels[m.movement_type] || m.movement_type} · <InventoryMovementSource movement={m} companyId={companyId} onNavigate={() => {
                      window.history.replaceState({
                        ...window.history.state, inventoryMovementReturn: { companyId, item: selected, search, filter },
                      }, "");
                    }} />
                  </span>
                  <div className="text-right"><b>{Number(m.quantity_delta).toLocaleString("ko-KR", { signDisplay: "exceptZero" })} {selected.baseUnit}</b>
                    {m.value_delta != null && <div>{money(m.value_delta)}</div>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function InventoryMovementSource({ movement, companyId, onNavigate }: {
  movement: Pick<InventoryMovement, "source_document_id" | "source_document_number_snapshot" | "reason">;
  companyId: string;
  onNavigate?: () => void;
}) {
  const { source_document_id: documentId, source_document_number_snapshot: documentNumber, reason } = movement;
  if (!documentId) return documentNumber || reason;
  return <InventoryDocumentLink companyId={companyId} documentId={documentId} documentNumber={documentNumber || undefined} onNavigate={onNavigate} />;
}

function InventoryDocumentLink({ companyId, documentId, documentNumber, onNavigate }: {
  companyId: string;
  documentId: string;
  documentNumber?: string;
  onNavigate?: () => void;
}) {
  return (
    <Link className="font-semibold text-teal-700 underline" aria-label={documentNumber ? `${documentNumber} 원전표 열기` : undefined} prefetch={false} onNavigate={onNavigate} href={{
      pathname: "/operations/documents",
      query: { documentId, ...(companyId ? { companyId } : {}) },
    }}>
      {documentNumber || "원전표 열기"}
    </Link>
  );
}

function ConversionPanel({ companyId, conversions, products, onData }: { companyId: string; conversions: Conversion[]; products: Product[]; onData: (data: { products: Product[]; conversions: Conversion[] }) => void }) {
  const [form, setForm] = useState({
    productId: "",
    unitName: "",
    baseQuantity: 1,
    isBase: false,
    isConfirmed: true,
  });
  const [message, setMessage] = useState("");
  const [productSearch, setProductSearch] = useState("");
  useEffect(() => {
    if (form.productId) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void api<{ products: Product[]; conversions: Conversion[] }>(`/api/inventory?mode=conversions&search=${encodeURIComponent(productSearch)}${companyId ? `&companyId=${encodeURIComponent(companyId)}` : ""}`)
        .then(data => { if (active) onData(data); })
        .catch((e) => { if (active) setMessage(e.message); });
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [companyId, onData, productSearch, form.productId]);
  const selected = products.find(product => product.id === form.productId);
  const [saving, setSaving] = useState(false);
  const [loadingUnits, setLoadingUnits] = useState(false);
  const selectProduct = async (productId: string) => {
    setForm({ ...form, productId, unitName: "", baseQuantity: 1, isBase: false });
    setMessage("");
    onData({ products, conversions: [] });
    if (!productId) return;
    setLoadingUnits(true);
    try {
      const data = await api<{ products: Product[]; conversions: Conversion[] }>(`/api/inventory?mode=conversions&productId=${encodeURIComponent(productId)}${companyId ? `&companyId=${encodeURIComponent(companyId)}` : ""}`);
      onData({ products: [...products.filter(x => x.id !== productId), ...data.products], conversions: data.conversions });
    } catch (e) { setMessage(e instanceof Error ? e.message : "환산 목록을 불러오지 못했습니다."); }
    finally { setLoadingUnits(false); }
  };
  const save = async () => {
    if (!selected || saving) return;
    setSaving(true);
    try {
      const masterUnit = !form.isBase && form.isConfirmed && selected.salesUnit && unitKey(selected.salesUnit) !== unitKey(form.unitName)
        ? selected.salesUnit : undefined;
      await api("/api/inventory", {
        method: "POST",
        body: JSON.stringify({ action: "conversion", companyId, ...form, masterUnit }),
      });
      await selectProduct(form.productId);
      setMessage("단위 환산 저장 완료 · 재고 확인 대상에서 해당 전표를 다시 반영해 주세요.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "저장하지 못했습니다.");
    } finally { setSaving(false); }
  };
  return (
    <div className="grid gap-4 lg:grid-cols-[380px_1fr]">
      <div className="space-y-3 rounded-lg border bg-white p-4">
        <h3 className="font-bold">단위 환산 추가</h3>
        <fieldset className="space-y-3" disabled={saving || loadingUnits}>
        <SearchInput className="w-full" onChange={value => { setProductSearch(value); setForm(current => ({ ...current, productId: "" })); }} placeholder="상품명·품목코드 검색" value={productSearch} />
        <select className="maju-input w-full" value={form.productId} onChange={(e) => void selectProduct(e.target.value)}>
          <option value="">상품 선택</option>
          {products.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name} {x.code && `· ${x.code}`}
            </option>
          ))}
        </select>
        <input className="maju-input w-full" placeholder="단위 (박스, 포대 등)" value={form.unitName} onChange={(e) => setForm({ ...form, unitName: e.target.value })} />
        <label className="text-sm">
          {selected?.salesUnit && !form.isBase ? `매입 1${form.unitName.trim() || "단위"}당 마스터 수량 (${selected.salesUnit})` : "기본 단위 수량"}
          <input className="maju-input mt-1 w-full" type="number" min="0.001" step="0.001" value={form.baseQuantity} onChange={(e) => setForm({ ...form, baseQuantity: Number(e.target.value) })} />
        </label>
        <label className="flex gap-2 text-sm">
          <input type="checkbox" checked={form.isBase} onChange={(e) => setForm({ ...form, isBase: e.target.checked })} />
          기본 단위
        </label>
        <label className="flex gap-2 text-sm">
          <input type="checkbox" checked={form.isConfirmed} onChange={(e) => setForm({ ...form, isConfirmed: e.target.checked })} />
          사람이 확인함
        </label>
        {selected?.salesUnit && form.unitName.trim() && !form.isBase && validConversionQuantity(form.baseQuantity) &&
          <p className="font-semibold">1{form.unitName.trim()} = {form.baseQuantity}{selected.salesUnit}</p>}
        <Button type="button" className="w-full" disabled={saving || !selected || !form.unitName.trim() || !validConversionQuantity(form.baseQuantity)} onClick={() => void save()}>
          {saving ? "저장 중" : "환산 저장"}
        </Button>
        </fieldset>
        {message && <p role="status" className="text-sm text-teal-700">{message}</p>}
      </div>
      <div className="rounded-lg border bg-white">
        <CommonDataTable<Conversion> phoneCards="compact"
          columns={[
            { key: "product", label: "상품", value: (x) => products.find((p) => p.id === x.product_catalog_id)?.name || x.product_catalog_id, sortable: true, searchable: true },
            { key: "unit", label: "단위", value: (x) => `${x.unit_name}${x.is_base ? " (기본)" : ""}` },
            { key: "base", label: "기본 수량", value: (x) => x.base_quantity, align: "right" },
            { key: "status", label: "상태", value: (x) => (x.is_confirmed ? "확인" : "미확인"), sortable: true }
          ]}
          emptyMessage="상품을 고르면 단위 환산이 보입니다."
          filename="단위-환산.csv"
          rowKey={(x) => x.id}
          rows={conversions}
          selectable={false}
          settingsKey="inventory-unit-conversions"
        />
      </div>
    </div>
  );
}

function StocktakePanel({ companyId, items, onDone }: { companyId: string; items: Item[]; onDone: () => Promise<void> }) {
  const { confirm, confirmDialog } = useConfirm();
  const [reason, setReason] = useState("");
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [products, setProducts] = useState<Array<Pick<Item, "id" | "code" | "name" | "baseUnit" | "onHand">>>(items.slice(0, 50));
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void api<{
        products: Array<Pick<Item, "id" | "code" | "name" | "baseUnit" | "onHand">>;
      }>(`/api/inventory?mode=stocktake-products&search=${encodeURIComponent(search)}${companyId ? `&companyId=${encodeURIComponent(companyId)}` : ""}`).then((result) => setProducts(result.products));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [companyId, search]);
  const [sheet, setSheet] = useState<CountRow[]>([]);
  const [reading, setReading] = useState(false);
  const imported = new Map<string, number>();
  for (const row of sheet) {
    if (row.productId && row.quantity !== undefined) imported.set(row.productId, row.quantity);
  }
  const held = sheet.length - imported.size;
  const readSheet = async (file: File) => {
    setReading(true);
    setSheet([]);
    setError("");
    try {
      const XLSX = await import("xlsx");
      const book = XLSX.read(await file.arrayBuffer(), { sheets: 0, cellFormula: true, cellNF: true });
      const first = book.Sheets[book.SheetNames[0]];
      if (!first?.["!ref"]) throw new Error("첫 시트에 실사 내역을 넣어 주세요.");
      const data = XLSX.utils.sheet_to_json<unknown[]>(first, { header: 1, range: 0, blankrows: true });
      data.forEach((row, index) => {
        for (let col = 0; col < row.length; col++) {
          const cell = first[XLSX.utils.encode_cell({ r: index, c: col })];
          if (cell?.f || cell?.t === "e") row[col] = "수식 또는 오류 셀";
          else if (cell?.t === "n" && cell.z && /^0+$/.test(cell.z)) row[col] = cell.w ?? cell.v;
        }
      });
      const { products } = await api<{ products: TrackingRow[] }>(`/api/inventory?mode=settings&companyId=${encodeURIComponent(companyId)}`);
      const preview = previewStocktake(data, products, counts);
      if (!preview.length) throw new Error("입력된 실사 행이 없습니다.");
      setSheet(preview);
    } catch (error) {
      setError(error instanceof Error ? error.message : "파일을 읽지 못했습니다.");
    } finally {
      setReading(false);
    }
  };
  const lines = Object.entries(counts)
    .filter(([, quantity]) => quantity !== "")
    .map(([productId, quantity]) => ({ productId, countedQuantity: Number(quantity) }));
  imported.forEach((countedQuantity, productId) => lines.push({ productId, countedQuantity }));
  const post = async () => {
    if (lines.some((line) => !isStocktakeQuantity(line.countedQuantity))) {
      setError(STOCKTAKE_QUANTITY_ERROR);
      return;
    }
    setError("");
    if (
      !(await confirm({
        body: `상품 ${lines.length}개의 실사를 게시할까요? 엑셀 보류 ${held}건은 제외됩니다. 게시 후 수정할 수 없습니다.`,
        confirmLabel: "게시",
        title: "재고 실사 게시",
      }))
    )
      return;
    setBusy(true);
    try {
      const result = await api("/api/inventory", {
        method: "POST",
        body: JSON.stringify({
          action: "stocktake",
          companyId,
          countedOn: today(),
          reason,
          lines,
        }),
      }).catch((error) => {
        setError(error instanceof Error ? error.message : "실사를 게시하지 못했습니다.");
        return null;
      });
      if (result) await onDone();
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-3 rounded-lg border bg-white p-4">
      <label className="block text-sm">
        실사 엑셀 업로드 · 첫 시트 첫 줄에 품목코드와 실사수량을 입력하세요.
        <input className="maju-input w-full" type="file" accept=".xlsx,.xls" disabled={reading || busy}
          onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void readSheet(file);
          }} />
      </label>
      {reading && <p role="status">품목코드와 수량을 확인하고 있습니다.</p>}
      {sheet.length > 0 && <>
        <div className="flex flex-wrap items-center gap-2">
          <span role="status">엑셀 반영 예정 {imported.size}건 · 보류 {held}건</span>
          <Button variant="outline" disabled={busy} onClick={() => setSheet([])}>엑셀 제외</Button>
        </div>
        <CommonDataTable<CountRow> rows={sheet} rowKey={row => String(row.line)} selectable={false}
          settingsKey="inventory-stocktake-preview" filename="실사검토.csv" phoneCards="compact"
          columns={[
            { key: "line", label: "행", value: row => row.line },
            { key: "code", label: "품목코드", value: row => row.code || "—" },
            { key: "name", label: "품목명", value: row => row.name || "—" },
            { key: "quantity", label: "실사수량", value: row => row.quantity ?? "—" },
            { key: "status", label: "처리", value: row => row.problem || "게시 예정", wrap: true },
          ]} />
      </>}
      <div className="grid gap-2 md:grid-cols-[1fr_1fr_auto]">
        <SearchInput onChange={setSearch} placeholder="품목명·품목코드 검색" value={search} />
        <input className="maju-input" placeholder="실사 사유 (필수)" value={reason} onChange={(e) => setReason(e.target.value)} />
        <button className="maju-button-primary" disabled={reading || busy || !reason.trim() || !lines.length} onClick={() => void post()}>
          {busy ? "게시 중…" : "실사 게시"}
        </button>
      </div>
      {error && <p className="text-sm text-rose-700" role="alert">{error}</p>}
      <p className="text-xs text-slate-500">입출고 이력이 없는 상품도 검색해 첫 실사를 시작할 수 있습니다. 검색 결과는 최대 50건입니다. 게시할 실사 수량 {lines.length}건은 검색을 변경해도 유지됩니다.</p>
      <div className="divide-y">
        {products.map((x) => (
          <div key={x.id} className="grid gap-3 py-3 text-sm md:grid-cols-[1fr_140px_140px] md:items-center">
            <div>
              <b>{x.name}</b>
              <div className="text-slate-400">
                {x.code || "코드 없음"} · 시스템 {x.onHand} {x.baseUnit}
              </div>
            </div>
            <input className="maju-input" type="number" min="0" step="0.001" placeholder="실사 수량" disabled={reading || busy || imported.has(x.id)} value={imported.get(x.id) ?? counts[x.id] ?? ""} onChange={(e) => setCounts({ ...counts, [x.id]: e.target.value })} />
            <span className="text-right">차이 {!imported.has(x.id) && !counts[x.id] ? "—" : (Number(imported.get(x.id) ?? counts[x.id]) - x.onHand).toLocaleString()}</span>
          </div>
        ))}
      </div>
      {confirmDialog}
    </div>
  );
}


type TrackingRow = { id: string; name: string; code: string | null; category: string; enabled: boolean };

function TrackingPanel({ companyId }: { companyId: string }) {
  const [rows, setRows] = useState<TrackingRow[]>([]);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [message, setMessage] = useState("품목을 불러오는 중입니다.");
  const [saving, setSaving] = useState(false);
  const { confirm, confirmDialog } = useConfirm();
  useEffect(() => {
    const controller = new AbortController();
    api<{ products: TrackingRow[] }>(`/api/inventory?mode=settings&companyId=${encodeURIComponent(companyId)}`, { signal: controller.signal })
      .then(result => {
        setRows(result.products);
        setMessage("");
      })
      .catch(error => {
        if (!controller.signal.aborted) setMessage(error.message);
      });
    return () => controller.abort();
  }, [companyId]);

  const term = query.trim().toLowerCase();
  const filtered = rows.filter(row =>
    (!category || (row.category || "미구분") === category) &&
    [row.name, row.code].some(value => value?.toLowerCase().includes(term))
  );
  async function save(ids: string[], enabled: boolean) {
    const action = enabled ? "켜기" : "끄기";
    if (!await confirm({ title: "재고 관리 " + action, body: `선택한 ${ids.length}개 품목에 적용할까요?`, confirmLabel: action })) return;
    setSaving(true);
    try {
      await api("/api/inventory", { method: "POST", body: JSON.stringify({ companyId, action: "tracking", ids, enabled }) });
      const changed = new Set(ids);
      setRows(current => current.map(row => changed.has(row.id) ? { ...row, enabled } : row));
      setMessage(`${ids.length}개 품목의 재고 관리를 ${enabled ? "켰습니다" : "껐습니다"}.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "저장하지 못했습니다.");
    } finally {
      setSaving(false);
    }
  }
  return <section className="space-y-3">
    <div className="flex flex-wrap gap-2">
      <select aria-label="마스터 구분" className="maju-input" value={category} onChange={event => setCategory(event.target.value)}>
        <option value="">전체 구분</option>
        {Array.from(new Set(rows.map(row => row.category || "미구분"))).sort().map(name => <option key={name}>{name}</option>)}
      </select>
      <SearchInput value={query} onChange={setQuery} placeholder="품목명·품목코드 검색" />
    </div>
    <p role="status">{message}</p>
    <CommonDataTable<TrackingRow>
      key={JSON.stringify([query, category])}
      settingsKey="inventory-tracking"
      filename="재고관리.csv"
      rows={filtered}
      rowKey={row => row.id}
      selectable
      selectionToolbar={ids => <div className="flex flex-wrap items-center gap-2">
        {ids.length}개 선택
        <Button disabled={saving || !ids.length} onClick={() => void save(ids, true)}>재고 관리 켜기</Button>
        <Button variant="outline" disabled={saving || !ids.length} onClick={() => void save(ids, false)}>재고 관리 끄기</Button>
      </div>}
      columns={[
        { key: "name", label: "품목명", value: row => row.name },
        { key: "tracking", label: "재고 관리", value: row => row.enabled ? "켜짐" : "꺼짐" },
        { key: "category", label: "구분", value: row => row.category || "미구분" },
        { key: "purchase", label: "당일 사입", value: row => isSameDayPurchase(row.category) ? "당일 사입" : "—" },
        { key: "code", label: "품목코드", value: row => row.code },
      ]}
    />
    {confirmDialog}
  </section>;
}


type LedgerRow = Awaited<ReturnType<typeof import("@/lib/inventory").inventoryLedger>>[number];

function InventoryLedger({ companyId }: { companyId: string }) {
  const [start, setStart] = useState(() => today().slice(0, 8) + "01");
  const [end, setEnd] = useState(today);
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<LedgerRow[]>([]);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const term = search.trim().toLowerCase();
  const filtered = rows.filter(row => [row.code, row.name].some(value => value.toLowerCase().includes(term)));

  async function loadLedger() {
    setLoading(true);
    setMessage("");
    setRows([]);
    try {
      const params = new URLSearchParams({ mode: "ledger", companyId, start, end });
      const result = await api<{ rows: LedgerRow[] }>(`/api/inventory?${params}`);
      setRows(result.rows);
      if (!result.rows.length) setMessage("종료일까지 입출고 기록이 없습니다.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "수불부를 조회하지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }

  async function download(data: LedgerRow[]) {
    try {
      const XLSX = await import("xlsx");
      const sheet = XLSX.utils.json_to_sheet(data.map(row => ({
        시작일: start, 종료일: end, 품목코드: row.code, 품목명: row.name, 단위: row.unit,
        기초: row.opening, 입고: row.received, 출고: row.issued, 기말: row.closing,
      })));
      const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book, sheet, "재고 수불부");
      XLSX.writeFile(book, `재고수불부_${start}_${end}.xlsx`);
    } catch {
      setMessage("엑셀 파일을 만들지 못했습니다. 다시 시도해 주세요.");
    }
  }

  return <section className="space-y-3">
    <div className="flex flex-wrap items-end gap-2">
      <label>시작일<input type="date" className="maju-input block" disabled={loading} value={start} onChange={e => { setStart(e.target.value); setRows([]); setMessage(""); }} /></label>
      <label>종료일<input type="date" className="maju-input block" disabled={loading} value={end} onChange={e => { setEnd(e.target.value); setRows([]); setMessage(""); }} /></label>
      <Button disabled={loading || !start || !end || start > end} onClick={() => void loadLedger()}>{loading ? "조회 중…" : "수불부 조회"}</Button>
      <Button variant="outline" disabled={!filtered.length} className="md:hidden" onClick={() => void download(filtered)}>엑셀 저장</Button>
    </div>
    <SearchInput value={search} onChange={setSearch} placeholder="수불부 품목명·품목코드 검색" />
    <p role="status" className="text-sm">{start > end ? "종료일을 시작일 이후로 지정하세요." : message}</p>
    {rows.length > 0 && <CommonDataTable<LedgerRow> phoneCards="compact" rows={filtered}
      exportOverride={{ onExport: download }} settingsKey="inventory-ledger" filename="재고수불부.csv" rowKey={row => row.id} selectable={false}
      columns={[
        { key: "name", label: "품목명", value: row => row.name },
        { key: "code", label: "품목코드", value: row => row.code },
        { key: "unit", label: "단위", value: row => row.unit },
        { key: "opening", label: "기초", value: row => row.opening, align: "right" },
        { key: "received", label: "입고", value: row => row.received, align: "right" },
        { key: "issued", label: "출고", value: row => row.issued, align: "right" },
        { key: "closing", label: "기말", value: row => row.closing, align: "right" },
      ]} />}
  </section>;
}


type ValuationItem = { id: string; name: string; code: string; unit: string; quantity: number; average: number | null; amount: number };
type Valuation = { items: ValuationItem[]; closedAt: string | null; closedBy: string | null };

function MonthValuation({ companyId }: { companyId: string }) {
  const [month, setMonth] = useState(today().slice(0, 7));
  const [result, setResult] = useState<Valuation | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const { confirm, confirmDialog } = useConfirm();

  async function readMonth(close: boolean) {
    if (close && !await confirm({ title: "월말 재고 평가 마감", body: `${month} 원장을 다시 집계해 평가액을 고정합니다. 이후 전표 변경은 이 평가에 반영되지 않습니다. 마감할까요?`, confirmLabel: "마감" })) return;
    setBusy(true);
    setMessage("");
    try {
      const params = new URLSearchParams({ mode: "valuation", month, companyId });
      const data = close ? await api<Valuation>("/api/inventory", {
        method: "POST", body: JSON.stringify({ action: "close-valuation", month, companyId }),
      }) : await api<Valuation>(`/api/inventory?${params}`);
      if ("unavailable" in data) {
        setResult(null);
        setMessage("월말 재고 평가 준비 중입니다.");
        return;
      }
      setResult(data);
    } catch (error) {
      setResult(null);
      setMessage(error instanceof Error ? error.message : "월말 평가를 불러오지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="space-y-3">
    <div className="flex flex-wrap items-center gap-2">
      <input className="maju-input" aria-label="평가 월" type="month" max={today().slice(0, 7)} disabled={busy} value={month}
        onChange={event => { setMonth(event.target.value); setResult(null); setMessage(""); }} />
      <Button disabled={busy || !month} onClick={() => void readMonth(false)}>평가 조회</Button>
      {result && !result.closedAt && month < today().slice(0, 7) &&
        <Button variant="outline" disabled={busy} onClick={() => void readMonth(true)}>월 마감</Button>}
    </div>
    <p role="status">{busy ? "평가 중…" : message}</p>
    {result && <>
      <p>{result.closedAt ? `마감 완료 · ${result.closedBy} · ${new Date(result.closedAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}` : "마감 전"} · {result.items.length}품목 · 평가액 {money(result.items.reduce((sum, row) => sum + row.amount, 0))}</p>
      <CommonDataTable<ValuationItem> phoneCards="compact" rows={result.items} settingsKey="inventory-valuation" filename={`월말재고_${month}.csv`} rowKey={row => row.id} selectable={false}
        columns={[
          { key: "name", label: "품목명", value: row => row.name },
          { key: "code", label: "코드", value: row => row.code },
          { key: "quantity", label: "월말 수량", value: row => row.quantity, align: "right" },
          { key: "unit", label: "단위", value: row => row.unit },
          { key: "average", label: "평균 단가(원)", value: row => row.average ?? "—", align: "right" },
          { key: "amount", label: "금액(원)", value: row => row.amount, align: "right" },
        ]} />
    </>}
    {confirmDialog}
  </section>;
}
