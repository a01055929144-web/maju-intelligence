"use client";
import { IconActionButton } from "@/components/ui/icon-action-button";
import { formatWon } from "@/domains/shared/money";
import { kstDateKey, kstToday } from "@/domains/shared/kst-date";
import { MoneyInput } from "@/components/money-input";
import { CommonDataTable, type CommonTableColumn } from "@/components/common-data-table";
import { Button } from "@/components/ui/button";
import { useConfirm, usePrompt } from "@/components/ui/confirm-dialog";
import { Dialog } from "@/components/ui/dialog";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FilePlus2, Printer, RotateCcw, Search, SlidersHorizontal, Trash2, WalletCards, X } from "lucide-react";
import { calculateErpLine, calculateErpTotals, type ErpTaxType } from "@/domains/erp/business-document";
import { createPartnerPaymentAttempt, findCompanyPartnerPaymentAttempt, getPaymentAttemptStorage, loadPartnerPaymentAttempt, partnerPaymentAttemptStorageKey, removePartnerPaymentAttempt, savePartnerPaymentAttempt, type PartnerPaymentAttempt } from "@/domains/erp/payment-attempt";

type DocType = "sale" | "purchase" | "sale_return" | "purchase_return";
type Doc = { id: string; documentType: DocType; documentNumber: string; documentDate: string; status: "draft" | "confirmed" | "cancelled"; customerId?: string; supplierId?: string; sourceType?: string; sourceKey?: string; originalDocumentId?: string; partnerName: string; memo?: string; reason?: string; totalAmount: number; taxAmount: number; createdAt: string; cancelledAt?: string; lines?: Line[] };
type Line = { id?: string; productCatalogId?: string; supplierProductId?: string; productCode?: string; productName: string; specification?: string; unit: string; taxType: ErpTaxType; quantity: number; unitPrice: number };
type Option = { id: string; name: string };
type Options = { customers: Option[]; suppliers: Option[]; products: Array<{ id: string; product_code?: string; canonical_name?: string; purchase_product_name: string; specification_value?: string; specification_unit?: string; sales_unit?: string; tax_type?: ErpTaxType; default_sales_price?: number }>; supplierProducts: Array<{ id: string; supplier_id: string; raw_name: string; raw_spec?: string; raw_unit?: string; latest_cost?: number; parsed_tax_type?: ErpTaxType }> };
const today = () => kstToday();
const money = (v: number) => formatWon(Math.round(v));
const labels = { sale: "매출", purchase: "매입", sale_return: "매출 반품", purchase_return: "매입 반품" } as const;
const statusLabels = { draft: "작성중", confirmed: "확정", cancelled: "취소" } as const;
const emptyLine = (): Line => ({ productName: "", unit: "EA", taxType: "taxable", quantity: 1, unitPrice: 0 });
type InitialPartner = { id: string; type: "customer" | "supplier" };
type LedgerTarget = InitialPartner & { name: string; dateFrom: string; dateTo: string };

function newDocument(initialPartner?: InitialPartner): Doc {
  const isCustomer = initialPartner?.type !== "supplier";
  return { id: "", documentType: isCustomer ? "sale" : "purchase", documentNumber: "저장 시 자동 채번", documentDate: today(), status: "draft", ...(initialPartner ? (isCustomer ? { customerId: initialPartner.id } : { supplierId: initialPartner.id }) : {}), partnerName: "", totalAmount: 0, taxAmount: 0, createdAt: "", lines: [emptyLine()] };
}

class ApiResponseError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers || {}) } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiResponseError(body.message || "요청을 처리하지 못했습니다.", response.status);
  return body as T;
}

export function BusinessDocumentWorkspace({ initialView, showStatements = false, showLedgerPrint = false, showReceivables = false, cancellationEnabled = false, companyId = "", ledgerCompanyId, initialPartner, initialDocument, initialMessage = "", returnEnabled = false }: { initialView?: string; showStatements?: boolean; showLedgerPrint?: boolean; showReceivables?: boolean; cancellationEnabled?: boolean; companyId?: string; ledgerCompanyId: string; initialPartner?: InitialPartner; initialDocument?: Doc; initialMessage?: string; returnEnabled?: boolean }) {
  const { confirm, confirmDialog } = useConfirm();
  const suffix = companyId ? `?companyId=${encodeURIComponent(companyId)}` : "";
  const ledgerType = initialView === "supplier" || initialView === "customer" ? initialView : undefined;
  const type = initialView === "purchase" || initialView === "sale" ? initialView : "";
  const date = type ? today() : "";
  const [tab, setTab] = useState<"documents" | "ledger">(ledgerType ? "ledger" : "documents");
  const [ledgerTarget, setLedgerTarget] = useState<LedgerTarget>();
  const [documents, setDocuments] = useState<Doc[]>([]);
  const [options, setOptions] = useState<Options>({ customers: [], suppliers: [], products: [], supplierProducts: [] });
  const [filters, setFilters] = useState({ dateFrom: date, dateTo: date, type: String(type), status: type ? "confirmed" : "", partnerId: initialPartner?.id || "" });
  const [includeCancelled, setIncludeCancelled] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(Boolean(type));
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editor, setEditor] = useState<Doc | null>(() => initialDocument ?? (initialPartner ? newDocument(initialPartner) : null));
  const [message, setMessage] = useState(initialMessage);
  const [busy, setBusy] = useState(false);
  const [confirmationError, setConfirmationError] = useState<{ id: string; message: string }>();
  const uncheckedConfirmations = useRef(new Set<string>());
  const load = useCallback(async () => {
    const query = new URLSearchParams({ ...(companyId ? { companyId } : {}), ...(includeCancelled ? { includeCancelled: "true" } : {}), ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)) });
    const result = await api<{ items: Doc[] }>(`/api/business-documents?${query}`);
    setDocuments(result.items);
  }, [companyId, filters, includeCancelled]);
  const activeFilterCount = Object.values(filters).filter(Boolean).length + Number(includeCancelled);
  const resetFilters = () => {
    setFilters({ dateFrom: "", dateTo: "", type: "", status: "", partnerId: "" });
    setIncludeCancelled(false);
  };
  const filterFields = (mobile = false) => <>
    <input aria-label="조회 시작일" className="maju-input" type="date" value={filters.dateFrom} onChange={(e) => setFilters({ ...filters, dateFrom: e.target.value })} />
    <input aria-label="조회 종료일" className="maju-input" type="date" value={filters.dateTo} onChange={(e) => setFilters({ ...filters, dateTo: e.target.value })} />
    <select aria-label="전표 유형" className="maju-input" value={filters.type} onChange={(e) => setFilters({ ...filters, type: e.target.value })}><option value="">유형 전체</option><option value="sale">매출</option><option value="purchase">매입</option><option value="sale_return">매출 반품</option><option value="purchase_return">매입 반품</option></select>
    <select aria-label="전표 상태" className="maju-input" value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}><option value="">상태 전체</option><option value="draft">작성중</option><option value="confirmed">확정</option><option value="cancelled">취소</option></select>
    <select aria-label="거래처 필터" className="maju-input" value={filters.partnerId} onChange={(e) => setFilters({ ...filters, partnerId: e.target.value })}><option value="">거래처 전체</option><optgroup label="매출처">{options.customers.map((partner) => <option key={`customer-${partner.id}`} value={partner.id}>{partner.name}</option>)}</optgroup><optgroup label="매입처">{options.suppliers.map((partner) => <option key={`supplier-${partner.id}`} value={partner.id}>{partner.name}</option>)}</optgroup></select>
    <div className={`flex items-center gap-2 ${mobile ? "justify-between" : ""}`}>{cancellationEnabled ? <label className="flex min-h-11 items-center gap-2 text-sm font-semibold"><input checked={includeCancelled} onChange={(event) => setIncludeCancelled(event.target.checked)} type="checkbox" /> 삭제한 전표 보기</label> : null}{mobile ? null : <button className="maju-button-secondary" onClick={() => void load()}><Search className="h-4 w-4" /> 조회</button>}</div>
  </>;
  useEffect(() => { void Promise.all([load(), api<Options>(`/api/business-documents${suffix}${suffix ? "&" : "?"}mode=options`).then(setOptions)]).catch((e) => setMessage(e.message)); }, [load, suffix]);

  const openNew = (type: "sale" | "purchase" = "sale") => setEditor(newDocument(initialPartner && (type === "sale") === (initialPartner.type === "customer") ? initialPartner : undefined));
  const readDocument = async (id: string) => {
    const { document } = await api<{ document: Doc }>(`/api/business-documents/${encodeURIComponent(id)}${suffix}`);
    if (document?.id !== id || !["draft", "confirmed", "cancelled"].includes(document.status)) {
      throw new Error("전표 상태를 확인하지 못했습니다.");
    }
    return document;
  };
  const openDocument = async (documentId: string) => {
    setBusy(true); setMessage("");
    try { setEditor(await readDocument(documentId)); }
    catch (e) { setMessage(e instanceof Error ? e.message : "전표를 열지 못했습니다."); } finally { setBusy(false); }
  };
  const confirmDocument = async (id: string) => {
    const post = async () => {
      const { document } = await api<{ document: Doc }>(`/api/business-documents/${encodeURIComponent(id)}/actions${suffix}`, {
        method: "POST", body: JSON.stringify({ action: "confirm", companyId }),
      });
      if (document?.id !== id || document.status !== "confirmed") throw new Error("확정 응답을 확인하지 못했습니다.");
      uncheckedConfirmations.current.delete(id);
      return document;
    };
    const recover = async () => {
      const document = await readDocument(id).catch(() => {
        throw new Error("확정 상태를 조회하지 못했습니다. 다시 확정을 누르면 같은 전표의 상태를 먼저 확인합니다.");
      });
      uncheckedConfirmations.current.delete(id);
      return document;
    };
    const confirmOrRecordUnknown = async () => {
      try { return await post(); }
      catch (error) {
        uncheckedConfirmations.current.add(id);
        throw error;
      }
    };

    if (uncheckedConfirmations.current.has(id)) {
      const document = await recover();
      return document.status === "draft" ? confirmOrRecordUnknown() : document;
    }
    try { return await confirmOrRecordUnknown(); }
    catch (error) {
      const document = await recover();
      if (document.status !== "draft") return document;
      if (error instanceof ApiResponseError && error.status < 500 && error.status !== 408) throw error;
      return confirmOrRecordUnknown();
    }
  };
  const act = async (doc: Doc, action: "confirm" | "cancel" | "return", returnLines?: Array<{ lineId: string; quantity: number }>, reason = "") => {
    setBusy(true); setMessage("작업 진행 중입니다…");
    setConfirmationError(undefined);
    try {
      if (action === "confirm") {
        const document = await confirmDocument(doc.id);
        setEditor(document);
        setMessage(document.status === "confirmed" ? "전표를 확정했습니다." : "이미 취소된 전표입니다.");
        await load().catch(() => setMessage("전표 상태를 확인했습니다. 목록을 다시 조회해 주세요."));
        return;
      }
      const result = await api<{ document: Doc }>(`/api/business-documents/${doc.id}/actions${suffix}`, { method: "POST", body: JSON.stringify({ action, reason, companyId, returnLines }) });
      setEditor(result.document); setMessage(action === "return" ? "반품 전표 초안을 만들었습니다." : "처리했습니다."); await load();
    } catch (e) {
      const message = e instanceof Error ? e.message : "처리하지 못했습니다.";
      if (action === "confirm") {
        setConfirmationError({ id: doc.id, message: uncheckedConfirmations.current.has(doc.id)
          ? "확정 여부를 확인하지 못했습니다. 다시 확정을 누르면 같은 전표의 상태를 먼저 확인합니다."
          : message });
        setMessage("");
      } else setMessage(message);
    } finally { setBusy(false); }
  };
  const deleteDocument = async (doc: Doc, reason: string) => {
    if (doc.status === "draft") await api(`/api/business-documents/${doc.id}${suffix}`, { method: "DELETE" });
    else if (doc.status === "confirmed") await api(`/api/business-documents/${doc.id}/actions${suffix}`, { method: "POST", body: JSON.stringify({ action: "cancel", reason: reason.trim() || "삭제", companyId }) });
  };
  const removeDocuments = async (ids: string[]) => {
    const targets = documents.filter((doc) => ids.includes(doc.id) && doc.status !== "cancelled");
    if (!targets.length) return;
    const orderCount = targets.filter((doc) => doc.sourceType === "order").length;
    let reason = "";
    if (!(await confirm({
      title: targets.length > 1 ? `전표 ${targets.length}건 삭제` : "전표 삭제",
      body: <div className="space-y-3"><p>작성중 전표는 지우고, 확정 전표는 원장·재고를 되돌린 뒤 삭제한 전표로 보관합니다.</p>{orderCount ? <p className="text-rose-700">주문 원천 전표 {orderCount}건은 접수·전표 원자 취소 계약 적용 전이라 삭제되지 않습니다.</p> : null}<label className="block text-left text-xs font-bold">사유 (선택)<input className="maju-input mt-1" defaultValue="" onChange={(event) => { reason = event.target.value; }} placeholder="비우면 ‘삭제’로 기록" /></label></div>,
      confirmLabel: "삭제",
      tone: "danger",
    }))) return;
    setBusy(true); setMessage("전표를 삭제하고 있습니다…");
    const failures: string[] = [];
    try {
      for (const doc of targets) {
        try { await deleteDocument(doc, reason || "삭제"); }
        catch (error) { failures.push(`${doc.documentNumber}: ${error instanceof Error ? error.message : "삭제하지 못했습니다."}`); }
      }
      await load();
      setSelected(new Set(failures.length ? targets.filter((doc) => failures.some((failure) => failure.startsWith(`${doc.documentNumber}:`))).map((doc) => doc.id) : []));
      setMessage(failures.length ? failures.join("\n") : `${targets.length}건을 삭제했습니다.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "삭제 결과를 새로 불러오지 못했습니다.");
    } finally {
      setBusy(false);
    }
  };
  const removeDraft = async (doc: Doc) => {
    if (doc.status !== "draft") return;
    setBusy(true); setMessage("삭제 중입니다…");
    try {
      await api(`/api/business-documents/${doc.id}${suffix}`, { method: "DELETE" });
      setEditor(null);
      setMessage("작성중 전표를 삭제했습니다.");
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "전표를 삭제하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  };

  const columns: CommonTableColumn<Doc>[] = [
    { key: "date", label: "거래일", value: (doc) => doc.documentDate, width: 120 },
    { key: "number", label: "전표번호", value: (doc) => doc.documentNumber, searchable: true, width: 170 },
    { key: "type", label: "유형", value: (doc) => labels[doc.documentType], width: 100 },
    { key: "partner", label: "거래처", value: (doc) => doc.partnerName, searchable: true, weight: 2 },
    { key: "status", label: "상태", value: (doc) => statusLabels[doc.status], width: 90 },
    { key: "total", label: "합계", value: (doc) => doc.totalAmount, render: (doc) => money(doc.totalAmount), align: "right", total: true, totalFormat: money, width: 130 },
    { key: "actions", label: "작업", value: () => "", sortable: false, render: (doc) => <div className="flex justify-end gap-3"><button className="font-semibold text-teal-700" disabled={busy} onClick={() => void openDocument(doc.id)} type="button">열기</button>{cancellationEnabled && doc.status !== "cancelled" ? <IconActionButton action="delete" disabled={busy} label="문서 삭제" onClick={() => void removeDocuments([doc.id])} /> : null}</div>, align: "right", width: 140 },
  ];

  return <div className="space-y-4">{confirmDialog}
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
      <div className="flex gap-1 rounded-lg bg-slate-100 p-1">
        <button className={`rounded-lg px-4 py-2 text-sm font-semibold ${tab === "documents" ? "bg-white text-slate-950 shadow-sm" : "text-slate-500"}`} onClick={() => { setLedgerTarget(undefined); setTab("documents"); }}>전표</button>
        <button className={`rounded-lg px-4 py-2 text-sm font-semibold ${tab === "ledger" ? "bg-white text-slate-950 shadow-sm" : "text-slate-500"}`} onClick={() => setTab("ledger")}>거래처원장</button>
      </div>
      {tab === "documents" && <div className="flex gap-2"><button className="maju-button-secondary" onClick={() => openNew("purchase")}><FilePlus2 className="h-4 w-4" /> 매입 전표</button><button className="maju-button-primary" onClick={() => openNew("sale")}><FilePlus2 className="h-4 w-4" /> 매출 전표</button></div>}
    </div>
    {message && <div className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900">{message}</div>}
    {tab === "documents" ? <>
      <div className="flex gap-2 sm:hidden"><Button className="flex-1" onClick={() => setFiltersOpen(true)} type="button"><SlidersHorizontal aria-hidden="true" className="h-4 w-4" />조회 조건{activeFilterCount ? ` ${activeFilterCount}` : ""}</Button><Button onClick={() => void load()} type="button"><Search aria-hidden="true" className="h-4 w-4" />조회</Button></div>
      <div className="hidden gap-2 rounded-lg border border-slate-200 bg-white p-3 sm:grid md:grid-cols-6">{filterFields()}</div>
      {filtersOpen ? <Dialog fullScreenOnMobile onClose={() => setFiltersOpen(false)} title="조회 조건"><div className="mt-6 grid gap-3">{filterFields(true)}<div className="grid grid-cols-2 gap-2"><Button onClick={resetFilters} type="button">초기화</Button><Button onClick={() => { setFiltersOpen(false); void load(); }} type="button">결과 보기</Button></div></div></Dialog> : null}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
        {cancellationEnabled && selected.size ? <div className="flex flex-wrap items-center gap-2 border-b border-teal-300 bg-teal-50 px-3 py-2 text-sm"><b>선택 {selected.size}건</b><button className="maju-button-secondary h-8 text-xs text-rose-700" disabled={busy} onClick={() => void removeDocuments(Array.from(selected))} type="button">선택 삭제</button><button className="ml-auto text-xs font-bold underline" onClick={() => setSelected(new Set())} type="button">선택 해제</button></div> : null}
        <CommonDataTable columns={columns} emptyMessage="조건에 맞는 전표가 없습니다." filename="전표.csv" phoneCards rowKey={(doc) => doc.id} rows={documents} selectable={cancellationEnabled} selection={cancellationEnabled ? { selected, onChange: setSelected } : undefined} settingsKey="business-documents" />
      </div>
    </> : <LedgerPanel initialType={ledgerType} showStatements={showStatements} showLedgerPrint={showLedgerPrint} showReceivables={showReceivables} key={ledgerCompanyId} companyId={ledgerCompanyId} options={options} openingDocument={busy} onOpenDocument={openDocument} initialTarget={ledgerTarget} />}
    {editor && <DocumentEditor key={`${editor.id}:${editor.status}`} busy={busy} confirmationError={confirmationError?.id === editor.id ? confirmationError.message : undefined} cancellationEnabled={cancellationEnabled} companyId={companyId} doc={editor} options={options} returnEnabled={returnEnabled} onAct={act} onOpenDocument={openDocument} onClose={() => setEditor(null)} onOpenLedger={tab === "documents" ? (target) => {
      setLedgerTarget(target);
      setEditor(null);
      setTab("ledger");
    } : undefined} onDelete={removeDraft} onSaved={async (doc) => { setEditor(doc); setMessage("전표를 저장했습니다."); await load(); }} />}
  </div>;
}

function DocumentEditor({ busy, cancellationEnabled, companyId, confirmationError, doc, options, returnEnabled, onAct, onOpenDocument, onClose, onOpenLedger, onDelete, onSaved }: { busy: boolean; cancellationEnabled: boolean; companyId: string; confirmationError?: string; doc: Doc; options: Options; returnEnabled: boolean; onAct: (doc: Doc, action: "confirm" | "cancel" | "return", returnLines?: Array<{ lineId: string; quantity: number }>, reason?: string) => Promise<void>; onOpenDocument: (documentId: string) => Promise<void>; onClose: () => void; onOpenLedger?: (target: LedgerTarget) => void; onDelete: (doc: Doc) => Promise<void>; onSaved: (doc: Doc) => Promise<void> }) {
  const { confirm, confirmDialog } = useConfirm();
  const { prompt, promptDialog } = usePrompt();
  const [form, setForm] = useState({ ...doc, lines: doc.lines?.length ? doc.lines : [emptyLine()] });
  const [error, setError] = useState(""); const [saving, setSaving] = useState(false);
  const [selectedLineIds, setSelectedLineIds] = useState<string[]>([]);
  const [inventoryStatus, setInventoryStatus] = useState<Array<{ resolve_status: string; line_count: number }>>([]);
  const [contractPrices, setContractPrices] = useState<Record<string, { taxType: ErpTaxType; unitPrice: number }>>({});
  const isSale = form.documentType.startsWith("sale"); const isDraft = form.status === "draft"; const isReturn = form.documentType.includes("return");
  const isConfirmed = form.status === "confirmed"; const canEdit = isDraft || isConfirmed;
  const totals = useMemo(() => calculateErpTotals(form.lines.map((line) => ({ quantity: Number(line.quantity), unitPrice: Number(line.unitPrice), taxType: line.taxType }))), [form.lines]);
  const catalog = isSale ? options.products : options.supplierProducts.filter((x) => !form.supplierId || x.supplier_id === form.supplierId);
  useEffect(() => {
    if (!isSale || !form.customerId) { setContractPrices({}); return; }
    const query = companyId ? `?companyId=${encodeURIComponent(companyId)}` : "";
    void api<{ agreements: Array<{ productCatalogId: string; status: string; taxType: ErpTaxType; unitPrice: number }> }>(`/api/customers/${form.customerId}/contract-prices${query}`)
      .then(({ agreements }) => setContractPrices(Object.fromEntries(
        agreements
          .filter((item) => item.status === "active")
          .map((item) => [item.productCatalogId, { taxType: item.taxType, unitPrice: item.unitPrice }]),
      )))
      .catch(() => setContractPrices({}));
  }, [companyId, form.customerId, isSale]);
  useEffect(() => { if (!form.id || form.status !== "confirmed") return; void api<{ status: Array<{ resolve_status: string; line_count: number }> }>(`/api/inventory/documents/${form.id}${companyId ? `?companyId=${companyId}` : ""}`).then((x) => setInventoryStatus(x.status)).catch(() => setInventoryStatus([])); }, [companyId, form.id, form.status]);
  const save = async () => {
    // CC-30 E1: 매출 전표에 단가 0원 줄이 있으면 저장 전에 한 번 물어본다(가격이 안 들어온 줄을 놓치지 않게).
    const zeroLines = isSale ? form.lines.filter((line) => line.productName.trim() && !(Number(line.unitPrice) > 0)).length : 0;
    if (zeroLines && !(await confirm({ title: "0원 품목 확인", body: `단가가 0원인 줄이 ${zeroLines}개 있습니다. 그대로 저장할까요?\n가격 관리에서 판매가를 먼저 확인해 보세요.`, confirmLabel: "그대로 저장" }))) return;
    setSaving(true); setError("");
    try {
      let reason = form.reason || "";
      if (isConfirmed) {
        const oldPartnerId = isSale ? doc.customerId : doc.supplierId;
        const nextPartnerId = isSale ? form.customerId : form.supplierId;
        if (oldPartnerId !== nextPartnerId) {
          const from = doc.partnerName;
          const to = (isSale ? options.customers : options.suppliers).find((item) => item.id === nextPartnerId)?.name || "선택 거래처";
          if (!(await confirm({ title: "거래처 변경", body: `${from} → ${to}로 이동합니다. 원장 금액도 함께 옮겨집니다.`, confirmLabel: "이동" }))) return;
        }
        reason = (await prompt({ title: "수정 사유", label: "수정 사유", body: "확정된 전표를 고칩니다. 사유는 선택입니다.", defaultValue: reason, confirmLabel: "저장", cancelLabel: "사유 없이 저장" })) || "";
      }
      const url = form.id ? `/api/business-documents/${form.id}${companyId ? `?companyId=${companyId}` : ""}` : "/api/business-documents";
      const result = await api<{ document: Doc }>(url, { method: form.id ? "PATCH" : "POST", body: JSON.stringify({ ...form, reason, companyId }) });
      await onSaved(result.document);
    } catch (e) { setError(e instanceof Error ? e.message : "저장하지 못했습니다."); } finally { setSaving(false); }
  };
  const patchLine = (index: number, patch: Partial<Line>) => setForm({ ...form, lines: form.lines.map((line, i) => i === index ? { ...line, ...patch } : line) });
  const chooseProduct = (index: number, id: string) => {
    if (isSale) { const product = options.products.find((x) => x.id === id); const contract = contractPrices[id]; if (product) patchLine(index, { productCatalogId: product.id, supplierProductId: undefined, productCode: product.product_code, productName: product.canonical_name || product.purchase_product_name, specification: [product.specification_value, product.specification_unit].filter(Boolean).join(" "), unit: product.sales_unit || "EA", taxType: contract?.taxType || product.tax_type || "taxable", unitPrice: Number(contract?.unitPrice ?? product.default_sales_price ?? 0) }); }
    else { const product = options.supplierProducts.find((x) => x.id === id); if (product) patchLine(index, { supplierProductId: product.id, productCatalogId: undefined, productName: product.raw_name, specification: product.raw_spec, unit: product.raw_unit || "EA", taxType: product.parsed_tax_type || "taxable", unitPrice: Number(product.latest_cost || 0) }); }
  };
  const selectedTotal = form.lines.filter((line) => line.id && selectedLineIds.includes(line.id)).reduce((sum, line) => sum + calculateErpLine({ quantity: Number(line.quantity), unitPrice: Number(line.unitPrice), taxType: line.taxType }).totalAmount, 0);
  const runLineAction = async (action: "move-lines" | "copy-lines") => {
    if (!selectedLineIds.length) return;
    const copyAcross = action === "copy-lines" && await confirm({ title: "복사할 전표 계열", body: "반대 계열로 복사하시겠습니까? 취소하면 같은 계열로 복사합니다.", confirmLabel: "반대 계열로 복사", cancelLabel: "같은 계열로 복사" });
    const targetDocumentType: "sale" | "purchase" = copyAcross ? (isSale ? "purchase" : "sale") : (isSale ? "sale" : "purchase");
    const partnerList = targetDocumentType === "sale" ? options.customers : options.suppliers;
    const targetName = await prompt({ title: action === "move-lines" ? "품목 이동" : "품목 복사", label: `${targetDocumentType === "sale" ? "매출처" : "매입처"} 이름`, body: `${targetDocumentType === "sale" ? "매출처" : "매입처"} 이름을 정확히 입력해 주세요.`, required: true, confirmLabel: "다음" });
    if (!targetName) return;
    const matches = partnerList.filter((item) => item.name.trim() === targetName.trim());
    if (matches.length !== 1) return setError("거래처 이름을 정확히 입력해 주세요.");
    if (copyAcross && !(await confirm({ title: "복사 단가 확인", body: "단가가 원전표 단가 그대로 복사됩니다. 매입가/판매가로 확인 후 확정하세요.", confirmLabel: "확인 후 복사" }))) return;
    const reason = action === "move-lines" ? (await prompt({ title: "이동 사유", label: "이동 사유", body: "사유는 선택입니다.", confirmLabel: "이동", cancelLabel: "사유 없이 이동" })) || "" : "";
    setSaving(true); setError("");
    try {
      const result = await api<{ document: Doc }>(`/api/business-documents/${form.id}/actions${companyId ? `?companyId=${companyId}` : ""}`, { method: "POST", body: JSON.stringify({ action, companyId, lineIds: selectedLineIds, targetPartnerId: matches[0].id, targetDocumentType, reason }) });
      setSelectedLineIds([]);
      await onSaved(result.document);
    } catch (e) { setError(e instanceof Error ? e.message : "품목을 처리하지 못했습니다."); } finally { setSaving(false); }
  };
  const originalDocumentId = isConfirmed && isReturn ? doc.originalDocumentId : undefined;
  const ledgerPartner: InitialPartner | null = doc.customerId ? { type: "customer", id: doc.customerId }
    : doc.supplierId ? { type: "supplier", id: doc.supplierId } : null;
  const cancelledDate = doc.status === "cancelled" && doc.cancelledAt ? kstDateKey(doc.cancelledAt) : "";
  const [ledgerDateFrom, ledgerDateTo] = [doc.documentDate, cancelledDate || doc.documentDate].sort();
  return <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40">{confirmDialog}{promptDialog}<div className="flex h-full w-full max-w-5xl flex-col bg-white shadow-2xl">
    <header className="flex items-center justify-between border-b px-5 py-4"><div><div className="text-xs font-semibold text-teal-700">{labels[form.documentType]}</div><h2 className="text-xl font-bold">{form.documentNumber}</h2></div><button aria-label="닫기" onClick={onClose}><X /></button></header>
    <div className="flex-1 space-y-5 overflow-y-auto p-5">
      {(error || confirmationError) && <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700" role="alert">{error || confirmationError}</div>}
      {originalDocumentId && <button className="maju-button-secondary" disabled={busy || saving} onClick={() => void onOpenDocument(originalDocumentId)} type="button">원전표 열기</button>}
      {isConfirmed && <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-slate-50 p-3 text-sm"><b>재고</b>{inventoryStatus.map((x) => <span key={x.resolve_status} className={`rounded-full px-2 py-1 text-xs font-semibold ${x.resolve_status === "ok" ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-800"}`}>{x.resolve_status === "ok" ? "반영" : x.resolve_status === "pending_application" ? "반영 대기" : x.resolve_status} {Number(x.line_count)}줄</span>)}{inventoryStatus.some((x) => x.resolve_status !== "ok") && <button className="maju-button-secondary ml-auto" onClick={async () => { try { const result = await api<{ status: typeof inventoryStatus }>(`/api/inventory/documents/${form.id}${companyId ? `?companyId=${companyId}` : ""}`, { method: "POST", body: JSON.stringify({ companyId }) }); setInventoryStatus(result.status); } catch (e) { setError(e instanceof Error ? e.message : "재고를 재반영하지 못했습니다."); } }}>재고 재반영</button>}</div>}
      <div className="grid gap-3 md:grid-cols-3"><label className="text-sm font-semibold">거래일<input disabled={!canEdit} className="maju-input mt-1 w-full" type="date" value={form.documentDate} onChange={(e) => setForm({ ...form, documentDate: e.target.value })} /></label><label className="text-sm font-semibold">{isSale ? "매출처" : "매입처"}<select disabled={!canEdit || Boolean(form.originalDocumentId)} className="maju-input mt-1 w-full" value={isSale ? form.customerId || "" : form.supplierId || ""} onChange={(e) => setForm({ ...form, ...(isSale ? { customerId: e.target.value } : { supplierId: e.target.value }) })}><option value="">선택</option>{(isSale ? options.customers : options.suppliers).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label><label className="text-sm font-semibold">메모<input disabled={!canEdit} className="maju-input mt-1 w-full" value={form.memo || ""} onChange={(e) => setForm({ ...form, memo: e.target.value })} /></label></div>
      <div className="space-y-2"><div className="flex items-center justify-between"><h3 className="font-bold">품목</h3>{canEdit && !isReturn && <button className="maju-button-secondary" onClick={() => setForm({ ...form, lines: [...form.lines, emptyLine()] })}>+ 품목 추가</button>}</div>{isReturn && <p className="text-sm text-slate-600">반품은 원전표의 품목·단가를 유지하고 수량만 조정할 수 있습니다.</p>}{form.lines.map((line, index) => { const amount = calculateErpLine({ quantity: Number(line.quantity), unitPrice: Number(line.unitPrice), taxType: line.taxType }); return <div key={line.id || index} className="grid gap-2 rounded-lg border border-slate-200 p-3 md:grid-cols-[auto_2fr_0.7fr_0.7fr_1fr_0.8fr_auto]">{line.id ? <input aria-label={`${line.productName} 선택`} type="checkbox" checked={selectedLineIds.includes(line.id)} onChange={(e) => setSelectedLineIds(e.target.checked ? [...selectedLineIds, line.id!] : selectedLineIds.filter((id) => id !== line.id))} /> : <span />}<select disabled={!canEdit || isReturn} className="maju-input" value={line.productCatalogId || line.supplierProductId || ""} onChange={(e) => chooseProduct(index, e.target.value)}><option value="">품목 선택</option>{catalog.map((x) => <option key={x.id} value={x.id}>{"raw_name" in x ? x.raw_name : x.canonical_name || x.purchase_product_name}</option>)}</select><input disabled={!canEdit} className="maju-input" type="number" min="0.001" step="0.001" value={line.quantity} onChange={(e) => patchLine(index, { quantity: Number(e.target.value) })} /><input disabled={!canEdit || isReturn} className="maju-input" value={line.unit} onChange={(e) => patchLine(index, { unit: e.target.value })} /><MoneyInput ariaLabel={`품목 ${index + 1} 단가`} disabled={!canEdit || isReturn} className="maju-input w-full" onCommit={(next) => patchLine(index, { unitPrice: next ?? 0 })} value={line.unitPrice} /><select disabled={!canEdit || isReturn} className="maju-input" value={line.taxType} onChange={(e) => patchLine(index, { taxType: e.target.value as ErpTaxType })}><option value="taxable">과세</option><option value="exempt">면세</option></select><div className="flex items-center gap-2 text-right"><strong className="min-w-24">{money(amount.totalAmount)}</strong>{canEdit && <IconActionButton action="delete" label="품목 줄 삭제" onClick={() => setForm({ ...form, lines: form.lines.filter((_, i) => i !== index) })} />}</div></div>; })}</div>
      {selectedLineIds.length > 0 && <div className="sticky bottom-0 flex flex-wrap items-center gap-2 rounded-lg border border-teal-200 bg-white p-3 shadow-lg"><strong>선택 {selectedLineIds.length}건 · {money(selectedTotal)}</strong><button className="maju-button-secondary ml-auto" disabled={saving || form.documentType.includes("return")} onClick={() => void runLineAction("move-lines")}>선택 품목 이동</button><button className="maju-button-primary" disabled={saving} onClick={() => void runLineAction("copy-lines")}>선택 품목 복사</button></div>}
      <div className="ml-auto grid max-w-lg grid-cols-2 gap-2 rounded-lg bg-slate-50 p-4 text-sm"><span>과세 공급가</span><b className="text-right">{money(totals.taxableSupplyAmount)}</b><span>면세 공급가</span><b className="text-right">{money(totals.exemptSupplyAmount)}</b><span>부가세</span><b className="text-right">{money(totals.taxAmount)}</b><span className="text-base font-bold">합계</span><b className="text-right text-lg text-teal-800">{money(totals.totalAmount)}</b></div>
    </div>
    <footer className="flex flex-wrap justify-end gap-2 border-t p-4">
      {!isDraft && onOpenLedger && ledgerPartner && <button className="maju-button-secondary" type="button" disabled={saving || busy}
        onClick={() => onOpenLedger({ ...ledgerPartner, name: doc.partnerName, dateFrom: ledgerDateFrom, dateTo: ledgerDateTo })}>거래처원장 보기</button>}
      {isConfirmed && <><button className="maju-button-primary mr-auto" disabled={saving} onClick={() => void save()}>{saving ? "저장 중…" : "수정 저장"}</button><a className="maju-button-secondary" href={`/operations/documents/${form.id}/print${companyId ? `?companyId=${companyId}` : ""}`} target="_blank"><Printer className="h-4 w-4" /> 거래명세서</a>{returnEnabled && ["sale", "purchase"].includes(form.documentType) && <button className="maju-button-secondary" disabled={busy || selectedLineIds.length === 0} onClick={() => void onAct(form, "return", form.lines.filter((line) => line.id && selectedLineIds.includes(line.id)).map((line) => ({ lineId: line.id!, quantity: Number(line.quantity) })))}><RotateCcw className="h-4 w-4" /> 선택 품목 반품</button>}{cancellationEnabled && <button className="maju-button-secondary text-rose-600" disabled={busy || form.sourceType === "order"} title={form.sourceType === "order" ? "주문 상태와 원자적으로 처리하는 계약 적용 뒤 사용할 수 있습니다." : undefined} onClick={async () => { let reason = ""; if (await confirm({ title: "전표 삭제", body: <div className="space-y-3"><p>원장·재고를 되돌리고 삭제한 전표로 보관합니다.</p><label className="block text-left text-xs font-bold">사유 (선택)<input className="maju-input mt-1" onChange={(event) => { reason = event.target.value; }} placeholder="비우면 ‘삭제’로 기록" /></label></div>, confirmLabel: "삭제", tone: "danger" })) await onAct(form, "cancel", undefined, reason || "삭제"); }}>삭제</button>}</>}{isDraft && <>{cancellationEnabled && form.id && <button className="maju-button-secondary mr-auto text-rose-600" disabled={busy || saving} onClick={async () => { if (await confirm({ title: "작성중 전표 삭제", body: `${form.documentNumber} 작성중 전표를 삭제합니다. 되돌릴 수 없습니다.`, confirmLabel: "삭제", tone: "danger" })) await onDelete(form); }}><Trash2 className="h-4 w-4" /> 작성중 삭제</button>}<button className="maju-button-secondary" disabled={saving} onClick={() => void save()}>{saving ? "저장 중…" : "작성중 저장"}</button>{form.id && <button className="maju-button-primary" disabled={busy} onClick={() => void onAct(form, "confirm")}>확정</button>}</>}</footer>
  </div></div>;
}

function LedgerPanel({ initialType, showStatements, showLedgerPrint, showReceivables, companyId, options, openingDocument, onOpenDocument, initialTarget }: {
  showStatements: boolean;
  showLedgerPrint: boolean;
  showReceivables: boolean;
  initialType?: InitialPartner["type"];
  initialTarget?: LedgerTarget;
  companyId: string;
  options: Options;
  openingDocument: boolean;
  onOpenDocument: (documentId: string) => Promise<void>;
}) {
  const { prompt, promptDialog } = usePrompt();
  const [type, setType] = useState<InitialPartner["type"]>(initialTarget?.type ?? initialType ?? "customer");
  const [partnerId, setPartnerId] = useState(initialTarget?.id ?? "");
  const [dateFrom, setDateFrom] = useState(initialTarget?.dateFrom ?? `${today().slice(0, 7)}-01`);
  const [dateTo, setDateTo] = useState(initialTarget?.dateTo ?? today());
  const { confirm, confirmDialog } = useConfirm();
  const [paymentDocumentId, setPaymentDocumentId] = useState("");
  const [receiptMethod, setReceiptMethod] = useState<"bank" | "card">("bank");
  const [paymentBusy, setPaymentBusy] = useState(false);
  const paymentInFlight = useRef(false);
  const ledgerScope = useRef(0);
  const ledgerRequest = useRef<AbortController | null>(null);
  const [ledger, setLedger] = useState<{ openingBalance: number; closingBalance: number; paymentEnabled?: boolean; documentPaymentEnabled?: boolean; documents?: Array<{ id: string; document_number: string; remaining_amount: number }>; entries: Array<{ id: string; entry_date: string; entry_type: string; amount: number; runningBalance: number; memo?: string; source_document_id: string | null; payment_allocations?: Array<{ document_id: string; allocated_amount: number }> }> } | null>(null);
  const [message, setMessage] = useState(""); const [pendingAttempt, setPendingAttempt] = useState<PartnerPaymentAttempt | null>(null); const pendingPayment = useRef<PartnerPaymentAttempt | null>(null); const partners = type === "customer" ? options.customers : options.suppliers;
  const showPendingPayment = useCallback((attempt: PartnerPaymentAttempt) => { pendingPayment.current = attempt; setPendingAttempt(attempt); setType(attempt.partnerType); setPartnerId(attempt.partnerId); }, []);
  useEffect(() => {
    const storage = getPaymentAttemptStorage();
    if (!storage) return;
    const attempt = initialTarget
      ? loadPartnerPaymentAttempt(storage, { companyId, partnerType: initialTarget.type, partnerId: initialTarget.id })
      : findCompanyPartnerPaymentAttempt(storage, companyId);
    if (attempt) showPendingPayment(attempt);
  }, [companyId, initialTarget, showPendingPayment]);
  useEffect(() => () => {
    ledgerScope.current += 1;
    ledgerRequest.current?.abort();
  }, [companyId]);
  const paymentLabel = type === "customer" ? "입금" : "지급";
  const paymentDocuments = ledger?.documentPaymentEnabled
    ? ledger.documents?.filter(item => item.remaining_amount > 0) ?? []
    : [];
  const selectedPaymentDocument = paymentDocuments.find(item => item.id === paymentDocumentId);
  const clearLedger = () => {
    ledgerScope.current += 1;
    ledgerRequest.current?.abort();
    setPaymentDocumentId("");
    setLedger(null);
    setMessage("");
  };
  const load = async () => {
    if (!partnerId) return setMessage("거래처를 선택해 주세요.");
    ledgerRequest.current?.abort();
    const request = new AbortController();
    ledgerRequest.current = request;
    const q = new URLSearchParams({ ...(companyId ? { companyId } : {}), partnerType: type, partnerId, dateFrom, dateTo });
    setPaymentDocumentId("");
    setLedger(null);
    setMessage("");
    try {
      const result = await api<NonNullable<typeof ledger>>(`/api/partner-ledger?${q}`, { signal: request.signal });
      if (!request.signal.aborted) setLedger(result);
    } catch (e) {
      if (!request.signal.aborted) setMessage(e instanceof Error ? e.message : "원장을 불러오지 못했습니다.");
    }
  };
  const switchPaymentScope = (nextType: "customer" | "supplier", nextPartnerId: string) => { clearLedger(); pendingPayment.current = null; setPendingAttempt(null); setType(nextType); setPartnerId(nextPartnerId); const storage = getPaymentAttemptStorage(); if (storage && nextPartnerId) { const attempt = loadPartnerPaymentAttempt(storage, { companyId, partnerType: nextType, partnerId: nextPartnerId }); if (attempt) showPendingPayment(attempt); } };
  const payment = async () => {
    if (paymentInFlight.current) return;
    const storage = getPaymentAttemptStorage();
    if (!storage || !companyId) {
      setMessage("브라우저에 안전한 재시도 정보를 저장할 수 없어 등록을 시작하지 않았습니다.");
      return;
    }

    const scope = ledgerScope.current;
    const target = { companyId, partnerType: type, partnerId };
    paymentInFlight.current = true;
    setPaymentBusy(true);
    setMessage("");
    try {
      let attempt = loadPartnerPaymentAttempt(storage, target) ?? pendingPayment.current;
      if (!attempt) {
        const storageKey = partnerPaymentAttemptStorageKey(target);
        const legacyKey = partnerPaymentAttemptStorageKey({ ...target, companyId: "" });
        if (storage.getItem(storageKey) !== null || storage.getItem(legacyKey) !== null) {
          setMessage("저장된 등록 시도를 읽을 수 없습니다. 원장과 대사한 뒤 지원 담당자에게 문의해 주세요.");
          return;
        }
        const raw = await prompt({
          title: type === "customer" ? "입금 등록" : "지급 등록",
          label: type === "customer" ? "입금액" : "지급액",
          body: selectedPaymentDocument ? selectedPaymentDocument.document_number + " · 남은 금액 " + money(selectedPaymentDocument.remaining_amount) : type === "customer" && ledger?.paymentEnabled ? "이미 확인한 수납 금액을 원장에 기록합니다." : undefined,
          placeholder: "예: 150,000",
          required: true,
          confirmLabel: selectedPaymentDocument ? "배분 확인" : "등록",
        });
        if (!raw || scope !== ledgerScope.current) return;
        const amount = Number(raw.replace(/,/g, ""));
        if (!Number.isFinite(amount) || amount <= 0) {
          setMessage("0보다 큰 금액을 입력해 주세요.");
          return;
        }
        if (selectedPaymentDocument) {
          if (!Number.isSafeInteger(amount)) {
            setMessage(paymentLabel + "액은 원 단위 정수로 입력해 주세요.");
            return;
          }
          const difference = selectedPaymentDocument.remaining_amount - amount;
          if (difference < 0) {
            setMessage("전표 잔액보다 " + money(-difference) + " 초과했습니다. " + paymentLabel + "액을 확인해 주세요.");
            return;
          }
          const accepted = await confirm({
            title: selectedPaymentDocument.document_number + " " + paymentLabel + " 배분",
            body: difference
              ? money(amount) + " 부분 " + paymentLabel + " 후 남은 " + (type === "customer" ? "미수금 " : "미지급금 ") + money(difference)
              : money(amount) + " " + paymentLabel + "으로 완납됩니다.",
            confirmLabel: paymentLabel + " 확정",
            tone: "default",
          });
          if (!accepted || scope !== ledgerScope.current) return;
        }
        attempt = loadPartnerPaymentAttempt(storage, target);
        if (!attempt) {
          if (storage.getItem(storageKey) !== null || storage.getItem(legacyKey) !== null) {
            setMessage("저장된 등록 시도를 읽을 수 없습니다. 원장과 대사한 뒤 지원 담당자에게 문의해 주세요.");
            return;
          }
          attempt = createPartnerPaymentAttempt({
            ...target,
            ...(selectedPaymentDocument && { documentId: selectedPaymentDocument.id }),
            entryDate: today(),
            amount,
            paymentMethod: type === "customer" && ledger?.paymentEnabled ? receiptMethod : "bank",
          });
          if (!savePartnerPaymentAttempt(storage, attempt)) {
            setMessage("브라우저에 안전한 재시도 정보를 저장할 수 없어 등록을 시작하지 않았습니다.");
            return;
          }
        }
      }
      if (attempt.companyId !== companyId || attempt.partnerType !== type || attempt.partnerId !== partnerId) return;
      pendingPayment.current = attempt;
      setPendingAttempt(attempt);

      const result = await api<{ entry?: unknown }>("/api/partner-ledger", { method: "POST", body: JSON.stringify(attempt) });
      if (!result?.entry) throw new Error("등록 결과를 확인하지 못했습니다.");
      if (loadPartnerPaymentAttempt(storage, attempt)?.idempotencyKey === attempt.idempotencyKey) {
        removePartnerPaymentAttempt(storage, attempt);
      }
      if (pendingPayment.current?.idempotencyKey === attempt.idempotencyKey) {
        pendingPayment.current = null;
        setPendingAttempt(null);
        if (scope === ledgerScope.current) await load();
      }
    } catch (error) {
      if (scope === ledgerScope.current) setMessage(error instanceof Error ? error.message : "등록 결과를 확인하지 못했습니다.");
    } finally {
      paymentInFlight.current = false;
      setPaymentBusy(false);
    }
  };

  return <div className="space-y-3">{promptDialog}{confirmDialog}<div className="grid gap-2 rounded-lg border border-slate-200 bg-white p-3 md:grid-cols-6"><select aria-label="원장 거래처 구분" className="maju-input" value={type} onChange={(e) => switchPaymentScope(e.target.value as typeof type, "")}><option value="customer">매출처</option><option value="supplier">매입처</option></select><select aria-label="원장 거래처" className="maju-input md:col-span-2" value={partnerId} onChange={(e) => switchPaymentScope(type, e.target.value)}><option value="">거래처 선택</option>{initialTarget?.type === type && !partners.some((partner) => partner.id === initialTarget.id) && <option value={initialTarget.id}>{initialTarget.name || initialTarget.id}</option>}{partners.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select><input aria-label="원장 시작일" className="maju-input" type="date" value={dateFrom} onChange={(e) => { clearLedger(); setDateFrom(e.target.value); }} /><input aria-label="원장 종료일" className="maju-input" type="date" value={dateTo} onChange={(e) => { clearLedger(); setDateTo(e.target.value); }} /><button className="maju-button-primary" onClick={() => void load()}><WalletCards className="h-4 w-4" /> 원장 조회</button></div>
  {showReceivables && type === "customer" && <Receivables
    key={dateFrom + ":" + dateTo}
    customers={options.customers}
    period={dateFrom + " ~ " + dateTo}
    query={new URLSearchParams({ companyId, dateFrom, dateTo, view: "receivables" }).toString()}
  />}
  {showStatements && ledger && type === "customer" && !pendingAttempt && <a className="maju-button-secondary" target="_blank" rel="noopener noreferrer"
    href={`/operations/documents/statements/print?${new URLSearchParams({ companyId, partnerType: type, partnerId, dateFrom, dateTo })}`}>
    기간 거래명세서 인쇄 / PDF 저장
  </a>}
  {showLedgerPrint && ledger && !pendingAttempt && <a className="maju-button-secondary" target="_blank" rel="noopener noreferrer"
    href={`/operations/documents/ledger/print?${new URLSearchParams({ companyId, partnerType: type, partnerId, dateFrom, dateTo })}`}>
    거래처 원장 인쇄 / PDF 저장
  </a>}
  {pendingAttempt && <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">미완료 {pendingAttempt.partnerType === "customer" ? "입금" : "지급"} {money(pendingAttempt.amount)} · {(pendingAttempt.partnerType === "customer" ? options.customers : options.suppliers).find((partner) => partner.id === pendingAttempt.partnerId)?.name || pendingAttempt.partnerId}. 등록 결과를 확인할 때까지 같은 키로 재시도해 주세요.<button className="ml-3 font-semibold underline" disabled={paymentBusy} onClick={() => void payment()}>같은 키로 재시도</button></div>}{message && <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{message}</div>}{ledger && <div className="overflow-hidden rounded-lg border bg-white">    {paymentDocuments.length > 0 && !pendingAttempt && <label className="block p-3">
      {paymentLabel} 배분 전표
      <select className="maju-input w-full" disabled={paymentBusy} value={paymentDocumentId} onChange={event => setPaymentDocumentId(event.target.value)}>
        <option value="">전표 지정 없이 {paymentLabel}</option>
        {paymentDocuments.map(item => <option key={item.id} value={item.id}>{item.document_number} · 잔액 {money(item.remaining_amount)}</option>)}
      </select>
    </label>}
    <div className="grid grid-cols-3 gap-3 border-b bg-slate-50 p-4 text-sm"><span>기초잔액 <b>{money(ledger.openingBalance)}</b></span><span>기말잔액 <b>{money(ledger.closingBalance)}</b></span><div className="ml-auto flex flex-wrap items-center justify-end gap-2">{type === "customer" && ledger.paymentEnabled && !pendingAttempt && <select aria-label="수납 수단" className="maju-input" value={receiptMethod} onChange={(event) => setReceiptMethod(event.target.value === "card" ? "card" : "bank")}><option value="bank">계좌이체</option><option value="card">카드</option></select>}<button className="font-semibold text-teal-700" disabled={paymentBusy} onClick={() => void payment()}>{pendingAttempt ? (type === "customer" ? "입금 재시도" : "지급 재시도") : (type === "customer" ? "입금 등록" : "지급 등록")}</button></div></div><table className="w-full text-sm"><thead><tr className="text-left text-xs text-slate-500"><th className="px-4 py-3">일자</th><th>구분</th><th>메모</th><th className="text-right">금액</th><th className="px-4 text-right">잔액</th></tr></thead><tbody className="divide-y">{ledger.entries.map((x) => {
  const documentId = x.source_document_id;
  const directAllocation = x.payment_allocations?.find((allocation) => allocation.document_id === documentId);
  const allocations = x.payment_allocations?.filter((allocation) => allocation.document_id !== documentId) ?? [];
  return <tr key={x.id}><td className="px-4 py-3">{x.entry_date}</td><td>{x.entry_type}{documentId && (
    <button className="ml-2 font-semibold text-teal-700 underline" disabled={openingDocument} onClick={() => void onOpenDocument(documentId)} type="button">
      원전표 열기
    </button>
  )}{directAllocation && <span className="ml-2">배분 {money(directAllocation.allocated_amount)}</span>}{allocations.map((allocation, index) => (
    <span className="ml-2 inline-flex flex-wrap items-baseline gap-x-2" key={allocation.document_id}>
      <button className="font-semibold text-teal-700 underline" disabled={openingDocument}
        onClick={() => void onOpenDocument(allocation.document_id)} type="button">
        {allocations.length === 1 ? "배분 전표 열기" : `배분 전표 ${index + 1} 열기`}
      </button>
      <span>배분 {money(allocation.allocated_amount)}</span>
    </span>
  ))}</td><td>{x.memo || "-"}</td><td className="text-right">{money(x.amount)}</td><td className="px-4 text-right font-semibold">{money(x.runningBalance)}</td></tr>;
})}</tbody></table></div>}</div>;
}
type Receivable = { id: string; opening: number; balance: number; last: string | null };

function Receivables({ customers, query, period }: { customers: Options["customers"]; query: string; period: string }) {
  const [rows, setRows] = useState<Receivable[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function refresh() {
    setBusy(true);
    setRows(undefined);
    setError("");
    try {
      const result = await api<{ rows: Receivable[] }>(`/api/partner-ledger?${query}`);
      setRows(result.rows);
    } catch {
      setError("미수금을 조회하지 못했습니다. 기간과 조회 권한을 확인해 주세요.");
    } finally {
      setBusy(false);
    }
  }
  const names = new Map(customers.map(customer => [customer.id, customer.name]));
  return <section className="space-y-2" aria-label="미수금 현황">
    <Button type="button" disabled={busy} onClick={() => void refresh()}>{busy ? "조회 중" : "전체 매출처 미수금 조회"}</Button>
    {error && <p role="alert">{error}</p>}
    {rows && <p>{period} · 미수 거래처 {rows.length}곳</p>}
    {rows?.map(row => <div key={row.id} className="grid gap-2 border-b py-2 md:grid-cols-4">
      <strong className="break-all">{names.get(row.id) || row.id}</strong>
      <span>기초 잔액 {money(row.opening)}</span>
      <strong>기말 미수금 {money(row.balance)}</strong>
      <span>마지막 입금일 {row.last ?? "입금 없음"}</span>
    </div>)}
  </section>;
}
