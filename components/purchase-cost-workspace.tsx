"use client";

import { conflictingPurchaseRows, linkedPriceChoice } from "@/domains/pricing/purchase-linked-holds";
import { PurchaseResultMessage } from "./purchase-import/purchase-result-message";
import { IconActionButton } from "@/components/ui/icon-action-button";
import { SearchInput } from "@/components/ui/search-input";

import { formatWon } from "@/domains/shared/money";
import Link from "next/link";
import { decodeCsvText } from "@/lib/csv-text";
import { Button } from "@/components/ui/button";
import { purchaseColumns, validPurchaseColumns } from "@/lib/pricing/purchase-columns";
import { PurchaseDocumentResult, type DocumentOutcome } from "./purchase-import/purchase-document-result";
import { Chip } from "@/components/ui/chip";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { confirmAndDeleteProducts } from "@/components/product-delete";
import { StatusBadge } from "@/components/ui/status-badge";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { alignResultCard, type AlignResult } from "@/lib/purchase-align-result";
import { CommonDataTable, type CommonTableColumn } from "@/components/common-data-table";
import { PurchaseHistoryPanel } from "@/components/purchase-history-panel";
import type { PurchaseHistoryItem } from "@/domains/pricing/purchase-receipt";
import { PurchaseSheetMapper } from "@/components/purchase-sheet-mapper";
import { aliasKey, findDuplicateSuspects, matchByAlias, matchCostImportRow, mergePurchaseLinesForCatalog, supplierLinkTargets, unlinkedSourceTargets, type CostImportRow, type CostProduct, type PurchaseCostCandidate } from "@/domains/pricing/purchase-cost";
import { buildPurchaseSheet, catalogRegistrationUnits, catalogTaxEvidence, COMMON_UNITS, costExcludingVat, newProductSourceRows, parsePurchaseLines, purchaseCatalogMappingKey, suggestPurchaseMapping, type PurchaseImportLine, type PurchasePriceConflict, type PurchaseImportMapping, type PurchaseSheet, type VatMode } from "@/domains/pricing/purchase-import";
import { buildCatalogPreview, type CatalogMapping } from "@/domains/product/catalog-import";
import { MAX_PURCHASE_DATE_BODY_BYTES, blankUnitIsEach, effectivePurchaseUnit, purchaseRowHolds, withMasterTaxType, buildPurchaseDateRows, holdFuturePrices, purchasePriceJump, relinkedPriceHolds, type DatedPurchaseLine } from "@/domains/pricing/purchase-cost-date";
import { dateRequestDigest, pendingDateRequest, rememberDateRequest, forgetDateRequest } from "@/lib/pricing/purchase-cost-date-client";
import { MAX_FILE_ROWS, groupPurchaseDays, heldPurchaseDaysNote, oversizedPurchaseDays, purchaseSavePlan } from "@/lib/pricing/purchase-date-chunks";
import type { PurchaseDateBatch } from "@/lib/pricing/purchase-cost-date";
import { customerErpCode } from "@/domains/product/customer-erp-code";
import type { PriceItem, PriceState } from "@/domains/pricing/price-rules";
import type { DocumentDraft } from "@/domains/pricing/document";
import { documentRequest } from "@/lib/pricing/document-client";
import { flagSummaryLines, matchesExcludedCode, type ExcludedCode } from "../domains/pricing/purchase-excluded-codes";
import { useUnsavedChangesWarning } from "@/lib/use-unsaved-changes-warning";
import { currentPurchaseDelta, purchaseCandidateCounts, sameUnitPurchaseGroups } from "@/domains/pricing/purchase-screen-summary";
import { autoSelectCurrentPurchaseIds } from "@/domains/pricing/purchase-upload-selection";
import { keepValidConflictChoices } from "@/application/pricing/purchase-import-selection";
import { BlockingReasons } from "@/components/purchase-import/blocking-reasons";
import { alignBlockers, saveBlockers, type BlockerTarget } from "@/application/pricing/purchase-import-blockers";
import { holdZeroPriceRows } from "@/application/pricing/purchase-zero-hold";
import { countAffectedDocuments, countSalePriceChanges } from "@/application/pricing/purchase-save-impact";
import { fetchAllPriceItems } from "@/lib/pricing/fetch-all-price-items";
import { buildPurchaseTemplateCsv } from "@/application/pricing/purchase-template";
import { PurchaseMasterHolds } from "@/components/purchase-master-holds";
import { preparePurchaseImport, matchPurchaseImportLines, partitionMasterRows } from "@/application/pricing/import-purchase-file";
import { buildChecklist } from "@/application/pricing/purchase-import-checklist";
import { PurchaseUnitChecks } from "@/components/purchase-import/purchase-unit-checks";
import { ChecklistPanel, CheckRows, type CheckRow } from "@/components/purchase-import/checklist/checklist-panel";
import { PurchaseMobileHome } from "@/components/purchase-import/checklist/mobile-home";
import { ResultStep, SaveSummaryStep, StepHeader } from "@/components/purchase-import/checklist/steps";
import type { SummaryCard } from "@/components/purchase-import/checklist/summary-cards";
import { recoveryCsv, type PurchaseImportRecoveryRow } from "@/domains/pricing/purchase-import-recovery";

// 11/4: 단가 원값(rawCost)과 부가세 포함 여부를 같이 들고, 저장 매입가(cost)는 항상 부가세 별도 기준입니다.
// rawName·fileSpec·fileUnit 은 엑셀 원문 그대로(원문 연결용), name·spec·unit 은 고친 값(상품관리에 저장).
type DatedProduct = CostProduct & { priceDate?: string };
type NewRow = CostImportRow & { purchaseDate?: string; rowId: string; quantity?: number; rawCost?: number; taxType?: "taxable" | "exempt"; vatIncluded?: boolean; rawName: string; fileSpec: string; fileUnit: string; catalogUnitEdit?: string; notDuplicate?: boolean };
/** 신규 상품은 단위와 과세 구분을 확정해야 합니다. 규격은 비워도 됩니다. */
const missingFields = (row: NewRow) => [!row.unit.trim() ? "단위" : "", !row.name.trim() ? "품목" : "", !row.taxType ? "과세 구분" : ""].filter(Boolean);
type LinkInput = { productId: string; rawName: string; spec: string; unit: string; cost: number; supplierName: string };
type Candidate = { purchaseDate?: string; cost: number; rawCost?: number; vatIncluded?: boolean; taxType?: "taxable" | "exempt"; quantity?: number; supplierProductId?: string; method: "직접" | "엑셀" | "매입처"; source: string; reviewOnly?: boolean; fileNote?: string; link?: LinkInput; updateFields?: { name: string; spec: string; unit: string } };
const money = formatWon;

type UndatedTarget = { productId: string; name: string; previous: number; cost: number; date: string };
type PurchaseSaveResult = { currentCount: number; historyOnlyCount: number };
const undatedColumns: CommonTableColumn<UndatedTarget>[] = [
  { key: "name", label: "품목", value: row => row.name },
  { key: "previous", label: "이전 가격", value: row => row.previous, render: row => money(row.previous) },
  { key: "cost", label: "선택 가격", value: row => row.cost, render: row => money(row.cost) },
  { key: "date", label: "선택 날짜", value: row => row.date }
];

type PurchaseWorkspaceProps = { companyId: string; masterFirst?: boolean; checklistV2?: boolean };

export function PurchaseCostWorkspace(props: PurchaseWorkspaceProps) {
  return <CompanyPurchaseWorkspace key={props.companyId} {...props} />;
}

function CompanyPurchaseWorkspace({ companyId, masterFirst = false, checklistV2 = false }: PurchaseWorkspaceProps) {
  const { confirm, confirmDialog } = useConfirm();
  // R33 PU-7: 스위치가 켜진 회사만 쓰는 확인 → 요약 → 결과 단계의 상태
  const [v2Step, setV2Step] = useState<"checklist" | "summary">("checklist");
  const [v2Conflicts, setV2Conflicts] = useState<PurchasePriceConflict[]>([]);
  const [v2Skipped, setV2Skipped] = useState<PurchaseImportLine[]>([]);
  const [v2Confirmed, setV2Confirmed] = useState(0);
  const [v2Result, setV2Result] = useState<{ cards: SummaryCard[]; documents: number; held: number; newProducts: number } | null>(null);
  const pendingResult = useRef<typeof v2Result>(null);
  const [products, setProducts] = useState<DatedProduct[]>([]);
  const [pricing, setPricing] = useState<PriceState | null>(null);
  const [documents, setDocuments] = useState<DocumentDraft[]>([]);
  const [documentError, setDocumentError] = useState("");
  const [documentsReady, setDocumentsReady] = useState(false);
  const [candidates, setCandidates] = useState<Record<string, Candidate>>({});
  const [selected, setSelected] = useState<string[]>([]);
  const [unmatched, setUnmatched] = useState<NewRow[]>([]);
  const [deferredReturnRows, setDeferredReturnRows] = useState<number[]>([]);
  const [heldSheet, setHeldSheet] = useState<PurchaseSheet | null>(null);
  const [sheet, setSheet] = useState<PurchaseSheet | null>(null);
  const [columnNotice, setColumnNotice] = useState("");
  const [mapping, setMapping] = useState<PurchaseImportMapping>({});
  const [vatMode, setVatMode] = useState<VatMode>("auto");
  const [importedLines, setImportedLines] = useState<DatedPurchaseLine[]>([]);
  const [automaticChoices, setAutomaticChoices] = useState<Record<string, string>>({});
  const [conflictChoices, setConflictChoices] = useState<Record<string, string>>({});
  const [fileHasDates, setFileHasDates] = useState(false);
  const [fileHadConflicts, setFileHadConflicts] = useState(false);
  const [heldCount, setHeldCount] = useState(0);
  const [historyOnlyDefaultEnabled, setHistoryOnlyDefaultEnabled] = useState(false);
  const [updateCurrentPrices, setUpdateCurrentPrices] = useState(false);
  // readFile은 파일을 읽는 동안(await) 옛 값을 붙들 수 있어, 저장 방식 기본값은 ref로 읽습니다.
  const historyOnlyDefaultRef = useRef(false);
  const [saveResult, setSaveResult] = useState<PurchaseSaveResult | null>(null);
  const [alignResult, setAlignResult] = useState<AlignResult | null>(null);
  const alignCardRef = useRef<HTMLDivElement>(null);
  const [excludedImportRows, setExcludedImportRows] = useState(0);
  // CC-24b: 이번 업로드에서 직접 제외한 줄 · "다음에도 제외"로 저장할 줄 · 이미 저장된 제외 코드(회사별, 서버)
  const [skipRows, setSkipRows] = useState<Set<number>>(new Set());
  // CC-33c: 월 합계 줄처럼 보이는 줄은 미리보기에서 자동으로 "제외" 체크(주황 표시). 사용자가 풀면 다시 체크하지 않는다.
  const [summaryRows, setSummaryRows] = useState<Set<number>>(new Set());
  const autoSeen = useRef<{ sheet: unknown; rows: Set<number> }>({ sheet: null, rows: new Set() });
  const [rememberRows, setRememberRows] = useState<Set<number>>(new Set());
  const [rememberScope, setRememberScope] = useState<"supplier" | "company">("supplier");
  const [savedExcluded, setSavedExcluded] = useState<ExcludedCode[]>([]);
  const [saveReview, setSaveReview] = useState(false);
  const [batchProgress, setBatchProgress] = useState("");
  const [retryBatch, setRetryBatch] = useState(0);
  const [documentsEnabled, setDocumentsEnabled] = useState(false);
  const [documentResults, setDocumentResults] = useState<DocumentOutcome[]>([]);
  const [purchaseDateEnabled, setPurchaseDateEnabled] = useState(false);
  const [dateBatch, setDateBatch] = useState<PurchaseDateBatch | null>(null);
  const [dateSelectedRows, setDateSelectedRows] = useState<number[]>([]);
  const [dateHeldRows, setDateHeldRows] = useState<number[]>([]);
  const [priceJumpHeldRows, setPriceJumpHeldRows] = useState<number[]>([]);
  const [datePartial, setDatePartial] = useState("");
  const [dateUndatedPrices, setDateUndatedPrices] = useState<Record<string, number>>({});
  const [replaceUndatedCurrent, setReplaceUndatedCurrent] = useState(false);
  const [dateMappedIds, setDateMappedIds] = useState<string[]>([]);
  const [dateCreatedCount, setDateCreatedCount] = useState(0);
  // 11/4: 신규 탭 필터 — 켤 때의 행 목록을 고정해 두어, 입력 중에 줄이 사라지지 않게 합니다.
  const [newFilter, setNewFilter] = useState<"all" | "unit" | "suspect">("all");
  const [filterIds, setFilterIds] = useState<string[] | null>(null);
  const [rowPick, setRowPick] = useState<number[]>([]);
  const [bulkUnit, setBulkUnit] = useState("");
  const [productPick, setProductPick] = useState<Set<string>>(new Set());
  const [importUnitPick, setImportUnitPick] = useState<number[]>([]);
  const [importBulkUnit, setImportBulkUnit] = useState("");
  const [unitRelinkBlockedRows, setUnitRelinkBlockedRows] = useState<number[]>([]);
  const [emptyOnly, setEmptyOnly] = useState(false);
  const [sheetOnly, setSheetOnly] = useState(false);
  const [confirmedUnitGroups, setConfirmedUnitGroups] = useState<string[]>([]);
  const [historyKey, setHistoryKey] = useState(0);
  const [history, setHistory] = useState<PurchaseHistoryItem[]>([]);
  const [historyError, setHistoryError] = useState("");
  const [receiptDate, setReceiptDate] = useState(() => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" }));
  const [fileName, setFileName] = useState("");
  const [sourceSheetName, setSourceSheetName] = useState("");
  const [sourceHeaders, setSourceHeaders] = useState<string[]>([]);
  const [sourceDigest, setSourceDigest] = useState("");
  const [recoveryEnabled, setRecoveryEnabled] = useState(false);
  const [pendingRecoveryRows, setPendingRecoveryRows] = useState<PurchaseImportRecoveryRow[]>([]);
  const [uploadedRecoveryIds, setUploadedRecoveryIds] = useState<string[]>([]);
  const [recoveryIdByRow, setRecoveryIdByRow] = useState<Record<number, string>>({});
  const shouldExcludeReturn = useCallback(
    (rowNumber: number) => !recoveryEnabled || !recoveryIdByRow[rowNumber],
    [recoveryEnabled, recoveryIdByRow]
  );
  const [newSupplier, setNewSupplier] = useState("");
  const [tab, setTab] = useState("전체");
  const [unmatchedFocus, setUnmatchedFocus] = useState<{ rowNumber: number } | null>(null);
  const [supplier, setSupplier] = useState("");
  const [supplierSearch, setSupplierSearch] = useState("");
  const [method, setMethod] = useState("");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [catalogReady, setCatalogReady] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [categoryReviewLink, setCategoryReviewLink] = useState(false);
  const [undo, setUndo] = useState<{ changes: Array<{ productId: string; supplierProductId?: string; expectedCost: number; cost: number }>; batchId?: string } | null>(null);
  const [recalcPending, setRecalcPending] = useState(false);
  const [batchEnabled, setBatchEnabled] = useState(false);
  const [latestBatch, setLatestBatch] = useState<{ id: string; restoredAt: string | null } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const batchRequest = useRef<{ key: string; id: string } | null>(null);
  useUnsavedChangesWarning(selected.length > 0 || Object.values(candidates).some((candidate) => candidate.method !== "매입처") || Boolean(sheet));

  const load = useCallback(async (options: { documents?: boolean } = {}) => {
    setCatalogReady(false);
    const q = new URLSearchParams({ companyId });
    const [catalogResponse, pricingResponse, historyResponse] = await Promise.all([
      fetch(`/api/price-sheets/costs?${q}`, { cache: "no-store" }),
      fetch(`/api/price-sheets?${q}`, { cache: "no-store" }),
      options.documents === false ? null : fetch(`/api/price-sheets/receipts?${q}&summary=1`, { cache: "no-store" }).catch(() => null),
    ]);
    const catalog = await catalogResponse.json();
    const price = await pricingResponse.json();
    if (catalogResponse.status === 403 || pricingResponse.status === 403) throw new Error("대표·관리자 권한이 필요합니다. 관리자에게 권한을 확인한 뒤 다시 시도해 주세요.");
    if (!catalogResponse.ok || !pricingResponse.ok) throw new Error(catalog.message || price.message || "매입가를 불러오지 못했습니다.");
    if (options.documents !== false) {
      const historyPayload = historyResponse?.ok ? await historyResponse.json().catch(() => null) as { summary?: PurchaseHistoryItem[] } | null : null;
      setHistory(Array.isArray(historyPayload?.summary) ? historyPayload.summary : []);
      setHistoryError(historyPayload ? "" : "최근 매입 변동을 확인하지 못했습니다. 새로고침해 주세요.");
    }
    setProducts(catalog.products);
    setBatchEnabled(catalog.batchEnabled === true);
    setLatestBatch(catalog.latestBatch || null);
    const serverCandidates = Object.fromEntries(((catalog.changes || []) as PurchaseCostCandidate[]).map((change) => [change.productId, {
      cost: change.cost,
      method: "매입처" as const,
      reviewOnly: change.direction === "review",
      source: change.reviewReason ? `${change.supplierName || "매입처"} · ${change.reviewReason}` : `${change.supplierName || "매입처"} 확정 최신 단가`
    }]));
    setCandidates((current) => ({
      ...serverCandidates,
      ...Object.fromEntries(Object.entries(current).filter(([, candidate]) => candidate.method !== "매입처"))
    }));
    const fresh = catalog.products as CostProduct[];
    setPricing(price);
    setCatalogReady(true);
    setDocumentError("");
    // 11/4: 저장 중간에는 문서 목록(여러 페이지)을 다시 읽지 않아 속도를 높입니다.
    if (options.documents === false) return catalog.products as CostProduct[];
    try {
      const all: DocumentDraft[] = [];
      for (let page = 1; page <= 200; page++) {
        const result = await documentRequest<{ items: DocumentDraft[]; total: number }>(companyId, "list", { page, search: "" });
        all.push(...result.result.items);
        if (all.length >= result.result.total) break;
      }
      if (all.some(document => !document.recalculation)) throw new Error("문서 가격 상태를 확인하지 못했습니다.");
      setDocuments(all);
      setDocumentsReady(true);
    } catch { setDocuments([]); setDocumentError("문서 영향을 조회하지 못했습니다. 다시 불러와 주세요."); }
    return fresh;
  }, [companyId]);
  useEffect(() => { void load().catch((cause) => setError(cause instanceof Error ? cause.message : "매입가를 불러오지 못했습니다.")); }, [load]);
  const loadRecoveryRows = useCallback(async () => {
    const response = await fetch(`/api/price-sheets/costs/date-batches?${new URLSearchParams({ companyId, recovery: "pending" })}`, { cache: "no-store" });
    if (!response.ok) { setRecoveryEnabled(false); return; }
    const payload = await response.json() as { enabled?: boolean; rows?: PurchaseImportRecoveryRow[] };
    setRecoveryEnabled(payload.enabled === true);
    setPendingRecoveryRows(Array.isArray(payload.rows) ? payload.rows : []);
  }, [companyId]);
  useEffect(() => { void loadRecoveryRows(); }, [loadRecoveryRows]);
  async function reloadCatalog() {
    setError("");
    try { await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "매입가를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요."); }
  }

  const unique = useMemo(() => {
    const first = new Map<string, DatedProduct>();
    const multiple = new Set<string>();
    for (const product of products) {
      if (first.has(product.id)) multiple.add(product.id);
      else first.set(product.id, product);
    }
    return Array.from(first, ([id, product]) => multiple.has(id)
      ? { ...product, supplierProductId: undefined, supplierName: "여러 매입처" }
      : product);
  }, [products]);
  const supplierProductIds = useMemo(() => new Set(products.filter(product => product.supplierName === supplier).map(product => product.id)), [products, supplier]);
  const supplierNames = useMemo(() => Array.from(new Set(products.map(product => product.supplierName).filter((name): name is string => Boolean(name)))).sort((a, b) => a.localeCompare(b, "ko")), [products]);
  const currentPriceDates = useMemo(() => new Map(unique.map(product => [product.id, product.priceDate])), [unique]);
  const selectedIds = useMemo(() => new Set(selected), [selected]);
  const unknownTaxCount = useMemo(() => unique.filter(product => !product.taxType).length, [unique]);
  const historicalPrice = (id: string) => {
    const incomingDate = candidates[id]?.purchaseDate, currentDate = currentPriceDates.get(id);
    return Boolean(incomingDate && currentDate && incomingDate < currentDate);
  };
  const latestHistory = useMemo(() => {
    const byProduct = new Map<string, PurchaseHistoryItem>();
    for (const item of history) if (item.productId && (!byProduct.has(item.productId) || item.latestDate > byProduct.get(item.productId)!.latestDate)) byProduct.set(item.productId, item);
    return byProduct;
  }, [history]);
  const usedBy = useMemo(() => {
    const map = new Map<string, DocumentDraft[]>();
    for (const document of documents) for (const line of document.content.lines) {
      const list = map.get(line.productId) || [];
      if (!list.some((item) => item.id === document.id)) list.push(document);
      map.set(line.productId, list);
    }
    return map;
  }, [documents]);
  const sheetProductIds = useMemo(() => new Set(documents.filter(document => document.content.kind === "sheet").flatMap(document => document.content.lines.map(line => line.productId))), [documents]);
  const affected = useMemo(() => documents.map((document) => ({ document, count: new Set(document.content.lines.filter((line) => candidates[line.productId]?.cost !== undefined).map(line => line.productId)).size, changed: document.recalculation?.changedProductCount || 0 })).filter((entry) => entry.count > 0 || entry.changed > 0), [candidates, documents]);
  const displayed = unique.filter((product) => {
    const candidate = candidates[product.id];
    if (product.hidden && !candidate) return false;
    if (supplier && !supplierProductIds.has(product.id)) return false;
    if (sheetOnly && !sheetProductIds.has(product.id)) return false;
    if (method && (candidate?.method || (latestHistory.has(product.id) ? "매입 이력" : "")) !== method) return false;
    if (search && !`${product.code} ${product.name} ${product.spec}`.toLocaleLowerCase("ko").includes(search.toLocaleLowerCase("ko"))) return false;
    if (tab === "신규") return false;
    if (emptyOnly) return !product.unit;
    const delta = currentPurchaseDelta(product.cost, candidate);
    if (tab === "확인 필요") return Boolean(candidate?.reviewOnly);
    if (tab === "인상") return Boolean(delta && delta.amount > 0);
    if (tab === "인하") return Boolean(delta && delta.amount < 0);
    return true;
  });
  const changeCounts = purchaseCandidateCounts(unique.filter((product) =>
    (!supplier || supplierProductIds.has(product.id)) &&
    (!sheetOnly || sheetProductIds.has(product.id)) &&
    (!method || (candidates[product.id]?.method || (latestHistory.has(product.id) ? "매입 이력" : "")) === method) &&
    (!search || `${product.code} ${product.name} ${product.spec}`.toLocaleLowerCase("ko").includes(search.toLocaleLowerCase("ko")))
  ), candidates);

  const edit = useCallback((product: CostProduct, raw: string) => {
    if (raw === "") { setCandidates((current) => { const next = { ...current }; delete next[product.id]; return next; }); setSelected((current) => current.filter((id) => id !== product.id)); return; }
    const cost = Number(raw);
    if (!Number.isFinite(cost) || cost < 0 || cost > 1_000_000_000) return;
    const selectedSupplier = supplier ? products.find((entry) => entry.id === product.id && entry.supplierName === supplier) : product;
    setCandidates((current) => ({ ...current, [product.id]: { purchaseDate: current[product.id]?.purchaseDate, cost, rawCost: cost, vatIncluded: false, supplierProductId: selectedSupplier?.supplierProductId, method: "직접", source: "직접 입력" } }));
    setSelected((current) => cost === product.cost ? current.filter((id) => id !== product.id) : current.includes(product.id) ? current : [...current, product.id]);
  }, [products, supplier]);

  /** 11/4: 부가세 포함/별도를 언제든 바꿀 수 있습니다(선택 품목 또는 한 품목). */
  function setVatIncluded(ids: string[], included: boolean) {
    setCandidates((current) => {
      const next = { ...current };
      for (const id of ids) {
        const candidate = next[id];
        if (!candidate) continue;
        const raw = candidate.rawCost ?? candidate.cost;
        next[id] = { ...candidate, cost: costExcludingVat(raw, included), rawCost: raw, vatIncluded: included };
      }
      return next;
    });
  }

  useEffect(() => {
    if (!sheet) { setSummaryRows(new Set()); return; }
    try {
      const flagged = flagSummaryLines(parsePurchaseLines(sheet, mapping, vatMode, shouldExcludeReturn).lines);
      if (autoSeen.current.sheet !== sheet) autoSeen.current = { sheet, rows: new Set() };
      const fresh = flagged.filter(row => !autoSeen.current.rows.has(row));
      fresh.forEach(row => autoSeen.current.rows.add(row));
      setSummaryRows(new Set(flagged));
      if (fresh.length) setSkipRows(prev => new Set([...Array.from(prev), ...fresh]));
    } catch { /* 열 매핑이 아직 덜 되었으면 미리보기 쪽에서 안내한다 */ }
  }, [sheet, mapping, vatMode, shouldExcludeReturn]);

  const filePreview = useMemo(() => {
    if (!sheet) return null;
    try {
      return preparePurchaseImport({ sheet, mapping, vatMode, receiptDate, products, skipRows, excludedCodes: savedExcluded, shouldExcludeReturn });
    } catch (cause) {
      return { lines: [], merged: [], conflicts: [], skipped: [], dateHolds: [], hasDates: false, all: [] as PurchaseImportLine[], savedSkipped: 0, excludedReturnRows: [], error: cause instanceof Error ? cause.message : "파일과 열 연결을 확인해 주세요." };
    }
  }, [sheet, mapping, vatMode, receiptDate, products, skipRows, savedExcluded, shouldExcludeReturn]);
  const masterHolds = useMemo(() => {
    if (!masterFirst || !catalogReady || !filePreview) return [];
    return partitionMasterRows(filePreview.lines, products).held.filter(line => !supplierLinkTargets([line], products).length);
  }, [masterFirst, catalogReady, filePreview, products]);
  const importPreview = useMemo(() => {
    if (!sheet || !filePreview || !masterHolds.length) return filePreview;
    const skip = new Set(skipRows);
    for (const line of masterHolds) skip.add(line.rowNumber);
    return preparePurchaseImport({ sheet, mapping, vatMode, receiptDate, products, skipRows: skip, excludedCodes: savedExcluded, shouldExcludeReturn });
  }, [sheet, filePreview, masterHolds, mapping, vatMode, receiptDate, products, skipRows, savedExcluded, shouldExcludeReturn]);

  async function registerMaster(line: PurchaseImportLine, unit: string, taxType: string) {
    setBusy(true);
    setError("");
    try {
      const spec = line.spec.trim().match(/^(\d+(?:\.\d+)?)\s*(.*)$/);
      const response = await fetch("/api/product-catalog", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyId, name: line.name, managementName: line.rawName, purchaseUnit: unit,
          specValue: spec ? Number(spec[1]) : null, specUnit: spec ? spec[2] : line.spec,
          salesUnit: unit, taxType, isActive: true, purchasePrice: 0 }),
      });
      const result = await response.json();
      if (!response.ok || !result.item?.id) throw new Error(result.message || "마스터 등록에 실패했습니다.");
      if (line.supplier) {
        const link = await fetch("/api/price-sheets/links", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ companyId, fileName, links: [{ productId: result.item.id, rawName: line.rawName,
            spec: line.spec, unit: line.unit, cost: line.cost, supplierName: line.supplier }] }),
        });
        if (!link.ok) throw new Error("마스터 등록 완료 · 매입처 연결을 확인해 주세요.");
      }
      const fresh = await load({ documents: false });
      const linked = fresh && partitionMasterRows([line], fresh).matches.get(line.rowNumber);
      if (!linked || linked.id !== result.item.id || (line.supplier && !linked.supplierProductId))
        throw new Error("마스터 등록 완료 · 같은 이름과 규격의 상품을 확인해 주세요.");
      setMessage(`${line.rowNumber}행 · ${line.name} 마스터 연결 완료`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "마스터 등록 결과를 확인해 주세요.");
      await load({ documents: false }).catch(() => undefined);
    } finally { setBusy(false); }
  }

  const [droppedChoices, setDroppedChoices] = useState(0);
  useEffect(() => {
    if (!importPreview) return;
    // 12/31: 최저가 자동 선택은 상품 연결 뒤 묶음(v2Conflicts) 기준이라, 미리보기 묶음만 보면 자동 선택이 지워졌다.
    const v2Keys = new Set(v2Conflicts.map(group => group.key));
    const kept = keepValidConflictChoices(conflictChoices, [...v2Conflicts, ...importPreview.conflicts.filter(group => !v2Keys.has(group.key))]);
    const dropped = Object.keys(conflictChoices).length - Object.keys(kept).length;
    if (!dropped) return;
    setConflictChoices(kept); setDroppedChoices(count => count + dropped);
  }, [importPreview, conflictChoices, v2Conflicts]);
  const selectedPrices = new Set(dateSelectedRows);
  const priceOrigins = new Map<number, "automatic" | "customer">();
  // 구형 저장 검토에서 빈 단위를 채우면 미리보기 선택 키는 초기화된다.
  // 저장 출처는 적용 대상으로 남은 원본 행에서 찾고, 보류는 buildPurchaseDateRows에서 제외한다.
  for (const group of v2Conflicts) {
    const picked = group.candidates.find(line => selectedPrices.has(line.rowNumber));
    if (picked) {
      priceOrigins.set(picked.rowNumber, automaticChoices[group.key] === String(picked.rowNumber) ? "automatic" : "customer");
    }
  }
  const pendingPrices = historyOnlyDefaultEnabled && !updateCurrentPrices ? 0
    : Array.from(priceOrigins.values()).filter(origin => origin === "automatic").length;
  const unresolvedConflicts = importPreview?.conflicts.filter(group => !conflictChoices[group.key]).length || 0;
  // 다시 다 고르면(정리 필요가 1개 이상 → 0개) 안내를 지웁니다.
  const previousUnresolved = useRef(0);
  useEffect(() => {
    if (previousUnresolved.current && !unresolvedConflicts) setDroppedChoices(0);
    previousUnresolved.current = unresolvedConflicts;
  }, [unresolvedConflicts]);
  const reviewDates = Array.from(importedLines.reduce((dates, line) => {
    const date = line.purchaseDate || receiptDate;
    dates.set(date, (dates.get(date) || 0) + 1);
    return dates;
  }, new Map<string, number>())).sort(([a], [b]) => a.localeCompare(b));
  const priceChoiceReview = useMemo(() => {
    const groups = new Map<string, DatedPurchaseLine[]>();
    for (const line of importedLines) {
      const identity = line.productId || JSON.stringify([line.code, line.rawName, line.spec, line.unit, line.supplier]);
      const key = `${identity}|${line.purchaseDate || receiptDate}`;
      groups.set(key, [...(groups.get(key) || []), line]);
    }
    return Array.from(groups.values()).filter(lines => new Set(lines.map(line => line.cost)).size > 1).map(lines => ({
      lines,
      selected: lines.find(line => dateSelectedRows.includes(line.rowNumber)),
      held: lines.some(line => dateHeldRows.includes(line.rowNumber))
    }));
  }, [dateHeldRows, dateSelectedRows, importedLines, receiptDate]);
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" });
  const [dateStatusTick, setDateStatusTick] = useState(0);
  const requiresDateContract = importedLines.length > 0 && (fileHasDates || fileHadConflicts || receiptDate !== today);
  const usesDateBatch = importedLines.length > 0 && purchaseDateEnabled;
  useEffect(() => {
    let active = true;
    setDocumentsEnabled(false); setDocumentResults([]);
    setPurchaseDateEnabled(false); setDateBatch(null); setDateUndatedPrices({}); setReplaceUndatedCurrent(false);
    fetch(`/api/price-sheets/costs/date-batches?${new URLSearchParams({ companyId })}`, { cache: "no-store" }).then(async response => {
      if (response.status === 404) return;
      const status = await response.json();
      if (!response.ok) throw new Error(status.message || "날짜별 저장 상태를 확인하지 못했습니다.");
      if (active) { const historyOnlyOptionEnabled = status.historyOnlyDefaultEnabled === true; setDocumentsEnabled(status.purchaseDocumentsEnabled === true); setPurchaseDateEnabled(status.enabled === true); setHistoryOnlyDefaultEnabled(historyOnlyOptionEnabled); historyOnlyDefaultRef.current = historyOnlyOptionEnabled; setUpdateCurrentPrices(historyOnlyOptionEnabled); setDateBatch(status.latestBatch || null); setDateUndatedPrices(Object.fromEntries((status.undatedPrices || []).map((item: { productId: string; cost: number }) => [item.productId, item.cost]))); }
      const pending = pendingDateRequest(companyId);
      if (pending) {
        const checked = await fetch(`/api/price-sheets/costs/date-batches?${new URLSearchParams({ companyId, batchId: pending.id })}`, { cache: "no-store" });
        const result = await checked.json();
        if (!checked.ok) throw new Error(result.message || "이전 저장 결과를 확인하지 못했습니다.");
        if (active && result.batch?.status === "completed") {
          forgetDateRequest(companyId);
          setMessage(`이전 요청의 원본 거래 ${result.batch.rowCount}행 저장이 이미 완료된 것을 확인했습니다. 이력 전용 ${result.batch.historyOnlyProductCount}품목은 현재가를 유지했습니다. 같은 파일을 다시 저장하지 않아도 됩니다. 목록과 이력을 확인해 주세요.`);
        } else if (active && result.batch?.status === "restored") {
          forgetDateRequest(companyId); setMessage("이전 날짜별 저장은 이미 복구됐습니다. 목록과 이력을 확인해 주세요.");
        }
      }
    }).catch(cause => { if (active) setError(cause instanceof Error ? cause.message : "날짜별 저장 상태를 확인하지 못했습니다."); });
    return () => { active = false; };
  }, [companyId, dateStatusTick]);
  const dateSaveBlocked = requiresDateContract && !purchaseDateEnabled;
  // 12/31 ERP-54: 날짜가 있는 파일인데 날짜별 저장 상태를 못 받았으면(첫 확인 실패·느린 응답) 한 번 다시 확인한다.
  const [dateStatusRetried, setDateStatusRetried] = useState(false);
  useEffect(() => {
    if (dateSaveBlocked && !dateStatusRetried) { setDateStatusRetried(true); setDateStatusTick(tick => tick + 1); }
    if (!importedLines.length && dateStatusRetried) setDateStatusRetried(false);
  }, [dateSaveBlocked, dateStatusRetried, importedLines.length]);
  const priceChangeCount = selected.filter(id => candidates[id] && candidates[id].cost !== unique.find(product => product.id === id)?.cost &&
    !historicalPrice(id)).length;
  const unitConversionHolds = useMemo(() => {
    const salesUnits = new Map(unique.map(product => [product.id, product.unit]));
    return importedLines.filter(line => {
      if ((!updateCurrentPrices && !checklistV2) || !line.productId || !selected.includes(line.productId) || !dateSelectedRows.includes(line.rowNumber)) return false;
      const purchaseUnit = effectivePurchaseUnit(line.unit, line.spec).toLocaleLowerCase("ko"), salesUnit = (salesUnits.get(line.productId) || "").trim().toLocaleLowerCase("ko");
      return !blankUnitIsEach(purchaseUnit, salesUnit) && (!purchaseUnit || !salesUnit || purchaseUnit !== salesUnit);
    }).map(line => ({ rowNumber: line.rowNumber, productId: line.productId!, name: line.rawName, purchaseUnit: effectivePurchaseUnit(line.unit, line.spec) || "미기재", salesUnit: salesUnits.get(line.productId!) || "미지정" }));
  }, [checklistV2, dateSelectedRows, importedLines, selected, unique, updateCurrentPrices]);
  const matchingUnitGroups = useMemo(() => {
    const salesUnits = new Map(unique.map(product => [product.id, product.unit.trim().toLocaleLowerCase("ko")]));
    return sameUnitPurchaseGroups(importedLines, salesUnits);
  }, [importedLines, unique]);
  const uploadedQuantities = useMemo(() => {
    const byProduct = new Map<string, DatedPurchaseLine>();
    for (const line of importedLines) {
      if (!line.productId || !dateSelectedRows.includes(line.rowNumber) || line.quantity == null) continue;
      const previous = byProduct.get(line.productId);
      if (!previous || `${line.purchaseDate}|${line.rowNumber}` > `${previous.purchaseDate}|${previous.rowNumber}`) byProduct.set(line.productId, line);
    }
    return new Map(Array.from(byProduct, ([id, line]) => [id, line.quantity!]));
  }, [dateSelectedRows, importedLines]);
  const futurePriceHoldRows = importedLines.filter(line => dateSelectedRows.includes(line.rowNumber) && line.purchaseDate! > today);
  const futurePriceHoldProducts = new Set(futurePriceHoldRows.map(line => line.productId || JSON.stringify([line.code, line.rawName, line.spec, line.unit, line.supplier])));
  const futurePriceHoldCatalogIds = new Set(futurePriceHoldRows.flatMap(line => line.productId ? [line.productId] : []));
  const priceJumpHeldProducts = new Set(importedLines.filter(line => priceJumpHeldRows.includes(line.rowNumber)).flatMap(line => line.productId ? [line.productId] : []));
  const changingProductIds = selected.filter(id => !futurePriceHoldCatalogIds.has(id) && !priceJumpHeldProducts.has(id) && candidates[id]
    && candidates[id].cost !== unique.find(product => product.id === id)?.cost && !historicalPrice(id));
  const effectivePriceChangeCount = changingProductIds.length;
  // 저장 요약을 열 때만 전체 상품을 읽습니다. 아무것도 바꾸지 않습니다.
  const [impactItems, setImpactItems] = useState<PriceItem[] | "failed" | null>(null);
  useEffect(() => {
    if (!saveReview) return;
    let active = true;
    setImpactItems(null);
    fetchAllPriceItems(companyId).then(items => { if (active) setImpactItems(items); }).catch(() => { if (active) setImpactItems("failed"); });
    return () => { active = false; };
  }, [saveReview, companyId]);
  const zeroSelectedRows = importedLines.filter(line => dateSelectedRows.includes(line.rowNumber) && line.cost <= 0);
  // 0원은 누르지 않아도 기본 보류(원본 이력은 저장). 다른 자동 보류와 같은 규칙입니다.
  const [zeroHeldCount, setZeroHeldCount] = useState(0);
  useEffect(() => {
    if (!zeroSelectedRows.length) return;
    const result = holdZeroPriceRows(importedLines, dateSelectedRows);
    setZeroHeldCount(result.zeroCount);
    setDateSelectedRows(result.selectedRows);
    setDateHeldRows(current => Array.from(new Set([...current, ...result.heldRows])));
    setSelected(current => current.filter(id => result.productIds.has(id)));
  }, [zeroSelectedRows.length, importedLines, dateSelectedRows]);
  useEffect(() => { if (!importedLines.length) setZeroHeldCount(0); }, [importedLines.length]);
  const invalidSelectedPrices = selected.filter(id => candidates[id] && candidates[id].cost <= 0);
  const undatedTargets = useMemo(() => {
    const latest = new Map<string, string>();
    importedLines.forEach(line => { if (line.productId && (line.purchaseDate || "") > (latest.get(line.productId) || "")) latest.set(line.productId, line.purchaseDate || ""); });
    const held = new Set(importedLines.filter(line => line.productId && dateHeldRows.includes(line.rowNumber) && line.purchaseDate === latest.get(line.productId)).map(line => line.productId));
    const targets = new Map<string, UndatedTarget>();
    importedLines.forEach(line => {
      if (line.productId && dateUndatedPrices[line.productId] > 0 && dateSelectedRows.includes(line.rowNumber) && line.purchaseDate === latest.get(line.productId)
        && !held.has(line.productId) && (!candidates[line.productId] || selected.includes(line.productId))) {
        targets.set(line.productId, { productId: line.productId, name: line.name, previous: dateUndatedPrices[line.productId], cost: line.cost, date: line.purchaseDate! });
      }
    });
    return Array.from(targets.values());
  }, [importedLines, dateUndatedPrices, dateSelectedRows, dateHeldRows, candidates, selected]);
  useEffect(() => {
    if (historyOnlyDefaultEnabled) setReplaceUndatedCurrent(updateCurrentPrices && undatedTargets.length > 0);
  }, [historyOnlyDefaultEnabled, updateCurrentPrices, undatedTargets.length]);
  useEffect(() => { if (alignResult) alignCardRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" }); }, [alignResult]);
  function changeReceiptDate(value: string) {
    setReceiptDate(value); setReplaceUndatedCurrent(false);
    if (!fileHasDates) {
      setImportedLines(current => current.map(line => ({ ...line, purchaseDate: value })));
      setCandidates(current => Object.fromEntries(Object.entries(current).map(([id, candidate]) => [id,
        candidate.method === "엑셀" ? { ...candidate, purchaseDate: value } : candidate])));
    }
  }

  async function saveReceipts(lines: Array<PurchaseImportLine & { productId?: string }>) {
    if (!lines.length) return { ok: true, note: "" };
    const response = await fetch("/api/price-sheets/receipts", {
      body: JSON.stringify({ companyId, fileName, lines: lines.map((line) => ({ ...line, supplier: line.supplier || newSupplier.trim() || products.find((product) => product.id === line.productId)?.supplierName || "기본 매입처", raw: line.raw.slice(0, 40) })), receiptDate }),
      headers: { "Content-Type": "application/json" },
      method: "POST"
    }).catch(() => null);
    const payload = (await response?.json().catch(() => null)) as { fieldsFilled?: number; saved?: number; message?: string; taxConflicts?: number; taxFilled?: number } | null;
    if (response?.ok) {
      setImportedLines([]);
      return { ok: true, note: ` · 매입 기록 ${payload?.saved ?? 0}줄 보관${payload?.taxFilled ? ` · 상품 과세 구분 ${payload.taxFilled}개 채움` : ""}${payload?.fieldsFilled ? ` · 상품 빈 칸(규격·단위) ${payload.fieldsFilled}개 채움` : ""}${payload?.taxConflicts ? ` · 과세 구분이 기존과 다른 상품 ${payload.taxConflicts}개는 그대로 둠(상품관리에서 확인)` : ""}` };
    }
    return { ok: false, note: `매입 기록(수량 등) 보관 실패: ${payload?.message || "다시 시도해 주세요"}` };
  }

  const uploadSequence = useRef(0);
  const [storedColumns, setStoredColumns] = useState<PurchaseImportMapping | null>();
  async function readFile(file: File) {
    if (heldSheet && !(await confirm({ title: "새 파일 올리기", body: "보류 행을 닫고 새 파일을 올릴까요?", confirmLabel: "새 파일 올리기" }))) return;
    const sequence = ++uploadSequence.current;
    setError("");
    setSaveResult(null);
    try {
      const XLSX = await import("xlsx");
      const buffer = await file.arrayBuffer();
      const workbook = file.name.toLocaleLowerCase().endsWith(".csv")
        ? XLSX.read(decodeCsvText(buffer), { type: "string" })
        : XLSX.read(buffer, { type: "array", cellDates: true, dateNF: "yyyy-mm-dd" });
      // 11/4: 위쪽 제목 줄을 건너뛰고 실제 머리글 줄을 찾습니다(빈 머리글은 'A열'로 표시).
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[workbook.SheetNames[0]], { defval: "", header: 1, raw: false, dateNF: "yyyy-mm-dd" });
      const nextSheet = buildPurchaseSheet(matrix);
      if (!nextSheet.rows.length) throw new Error("파일에 품목이 없습니다.");
      if (nextSheet.rows.length > MAX_FILE_ROWS) throw new Error("파일당 최대 30,000행까지 가능합니다.");
      const saved = await purchaseColumns(companyId, nextSheet).catch(() => null);
      if (sequence !== uploadSequence.current) return;
      setRetryBatch(0);
      setHeldSheet(null);
      setSheet(nextSheet);
      setAutomaticChoices({});
      setDeferredReturnRows([]);
      setImportUnitPick([]);
      setImportBulkUnit("");
      setUnitRelinkBlockedRows([]);
      setConflictChoices({}); setDroppedChoices(0); setUpdateCurrentPrices(historyOnlyDefaultRef.current); setExcludedImportRows(0); setSaveReview(false);
      setStoredColumns(saved);
      setMapping(saved ?? suggestPurchaseMapping(nextSheet));
      setColumnNotice(saved ? "회사 열 연결을 적용했습니다. 바꾼 뒤 이 회사 열 구성 저장을 눌러 주세요." : saved === null ? "회사 열 설정을 읽지 못해 자동 인식했습니다. 이번 파일은 계속 진행할 수 있습니다." : "");
      setFileName(file.name);
      setSourceSheetName(workbook.SheetNames[0] || "");
      setSourceHeaders(nextSheet.columns.map(column => column.header));
      const recoveryColumn = nextSheet.columns.find(column => column.header === "MAJU 복구 ID")?.index;
      const recoveryRows = recoveryColumn === undefined ? [] : nextSheet.rows.map(row => ({ row: row.rowNumber,
        id: String(row.cells[recoveryColumn] || "").trim() })).filter(item => /^[0-9a-f-]{36}$/i.test(item.id));
      setUploadedRecoveryIds(recoveryRows.map(item => item.id));
      setRecoveryIdByRow(Object.fromEntries(recoveryRows.map(item => [item.row, item.id])));
      const digest = await crypto.subtle.digest("SHA-256", buffer);
      setSourceDigest(Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join(""));
    } catch (cause) { if (sequence === uploadSequence.current) setError(cause instanceof Error ? cause.message : "엑셀을 읽지 못했습니다."); }
  }

  const toggleRow = (set: Set<number>, row: number, on: boolean) => { const next = new Set(set); if (on) next.add(row); else next.delete(row); return next; };
  const loadExcluded = useCallback(() => fetch(`/api/price-sheets/excluded-codes?companyId=${encodeURIComponent(companyId)}`).then(response => response.ok ? response.json() : { items: [] }).then(body => setSavedExcluded(body.items || [])).catch(() => setSavedExcluded([])), [companyId]);
  useEffect(() => { void loadExcluded(); }, [loadExcluded]);
  useEffect(() => { setSkipRows(new Set()); setRememberRows(new Set()); }, [sheet]);
  async function removeExcluded(id: string) {
    const response = await fetch(`/api/price-sheets/excluded-codes?companyId=${encodeURIComponent(companyId)}&id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (response.ok) await loadExcluded(); else setError("제외 코드를 지우지 못했습니다.");
  }
  // "다음에도 제외"로 고른 줄의 코드를 서버(회사별)에 저장한다. 실패해도 이번 업로드는 계속하되 알려 준다.
  async function saveRememberedCodes() {
    if (!importPreview || !rememberRows.size) return;
    const items = importPreview.all.filter(line => rememberRows.has(line.rowNumber) && skipRows.has(line.rowNumber) && line.code.trim()).map(line => ({ code: line.code.trim(), supplierName: rememberScope === "supplier" ? line.supplier.trim() : "" }));
    if (!items.length) return;
    const response = await fetch("/api/price-sheets/excluded-codes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ companyId, items }) });
    if (response.ok) { setRememberRows(new Set()); await loadExcluded(); }
    else setError(((await response.json().catch(() => null)) as { message?: string } | null)?.message || "제외 코드를 저장하지 못했습니다.");
  }

  // 11/17: 엑셀 매입처가 아직 MAJU 매입처로 연결되지 않은 기존 상품이면, 열 정렬 때 매입처를 만들고 기존 상품에 확정 연결한 뒤
  // 상품 목록을 다시 읽어 정렬한다(연결 없이 진행하면 0건이 되거나 같은 품목이 새 상품으로 또 생긴다).
  async function saveColumns() {
    if (!sheet || !companyId || !validPurchaseColumns(mapping, sheet.columns.length)) return;
    const sequence = uploadSequence.current;
    const saved = await purchaseColumns(companyId, sheet, mapping).catch(() => null);
    if (sequence === uploadSequence.current) {
      if (saved) setStoredColumns(saved);
      setColumnNotice(saved ? "회사 열 연결을 저장했습니다." : "열 연결을 저장하지 못했습니다. 이번 파일은 계속 진행할 수 있습니다.");
    }
  }

  async function applyFile() {
    if (!catalogReady || !sheet || !importPreview || importPreview.error) { applyFileWith(products); return; }
    const targets = supplierLinkTargets(importPreview.lines, products);
    if (!targets.length) { applyFileWith(products); return; }
    setBusy(true); setError("");
    try {
      const suppliers = Array.from(new Set(targets.map(target => target.supplierName)));
      setMessage(`매입처 ${suppliers.join(", ")}에 기존 상품 ${targets.length}개를 연결하는 중입니다…`);
      let linked = 0;
      for (let offset = 0; offset < targets.length; offset += 200) {
        setMessage(`매입처 연결 ${offset}/${targets.length}개 처리 중…`);
        const response = await fetch("/api/price-sheets/links", { body: JSON.stringify({ companyId, fileName: fileName || "매입가 업로드", links: targets.slice(offset, offset + 200) }), headers: { "Content-Type": "application/json" }, method: "POST" });
        const result = (await response.json().catch(() => null)) as { attempted?: number; linked?: number; message?: string; retryable?: boolean } | null;
        if (!response.ok) {
          if (result?.retryable) {
            await load({ documents: false }).catch(() => undefined);
            throw new Error(`${result.message || "매입처 연결을 끝내지 못했습니다."} 파일은 그대로입니다. ② 열 확인하고 상품 연결을 다시 누르면 남은 연결부터 재시도합니다.`);
          }
          throw new Error(result?.message || "매입처 연결에 실패했습니다. 잠시 후 다시 열 확인하고 상품 연결을 눌러 주세요.");
        }
        linked += Number(result?.linked || 0);
        setMessage(`매입처 연결 ${Math.min(offset + Number(result?.attempted || 200), targets.length)}/${targets.length}개 처리 중…`);
      }
      const fresh = await load({ documents: false });
      applyFileWith((fresh as DatedProduct[] | undefined) || products, `매입처 ${suppliers.join(", ")} 연결 ${linked}개 · `, linked);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "매입처 연결에 실패했습니다."); }
    finally { setBusy(false); }
  }

  function applyFileWith(catalogProducts: readonly DatedProduct[], notePrefix = "", linkedSuppliers = 0) {
    const catalogUnique = Array.from(new Set(catalogProducts.map((product) => product.id))).map((id) => {
      const linked = catalogProducts.filter((product) => product.id === id);
      return linked.length === 1 ? linked[0] : { ...linked[0], supplierProductId: undefined, supplierName: "여러 매입처" };
    });
    if (!catalogReady) { setError("상품 목록을 불러온 뒤 다시 시도해 주세요."); return; }
    try {
      if (!sheet) return;
      setConfirmedUnitGroups([]);
      if (!importPreview || importPreview.error) throw new Error(importPreview?.error || "파일을 확인해 주세요.");
      const { skipped, dateHolds } = importPreview;
      const holds = masterFirst ? partitionMasterRows(importPreview.lines, catalogProducts).held : [];
      const heldNumbers = new Set([...masterHolds, ...holds].map(line => line.rowNumber));
      const lines = heldNumbers.size ? importPreview.lines.filter(line => !heldNumbers.has(line.rowNumber)) : importPreview.lines;
      if (masterFirst && !lines.length) { setMessage("마스터 등록 필요 · 보류 행을 확인해 주세요."); return; }
      const reconciled = mergePurchaseLinesForCatalog(lines, catalogProducts);
      const unresolved = reconciled.conflicts.filter(group => !conflictChoices[group.key]).length;
      if (!(purchaseDateEnabled && !historyOnlyDefaultEnabled) && !checklistV2 && (!historyOnlyDefaultEnabled || updateCurrentPrices) && unresolved) {
        setMessage(`${notePrefix}연결 후 같은 상품·적용일의 상이 단가 ${reconciled.conflicts.length}그룹을 확인했습니다. 현재 가격을 바꿀 행을 선택하거나 보류해 주세요.`);
        return;
      }
      void saveRememberedCodes();
      const matchedRows = matchPurchaseImportLines(lines, catalogProducts);
      if (masterFirst) setHeldSheet(heldNumbers.size ? { ...sheet, rows: sheet.rows.filter(row => heldNumbers.has(row.rowNumber)) } : null);
      const productByLine = new Map<string, string>();
      for (const line of lines) {
        const matched = matchedRows.get(line.rowNumber);
        if (matched && (!line.supplier || matched.supplierProductId)) productByLine.set(`${line.lineKey}|${line.code}|${line.supplier}`, matched.id);
      }
      // V2: 아직 고르지 않은 가격 2개는 일단 보류로 계산하고, 확인 목록에서 고르면 chooseConflict가 바꿉니다.
      const choices = checklistV2 || (purchaseDateEnabled && !historyOnlyDefaultEnabled) ? Object.fromEntries(reconciled.conflicts.map(group => [group.key, conflictChoices[group.key] || (purchaseDateEnabled ? linkedPriceChoice(group.candidates)?.rowNumber?.toString() : undefined) || "hold"])) : conflictChoices;
      if (purchaseDateEnabled && (checklistV2 || !historyOnlyDefaultEnabled)) {
        setAutomaticChoices(current => ({ ...current, ...Object.fromEntries(Object.entries(choices).filter(([key]) => !conflictChoices[key])) }));
        setConflictChoices(choices);
      }
      setV2Step("checklist"); setV2Result(null); setV2Confirmed(0); setV2Conflicts(reconciled.conflicts); setV2Skipped(importPreview.all.filter(line => skipRows.has(line.rowNumber)));
      if (!checklistV2 && historyOnlyDefaultEnabled && !updateCurrentPrices) {
        const matchedLines = lines.flatMap(line => {
          const productId = productByLine.get(`${line.lineKey}|${line.code}|${line.supplier}`);
          return productId ? [{ ...line, productId, supplierProductId: matchedRows.get(line.rowNumber)?.supplierProductId }] : [];
        });
        const held = new Map<string, number>();
        for (const line of matchedLines) held.set(`${line.productId}|${line.purchaseDate}`, held.get(`${line.productId}|${line.purchaseDate}`) ?? line.rowNumber);
        const touched = new Set(matchedLines.map(line => line.productId));
        setDateSelectedRows([]); setDateHeldRows(Array.from(held.values())); setPriceJumpHeldRows([]); setHeldCount(0); setExcludedImportRows(lines.length - matchedLines.length);
        setCandidates(current => Object.fromEntries(Object.entries(current).filter(([id]) => !touched.has(id))));
        setSelected(current => current.filter(id => !touched.has(id))); setUnmatched([]); setImportedLines(matchedLines);
        if (storedColumns === undefined) void saveColumns();
        setSheet(null);
        setDatePartial(""); setDateMappedIds([]); setDateCreatedCount(0); setReplaceUndatedCurrent(false); setFileHasDates(importPreview.hasDates); setFileHadConflicts(importPreview.conflicts.length > 0); setSaveReview(false);
        setAlignResult(alignResultCard({ historyRows: matchedLines.length, priceProducts: 0, supplierLinks: linkedSuppliers, newProducts: 0, suspects: 0, excludedRows: lines.length - matchedLines.length }));
        setMessage(`${notePrefix}과거 매입 이력 ${matchedLines.length}행 · 현재 가격 변경 0품목 · 연결되지 않은 ${lines.length - matchedLines.length}행 제외. 같은 품목·날짜의 서로 다른 단가도 원문 이력으로 모두 보존합니다.`);
        return;
      }
      const held = reconciled.conflicts.filter(group => choices[group.key] === "hold");
      const merged = [...reconciled.merged, ...reconciled.conflicts.flatMap(group =>
        group.candidates.filter(line => String(line.rowNumber) === choices[group.key]))]
        .sort((a, b) => (b.purchaseDate || "").localeCompare(a.purchaseDate || ""));
      setDatePartial(""); setDateMappedIds([]); setDateCreatedCount(0); setReplaceUndatedCurrent(false);
      setFileHasDates(importPreview.hasDates); setFileHadConflicts(importPreview.conflicts.length > 0); setSaveReview(false); setZeroHeldCount(0);
      setExcludedImportRows(0);
      const target = (line: PurchaseImportLine) => matchedRows.get(line.rowNumber)?.id || `${line.code || line.lineKey}|${line.supplier}`;
      const latest = new Map<string, string>();
      for (const line of lines) {
        const key = target(line), date = line.purchaseDate || receiptDate;
        if (date > (latest.get(key) || "")) latest.set(key, date);
        const matched = matchedRows.get(line.rowNumber);
        if (matched && (!line.supplier || matched.supplierProductId)) productByLine.set(`${line.lineKey}|${line.code}|${line.supplier}`, matched.id);
      }
      const heldTargets = new Set(held.flatMap(group => group.candidates.filter(line =>
        (line.purchaseDate || receiptDate) === latest.get(target(line))).map(target)));
      const lateHolds = conflictingPurchaseRows(merged, target, receiptDate);
      const linkedGroups = new Map<string, PurchasePriceConflict>();
      for (const line of lateHolds) {
        const purchaseDate = line.purchaseDate || receiptDate;
        const key = JSON.stringify(["linked", target(line), purchaseDate]);
        const group = linkedGroups.get(key) ?? { key, purchaseDate, name: line.name, spec: line.spec, unit: line.unit, supplier: line.supplier, candidates: [] as PurchaseImportLine[] };
        group.candidates.push(line);
        linkedGroups.set(key, group);
      }
      const linkedChoices: Record<string, string> = {};
      const linkedHeld: number[] = [];
      const lateHeldRows = new Set(lateHolds.map(line => line.rowNumber));
      for (const group of Array.from(linkedGroups.values())) {
        const pick = linkedPriceChoice(group.candidates, conflictChoices[group.key]);
        linkedChoices[group.key] = pick ? String(pick.rowNumber) : "hold";
        if (pick) lateHeldRows.delete(pick.rowNumber);
        else linkedHeld.push(group.candidates[0].rowNumber);
      }
      if (linkedGroups.size) {
        setV2Conflicts([...reconciled.conflicts, ...Array.from(linkedGroups.values())]);
        setAutomaticChoices(current => ({ ...current, ...Object.fromEntries(Object.entries(linkedChoices).filter(([key]) => !conflictChoices[key])) }));
        setConflictChoices(current => ({ ...current, ...linkedChoices }));
      }
      setDateSelectedRows(merged.filter(line => !lateHeldRows.has(line.rowNumber)).map(line => line.rowNumber));
      setDateHeldRows([...held.map(group => group.candidates[0].rowNumber), ...linkedHeld]);
      setHeldCount(held.length + linkedHeld.length);
      const next: Record<string, Candidate> = {};
      const priceJumps: number[] = [];
      const missing: NewRow[] = [], seen = new Set<string>();
      for (const line of merged) {
        const key = target(line), date = line.purchaseDate || receiptDate;
        if (date !== latest.get(key) || heldTargets.has(key) || seen.has(key)) continue;
        if (lateHeldRows.has(line.rowNumber)) continue;
        seen.add(key);
        const row: CostImportRow = { code: line.code, cost: line.cost, name: line.name, spec: line.spec, supplier: line.supplier, unit: line.unit };
        const matched = matchedRows.get(line.rowNumber);
        const current = matched ? catalogUnique.find(product => product.id === matched.id) : undefined;
        if (current?.priceDate && date < current.priceDate) continue;
        const fileNote = matched ? [matched.name.replace(/\s+/g, "") !== line.name.replace(/\s+/g, "") ? `파일 품목명 ${line.name}` : "", (matched.spec || "").replace(/\s+/g, "").toLowerCase() !== line.spec.replace(/\s+/g, "").toLowerCase() && line.spec ? `파일 규격 ${line.spec}` : "", (matched.unit || "").toLowerCase() !== line.unit.toLowerCase() && line.unit ? `파일 단위 ${line.unit}` : ""].filter(Boolean).join(" · ") : "";
        if (matched && (!row.supplier || matched.supplierProductId)) {
          next[matched.id] = { purchaseDate: date, cost: line.cost, method: "엑셀", quantity: line.quantity, rawCost: line.rawCost, source: fileName, supplierProductId: matched.supplierProductId, taxType: line.taxType, vatIncluded: line.vatIncluded, ...(fileNote ? { fileNote } : {}) };
          if (purchasePriceJump(current?.cost || 0, line.cost)) priceJumps.push(line.rowNumber);
        }
        else missing.push({ ...row, purchaseDate: date, rowId: String(line.rowNumber), fileSpec: line.spec, fileUnit: line.sourceUnit ?? line.unit, quantity: line.quantity, rawCost: line.rawCost, rawName: line.rawName, taxType: line.taxType, vatIncluded: line.vatIncluded });
      }
      const touched = new Set(Array.from(matchedRows.values()).flatMap(product => product ? [product.id] : []));
      setCandidates(current => ({ ...Object.fromEntries(Object.entries(current).filter(([id]) => !touched.has(id))), ...next }));
      setPriceJumpHeldRows(priceJumps);
      setSelected(current => Array.from(new Set([...current.filter(id => !touched.has(id)),
        ...autoSelectCurrentPurchaseIds(next, new Map(catalogUnique.map(product => [product.id, product.cost])))])));
      setUnmatched(missing);
      setDeferredReturnRows([]);
      setRowPick([]);
      setImportedLines(lines.map((line) => ({ ...line, productId: productByLine.get(`${line.lineKey}|${line.code}|${line.supplier}`), supplierProductId: matchedRows.get(line.rowNumber)?.supplierProductId })));
      if (storedColumns === undefined) void saveColumns();
      setSheet(null);
      if (checklistV2) { setNewFilter("all"); setFilterIds(null); }
      else if (missing.some((row) => missingFields(row).length)) openFilter("unit", missing);
      else if (missing.some((row) => findDuplicateSuspects(row, catalogUnique, 1).length)) openFilter("suspect", missing);
      else if (!Object.keys(next).length && missing.length) setTab("신규");
      setAlignResult(alignResultCard({ historyRows: lines.length, priceProducts: Object.keys(next).length, supplierLinks: linkedSuppliers, newProducts: missing.length, suspects: missing.filter((row) => findDuplicateSuspects(row, catalogUnique, 1).length).length, excludedRows: skipped.length }));
      const holdNotice = lateHolds.filter(line => lateHeldRows.has(line.rowNumber)).map(line => `${line.rowNumber}행 ${line.name} · 같은 날 단가 겹침`).join(" / ");
      const vatCount = Object.values(next).filter((candidate) => candidate.vatIncluded).length;
      const exemptCount = lines.filter((line) => line.taxType === "exempt").length;
      const taxableCount = lines.filter((line) => line.taxType === "taxable").length;
      setMessage(`${notePrefix}${dateHolds.length ? `구매일 오류 ${dateHolds.length}행 제외 · ` : ""}${holdNotice ? `선택 제외 이력: ${holdNotice}. ` : ""}변경 후보 ${Object.keys(next).length}개 · 새 상품/확인 필요 ${missing.length}개${skipped.length ? ` · 품목·단가가 없어 건너뛴 행 ${skipped.length}개` : ""}${vatCount ? ` · 부가세 포함으로 본 품목 ${vatCount}개(별도 금액으로 바꿔 저장)` : ""}${mapping.vatAmount !== undefined ? ` · 부가세 열 기준 과세 ${taxableCount}개 · 면세 ${exemptCount}개` : ""}. 내용을 고친 뒤 '저장'을 누르면 새 상품은 상품관리에 등록되고 매입가·매입 기록이 함께 저장됩니다.`);
    } catch (cause) { const text = cause instanceof Error ? cause.message : "열 맞추기를 확인해 주세요."; setError(text); setAlignResult({ ok: false, text: `열 정렬을 끝내지 못했습니다 — ${text}` }); }
  }

  /** 새 상품을 상품관리(전체 상품)에 등록합니다. 매입처가 없으면 입력값 → 없으면 '기본 매입처'. */
  async function createNewProducts(
    rows: (NewRow & { sourceRowNumbers?: number[]; transactionUnit?: string })[],
    onMapped?: (rowNumbers: readonly number[], productId: string, supplierProductId: string) => void,
  ) {
    if (masterFirst) throw new Error("마스터 등록 필요 · 보류 행에서 먼저 등록해 주세요.");
    let createdCount = 0, categorySuggestedCount = 0;
    const groups = new Map<string, typeof rows>();
    for (const row of rows) {
      const name = row.supplier || newSupplier.trim() || "기본 매입처";
      const list = groups.get(name) || [];
      list.push(row); groups.set(name, list);
    }
    const catalogMapping: CatalogMapping = { productName: "상품명", spec: "규격", unit: "단위", cost: "매입가", productCode: "기본코드", date: "일자", quantity: "수량", supplyAmount: "공급가액", vat: "부가세" };
    for (const [supplierName, items] of Array.from(groups.entries())) {
      // Registration may reuse an explicit, unambiguous unit for the same ERP identity.
      // Registration units are independent of the original and corrected receipt units.
      const registrationUnits = onMapped ? catalogRegistrationUnits(items.map((item) => ({
          code: item.code,
          correctedUnit: item.transactionUnit ?? item.unit,
          originalUnit: item.fileUnit,
          rawName: item.rawName,
          spec: item.fileSpec,
        }))) : [];
      const raw = items.map((row, index) => {
        const unit = row.catalogUnitEdit?.trim() || (registrationUnits[index] ?? row.unit);
        const tax = catalogTaxEvidence(row.taxType!);
        return { 상품명: row.name, 규격: row.spec,
          단위: unit, 매입가: row.cost, 기본코드: row.code, 일자: row.purchaseDate, 수량: row.quantity ?? "",
          공급가액: tax.supplyAmount, 부가세: tax.vat };
      });
      const preview = buildCatalogPreview(raw, catalogMapping, supplierName);
      if (!preview.products.length) throw new Error("반품 행만으로 새 상품을 만들지 않습니다. 기존 상품에 연결하거나 정상 매입 행을 함께 확인해 주세요.");
      const rowsByFingerprint = new Map<string, number[]>();
      if (onMapped) items.forEach((row, index) => {
        // Identify linked return rows too. The actual registration preview still excludes returns.
        const [product] = buildCatalogPreview([{ ...raw[index], 수량: Math.abs(Number(raw[index].수량)) || 1 }], catalogMapping, supplierName).products;
        if (!product || !row.sourceRowNumbers) return;
        const rows = rowsByFingerprint.get(product.sourceFingerprint) ?? [];
        rows.push(...row.sourceRowNumbers);
        rowsByFingerprint.set(product.sourceFingerprint, rows);
      });
      const response = await fetch("/api/product-catalog/imports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "save-import", companyId, fileName: fileName || "매입가 반영", supplierName, mapping: catalogMapping, products: preview.products, excludedCount: preview.excludedCount, warnings: preview.warnings }) });
      const saved = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(saved.message || "새 상품 등록에 실패했습니다.");
      if (onMapped) setDatePartial("매입처 상품 등록이 진행됐습니다. 날짜별 가격 적용은 미완료입니다. 실패하면 같은 파일에서 다시 시도해 주세요.");
      const mapped = new Map<string, string>((saved.productMappings || []).map((item: { supplierProductId: string; productCatalogId: string }) => [item.supplierProductId, item.productCatalogId]));
      const sourceIds = new Map<string, string>((saved.supplierProductMappings || []).map((item: { sourceFingerprint: string; supplierProductId: string }) => [item.sourceFingerprint, item.supplierProductId]));
      const published = new Set<string>();
      const publishMappings = () => {
        rowsByFingerprint.forEach((rowNumbers, fingerprint) => {
          const supplierId = sourceIds.get(fingerprint);
          const productId = supplierId ? mapped.get(supplierId) : undefined;
          if (supplierId && productId && !published.has(fingerprint)) {
            published.add(fingerprint);
            onMapped?.(rowNumbers, productId, supplierId);
          }
        });
      };
      publishMappings();
      const ids = (saved.unmatchedSupplierProductIds || []) as string[];
      const chunks: string[][] = [];
      for (let offset = 0; offset < ids.length; offset += 100) chunks.push(ids.slice(offset, offset + 100));
      const counts = await Promise.all(chunks.map(async (chunk) => {
        const createdResponse = await fetch("/api/product-catalog/imports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: onMapped ? "create-dated-standards" : "create-standards", companyId, supplierProductIds: chunk }) });
        const created = await createdResponse.json().catch(() => ({}));
        if (!createdResponse.ok) throw new Error(created.message || "상품관리 등록에 실패했습니다.");
        if (onMapped) setDateCreatedCount(current => current + Number(created.createdCount || 0));
        for (const item of created.productMappings || []) mapped.set(item.supplierProductId, item.productCatalogId);
        publishMappings();
        if (onMapped && created.unresolvedSupplierProductIds?.length) throw new Error("일부 상품 연결이 확정되지 않았습니다. 등록된 상품을 확인한 뒤 다시 시도해 주세요.");
        return { created: Number(created.createdCount || 0), suggested: Number(created.categorySuggestedCount || 0) };
      }));
      createdCount += counts.reduce((sum, value) => sum + value.created, 0);
      categorySuggestedCount += counts.reduce((sum, value) => sum + value.suggested, 0);
    }
    return { categorySuggestedCount, createdCount };
  }

  /** 중복 의심 → 기존 상품에 연결. 원문을 기억해 두어 다음 업로드부터 자동으로 붙습니다. */
  function linkNewRow(index: number, productId: string, updateProduct: boolean) {
    const row = unmatched[index];
    const product = unique.find((item) => item.id === productId);
    if (!row || !product) return;
    setCandidates((current) => ({ ...current, [productId]: {
      purchaseDate: row.purchaseDate, cost: row.cost, rawCost: row.rawCost, vatIncluded: row.vatIncluded, taxType: row.taxType, quantity: row.quantity, method: "엑셀", source: fileName,
      fileNote: updateProduct ? `상품 정보를 파일 값으로 변경 (${[row.name, row.spec, row.unit].filter(Boolean).join(" · ")})` : `연결: 파일 ${row.rawName || row.name}`,
      link: { productId, rawName: row.rawName || row.name, spec: row.fileSpec, unit: row.fileUnit, cost: row.cost, supplierName: row.supplier || newSupplier.trim() || "기본 매입처" },
      ...(updateProduct ? { updateFields: { name: row.name, spec: row.spec, unit: row.unit || product.unit } } : {})
    } }));
    setSelected((current) => current.includes(productId) ? current : [...current, productId]);
    setUnmatched((current) => current.filter((_, rowIndex) => rowIndex !== index));
    setDeferredReturnRows((current) => current.filter((rowNumber) => rowNumber !== Number(row.rowId)));
    setRowPick([]);
    setImportedLines((current) => current.map((line) => (line.rawName === row.rawName && line.spec === row.fileSpec && line.unit === row.fileUnit && line.code === row.code && line.supplier === row.supplier ? { ...line, productId } : line)));
    setMessage(`${row.name} → 기존 상품 ${product.name}에 연결했습니다. 저장하면 다음 업로드부터 자동으로 붙습니다.`);
  }

  /** 새 상품 줄을 이번 업로드에서 지웁니다. 원본 행까지 빼야 저장할 때 다시 등록되지 않습니다. */
  async function removeNewRows(indexes: readonly number[]) {
    const picked = new Set(indexes), rows = unmatched.filter((_, index) => picked.has(index));
    if (!rows.length) return;
    const removed = new Set(newProductSourceRows(importedLines, rows));
    if (!(await confirm({
      title: "이번 업로드에서 삭제",
      body: `새 상품 ${rows.length}개 · 원본 ${removed.size}행을 이번 업로드에서 지울까요?\n\n상품관리와 매입 이력에 저장하지 않습니다. 원본 파일은 그대로라 다시 올리면 되살아납니다.${purchaseDateEnabled ? "\n같은 날짜에 예전에 저장한 매입 기록은 이 파일 내용으로 바뀌므로, 지운 행의 예전 기록도 사라질 수 있습니다." : ""}`,
      confirmLabel: "삭제",
    }))) return;
    const keep = (current: number[]) => current.filter(row => !removed.has(row));
    setUnmatched(current => current.filter((_, index) => !picked.has(index)));
    setImportedLines(current => current.filter(line => !removed.has(line.rowNumber)));
    for (const update of [setDateSelectedRows, setDateHeldRows, setPriceJumpHeldRows, setDeferredReturnRows, setUnitRelinkBlockedRows, setImportUnitPick]) update(keep);
    setV2Conflicts(current => current.filter(group => !group.candidates.every(line => removed.has(line.rowNumber))));
    setRowPick([]);
    setMessage(`새 상품 ${rows.length}개(원본 ${removed.size}행)를 이번 업로드에서 지웠습니다.`);
  }

  /** 상품관리와 같은 삭제: 안 쓴 상품은 완전 삭제, 쓴 상품은 숨김. */
  async function deletePickedProducts() {
    setBusy(true); setError(""); setMessage("");
    try {
      const done = await confirmAndDeleteProducts(companyId, Array.from(productPick), confirm);
      if (!done) return;
      setProductPick(new Set());
      await load();
      setMessage(done);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "상품을 처리하지 못했습니다."); }
    finally { setBusy(false); }
  }

  function applyBulkUnit(target: "picked" | "empty") {
    const unit = bulkUnit.trim().toLocaleUpperCase("en-US");
    if (!unit) { setError("넣을 단위를 입력해 주세요."); return; }
    setUnmatched((current) => current.map((row, index) => (target === "picked" ? rowPick.includes(index) : !row.unit.trim()) ? { ...row, unit, catalogUnitEdit: unit } : row));
    setRowPick([]);
  }

  function updateImportedUnits(rowNumbers: readonly number[], value: string) {
    const unit = value.trim();
    if (!unit && rowNumbers.length !== 1) return;
    const targets = new Set(rowNumbers);
    const blocked = new Set(unitRelinkBlockedRows);
    const next = importedLines.map((line) => {
      if (!targets.has(line.rowNumber)) return line;
      const edited = { ...line, unit };
      const matched = matchByAlias(aliasKey(line.rawName, line.spec, unit), line.supplier, products)
        || matchCostImportRow(edited, products)
        || matchCostImportRow({ ...edited, supplier: "" }, unique);
      const identityChanged = Boolean(line.productId) && matched?.id !== line.productId;
      if (identityChanged) blocked.add(line.rowNumber); else blocked.delete(line.rowNumber);
      return { ...edited, productId: matched?.id, supplierProductId: matched?.supplierProductId };
    });
    setImportedLines(next);
    const linkedRows = new Set(next.flatMap((line) => line.productId ? [line.rowNumber] : []));
    setUnmatched((current) => current.flatMap((row) => {
      const rowNumber = Number(row.rowId);
      if (!targets.has(rowNumber)) return [row];
      if (linkedRows.has(rowNumber)) return [];
      const knownSourceUnit = importedLines.find((line) => !targets.has(line.rowNumber) && line.unit.trim()
        && (row.code ? line.code === row.code : line.rawName === row.rawName && line.spec === row.fileSpec)
        && line.supplier === row.supplier)?.unit;
      return [{ ...row, unit: row.catalogUnitEdit ?? (knownSourceUnit || unit) }];
    }));
    setUnitRelinkBlockedRows(Array.from(blocked));
    if (!checklistV2) setConflictChoices({});
  }

  /** V2: 열 확인 뒤에 가격 2개를 고르거나 바꿉니다. 그 품목의 최신 날짜일 때만 현재가 후보가 바뀝니다. */
  function chooseConflict(group: PurchasePriceConflict, choice: string) {
    setConflictChoices(current => ({ ...current, [group.key]: choice }));
    setHeldCount(v2Conflicts.filter(item => (item.key === group.key ? choice : conflictChoices[item.key] || "hold") === "hold").length);
    const rows = group.candidates.map(line => line.rowNumber), inGroup = new Set(rows);
    const line = importedLines.find(item => inGroup.has(item.rowNumber) && String(item.rowNumber) === choice);
    setDateSelectedRows(current => [...current.filter(row => !inGroup.has(row)), ...(line ? [line.rowNumber] : [])]);
    setDateHeldRows(current => [...current.filter(row => !inGroup.has(row)), ...(choice === "hold" ? [rows[0]] : [])]);
    setPriceJumpHeldRows(current => current.filter(row => !inGroup.has(row)));
    const first = importedLines.find(item => inGroup.has(item.rowNumber));
    if (!first) return;
    const identity = (item: DatedPurchaseLine) => item.productId || JSON.stringify([item.code, item.rawName, item.spec, item.unit, item.supplier]);
    if (importedLines.some(item => identity(item) === identity(first) && (item.purchaseDate || "") > (first.purchaseDate || ""))) return;
    const productId = first.productId;
    if (!productId) {
      setUnmatched(current => [...current.filter(row => !inGroup.has(Number(row.rowId))), ...(line ? [newRowFrom(line)] : [])]);
      setRowPick([]);
      return;
    }
    const current = unique.find(product => product.id === productId);
    const date = line?.purchaseDate || receiptDate;
    const next: Record<string, Candidate> = line && !(current?.priceDate && date < current.priceDate)
      ? { [productId]: { purchaseDate: date, cost: line.cost, method: "엑셀", quantity: line.quantity, rawCost: line.rawCost, source: fileName, supplierProductId: line.supplierProductId, taxType: line.taxType, vatIncluded: line.vatIncluded } }
      : {};
    setCandidates(previous => { const rest = { ...previous }; delete rest[productId]; return { ...rest, ...next }; });
    setSelected(previous => [...previous.filter(id => id !== productId), ...autoSelectCurrentPurchaseIds(next, new Map([[productId, current?.cost || 0]]))]);
    if (line && next[productId] && purchasePriceJump(current?.cost || 0, line.cost)) setPriceJumpHeldRows(previous => [...previous, line.rowNumber]);
  }

  function newRowFrom(line: DatedPurchaseLine): NewRow {
    return { code: line.code, cost: line.cost, name: line.name, spec: line.spec, supplier: line.supplier, unit: line.unit, purchaseDate: line.purchaseDate, rowId: String(line.rowNumber), fileSpec: line.spec, fileUnit: line.sourceUnit ?? line.unit, quantity: line.quantity, rawCost: line.rawCost, rawName: line.rawName, taxType: line.taxType, vatIncluded: line.vatIncluded };
  }

  /** V2: 단위를 바꿔 연결이 달라진 행은 연결을 풀고 새 상품 목록에서 다시 고릅니다. */
  function relinkRow(rowNumber: number) {
    const line = importedLines.find(item => item.rowNumber === rowNumber);
    if (!line) return;
    setImportedLines(current => current.map(item => item.rowNumber === rowNumber ? { ...item, productId: undefined, supplierProductId: undefined } : item));
    setUnmatched(current => [...current.filter(row => row.rowId !== String(rowNumber)), newRowFrom(line)]);
    setUnitRelinkBlockedRows(current => current.filter(row => row !== rowNumber));
    setRowPick([]);
  }

  async function resetCurrentImport() {
    if (!(await confirm({
      title: "확인 내용 초기화",
      body: "아직 저장하지 않은 이번 업로드의 확인 내용만 초기화할까요? 저장된 매입 이력과 상품은 지우지 않습니다.",
      confirmLabel: "초기화",
      tone: "default",
    }))) return;
    setImportedLines([]);
    setConfirmedUnitGroups([]);
    setUnmatched([]);
    setDeferredReturnRows([]);
    setCandidates({});
    setSelected([]);
    setImportUnitPick([]);
    setImportBulkUnit("");
    setUnitRelinkBlockedRows([]);
    setPriceJumpHeldRows([]);
    setConflictChoices({});
    setSaveReview(false);
    setAlignResult(null);
    setFileName("");
    setMessage("이번 업로드 확인 내용을 초기화했습니다. 저장된 데이터는 바뀌지 않았습니다.");
  }

  function openFilter(kind: "all" | "unit" | "suspect", rows: NewRow[] = unmatched) {
    setTab("신규");
    setNewFilter(kind);
    setFilterIds(kind === "all" ? null : rows.filter((row) => kind === "unit" ? missingFields(row).length > 0 : !row.notDuplicate && findDuplicateSuspects(row, unique, 1).length > 0).map((row) => row.rowId));
    if (kind === "unit") window.setTimeout(() => focusNextEmptyUnit(), 50);
  }

  useEffect(() => {
    if (!unmatchedFocus) return;
    const row = document.querySelector<HTMLElement>(`[data-unmatched-row-id="${unmatchedFocus.rowNumber}"]`);
    const input = row?.querySelector<HTMLInputElement>("input[data-unmatched-name]");
    if (!input) return;
    row?.scrollIntoView({ block: "center" });
    input.focus({ preventScroll: true });
  }, [unmatchedFocus]);

  function openUnmatchedRow(rowNumber: number) {
    setTab("신규");
    setNewFilter("all");
    setFilterIds(null);
    setUnmatchedFocus({ rowNumber });
  }

  /** 빈 단위 칸으로 바로 이동(엔터·빠른 단위 버튼 뒤). */
  function focusNextEmptyUnit(after?: HTMLElement | null) {
    const inputs = Array.from(document.querySelectorAll<HTMLInputElement>("input[data-unit-input]"));
    const start = after ? inputs.indexOf(after as HTMLInputElement) + 1 : 0;
    const next = inputs.slice(start).find((input) => !input.value.trim()) || inputs.find((input) => !input.value.trim());
    next?.focus();
  }

  function updateNewRow(index: number, patch: Partial<NewRow>) {
    setUnmatched((current) => current.map((row, rowIndex) => rowIndex === index
      ? { ...row, ...patch, catalogUnitEdit: patch.unit ?? row.catalogUnitEdit }
      : row));
  }

  /** 11/4: 표에서 품목·규격·단위·과세를 바로 고칩니다(상품관리와 같은 원장). */
  async function saveProductField(product: CostProduct, field: "name" | "spec" | "unit" | "taxType", value: string) {
    if ((product[field] ?? "") === value) return;
    const response = await fetch("/api/price-sheets/products", { body: JSON.stringify({ companyId, id: product.id, [field]: value }), headers: { "Content-Type": "application/json" }, method: "PATCH" }).catch(() => null);
    const payload = (await response?.json().catch(() => null)) as { message?: string } | null;
    if (!response?.ok) { setError(payload?.message || "상품 정보를 저장하지 못했습니다."); return; }
    setProducts((current) => current.map((item) => (item.id === product.id ? { ...item, [field]: field === "taxType" ? (value || undefined) : value } : item)));
    setMessage(`${product.name} ${field === "name" ? "품목명" : field === "spec" ? "규격" : field === "unit" ? "단위" : "과세 구분"}을(를) 저장했습니다.`);
  }

  async function command(action: "recalculate" | "restore", batchId?: string) {
    const response = await fetch(`/api/price-sheets?companyId=${encodeURIComponent(companyId)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, batchId }) });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.message || "재계산에 실패했습니다.");
    setPricing(payload);
    return payload as PriceState;
  }

  async function retryRecalculation() {
    setBusy(true); setError(""); setMessage("");
    try {
      await command("recalculate");
      setRecalcPending(false);
      setMessage("판매가를 다시 계산했습니다. 변경 품목과 영향받는 문서를 확인해 주세요.");
      await load().catch(() => setError("판매가는 재계산됐지만 목록을 불러오지 못했습니다. 목록 새로고침을 눌러 확인해 주세요."));
    } catch (cause) {
      setError(`판매가 재계산이 끝나지 않았습니다. 매입가는 다시 저장하지 말고 재계산을 재시도해 주세요. ${cause instanceof Error ? cause.message : ""}`);
    } finally { setBusy(false); }
  }

  /** 직접 고른 상품처럼 아직 연결이 없는 원문을 저장한다. 매입 기록은 이미 저장된 뒤라 실패해도 알리기만 한다. */
  async function saveSourceLinks(lines: readonly PurchaseImportLine[]) {
    const targets = unlinkedSourceTargets(lines.map(line => ({ ...line, unit: line.sourceUnit ?? line.unit })));
    let linked = 0;
    for (let offset = 0; offset < targets.length; offset += 200) {
      const response = await fetch("/api/price-sheets/links", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ companyId, fileName: fileName || "매입가 업로드", links: targets.slice(offset, offset + 200) }) }).catch(() => null);
      if (!response?.ok) return " 매입처 연결은 저장하지 못했습니다. 다음에 같은 파일을 올리면 다시 연결합니다.";
      linked += Number(((await response.json().catch(() => null)) as { linked?: number } | null)?.linked || 0);
    }
    return linked ? ` 매입처 원문 ${linked}개를 상품에 연결했습니다.` : "";
  }

  async function saveDateBatch() {
    if (!purchaseDateEnabled || busy) return;
    if (importedLines.length > MAX_FILE_ROWS) { setError("파일당 최대 30,000행까지 가능합니다."); return; }
    // V2는 저장 방식을 저장 직전에 고르므로, 이력만 저장의 규칙(연결된 줄만 · 현재가 선택 없음)을 여기서 적용합니다.
    const historyOnly = checklistV2 && historyOnlyDefaultEnabled && !updateCurrentPrices;
    const deferred = new Set(deferredReturnRows);
    const deferredLines = importedLines.filter(line => deferred.has(line.rowNumber) && !line.productId);
    const activeLines = importedLines.filter(line => !deferred.has(line.rowNumber));
    const deferredUnmatched = unmatched.filter(row => deferred.has(Number(row.rowId)));
    if (!activeLines.length) { setError("보류한 오류 행만 남았습니다. 상품을 연결하거나 입력을 고친 뒤 이 행만 저장해 주세요. 같은 파일 전체를 다시 올리면 이미 저장한 행이 중복될 수 있습니다."); return; }
    const emptyNames = historyOnly ? [] : unmatched.filter(row => !deferred.has(Number(row.rowId)) && !row.name.trim()).map(row => row.rowId);
    if (emptyNames.length) { setError(`상품 연결 입력이 필요한 원본 행: ${emptyNames.join(", ")}. 품목을 입력한 뒤 같은 요청으로 다시 시도해 주세요.`); return; }
    setBusy(true); setError(""); setMessage("");
    let retryIndex = 0;
    setRetryBatch(0);
    let mappedLines = historyOnly ? activeLines.filter(line => line.productId) : activeLines;
    const lineKey = (line: PurchaseImportLine) => purchaseCatalogMappingKey(line);
    let relinkHolds: number[] = [];
    let conflictHoldCount = 0;
    let dayHoldNote = "";
    try {
      // AGENTS.md 0-0-6: hold only a day too large to send, before registering its new products.
      const oversizedDays = oversizedPurchaseDays(mappedLines, line => line.purchaseDate!);
      if (oversizedDays.length) {
        const heldDates = new Set(oversizedDays.map(day => day.date));
        mappedLines = mappedLines.filter(line => !heldDates.has(line.purchaseDate!));
        dayHoldNote = heldPurchaseDaysNote(oversizedDays);
        if (!mappedLines.length) throw new Error(`저장할 수 있는 날짜가 없습니다.${dayHoldNote}`);
      }
      // Registration is a separate stage. Publish each confirmed mapping immediately so retries
      // never infer catalog IDs from names or recreate successfully registered products.
      const needsRegistration = mappedLines.some(line => !line.productId);
      if (needsRegistration) {
        const pendingBySource = new Map<string, NewRow & { sourceRowNumbers: number[]; transactionUnit: string }>();
        for (const line of mappedLines.filter(line => !line.productId).sort((a, b) => (a.purchaseDate || "").localeCompare(b.purchaseDate || ""))) {
          const editedRow = unmatched.find(row => (row.code ? row.code === line.code
            : row.rawName === line.rawName && row.fileSpec === line.spec) && row.supplier === line.supplier);
          const key = lineKey(line);
          const sourceRowNumbers = pendingBySource.get(key)?.sourceRowNumbers ?? [];
          sourceRowNumbers.push(line.rowNumber);
          pendingBySource.set(key, {
            ...(editedRow ?? line),
            rowId: String(line.rowNumber),
            fileSpec: editedRow?.fileSpec ?? line.spec,
            fileUnit: line.sourceUnit ?? line.unit,
            transactionUnit: line.unit,
            sourceRowNumbers,
          });
        }
        const pending = Array.from(pendingBySource.values());
        const relinkedRows = new Set(mappedLines.filter(line => !line.productId).map(line => line.rowNumber));
        await createNewProducts(pending, (rowNumbers, productId, supplierProductId) => {
          const registeredRows = new Set(rowNumbers);
          mappedLines = mappedLines.map(line => registeredRows.has(line.rowNumber) ? { ...line, productId, supplierProductId } : line);
          setImportedLines([...mappedLines, ...deferredLines].sort((a, b) => a.rowNumber - b.rowNumber));
          setDateMappedIds(current => current.includes(productId) ? current : [...current, productId]);
          setDatePartial("상품 등록 단계가 진행됐습니다. 날짜별 가격·거래 저장은 아직 완료되지 않았습니다. 같은 파일에서 다시 시도해 주세요.");
        });
        if (mappedLines.some(line => !line.productId)) throw new Error(`상품 연결 미완료 원본 행: ${mappedLines.filter(line => !line.productId).map(line => line.rowNumber).join(", ")}. 이름으로 추정하지 않습니다. 상품 연결을 확인해 주세요.`);
        relinkHolds = relinkedPriceHolds(mappedLines, relinkedRows, new Map(unique.map(product => [product.id, product.cost])),
          new Set(dateSelectedRows), new Set([...dateHeldRows, ...priceJumpHeldRows]));
        if (relinkHolds.length) setPriceJumpHeldRows(current => Array.from(new Set([...current, ...relinkHolds])));
      }
      // 세액이 전부 0이면 기존 상품만 있는 파일도 마스터 과세 구분을 사용한다.
      if (needsRegistration || mappedLines.some(line => !line.taxType)) {
        mappedLines = withMasterTaxType(mappedLines, new Map(products.map(product => [product.id, product.taxType])));
      }
      const excludedRows = mappedLines.filter(line => line.productId && candidates[line.productId] && !selected.includes(line.productId));
      const excluded = new Set(excludedRows.map(line => line.rowNumber));
      // Newly registered rows replace the upload-time candidate key with a catalog UUID.
      // Only validate candidates that still identify a mapped catalog product; the selected
      // source row remains authoritative for registered products.
      const mappedProductIds = new Set(mappedLines.flatMap(line => line.productId ? [line.productId] : []));
      const conflicted = historyOnly ? new Set<string>() : new Set(selected.filter(id => mappedProductIds.has(id) && candidates[id]
        && (candidates[id].method !== "엑셀" || !mappedLines.some(line => line.productId === id && line.cost === candidates[id].cost))));
      for (const line of mappedLines) if (line.productId && conflicted.has(line.productId)) excluded.add(line.rowNumber);
      conflictHoldCount = conflicted.size;
      const priceJumpHeld = new Set([...priceJumpHeldRows, ...relinkHolds]);
      const historyHeld = new Map(mappedLines.map(line => [`${line.productId}|${line.purchaseDate}`, line.rowNumber]));
      const safeRows = purchaseRowHolds(mappedLines, dateSelectedRows.filter(row => !excluded.has(row) && !priceJumpHeld.has(row)), [...dateHeldRows, ...Array.from(priceJumpHeld), ...Array.from(excluded)], conflicted);
      const chosen = new Set(safeRows.selected);
      const held = new Set(safeRows.held);
      // Validate each whole date before the API's 5,000-row validator sees it.
      const latestHeld = new Set(Array.from(historyHeld.values()));
      const days = groupPurchaseDays(mappedLines, line => line.purchaseDate!);
      const checkedRows = Array.from(days.values()).flatMap(day => {
        const numbers = day.map(line => line.rowNumber);
        return buildPurchaseDateRows(day, historyOnly ? [] : numbers.filter(n => chosen.has(n)),
          numbers.filter(n => historyOnly ? latestHeld.has(n) : held.has(n)), priceOrigins);
      });
      const allRows = historyOnly ? checkedRows : holdFuturePrices(checkedRows, today).map(row => {
        const target = undatedTargets.find(item => item.productId === row.productId && item.date === row.priceDate);
        return replaceUndatedCurrent && row.priceSelected && target ? { ...row, replaceUndatedCurrent: true, expectedPurchasePrice: target.previous } : row;
      });
      const returnRows = mappedLines.filter(line => typeof line.quantity === "number" && line.quantity < 0);
      const rows = allRows.map(row => recoveryIdByRow[row.selectedSourceRowNumber]
        ? { ...row, recoveryId: recoveryIdByRow[row.selectedSourceRowNumber] } : row);
      const header = { action: "save" as const, companyId, receiptDate, fileName: fileName || "매입가 반영" };
      const plan = await purchaseSavePlan(header, rows, sourceDigest);
      const { batches, completed } = plan;
      if (plan.held.length) dayHoldNote += heldPurchaseDaysNote(plan.held);
      const multiple = batches.length > 1;
      let pending: ReturnType<typeof pendingDateRequest>;
      try { pending = pendingDateRequest(companyId); }
      catch { throw new Error("브라우저의 이전 저장 요청을 확인하지 못했습니다. 중복 저장을 막기 위해 쓰기를 멈췄습니다. 담당자에게 문의해 주세요."); }
      const outcomes: DocumentOutcome[] = [];
      let lastBatch: PurchaseDateBatch | null = null;
      let recoveryNote = "";
      let recalculated = false;
      let currentCount = 0;
      let historyOnlyCount = 0;
      for (let i = 0; i < batches.length; i++) {
        const chunk = batches[i];
        const digest = plan.digests[i];
        const payload = { ...header, rows: chunk };
        const productIds = new Set(chunk.map(row => row.productId));
        const recoverySave = chunk.every(row => !!row.recoveryId);
        const confirmed = completed[i];
        if (multiple) {
          retryIndex = i + 1;
          setBatchProgress(`${i + 1}/${batches.length} 묶음 저장 중`);
        }
        let result;
        // The startup status check can clear the global pending ID after a lost response.
        // Keep the file's original request ID until this batch is confirmed locally.
        const inFlight = !confirmed ? plan.pendingId : undefined;
        const checkId: string | undefined = confirmed || inFlight || pending?.id;
        if (checkId) {
          const checked = await fetch(`/api/price-sheets/costs/date-batches?${new URLSearchParams({ companyId, batchId: checkId })}`, { cache: "no-store" });
          const previous = await checked.json();
          if (!checked.ok) throw new Error(previous.message || "이전 저장 결과를 확인하지 못했습니다. 같은 요청으로 다시 시도해 주세요.");
          const batch: PurchaseDateBatch | null = previous.batch;
          if (batch?.status === "processing") throw new Error("이전 저장을 처리 중입니다. 잠시 후 같은 요청으로 다시 시도해 주세요.");
          if (confirmed && (batch?.status !== "completed" || batch.id !== confirmed)) throw new Error("앞서 저장한 묶음이 변경됐습니다. 매입 이력을 확인해 주세요.");
          if (batch?.status === "completed" || batch?.status === "restored") {
            if (inFlight && (batch.id !== inFlight || batch.status === "restored")) throw new Error("저장 중이던 묶음이 변경됐습니다. 매입 이력에서 확인해 주세요.");
            if (!confirmed && !inFlight && (!multiple || pending?.digest !== digest || batch.status === "restored")) {
              forgetDateRequest(companyId); setSaveReview(false);
              const note = !multiple && batch.status === "completed" ? await resolveUploadedRecoveryRows(checkId) : "";
              setMessage(`이전 요청의 원본 거래 ${batch.rowCount}행은 이미 ${batch.status === "completed" ? "저장 완료" : "복구 완료"}됐습니다. 이력 전용 ${batch.historyOnlyProductCount}품목은 현재가를 유지했습니다. 이번 추가 쓰기는 실행하지 않았습니다. 목록과 이력을 먼저 확인해 주세요.${note}`);
              if (!multiple && pending?.digest === digest) {
                setImportedLines(deferredLines); setUnmatched(deferredUnmatched); setCandidates({}); setSelected([]); setDatePartial("");
                if (deferredLines.length) setTab("신규");
              }
              await load(); return;
            }
            result = { ...batch, batchId: batch.id };
          }
        }
        // 12/31: 다른 입력으로 보내다 만 요청이 서버에 없으면(낡은 기록) 버리고 새 요청으로 보낸다. 같은 입력의 재시도는 같은 번호를 그대로 쓴다.
        let staleId = false;
        if (!result && !confirmed && !inFlight && pending && checkId === pending.id && pending.digest !== digest) {
          const again = await fetch(`/api/price-sheets/costs/date-batches?${new URLSearchParams({ companyId, batchId: pending.id })}`, { cache: "no-store" }).then(r => r.ok ? r.json() : null).catch(() => null);
          if (again && again.batch === null) { forgetDateRequest(companyId); pending = null; staleId = true; }
        }
        const id: string = (!staleId && checkId) || crypto.randomUUID();
        if (!result) {
          if (pending && multiple && (pending.digest !== digest || pending.id !== id)) throw new Error("앞선 요청과 묶음이 다릅니다. 처음 선택한 파일과 가격 설정을 확인해 주세요.");
          const body = JSON.stringify({ ...payload, batchId: id });
          if (new Blob([body]).size > MAX_PURCHASE_DATE_BODY_BYTES) throw new Error("저장 요청이 400만 바이트를 초과합니다.");
          try {
            plan.begin(id);
            rememberDateRequest(companyId, { digest, id });
          }
          catch { throw new Error("브라우저 임시 저장을 사용할 수 없어 중복 방지 요청을 보관하지 못했습니다. 저장 설정을 확인한 뒤 다시 시도해 주세요."); }
          const response = await fetch("/api/price-sheets/costs/date-batches", { method: "POST", headers: { "Content-Type": "application/json" }, body });
          result = await response.json();
          if (!response.ok) throw new Error(result.message || "날짜별 저장에 실패했습니다.");
        }
        const replayedRecovery = recoverySave && result.replayedRequestBatchId === id && typeof result.batchId === "string";
        if (result.status !== "completed" || (result.batchId !== id && !replayedRecovery) || result.rowCount !== chunk.length || !Number.isSafeInteger(result.historyOnlyProductCount) || result.historyOnlyProductCount < 0 || result.historyOnlyProductCount > productIds.size || !(result.recalcRunId === null || typeof result.recalcRunId === "string")) throw new Error("저장 완료 상태를 확인하지 못했습니다. 같은 요청으로 다시 시도해 주세요.");
        if (!confirmed) {
          const recoveryIds = chunk.flatMap(row => row.recoveryId ? [row.recoveryId] : []);
          if (recoveryIds.length) recoveryNote = await resolveUploadedRecoveryRows(result.batchId, recoveryIds).catch(() => " 미저장 행 해결 상태는 이력에서 확인해 주세요.");
          plan.confirm(result.batchId);
          if (pending?.id === id || !pending) {
            forgetDateRequest(companyId);
            pending = null;
          }
        }
        if (documentsEnabled) {
          const dates = chunk.map(row => row.priceDate).sort();
          outcomes.push({ from: dates[0], to: dates[dates.length - 1], summary: result.purchaseDocuments });
          setDocumentResults([...outcomes]);
        }
        lastBatch = { id: result.batchId, status: "completed", recalcRunId: result.recalcRunId, rowCount: result.rowCount, historyOnlyProductCount: result.historyOnlyProductCount, sourceFileName: header.fileName, receiptDate };
        recalculated ||= !!result.recalcRunId;
        currentCount += productIds.size - result.historyOnlyProductCount;
        historyOnlyCount += result.historyOnlyProductCount;
      }
      if (!lastBatch) throw new Error("저장할 거래가 없습니다.");
      retryIndex = 0;
      const linkNote = await saveSourceLinks(mappedLines).catch(() => " 매입처 연결 상태는 목록에서 확인해 주세요.");
      setDateBatch(lastBatch);
      plan.finish();
      setUploadedRecoveryIds([]);
      setImportedLines(deferredLines); setUnmatched(deferredUnmatched); setCandidates({}); setSelected([]); setPriceJumpHeldRows([]); setDatePartial(""); setSaveReview(false); setHistoryKey(value => value + 1);
      setSaveResult({ currentCount, historyOnlyCount });
      setV2Result(pendingResult.current);
      setTab(deferredLines.length ? "신규" : "매입 이력");
      setMessage(`${deferredLines.length ? `정상 ${rows.length}행을 저장했습니다. 오류 ${deferredLines.length}행은 기록·가격에 반영하지 않고 이 화면에 보존했습니다. 상품을 연결하거나 입력을 고친 뒤 남은 행만 저장해 주세요. 같은 파일 전체 재업로드는 하지 마세요. ` : ""}${returnRows.length ? `반품 ${returnRows.length}행은 수량·금액을 포함한 이력으로 보존하고 현재 매입가에 반영하지 않았습니다. ` : ""}원본 거래 ${rows.length}행 저장과 판매가 재계산을 ${multiple ? `${batches.length}묶음으로 완료했습니다. 묶음별 저장: ${batches.map(chunk => chunk.length + "행").join(" + ")}. 되돌리기는 묶음별로 한 번씩 가능합니다. 품목 수는 묶음별 합산입니다.` : "한 요청으로 완료했습니다."}${recalculated ? " 판매가 변경 완료." : " 판매가 추가 변경 없음."}${relinkHolds.length ? ` 기존 상품에 연결된 원본 ${relinkHolds.join(", ")}행은 가격 차이를 확인해야 해 이력만 저장하고 현재 매입가는 바꾸지 않았습니다.` : ""}${heldCount ? ` 가격 변경 보류 ${heldCount}그룹은 현재 매입가를 바꾸지 않았으며 신규 상품이면 미가격 0원으로 남습니다.` : ""}${undatedTargets.length && !historyOnly ? ` 기준일 없는 상품 ${undatedTargets.length}품목은 이번 적용일의 현재 매입가로 자동 교체했습니다.` : ""}${rows.every(row => !!row.recoveryId) ? " 같은 날짜의 기존 매입 이력은 유지했습니다." : " 같은 날짜에 예전에 올린 매입 기록은 이 파일 내용으로 바뀌었습니다."} 실제 현재 매입가는 날짜 보호·보류 조건에 따라 유지될 수 있으니 목록과 이력에서 확인해 주세요.${conflictHoldCount ? ` 현재 매입가 후보가 겹친 ${conflictHoldCount}품목은 이력만 저장하고 현재 매입가는 바꾸지 않았습니다.` : ""}${recoveryNote}${linkNote}${!historyOnly && safeRows.notes.length ? " 이력만 저장: " + safeRows.notes.join(" · ") : ""}${dayHoldNote}`);
      await load().catch(() => setError("저장은 완료됐지만 목록을 불러오지 못했습니다. 목록을 새로고침해 주세요."));
    } catch (cause) {
      const unresolvedRows = mappedLines.filter(line => !line.productId).map(line => line.rowNumber);
      setRetryBatch(retryIndex);
      setError(`${retryIndex ? `${retryIndex}번째 묶음부터 다시 저장 · 앞선 ${retryIndex - 1}묶음은 다시 보내지 않습니다. ` : ""}${cause instanceof Error ? cause.message : "저장하지 못했습니다."}${unresolvedRows.length ? ` 연결 미완료 원본 행: ${unresolvedRows.join(", ")}. 이 표시는 상품 연결 상태이며 매입 이력 저장 완료를 뜻하지 않습니다. 상품 등록은 별도 단계입니다.` : ""} 입력과 원본 파일은 유지했습니다. ${retryIndex ? "같은 파일과 설정으로 다시 저장해 주세요." : "수정한 뒤 같은 요청으로 다시 시도해 주세요."}`);
    }
    finally { setBusy(false); setBatchProgress(""); }
  }

  async function save() {
    if (unitRelinkBlockedRows.length) { setError(`단위 변경으로 상품 연결을 다시 확인해야 하는 원본 행이 있습니다: ${unitRelinkBlockedRows.join(", ")}행. 단위 열을 채운 원본 파일을 다시 올려 열 확인하고 상품 연결을 눌러 주세요.`); return; }
    if (!catalogReady) { setError("상품 목록을 정상적으로 불러온 뒤 적용 날짜와 가격을 다시 확인해 주세요."); return; }
    if (!usesDateBatch && (invalidSelectedPrices.length || zeroSelectedRows.length)) { setError(`0원 확인: 현재 매입가로 선택된 0원·음수 후보 ${Math.max(invalidSelectedPrices.length, zeroSelectedRows.length)}건을 수정하거나 가격 반영을 보류해 주세요.`); return; }
    if (purchaseDateEnabled && !importedLines.length) { setError("날짜별 저장 사용 중에는 직접 원가 수정을 저장할 수 없습니다. 적용일과 단가가 있는 파일을 올려 날짜별 저장으로 진행해 주세요."); return; }
    if (importedLines.some(line => !line.purchaseDate || !/^\d{4}-\d{2}-\d{2}$/.test(line.purchaseDate))) { setError("저장할 원본 거래의 적용일을 확인해 주세요."); return; }
    const changes = selected.filter((id) => candidates[id] && unique.some((item) => item.id === id) && candidates[id].cost !== unique.find((item) => item.id === id)?.cost &&
      !historicalPrice(id)).map((id) => {
      const product = unique.find((item) => item.id === id)!;
      return { productId: id, supplierProductId: candidates[id].supplierProductId, expectedCost: product.cost, cost: candidates[id].cost, fileName: candidates[id].source, ...(requiresDateContract && candidates[id].purchaseDate ? { priceDate: candidates[id].purchaseDate } : {}) };
    });
    // 11/4: 바뀐 매입가가 없어도 새 상품 등록·매입 기록 보관은 진행합니다(예전에는 버튼이 반응하지 않았음).
    if (!changes.length && !unmatched.length && !importedLines.length) { setMessage("저장할 변경이 없습니다."); return; }
    const activeUnmatched = unmatched.filter((row) => !deferredReturnRows.includes(Number(row.rowId)));
    if (activeUnmatched.some((row) => !row.notDuplicate && findDuplicateSuspects(row, unique, 1).length)) { setError(`중복 의심 새 상품 ${activeUnmatched.filter((row) => !row.notDuplicate && findDuplicateSuspects(row, unique, 1).length).length}개는 줄마다 '이 상품으로 연결' 또는 '새 상품 맞음'을 골라야 저장할 수 있습니다.`); openFilter("suspect", activeUnmatched); return; }
    if (activeUnmatched.some((row) => !row.taxType)) { setError("새 상품의 과세 구분을 골라 주세요."); openFilter("unit", activeUnmatched); return; }
    if (usesDateBatch) { await saveDateBatch(); return; }
    if (batchEnabled && changes.length > 100) { setError(`가격 변경 ${changes.length}건은 한 번에 저장할 수 없습니다. 최대 100건씩 선택해 주세요. 새 상품·원본 이력도 아직 저장하지 않았습니다.`); return; }
    if (unmatched.some((row) => missingFields(row).length || !Number.isFinite(row.cost) || row.cost < 0)) { setError("새 상품의 품목·단위·단가·과세 구분을 채워 주세요."); openFilter("unit", unmatched); return; }
    if (dateSaveBlocked) { setError("구매일 기준 저장은 아직 준비 중입니다. 날짜 보호와 원본 이력 저장을 지원하는 저장 경로가 준비된 뒤 다시 시도해 주세요."); return; }
    setSaveReview(false);
    setBusy(true); setError(""); setMessage(""); setCategoryReviewLink(false);
    const notes: string[] = [];
    const newRows = unmatched;
    try {
      if (unmatched.length) {
        setMessage(`저장 중… 새 상품 ${unmatched.length}개 상품관리 등록`);
        const created = await createNewProducts(unmatched);
        notes.push(`새 상품 ${created.createdCount}개 상품관리에 등록${created.categorySuggestedCount ? ` · 분류 추천 ${created.categorySuggestedCount}개는 상품관리 미분류에서 확인 후 저장` : ""}`);
        if (created.categorySuggestedCount) setCategoryReviewLink(true);
        setUnmatched([]);
      }
      if (changes.length && !batchEnabled) {
        const response = await fetch("/api/price-sheets/costs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ companyId, changes }) });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || "매입가를 저장하지 못했습니다.");
        notes.push(`매입가 ${changes.length}건 저장`);
        setUndo({ changes: changes.map((change) => ({ productId: change.productId, supplierProductId: change.supplierProductId, expectedCost: change.cost, cost: change.expectedCost })) });
      }
      setMessage("저장 중… 상품 정보·원문 연결·매입 기록 정리");
      const fresh = await load({ documents: false });
      // 새로 등록한 상품까지 다시 맞춰 매입 기록에 상품을 연결합니다.
      const relinked = importedLines.map((line) => line.productId ? line : { ...line, productId: (matchByAlias(aliasKey(line.rawName, line.spec, line.unit), "", fresh) || matchCostImportRow({ code: line.code, cost: line.cost, name: line.name, spec: line.spec, supplier: "", unit: line.unit }, fresh))?.id });
      // 원문 연결(중복 의심 → 기존 상품) 저장 + '상품 정보도 변경'을 고른 것 반영
      const links = Object.values(candidates).map((candidate) => candidate.link).filter((link): link is LinkInput => Boolean(link));
      const edits: Array<Record<string, string>> = [];
      for (const [productId, candidate] of Object.entries(candidates)) if (candidate.updateFields) edits.push({ id: productId, ...candidate.updateFields });
      for (const row of newRows) {
        const product = matchByAlias(aliasKey(row.rawName || row.name, row.rawName ? row.fileSpec : row.spec, row.rawName ? row.fileUnit : row.unit), "", fresh) || matchCostImportRow({ ...row, supplier: "" }, fresh);
        if (product) edits.push({ id: product.id, name: row.name, spec: row.spec, unit: row.unit, ...(row.taxType ? { taxType: row.taxType } : {}) });
      }
      // 원문 연결과 상품 정보 반영을 동시에(저장 속도)
      const [linkResult, editResult] = await Promise.all([
        links.length ? fetch("/api/price-sheets/links", { body: JSON.stringify({ companyId, fileName, links }), headers: { "Content-Type": "application/json" }, method: "POST" }).then(async (response) => ({ ok: response.ok, linked: ((await response.json().catch(() => null)) as { linked?: number } | null)?.linked ?? 0 })).catch(() => ({ ok: false, linked: 0 })) : Promise.resolve(null),
        edits.length ? fetch("/api/price-sheets/products", { body: JSON.stringify({ companyId, items: edits }), headers: { "Content-Type": "application/json" }, method: "PATCH" }).then((response) => response.ok).catch(() => false) : Promise.resolve(null)
      ]);
      const warnings: string[] = [];
      if (linkResult) linkResult.ok ? notes.push(`원문 연결 ${linkResult.linked}개`) : warnings.push("원문 연결 실패: 엑셀을 다시 올려 연결을 확인해 주세요");
      if (editResult === false) warnings.push("상품 정보 수정 실패: 상품관리에서 품목명·규격·단위를 확인해 주세요");
      const receipt = await saveReceipts(relinked);
      if (!receipt.ok) warnings.push(`${receipt.note}. 매입 기록은 다시 저장할 수 있습니다`);
      if (changes.length && batchEnabled) {
        const batchChanges = changes.map((change) => ({
          ...change,
          ...(change.supplierProductId ? { expectedSupplierCost: products.find((product) => product.id === change.productId && product.supplierProductId === change.supplierProductId)?.supplierRawCost ?? null } : {})
        }));
        const key = JSON.stringify(batchChanges);
        const batchId = batchRequest.current?.key === key ? batchRequest.current.id : crypto.randomUUID();
        batchRequest.current = { key, id: batchId };
        const response = await fetch("/api/price-sheets/costs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "save-batch", companyId, batchId, changes: batchChanges }) });
        const result = await response.json();
        if (!response.ok) throw new Error(`매입가·판매가 일괄 저장 실패: ${result.message || "다시 확인해 주세요"}`);
        if (!['applied', 'already_applied'].includes(result.status)) throw new Error("이미 복구된 저장 요청입니다. 목록을 새로고침해 현재 가격을 확인해 주세요.");
        batchRequest.current = null;
        setLatestBatch({ id: batchId, restoredAt: null });
        setUndo(null);
        notes.push(`매입가 ${changes.length}건·판매가 함께 저장`);
      }
      setCandidates({}); setSelected([]); setHistoryKey((value) => value + 1);
      if ((changes.length || notes.length) && (!batchEnabled || !changes.length)) {
        const previousBatch = pricing?.lastBatch;
        try {
          const updated = await command("recalculate");
          const newBatchId = updated.lastBatch;
          if (newBatchId && newBatchId !== previousBatch) setUndo((current) => current ? { ...current, batchId: newBatchId } : current);
          setRecalcPending(false);
          notes.push("판매가 재계산 완료");
        } catch (cause) {
          setRecalcPending(true);
          throw new Error(`판매가 재계산은 실패했습니다. 매입가를 다시 저장하지 말고 아래 '판매가 다시 계산'을 눌러 마무리해 주세요. ${cause instanceof Error ? cause.message : ""}`);
        }
      }
      void load().catch(() => setError("저장은 완료됐지만 목록을 불러오지 못했습니다. 목록 새로고침을 눌러 확인해 주세요."));
      if (warnings.length) {
        setError(`일부만 저장됐습니다: ${notes.join(" · ") || "매입가 변경 없음"}. ${warnings.join(" · ")}. 저장된 매입가는 다시 올리지 말고 실패 항목만 확인해 주세요.`);
      } else {
        setMessage(`${notes.join(" · ")}${receipt.note}. 표에서 품목·규격·단위·과세를 바로 고칠 수 있습니다.`);
        // 직접 수정 저장(올린 줄 없음)에는 지난 업로드의 결과를 다시 띄우지 않습니다.
        setV2Result(importedLines.length ? pendingResult.current : null);
        setTab("매입 이력");
      }
    } catch (cause) { setMessage(""); setError(`${notes.length ? `${notes.join(" · ")} 후 멈췄습니다. ` : ""}${cause instanceof Error ? cause.message : "저장하지 못했습니다."}`); await load().catch(() => undefined); }
    finally { setBusy(false); }
  }

  async function restore() {
    const atomicBatchId = batchEnabled && latestBatch && !latestBatch.restoredAt ? latestBatch.id : null;
    const dateBatchId = purchaseDateEnabled && dateBatch?.status === "completed" ? dateBatch.id : null;
    if (purchaseDateEnabled && !dateBatchId) { setError("날짜별 저장 사용 중에는 이전 방식의 원가 복구를 실행할 수 없습니다. 매입 이력과 현재 적용일을 확인해 주세요."); return; }
    if ((!undo && !atomicBatchId && !dateBatchId) || !(await confirm({
      title: "직전 변경 되돌리기",
      body: "직전 매입가 변경과 판매가 계산을 되돌릴까요?",
      confirmLabel: "되돌리기",
      tone: "default",
    }))) return;
    setBusy(true); setError("");
    try {
      if (dateBatchId) {
        const response = await fetch("/api/price-sheets/costs/date-batches", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "restore", companyId, batchId: dateBatchId }) });
        const result = await response.json();
        if (!response.ok || result.status !== "restored" || result.batchId !== dateBatchId) throw new Error(result.message || "날짜별 복구에 실패했습니다.");
        if (documentsEnabled) setDocumentResults(result.purchaseDocuments ? [{ summary: result.purchaseDocuments }] : []);
        setDateBatch(current => current ? { ...current, status: "restored" } : current); setHistoryKey(value => value + 1); setUndo(null); await load();
        setMessage("직전 날짜별 매입가·판매가와 원본 거래를 함께 복구했습니다. 별도 등록된 상품은 상품관리에서 확인해 주세요."); return;
      }
      if (atomicBatchId) {
        const response = await fetch("/api/price-sheets/costs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "restore-batch", companyId, batchId: atomicBatchId }) });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || "원자적 복구에 실패했습니다.");
        setLatestBatch({ id: atomicBatchId, restoredAt: new Date().toISOString() });
        setUndo(null);
        await load();
        setMessage("직전 매입가·판매가를 함께 복구했습니다.");
        return;
      }
      if (!undo) return;
      if (undo.batchId) await command("restore", undo.batchId);
      const response = await fetch("/api/price-sheets/costs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ companyId, changes: undo.changes.map((change) => ({ ...change, fileName: "직전 저장 복구" })) }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "매입가 복구에 실패했습니다.");
      setUndo(null); await load(); setMessage("직전 매입가 변경을 복구했습니다.");
    } catch (cause) { setError(`복구가 끝나지 않았습니다. 가격을 확인해 주세요. ${cause instanceof Error ? cause.message : ""}`); }
    finally { setBusy(false); }
  }

  function exportTemplate() {
    const csv = buildPurchaseTemplateCsv();
    const url = URL.createObjectURL(new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = "매입가_엑셀_양식.csv"; link.click(); URL.revokeObjectURL(url);
  }

  function downloadDeferredRows(rows: typeof blockingImportRows) {
    const headers = ["원본 파일", "원본 시트", "원본 행", "오류 열", "사유", "저장 상태", ...sourceHeaders];
    const csvCell = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
    const lines = rows.map(({ row, fields, reasons }) => {
      const original = importedLines.find(line => line.rowNumber === Number(row.rowId));
      return [fileName, sourceSheetName, row.rowId, fields.join(" · "), reasons.join(" · "), "미저장 · 보류", ...(original?.raw || [])];
    });
    const csv = [headers, ...lines].map(line => line.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `매입가_미저장행_${fileName.replace(/\.[^.]+$/, "") || "복구"}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function downloadPendingRows(rows: PurchaseImportRecoveryRow[]) {
    const url = URL.createObjectURL(new Blob([`\ufeff${recoveryCsv(rows)}`], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "매입가_미저장행_복구.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  async function deferBlockingImportRows() {
    if (!blockingImportRows.length) return;
    setBusy(true); setError("");
    try {
      if (recoveryEnabled) {
        const recoveryRows = blockingImportRows.map(({ row, fields, reasons }) => {
          const original = importedLines.find(line => line.rowNumber === Number(row.rowId));
          return { sourceFileName: fileName, sourceSheetName, sourceHeaders, sourceRowNumber: Number(row.rowId),
            rawValues: original?.raw || [], errorColumns: fields, reasons };
        });
        const response = await fetch("/api/price-sheets/costs/date-batches", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "save-recovery", companyId, sourceDigest, recoveryRows }) });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.message || "미저장 행 이력을 보관하지 못했습니다.");
        setPendingRecoveryRows(current => [...(payload.rows || []), ...current.filter(item => !(payload.rows || []).some((saved: PurchaseImportRecoveryRow) => saved.id === item.id))]);
      }
      setDeferredReturnRows(current => Array.from(new Set([...current, ...blockingRowNumbers])));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "미저장 행 이력을 보관하지 못했습니다."); }
    finally { setBusy(false); }
  }

  async function resolveUploadedRecoveryRows(batchId: string, ids = uploadedRecoveryIds) {
    if (!recoveryEnabled || !ids.length) return "";
    const response = await fetch("/api/price-sheets/costs/date-batches", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "resolve-recovery", companyId, batchId, recoveryIds: ids }) });
    if (!response.ok) return " 미저장 행 해결 표시는 완료하지 못했습니다. 저장된 거래를 다시 올리지 말고 이력에서 확인해 주세요.";
    setUploadedRecoveryIds(current => current.filter(id => !ids.includes(id)));
    await loadRecoveryRows();
    return " 미저장 행 해결 표시도 완료했습니다.";
  }

  const columns = useMemo<CommonTableColumn<CostProduct>[]>(() => [
    { key: "select", label: "선택", defaultHidden: true, value: (row) => selectedIds.has(row.id) ? "선택" : "", render: (row) => <input aria-label={`${row.name} 선택`} checked={selectedIds.has(row.id)} disabled={!candidates[row.id] || candidates[row.id].reviewOnly || busy} onChange={() => setSelected((current) => current.includes(row.id) ? current.filter((id) => id !== row.id) : [...current, row.id])} type="checkbox" /> },
    { key: "name", label: "품목", value: (row) => row.name, render: (row) => <><input aria-label={`${row.name} 품목명`} className="h-8 w-full min-w-[160px] rounded-md border border-transparent bg-transparent px-1.5 text-sm font-semibold hover:border-slate-200 focus:border-teal-400 focus:bg-white" defaultValue={row.name} disabled={busy} key={`${row.id}-${row.name}`} onBlur={(event) => void saveProductField(row, "name", event.target.value.trim())} />{customerErpCode(row.code) ? <small className="block px-1.5 text-slate-500">{customerErpCode(row.code)}</small> : null}{candidates[row.id]?.fileNote ? <small className="block px-1.5 font-semibold text-amber-700">⚠ {candidates[row.id].fileNote}</small> : null}</> },
    { key: "spec", label: "규격", value: (row) => row.spec, render: (row) => <input aria-label={`${row.name} 규격`} className="h-8 w-24 rounded-md border border-transparent bg-transparent px-1.5 text-sm hover:border-slate-200 focus:border-teal-400 focus:bg-white" defaultValue={row.spec} disabled={busy} key={`${row.id}-${row.spec}`} onBlur={(event) => void saveProductField(row, "spec", event.target.value.trim())} placeholder="-" /> },
    // shared-ui-exception: 검색창이 아니라 datalist를 쓰는 단위 편집 칸
    { key: "unit", label: "단위", value: (row) => row.unit, render: (row) => <input aria-label={`${row.name} 단위 검색·선택`} className="maju-input w-24" defaultValue={row.unit} disabled={busy} key={`${row.id}-${row.unit}`} list="purchase-unit-options" onBlur={(event) => { const value = event.target.value.trim(); if (value) void saveProductField(row, "unit", value); else event.target.value = row.unit; }} placeholder="단위 검색" /> },
    { key: "supplier", label: "매입처", defaultHidden: true, value: (row) => row.supplierName || "-" },
    { key: "current", label: "현재 매입가", align: "right", total: true, value: (row) => row.cost, render: (row) => money(row.cost) },
    { key: "priceDate", label: "적용일", defaultHidden: true, value: row => candidates[row.id]?.purchaseDate || (row as DatedProduct).priceDate || "-" },
    { key: "previous", label: "직전 매입가", defaultHidden: true, align: "right", value: (row) => latestHistory.get(row.id)?.previousCost ?? "-", render: (row) => latestHistory.get(row.id)?.previousCost != null ? money(latestHistory.get(row.id)!.previousCost!) : "-" },
    { key: "next", label: "이번 매입가", align: "right", total: true, value: (row) => candidates[row.id]?.cost ?? row.cost, render: (row) => purchaseDateEnabled ? <span className="whitespace-nowrap">{money(candidates[row.id]?.cost ?? row.cost)}{candidates[row.id]?.cost !== undefined && candidates[row.id].cost <= 0 ? <small className="block text-rose-700">0원 확인 · 현재가 저장 불가</small> : null}</span> : candidates[row.id] ? <><input aria-label={`${row.name} 변경 후 매입가 수정`} className="maju-input w-28" disabled={busy} min="0" max="1000000000" step="0.01" type="number" value={candidates[row.id].cost} onChange={(event) => edit(row, event.target.value)} />{candidates[row.id].cost <= 0 ? <small className="block text-rose-700">0원 확인 · 현재가 저장 불가</small> : null}</> : <span className="whitespace-nowrap text-slate-500">{money(row.cost)} <Button className="text-xs" size="inline" variant="link" disabled={busy} onClick={() => edit(row, String(row.cost))} type="button">수정</Button></span> },
    { key: "delta", label: "현재 대비", align: "right", value: (row) => currentPurchaseDelta(row.cost, candidates[row.id])?.amount ?? 0, render: (row) => {
      const candidate = candidates[row.id];
      if (candidate?.reviewOnly) return "확인 필요";
      if (candidate && candidate.cost <= 0) return "0원 확인";
      const delta = currentPurchaseDelta(row.cost, candidate);
      if (!delta?.amount) return "-";
      return <span className={delta.amount > 0 ? "text-rose-600" : "text-teal-600"}>{delta.amount > 0 ? "▲" : "▼"} {money(Math.abs(delta.amount))}{delta.rate != null ? ` (${Math.abs(delta.rate)}%)` : ""}</span>;
    } },
    { key: "quantity", label: "업로드 수량", defaultHidden: true, align: "right", value: (row) => uploadedQuantities.get(row.id) ?? candidates[row.id]?.quantity ?? "", render: (row) => { const quantity = uploadedQuantities.get(row.id) ?? candidates[row.id]?.quantity; return quantity != null ? quantity.toLocaleString("ko-KR") : "-"; } },
    { key: "date", label: "매입일", value: (row) => candidates[row.id]?.purchaseDate || latestHistory.get(row.id)?.latestDate || "-" },
    { key: "status", label: "상태", value: (row) => candidates[row.id]?.reviewOnly ? "확인 필요" : candidates[row.id]?.cost !== undefined && candidates[row.id].cost <= 0 ? "0원 확인" : candidates[row.id] ? selectedIds.has(row.id) ? "현재가 변경" : "이력만" : "현재가 유지" },
    { key: "method", label: "바꾼 방법·근거", defaultHidden: true, value: (row) => candidates[row.id] ? `${candidates[row.id].method} · ${candidates[row.id].source}` : latestHistory.has(row.id) ? "매입 이력" : "-" },
    { key: "vat", label: "단가 기준", defaultHidden: true, value: (row) => candidates[row.id]?.vatIncluded ? "부가세 포함" : candidates[row.id] ? "부가세 별도" : "-", render: (row) => candidates[row.id] ? <><Chip aria-label={`${row.name} 부가세 기준 바꾸기`} selected={Boolean(candidates[row.id].vatIncluded)} disabled={busy} onClick={() => setVatIncluded([row.id], !candidates[row.id].vatIncluded)} title={candidates[row.id].vatIncluded ? `원래 단가 ${money(candidates[row.id].rawCost ?? 0)} → 별도 ${money(candidates[row.id].cost)}` : "누르면 부가세 포함으로 바꿉니다"} type="button">{candidates[row.id].vatIncluded ? "포함" : "별도"}</Chip>{candidates[row.id].taxType ? <span className={`ml-1 rounded-full px-1.5 py-0.5 text-xs font-bold ${candidates[row.id].taxType === "exempt" ? "bg-emerald-50 text-emerald-700" : "bg-teal-50 text-teal-700"}`}>{candidates[row.id].taxType === "exempt" ? "면세" : "과세"}</span> : null}</> : "-" },
    { key: "tax", label: "과세", defaultHidden: true, value: (row) => row.taxType === "taxable" ? "과세" : row.taxType === "exempt" ? "면세" : "미정" },
    { key: "used", label: "쓰는 곳", defaultHidden: true, value: (row) => (usedBy.get(row.id) || []).map((doc) => doc.content.title).join(", ") || "-", render: (row) => (usedBy.get(row.id) || []).length ? <Link className="text-teal-700 underline" href="/revenue/pricing/documents">{(usedBy.get(row.id) || []).length}개 문서</Link> : "-" },
  ], [busy, candidates, edit, latestHistory, purchaseDateEnabled, selected, selectedIds, uploadedQuantities, usedBy]); // eslint-disable-line react-hooks/exhaustive-deps

  const missingTotal = unmatched.filter((row) => missingFields(row).length).length;
  const quickUnits = ["EA", "KG", "BOX", "PACK"];
  const suspectCount = unmatched.filter((row) => !row.notDuplicate && findDuplicateSuspects(row, unique, 1).length).length;
  const blockingImportRows = unmatched.flatMap(row => {
    const fields = missingFields(row);
    const reasons = [
      ...(typeof row.quantity === "number" && row.quantity < 0 ? ["미연결 반품 · 기존 상품 연결 필요"] : []),
      ...fields.map(field => `${field} 입력 필요`)
    ];
    return reasons.length ? [{ row, fields, reasons }] : [];
  });
  const blockingRowNumbers = blockingImportRows.map(({ row }) => Number(row.rowId));
  const blockingUndeferredRows = blockingRowNumbers.filter(rowNumber => !deferredReturnRows.includes(rowNumber));
  const saveableImportCount = importedLines.filter(line => !blockingRowNumbers.includes(line.rowNumber)).length;
  const unitOptions = Array.from(new Set([...COMMON_UNITS, ...products.map((product) => product.unit).filter(Boolean)]));
  const saveCount = historyOnlyDefaultEnabled && importedLines.length ? importedLines.length : selected.length + unmatched.length;
  const cleanupNeeded = !purchaseDateEnabled && !checklistV2 && sheet && (!historyOnlyDefaultEnabled || updateCurrentPrices) ? unresolvedConflicts : 0;
  const conflictsBlockAlign = cleanupNeeded > 0;
  const alignReasons = sheet ? alignBlockers({
    missingColumns: [...(mapping.name === undefined ? ["품목"] : []), ...(mapping.cost === undefined ? ["단가"] : [])],
    previewError: importPreview?.error,
    unresolvedConflicts: cleanupNeeded
  }) : [];
  const saveReasons = !sheet && (importedLines.length || unmatched.length || selected.length)
    ? saveBlockers({ relinkRows: unitRelinkBlockedRows, missingUnits: usesDateBatch ? 0 : missingTotal, suspects: suspectCount }) : [];
  function goToBlocker(target: BlockerTarget) {
    if (target === "catalog") { void reloadCatalog(); return; }
    if (target === "units") openFilter("unit");
    if (target === "suspects") openFilter("suspect");
    const selector = { mapping: "#purchase-mapping select", conflicts: '[aria-label="상이 단가 선택"] button[aria-pressed]', relink: "#purchase-relink", units: "#purchase-view-tabs button", suspects: "#purchase-view-tabs button" }[target];
    // 탭을 바꾼 뒤 그려지도록 한 박자 늦춥니다. 단위 빈 칸은 openFilter가 첫 빈 칸에 다시 초점을 줍니다.
    window.setTimeout(() => {
      const element = document.querySelector<HTMLElement>(selector);
      element?.scrollIntoView({ block: "center" });
      element?.focus({ preventScroll: true });
    }, 0);
  }
  const priceJumpReviews = importedLines.filter(line => priceJumpHeldRows.includes(line.rowNumber)).flatMap(line => {
    const previous = unique.find(product => product.id === line.productId)?.cost;
    if (!previous) return [];
    const ratio = line.cost / previous;
    return [{ ...line, previous, ratio }];
  });

  const restoreDisabled = busy || (purchaseDateEnabled ? dateBatch?.status !== "completed" : !(batchEnabled && latestBatch && !latestBatch.restoredAt) && !undo);
  const restoreLabel = purchaseDateEnabled && dateBatch?.status === "completed" ? "직전 날짜별 매입가·판매가 함께 되돌리기" : batchEnabled && latestBatch && !latestBatch.restoredAt ? "직전 매입가·판매가 함께 되돌리기" : "직전 저장 되돌리기 (현재 화면)";
  const conflictTable = (conflicts: PurchasePriceConflict[], choose: (key: string, choice: string) => void) => <section aria-label="상이 단가 선택" className="min-w-0"><CommonDataTable<PurchasePriceConflict> phoneCards selectable={false} settingsKey="purchase-upload-conflicts" filename="매입가_충돌.csv" rowKey={group => group.key} rows={conflicts}
            columns={[{ key: "name", label: "품목", value: group => `${group.name} ${group.spec} ${group.unit}` }, { key: "date", label: "적용일", value: group => group.purchaseDate || receiptDate },
              { key: "choice", label: "후보 행", value: group => conflictChoices[group.key] || "선택 필요", render: group => <div className="grid min-w-[220px] gap-2 sm:grid-cols-2">{group.candidates.map(line => {
                const chosen = conflictChoices[group.key] === String(line.rowNumber);
                const automatic = purchaseDateEnabled && (!conflictChoices[group.key] || automaticChoices[group.key] === conflictChoices[group.key])
                  && linkedPriceChoice(group.candidates)?.rowNumber === line.rowNumber;
                return <Button aria-pressed={chosen} disabled={line.cost <= 0 || line.quantity === 0} variant={chosen ? "default" : "outline"} className="h-auto min-h-[44px] flex-col items-start whitespace-normal text-left text-xs" key={line.rowNumber} onClick={() => { setAutomaticChoices(current => ({ ...current, [group.key]: "" })); choose(group.key, String(line.rowNumber)); }} type="button">원본 {line.rowNumber}행 · {line.supplier || "매입처 미지정"}<br />수량 {line.quantity ?? "-"} · {money(line.cost)}{automatic && <span className="block font-semibold">최저가 자동 선택 · 확인 전</span>}{chosen && !automatic && <span className="block font-semibold">고객사가 직접 고름</span>}</Button>;
              })}</div> },
              { key: "hold", label: "이번 반영", exportable: false, value: group => conflictChoices[group.key] === "hold" ? "보류" : "", render: group => <button aria-pressed={conflictChoices[group.key] === "hold"} className={`${conflictChoices[group.key] === "hold" ? "maju-button-primary" : "maju-button-secondary"} min-h-[44px] whitespace-nowrap`} onClick={() => choose(group.key, "hold")} type="button">이번엔 보류</button> }]} /></section>;
  // 함수로 두어 보일 때만 그립니다(행마다 중복 의심을 계산해서 비쌉니다).
  const newProductEditor = () => <section className="maju-section-card min-w-0 space-y-3 p-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="font-semibold">새 상품 {unmatched.length}개{missingTotal ? <Chip className="ml-2" onClick={() => openFilter("unit")} type="button">필수 빈 칸 {missingTotal}개</Chip> : null}{suspectCount ? <StatusBadge className="ml-2" tone="danger">중복 의심 {suspectCount}개</StatusBadge> : null}</h2>
          <p className="text-sm text-slate-600">상품명 옆에 섞인 규격·단위를 나눠 두었습니다. 단위와 과세 구분은 꼭 고르고(규격은 비워도 됨), <b>중복 의심</b>은 기존 상품에 연결하거나 &lsquo;새 상품&rsquo;으로 확정하세요.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">

          <label className="text-xs font-bold text-slate-600">매입처 <input aria-label="새 상품 매입처명" className="maju-input ml-1 h-9 w-36" onChange={(event) => setNewSupplier(event.target.value)} placeholder="비우면 기본 매입처" value={newSupplier} /></label>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="새 상품 필터">
        {([
          ["all", "전체", unmatched.length, "neutral"],
          ["unit", "필수값 미입력", missingTotal, "warning"],
          ["suspect", "중복 의심", suspectCount, "danger"],
        ] as const).map(([kind, label, count, tone]) => (
          <Chip aria-label={`${label} ${count}`} key={kind} onClick={() => openFilter(kind)} selected={newFilter === kind}>
            {label} <StatusBadge tone={tone}>{count}</StatusBadge>
          </Chip>
        ))}
        {newFilter === "unit" && filterIds ? <span className="text-xs font-semibold text-slate-500">엔터를 누르면 다음 빈 칸으로 이동합니다 · {unmatched.filter((row) => filterIds.includes(row.rowId) && !missingFields(row).length).length}/{filterIds.length} 완료{missingTotal ? "" : " · 모두 채웠습니다. 위 ③ 저장을 누르세요"}</span> : null}
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700">
        <span>단위 일괄 입력</span>
        <input aria-label="일괄 입력할 단위" className="maju-input h-8 w-28" list="purchase-unit-options" onChange={(event) => setBulkUnit(event.target.value.toLocaleUpperCase("en-US"))} placeholder="EA·BOX·KG" value={bulkUnit} />
        <button className="maju-button-secondary h-8 px-2.5 text-xs" disabled={!rowPick.length} onClick={() => applyBulkUnit("picked")} type="button">선택 {rowPick.length}개에 넣기</button>
        <button className="maju-button-secondary h-8 px-2.5 text-xs" disabled={!missingTotal} onClick={() => applyBulkUnit("empty")} type="button">빈 단위 {missingTotal}개에 모두 넣기</button>
        <Button className="ml-auto" disabled={busy || !rowPick.length} onClick={() => void removeNewRows(rowPick)} size="sm" type="button" variant="danger">선택 {rowPick.length}개 삭제</Button>
      </div>
      {unmatched.length ? <div className="max-w-full overflow-x-auto rounded-lg border border-slate-200">
        {/* design-exception: document-table 원본 행별 품목명·단위·과세 입력 */}
        <table className="w-full min-w-[980px] text-xs"><thead className="bg-slate-50 text-left text-slate-500"><tr>
        <th className="w-8 px-2 py-2"><input aria-label="새 상품 전체 선택" checked={rowPick.length > 0 && rowPick.length === unmatched.length} onChange={(event) => setRowPick(event.target.checked ? unmatched.map((_, index) => index) : [])} type="checkbox" /></th>
        <th className="px-2 py-2">엑셀 원문</th><th className="px-2 py-2">품목</th><th className="px-2 py-2">규격</th><th className="px-2 py-2">단위 *</th><th className="px-2 py-2 text-right">수량</th><th className="px-2 py-2 text-right">매입가(별도)</th><th className="px-2 py-2">부가세</th><th className="px-2 py-2">과세</th><th className="px-2 py-2">중복 의심</th><th className="px-2 py-2" />
      </tr></thead><tbody>{unmatched.map((row, index) => {
        const suspects = row.notDuplicate ? [] : findDuplicateSuspects(row, row.code ? products : unique);
        const twins = unmatched.filter((other, otherIndex) => otherIndex !== index && other.name.replace(/\s+/g, "") === row.name.replace(/\s+/g, "")).length;
        if (newFilter !== "all" && filterIds && !filterIds.includes(row.rowId)) return null;
        return <tr className={`border-t border-slate-100 align-top ${missingFields(row).length ? "bg-amber-50/60" : suspects.length ? "bg-rose-50/40" : ""}`} data-unmatched-row-id={row.rowId} key={`${row.rawName}-${index}`}>
          <td className="px-2 py-1.5"><input aria-label={`${row.name} 선택`} checked={rowPick.includes(index)} onChange={() => setRowPick((current) => current.includes(index) ? current.filter((item) => item !== index) : [...current, index])} type="checkbox" /></td>
          <td className="max-w-[180px] truncate px-2 py-2 text-slate-400" title={row.rawName}>{row.rawName || "-"}</td>
          <td className="px-2 py-1.5"><input aria-label={`${index + 1}행 품목`} className="h-8 w-full rounded-md border bg-white px-2 text-xs font-semibold min-w-[170px] border-slate-200" data-unmatched-name onChange={(event) => updateNewRow(index, { name: event.target.value })} value={row.name} />{twins ? <p className="mt-0.5 text-xs font-bold text-rose-600">파일 안에 같은 이름 {twins}개 더 있음(규격·단위 다름)</p> : null}</td>
          <td className="px-2 py-1.5"><input aria-label={`${index + 1}행 규격`} className="h-8 w-full rounded-md border bg-white px-2 text-xs font-semibold min-w-[90px] border-slate-200" onChange={(event) => updateNewRow(index, { spec: event.target.value })} placeholder="없으면 비움" value={row.spec} /></td>
          <td className="px-2 py-1.5"><input aria-label={`${index + 1}행 단위`} className={`h-8 w-full rounded-md border bg-white px-2 text-xs font-semibold min-w-[70px] ${!row.unit.trim() ? "border-amber-400" : "border-slate-200"}`} data-unit-input list="purchase-unit-options" onChange={(event) => updateNewRow(index, { unit: event.target.value.toLocaleUpperCase("en-US") })} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); focusNextEmptyUnit(event.currentTarget); } }} placeholder="EA·BOX·KG" value={row.unit} />{newFilter === "unit" ? <div className="mt-1 flex flex-wrap gap-0.5">{quickUnits.map((unit) => <Chip className="px-2" selected={row.unit === unit} key={unit} onClick={(event) => { const cell = event.currentTarget.closest("td")?.querySelector<HTMLInputElement>("input[data-unit-input]"); updateNewRow(index, { unit }); window.setTimeout(() => focusNextEmptyUnit(cell), 30); }} type="button">{unit}</Chip>)}</div> : null}</td>
          <td className="px-2 py-2 text-right">{row.quantity != null ? row.quantity.toLocaleString("ko-KR") : "-"}</td>
          <td className="px-2 py-1.5"><input aria-label={`${index + 1}행 매입가`} className="h-8 w-full rounded-md border bg-white px-2 text-xs font-semibold min-w-[90px] border-slate-200 text-right" min="0" onChange={(event) => updateNewRow(index, { cost: Number(event.target.value), rawCost: Number(event.target.value), vatIncluded: false })} type="number" value={row.cost} /></td>
          <td className="px-2 py-1.5"><Chip selected={Boolean(row.vatIncluded)} disabled={busy} onClick={() => { const raw = row.rawCost ?? row.cost; updateNewRow(index, { cost: costExcludingVat(raw, !row.vatIncluded), rawCost: raw, vatIncluded: !row.vatIncluded }); }} type="button">{row.vatIncluded ? "포함" : "별도"}</Chip></td>
          <td className="px-2 py-1.5"><select aria-label={`${index + 1}행 과세`} className="h-8 w-full rounded-md border bg-white px-2 text-xs font-semibold border-slate-200" onChange={(event) => updateNewRow(index, { taxType: (event.target.value || undefined) as NewRow["taxType"] })} value={row.taxType || ""}><option value="">미정</option><option value="taxable">과세</option><option value="exempt">면세</option></select></td>
          <td className="min-w-[240px] px-2 py-1.5">{suspects.length ? <div className="space-y-1">{suspects.map((suspect) => <div className="rounded-md border border-rose-200 bg-white px-2 py-1" key={suspect.productId}>
            <p className="font-bold text-slate-800">{suspect.name}<span className="ml-1 font-semibold text-slate-500">{[suspect.spec, suspect.unit].filter(Boolean).join(" · ")}</span></p>
            <p className="text-xs font-semibold text-rose-700">{suspect.reason}</p>
            <div className="mt-1 flex flex-wrap gap-1"><Button size="sm" className="sm:h-8 sm:px-2 text-xs" onClick={() => linkNewRow(index, suspect.productId, false)} type="button">이 상품으로 연결</Button><Button size="sm" variant="outline" className="sm:h-8 sm:px-2 text-xs" onClick={() => linkNewRow(index, suspect.productId, true)} title="기존 상품의 품목명·규격·단위를 이 줄 값으로 바꿉니다" type="button">연결 + 상품 정보 변경</Button></div>
          </div>)}<Button size="inline" variant="link" className="text-xs" onClick={() => updateNewRow(index, { notDuplicate: true })} type="button">새 상품 맞음</Button></div> : <span className="text-slate-300">-</span>}</td>
          <td className="px-2 py-1.5 text-right"><IconActionButton action="delete" disabled={busy} label={`${row.name} 이번 업로드에서 삭제`} onClick={() => void removeNewRows([index])} /></td>
        </tr>;
      })}</tbody></table></div> : <p className="text-sm text-slate-500">새 상품이 없습니다.</p>}
      <Link className="text-xs font-bold text-teal-700 underline" href="/revenue/products">상품관리에서 전체 상품 보기</Link>
    </section>;

  // ── R33 PU-7: 확인할 것 → 저장 전 요약 → 저장 결과 ──
  let v2View: React.ReactNode = null;
  if (checklistV2 && !sheet && (importedLines.length || v2Result)) {
    const saveNow = () => void save().catch((cause) => { setBusy(false); setError(`저장 중 화면 오류가 났습니다: ${cause instanceof Error ? cause.message : String(cause)}. 이 문구를 캡처해 담당자에게 보내 주세요. 아무것도 저장되지 않았습니다.`); });
    const historyOnly = historyOnlyDefaultEnabled && usesDateBatch && !updateCurrentPrices;
    const salesUnits = new Map(unique.map(product => [product.id, product.unit]));
    const unitBlank = importedLines.filter(line => !effectivePurchaseUnit(line.unit, line.spec) && !blankUnitIsEach(line.unit, salesUnits.get(line.productId || "") || ""));
    const unitMismatch = usesDateBatch ? unitConversionHolds.filter(row => row.purchaseUnit !== "미기재") : [];
    const unitHoldIds = new Set(usesDateBatch ? unitConversionHolds.map(row => row.productId) : []);
    const zeroRows = importedLines.filter(line => line.cost <= 0);
    const isSuspect = (row: NewRow) => !row.notDuplicate && findDuplicateSuspects(row, unique, 1).length > 0;
    const newToFix = unmatched.filter(row => !row.name.trim() || !row.taxType || (!usesDateBatch && (!row.unit.trim() || !Number.isFinite(row.cost) || row.cost < 0)) || isSuspect(row));
    const canKeepUndated = usesDateBatch && historyOnlyDefaultEnabled && undatedTargets.length > 0;
    const items = buildChecklist({
      skippedRows: v2Skipped.length, conflicts: v2Conflicts.length, unresolvedConflicts: v2Conflicts.filter(group => !conflictChoices[group.key]).length,
      newProducts: unmatched.length, newProductsToFix: newToFix.length, suspects: suspectCount,
      unitBlankRows: unitBlank.length, unitMismatchRows: unitMismatch.length, relinkRows: unitRelinkBlockedRows.length,
      zeroRows: zeroRows.length, priceJumpRows: priceJumpReviews.length, priceJumpConfirmed: v2Confirmed,
      futureHoldProducts: futurePriceHoldProducts.size, undatedReplaceProducts: canKeepUndated && replaceUndatedCurrent ? undatedTargets.length : 0
    });
    const changing = historyOnly ? [] : changingProductIds.filter(id => !unitHoldIds.has(id));
    const up = changing.filter(id => candidates[id].cost > (unique.find(product => product.id === id)?.cost || 0)).length;
    const affectedDocuments = documents.filter(document => document.content.lines.some(line => changing.includes(line.productId)));
    const sheetCount = affectedDocuments.filter(document => document.content.kind === "sheet").length;
    const saleCount = impactItems === "failed" || !pricing ? "저장 후 확인" : impactItems === null ? "확인 중…" : `${countSalePriceChanges(impactItems, pricing, new Map(changing.map(id => [id, candidates[id].cost])))}품목`;
    const holds = historyOnly ? [] : ([["급변", priceJumpReviews.length], ["단위", unitHoldIds.size], ["0원", zeroRows.length], ["미래", futurePriceHoldProducts.size], ["직접", heldCount]] as const).filter(([, count]) => count);
    const holdCount = holds.reduce((sum, [, count]) => sum + count, 0);
    const matchedCount = importedLines.filter(line => line.productId).length;
    const cards: SummaryCard[] = [
      { label: "매입 이력", value: `${historyOnly ? matchedCount : importedLines.length}행` },
      { label: "현재 매입가 바뀜", value: `${changing.length}품목`, note: `인상 ${up} · 인하 ${changing.length - up}`, strong: true },
      { label: "판매가 바뀜", value: saleCount, strong: true },
      { label: "영향 문서", value: documentError ? "저장 후 확인" : !documentsReady ? "확인 중…" : `${affectedDocuments.length}개`, note: documentError || !documentsReady ? undefined : `견적서 ${affectedDocuments.length - sheetCount} · 단가표 ${sheetCount}` },
      { label: "보류 (이력만)", value: `${holdCount}건`, note: holds.map(([name, count]) => `${name} ${count}`).join(" · ") || undefined }
    ];
    const dateRange = reviewDates.length ? reviewDates.length === 1 ? reviewDates[0][0] : `${reviewDates[0][0]} ~ ${reviewDates[reviewDates.length - 1][0]}` : receiptDate;
    const touch = (label: string, onClick: () => void) => <Button onClick={onClick} size="sm" type="button" variant="outline">{label}</Button>;
    const bodies = {
      summaryRows: <><CheckRows rows={v2Skipped.map(line => ({ key: line.rowNumber, text: `원본 ${line.rowNumber}행 · ${line.rawName} · ${money(line.cost)}` }))} /><p className="text-slate-600">다시 넣으려면 이번 업로드를 취소하고 파일을 다시 올려 ‘제외’를 풀어 주세요.</p></>,
      priceConflict: <>{v2Conflicts.some(group => !conflictChoices[group.key]) ? <>{touch("남은 것 모두 최저가로", () => { for (const group of v2Conflicts) if (!conflictChoices[group.key]) { const pick = linkedPriceChoice(group.candidates); chooseConflict(group, pick ? String(pick.rowNumber) : "hold"); } })}{touch("남은 것 모두 이번엔 보류", () => { for (const group of v2Conflicts) if (!conflictChoices[group.key]) chooseConflict(group, "hold"); })}</> : null}{conflictTable(v2Conflicts, (key, choice) => { const group = v2Conflicts.find(item => item.key === key); if (group) chooseConflict(group, choice); })}</>,
      newProduct: unmatched.length ? newProductEditor() : null,
      unit: <>
        {unitRelinkBlockedRows.length ? <CheckRows rows={unitRelinkBlockedRows.map(row => ({ key: row, text: `원본 ${row}행 · 단위를 바꿔 상품 연결이 달라졌어요`, action: touch("상품 다시 고르기", () => relinkRow(row)) }))} /> : null}
        {unitBlank.length ? <>
          <div className="flex flex-wrap items-center gap-2"><input aria-label="저장 전 일괄 입력할 단위" className="maju-input w-32" list="purchase-unit-options" onChange={event => setImportBulkUnit(event.target.value)} placeholder="EA·BOX·KG" value={importBulkUnit} />{touch("빈 단위 모두 넣기", () => updateImportedUnits(unitBlank.map(line => line.rowNumber), importBulkUnit))}</div>
          <CheckRows rows={unitBlank.map(line => ({ key: line.rowNumber, text: `원본 ${line.rowNumber}행 · ${line.rawName} · 확인 필요`, action: <input aria-label={`${line.rowNumber}행 단위`} className="maju-input w-32" defaultValue="" list="purchase-unit-options" onBlur={event => { if (event.target.value.trim()) updateImportedUnits([line.rowNumber], event.target.value); }} placeholder="EA·BOX·KG" /> }))} />
        </> : null}
        <PurchaseUnitChecks companyId={companyId} rows={unitMismatch} />
      </>,
      zero: <><CheckRows rows={zeroRows.map(line => ({ key: line.rowNumber, text: `원본 ${line.rowNumber}행 · ${line.rawName} · ${money(line.cost)}` }))} /><p className="text-slate-600">0원은 현재 매입가로 쓸 수 없어요. 바꾸려면 파일의 단가를 고쳐 다시 올려 주세요.</p></>,
      priceJump: <CheckRows rows={priceJumpReviews.map(line => ({ key: line.rowNumber, text: `원본 ${line.rowNumber}행 · ${line.rawName} · ${money(line.previous)} → ${money(line.cost)}`, action: touch("맞음 · 반영", () => { setPriceJumpHeldRows(current => current.filter(row => row !== line.rowNumber)); setV2Confirmed(count => count + 1); }) }))} />,
      autoInfo: <>
        {futurePriceHoldProducts.size ? <p>미래 적용일 {futurePriceHoldProducts.size}품목은 이력만 저장하고 현재 매입가는 그대로 둡니다.</p> : null}
        {canKeepUndated ? <><CommonDataTable selectable={false} rows={undatedTargets} columns={undatedColumns} rowKey={row => row.productId} settingsKey={`purchase-date-undated-confirm:${companyId}`} /><div className="flex flex-wrap gap-2"><Button aria-pressed={replaceUndatedCurrent} onClick={() => setReplaceUndatedCurrent(true)} size="sm" type="button" variant="outline">이번 가격으로 교체</Button><Button aria-pressed={!replaceUndatedCurrent} onClick={() => setReplaceUndatedCurrent(false)} size="sm" type="button" variant="outline">그대로 두기</Button></div></> : null}
      </>
    };
    const todos: CheckRow[] = v2Result ? [
      ...(recalcPending || (pricing?.pendingCount ?? 0) > 0 ? [{ key: "recalc", text: "판매가 계산이 남아 있어요", action: touch("판매가 다시 계산", () => void retryRecalculation()) }] : []),
      { key: "price", text: "바뀐 판매가 확인", action: <Link className="font-semibold text-teal-700 underline" href="/revenue/pricing/margins">바뀐 판매가 보기</Link> },
      ...(v2Result.documents ? [{ key: "documents", text: `영향받은 문서 ${v2Result.documents}개 새 버전 게시`, action: <Link className="font-semibold text-teal-700 underline" href="/revenue/pricing/documents">문서로</Link> }] : []),
      ...(v2Result.held ? [{ key: "held", text: `보류 ${v2Result.held}건 · 매입 이력에서 확인`, action: touch("매입 이력", () => { setV2Result(null); setTab("매입 이력"); }) }] : []),
      ...(v2Result.newProducts ? [{ key: "new", text: `새로 등록한 상품 ${v2Result.newProducts}개 · 분류 정하기`, action: <Link className="font-semibold text-teal-700 underline" href={`/revenue/products?category=unsorted&companyId=${encodeURIComponent(companyId)}`}>상품관리</Link> }] : [])
    ] : [];
    v2View = <div aria-busy={busy} className="min-w-0 space-y-4">
      <datalist id="purchase-unit-options">{unitOptions.map((unit) => <option key={unit} value={unit} />)}</datalist>
      <input accept=".xls,.xlsx,.csv" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; if (file) { setV2Result(null); void readFile(file); } event.target.value = ""; }} ref={fileInput} type="file" />
      {v2Result && !importedLines.length ? null : <StepHeader current={v2Step === "summary" ? 4 : 3} fileName={fileName} title={v2Step === "summary" ? "저장 전 요약" : "확인할 것"} />}
      {error ? <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700" role="alert">{error} <Button onClick={() => void reloadCatalog()} size="sm" type="button" variant="outline">목록 새로고침</Button></p> : null}
      {message ? <div className="rounded-lg border border-teal-200 bg-teal-50 p-3 text-sm" role="status"><PurchaseResultMessage message={message} /></div> : null}
      {v2Result && !importedLines.length ? <ResultStep
        cards={saveResult ? v2Result.cards.map(card => card.label === "현재 매입가 바뀜" ? { ...card, value: `${saveResult.currentCount}품목`, note: undefined } : card) : v2Result.cards}
        onClose={() => setV2Result(null)} onNewFile={() => fileInput.current?.click()} onRestore={() => void restore()} restoreDisabled={restoreDisabled} todos={todos}
      /> : v2Step === "summary" ? <SaveSummaryStep
        busy={busy} cards={cards}
        mode={historyOnlyDefaultEnabled && usesDateBatch ? { historyOnly, onChange: value => setUpdateCurrentPrices(!value) } : undefined}
        notes={[
          ["날짜", fileHasDates ? `파일의 날짜(${dateRange})를 씁니다.` : `업로드 적용일 ${receiptDate}로 저장합니다.`],
          ...(usesDateBatch ? [["같은 날짜 기록", `${dateRange}에 예전에 올린 매입 기록이 있으면 이 파일로 바꿔 넣어요.`] as [string, string]] : []),
          ["되돌리기", "날짜별 저장은 묶음별로 되돌릴 수 있어요. 새로 등록한 상품은 남아요."]
        ]}
        onBack={() => { setV2Step("checklist"); setSaveReview(false); }}
        pendingPrices={pendingPrices}
        onSave={() => {
          pendingResult.current = { cards: cards.filter(card => card.label !== "영향 문서").map(card => card.value === "확인 중…" ? { ...card, value: "저장 후 확인" } : card), documents: affectedDocuments.length, held: holdCount, newProducts: historyOnly ? 0 : unmatched.length };
          saveNow();
        }}
        saveDisabled={!catalogReady || busy || dateSaveBlocked || (batchEnabled && !usesDateBatch && priceChangeCount > 100) || (historyOnly && !matchedCount)}
      >
        {batchEnabled && !usesDateBatch && priceChangeCount > 100 ? <p className="text-sm text-rose-700" role="alert">가격 변경 {priceChangeCount}건은 한 번에 저장할 수 있는 100건을 넘습니다. 다시 확인에서 보류를 늘려 주세요.</p> : null}
        {dateSaveBlocked ? <p className="text-sm text-amber-800" role="status">날짜별 저장 상태를 아직 확인하지 못했습니다. 새로고침(F5) 후 같은 파일을 다시 올려 주세요. 계속되면 좌측 아래 회사 이름이 맞는지 확인해 주세요.</p> : null}
        {historyOnly && matchedCount < importedLines.length ? <p className="text-sm text-amber-800" role="status">상품에 연결되지 않은 {importedLines.length - matchedCount}행은 이력만 저장에서 제외됩니다.</p> : null}
          {batchProgress && <p role="status">{batchProgress}</p>}
        {datePartial ? <p className="text-sm" role="status">{datePartial}</p> : null}
      </SaveSummaryStep> : <ChecklistPanel bodies={bodies} items={items} onCancel={resetCurrentImport} onNext={() => { setV2Step("summary"); setSaveReview(true); }} />}
    </div>;
  }

  // 업로드를 확인하는 동안에는 연결 중인 상품을 지우지 못하게 선택을 닫습니다.
  const canPickProducts = catalogReady && !sheet && !importedLines.length && !unmatched.length && !selected.length;
  const hasPurchaseCandidates = importedLines.length > 0 || selected.length > 0 || unmatched.length > 0;
  const uploadStep = sheet ? "mapping" : hasPurchaseCandidates ? "save" : "file";
  const workspace = <div className="min-w-0 space-y-4" aria-busy={busy}>
    <datalist id="purchase-unit-options">{unitOptions.map((unit) => <option key={unit} value={unit} />)}</datalist>
    {/* 11/4: 매입일·엑셀 올리기·열 정렬·저장을 한 줄에. 지금 눌러야 할 버튼을 강조합니다. */}
    <header className="sticky top-0 z-20 space-y-2 rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
      {!checklistV2 && historyOnlyDefaultEnabled && sheet ? <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded border border-slate-200 p-2 text-sm"><legend className="px-1 text-xs font-black text-slate-600">저장 방식</legend>
        <label className="flex min-h-[44px] items-center gap-2"><input aria-label="이력만 저장" checked={!updateCurrentPrices} name="purchase-save-mode" onChange={() => { setUpdateCurrentPrices(false); }} type="radio" />이력만 저장 <span className="text-xs text-slate-500">(현재 가격은 그대로)</span></label>
        <label className="flex min-h-[44px] items-center gap-2"><input aria-label="현재 매입가 변경" checked={updateCurrentPrices} name="purchase-save-mode" onChange={() => { setUpdateCurrentPrices(true); }} type="radio" />현재 매입가 변경 <span className="text-xs text-slate-500">(기본값 · 판매가도 다시 계산)</span></label>
      </fieldset> : null}
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-lg font-bold">매입가 업로드</h2>
        <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700">업로드 적용일<input aria-label="매입일" className="maju-input min-h-[44px] max-w-full" onChange={(event) => changeReceiptDate(event.target.value)} type="date" value={receiptDate} /></label>
        <Button
          aria-current={uploadStep === "file" ? "step" : undefined}
          disabled={!catalogReady}
          onClick={() => fileInput.current?.click()}
          type="button"
          variant={uploadStep === "file" ? "default" : "outline"}
        >
          ① 엑셀 올리기
        </Button>
        <Button
          aria-current={uploadStep === "mapping" ? "step" : undefined}
          disabled={!sheet || !catalogReady || busy || mapping.name === undefined || mapping.cost === undefined || Boolean(importPreview?.error) || conflictsBlockAlign}
          onClick={() => void applyFile()}
          title={sheet ? "아래 표에서 열 이름을 확인한 뒤 누르세요" : "엑셀을 먼저 올려 주세요"}
          type="button"
          variant={uploadStep === "mapping" ? "default" : "outline"}
        >
          {`② 열 확인하고 상품 연결${!checklistV2 && historyOnlyDefaultEnabled ? ` (${updateCurrentPrices ? "현재 매입가 변경" : "이력만 저장"})` : ""}`}
        </Button>
        <Button
          aria-current={uploadStep === "save" ? "step" : undefined}
          aria-describedby={importedLines.length ? "purchase-save-counts" : undefined}
          disabled={!catalogReady || busy || Boolean(sheet) || unitRelinkBlockedRows.length > 0 || (!usesDateBatch && missingTotal > 0) || suspectCount > 0 || (!selected.length && !unmatched.length && !importedLines.length)}
          onClick={() => { if (!importedLines.length) { void save(); return; } setSaveReview(true); requestAnimationFrame(() => document.querySelector('[aria-label="저장 전 적용일 확인"]')?.scrollIntoView({ behavior: "smooth", block: "end" })); }}
          title={cleanupNeeded ? `가격이 다른 상품 ${cleanupNeeded}개를 먼저 정리해 주세요` : unitRelinkBlockedRows.length ? "단위 변경으로 달라진 상품 연결을 다시 확인해 주세요" : missingTotal && !usesDateBatch ? `단위 빈 칸 ${missingTotal}개를 먼저 채워 주세요` : suspectCount ? `중복 의심 ${suspectCount}개는 줄마다 연결 또는 새 상품 맞음을 골라 주세요` : undefined}
          type="button"
          variant={uploadStep === "save" ? "default" : "outline"}
        >
          {busy ? "저장 중…" : cleanupNeeded ? `정리 필요 ${cleanupNeeded}개` : importedLines.length ? "③ 저장 전 확인" : `③ 저장 (${saveCount}건)`}
        </Button>
        <button className="maju-button-secondary h-9 px-2.5 text-xs" onClick={exportTemplate} type="button">엑셀 양식</button><span className="text-xs text-slate-500">일자는 YYYY-MM-DD · 수량은 숫자 · 단가는 부가세 별도</span>
      </div>
      {importedLines.length ? <p className="text-xs font-semibold text-slate-700" id="purchase-save-counts">저장 {saveCount}건{usesDateBatch ? ` · 현재가 후보 ${effectivePriceChangeCount}품목 · 전체 이력 ${importedLines.length}행` : ""}</p> : null}
      {recoveryEnabled && pendingRecoveryRows.length ? <section aria-label="미저장 행 복구" className="maju-section-card space-y-2 p-4">
        <h3 className="font-semibold">미저장 행 {pendingRecoveryRows.length}개</h3>
        <p className="text-sm">새로고침 뒤에도 남은 원본 행입니다. 내려받아 오류 열만 수정한 뒤 같은 화면에서 다시 올려 주세요.</p>
        <ul className="text-sm">{pendingRecoveryRows.slice(0, 20).map(row => <li key={row.id}>원본 {row.sourceRowNumber}행 · {row.rawValues[1] || row.rawValues[0] || "품목명 없음"}{row.errorColumns.length ? ` · 오류 열 ${row.errorColumns.join(" · ")}` : ""} · {row.reasons.join(" · ")}</li>)}</ul>
        <div className="flex flex-wrap gap-2"><Button className="min-h-[44px]" onClick={() => downloadPendingRows(pendingRecoveryRows)} type="button">미저장 행만 내려받기</Button><button className="maju-button-secondary min-h-[44px]" onClick={() => fileInput.current?.click()} type="button">수정 파일 다시 올리기</button></div>
      </section> : null}
      <BlockingReasons lead="올리고 저장하려면" onGo={goToBlocker} reasons={!catalogReady && error ? [{ target: "catalog", text: "상품 목록 다시 불러오기" }] : []} />
      <BlockingReasons lead="열 확인하려면" onGo={goToBlocker} reasons={alignReasons} />
      <BlockingReasons lead="저장하려면" onGo={goToBlocker} reasons={saveReasons} />
      <p className="text-xs font-semibold text-slate-500">{sheet ? "② 표 맨 위에서 열마다 항목을 확인하고 '열 확인하고 상품 연결'을 누르세요." : missingTotal && !usesDateBatch ? `새 상품 ${missingTotal}개에 단위가 비어 있습니다. 단위를 채운 뒤 저장할 수 있습니다.` : unmatched.length || selected.length ? "③ 확인했으면 저장하세요. 새 상품은 상품관리에 등록되고 매입 이력이 쌓입니다." : "같은 품목은 이름·규격으로 맞춰 새로 만들지 않습니다. 저장한 매입은 '매입 이력' 탭에서 날짜별로 볼 수 있습니다."}</p>
    </header>
    {alignResult ? <div className={`rounded-lg border p-3 text-sm font-bold ${alignResult.ok ? "border-teal-300 bg-teal-50 text-teal-900" : "border-rose-300 bg-rose-50 text-rose-800"}`} ref={alignCardRef} role={alignResult.ok ? "status" : "alert"}>{alignResult.text}{unmatched.length ? <> <Button className="ml-2" size="inline" variant="link" onClick={() => openFilter("all")} type="button">새 상품/확인 필요 {unmatched.length}개 검토</Button></> : null}{excludedImportRows && !importedLines.length ? <> <Button size="inline" variant="link" onClick={() => fileInput.current?.click()} type="button">원본 수정 후 다시 올리기</Button></> : null}</div> : null}
    {suspectCount > 0 && !sheet ? <p className="rounded border border-rose-200 bg-rose-50 p-2 text-xs font-bold text-rose-800" role="status">새 상품 중 중복 의심 {suspectCount}개가 있습니다. 같은 품목이 또 생기지 않도록 [신규] 탭에서 줄마다 [이 상품으로 연결] 또는 [새 상품 맞음]을 골라야 저장할 수 있습니다.</p> : null}
    <input accept=".xls,.xlsx,.csv" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; if (file) void readFile(file); event.target.value = ""; }} ref={fileInput} type="file" />
    {error ? <p role="alert" className="rounded border border-rose-300 bg-rose-50 p-3 text-rose-700">{error} <Button className="min-h-[44px]" variant="outline" onClick={() => void reloadCatalog()}>목록 새로고침</Button></p> : null}
    {batchEnabled && !purchaseDateEnabled ? <p className="text-xs text-slate-600">기존 저장 경로는 한 번에 현재가 최대 100품목입니다. 초과하면 일부만 저장하지 않고 멈춥니다.</p> : null}
    {recalcPending || (pricing?.pendingCount ?? 0) > 0 ? <button className="maju-button-secondary" disabled={busy} onClick={() => void retryRecalculation()} type="button">판매가 다시 계산{pricing?.pendingCount ? ` (${pricing.pendingCount}개)` : ""}</button> : null}
    {message ? <div role="status" className="rounded border border-teal-200 bg-teal-50 p-3"><PurchaseResultMessage message={message} />{categoryReviewLink && !busy && message.includes("상품관리 미분류에서 확인") ? <> <Link className="font-bold text-teal-700 underline" href={`/revenue/products?category=unsorted&companyId=${encodeURIComponent(companyId)}`}>미분류 상품 보기</Link></> : null}</div> : null}
    {saveResult ? <section aria-label="매입가 저장 결과" className={`rounded-lg border p-4 ${saveResult.currentCount ? "border-teal-300 bg-teal-50" : "border-amber-300 bg-amber-50"}`}>
      <p className={`text-xl font-black ${saveResult.currentCount ? "text-teal-900" : "text-amber-900"}`} role={saveResult.currentCount ? "status" : "alert"}>현재 매입가 변경 {saveResult.currentCount}품목 / 이력만 {saveResult.historyOnlyCount}품목</p>
      {!saveResult.currentCount ? <div className="mt-3 flex flex-wrap items-center gap-3"><p className="mr-auto text-sm font-semibold text-amber-900">현재 매입가가 바뀐 상품이 없습니다. 저장 방식을 확인해 다시 올려 주세요.</p><Button className="min-h-[44px]" onClick={() => { setSaveResult(null); setMessage(""); fileInput.current?.click(); }} type="button">다시 저장</Button></div> : null}
    </section> : null}
    {masterFirst && heldSheet && !sheet && <Button type="button" disabled={busy || Boolean(importedLines.length)}
      onClick={() => { setSheet(heldSheet); setHeldSheet(null); }}>
      마스터 등록 필요 {heldSheet.rows.length}행 · {importedLines.length ? "매입 저장 후 이어서 처리" : "보류 행 다시 연결"}
    </Button>}
    {masterHolds.length > 0 && <PurchaseMasterHolds lines={masterHolds} busy={busy} register={registerMaster} />}
    {sheet ? <section id="purchase-mapping" className="maju-section-card min-w-0 space-y-3 p-3 [&_select]:min-h-[44px]"><div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant="outline" disabled={!companyId || !validPurchaseColumns(mapping, sheet.columns.length)} onClick={() => void saveColumns()}>이 회사 열 구성 저장</Button>
      {columnNotice && <p aria-live="polite" className="text-sm">{columnNotice}</p>}
    </div>
    <PurchaseSheetMapper mapping={mapping} onMapping={next => { setColumnNotice(""); setMapping(next); setConflictChoices({}); }} onVatMode={next => { setVatMode(next); setConflictChoices({}); }} sheet={sheet} vatMode={vatMode} /><div className="flex flex-wrap items-center gap-2"><button className="maju-button-primary" disabled={!catalogReady || busy || mapping.name === undefined || mapping.cost === undefined || Boolean(importPreview?.error) || conflictsBlockAlign} onClick={() => void applyFile()} type="button">열 확인하고 상품 연결</button><button className="maju-button-secondary" onClick={() => setSheet(null)} type="button">올리기 취소</button></div></section> : null}
    {importPreview ? <section aria-label="업로드 적용일과 단가 확인" className="maju-section-card min-w-0 space-y-3 p-4">
      <h3 className="font-semibold">적용 날짜·중복 단가 확인</h3>
      {importPreview.excludedReturnRows.length ? <p role="status">반품 {importPreview.excludedReturnRows.length}행 자동 제외 · 매입 대상 {importPreview.lines.length}행</p> : null}
      {droppedChoices ? <p className="text-sm font-semibold text-amber-800" role="status">{droppedChoices}개 선택이 바뀌었어요. 가격이 2개인 상품이 남아 있으면 다시 골라 주세요.</p> : null}
      <p className="text-sm">{mapping.purchaseDate !== undefined ? "파일의 구매일을 행별 적용일로 사용합니다. 빈 날짜나 잘못된 날짜는 저장에서 제외합니다." : `구매일 열이 없어 업로드 적용일 ${receiptDate || "(날짜 선택 필요)"}을 사용합니다.`}</p>
      {importPreview.dateHolds.length > 0 && <details open className="max-h-48 overflow-auto text-sm">
        <summary className="font-semibold">구매일 오류 {importPreview.dateHolds.length}행 · 이력과 현재가에서 제외</summary>
        <ul>{importPreview.dateHolds.map(row => <li key={row.rowNumber}>{row.rowNumber}행 {row.name} · 구매일 누락 또는 형식 오류</li>)}</ul>
      </details>}
      {importPreview.all.length ? <>
        <p className="text-sm">{importPreview.savedSkipped ? `저장된 제외 코드 ${importPreview.savedSkipped}줄 건너뜀 · ` : ""}필요 없는 코드는 줄마다 ‘제외’를 체크하세요. ‘다음에도 제외’까지 체크하면 다음 업로드부터 자동으로 빠집니다.</p>
        <CommonDataTable<PurchaseImportLine> selectable={false} settingsKey="purchase-upload-dates" filename="매입가_적용일.csv" rowKey={line => String(line.rowNumber)} rows={importPreview.all}
          columns={[{ key: "skip", label: "제외", value: line => skipRows.has(line.rowNumber) ? "제외" : "", render: line => matchesExcludedCode(line, savedExcluded)
              ? <span className="text-xs font-semibold text-slate-500">저장된 제외 코드</span>
              : <span className="inline-flex items-center gap-1">{summaryRows.has(line.rowNumber) ? <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-bold text-amber-800" title="상품명이 계·합계로 끝나거나 날짜로 시작하거나 단가가 다른 줄의 100배가 넘어 합계 줄로 보입니다">합계 줄?</span> : null}<input aria-label={`${line.rowNumber}행 제외`} checked={skipRows.has(line.rowNumber)} className="h-5 w-5" onChange={event => { setSkipRows(toggleRow(skipRows, line.rowNumber, event.target.checked)); if (!event.target.checked) setRememberRows(toggleRow(rememberRows, line.rowNumber, false)); }} type="checkbox" /></span> },
            { key: "remember", label: "다음에도 제외", value: line => rememberRows.has(line.rowNumber) ? "예" : "", render: line => skipRows.has(line.rowNumber) && line.code.trim()
              ? <input aria-label={`${line.rowNumber}행 이 코드 다음에도 제외`} checked={rememberRows.has(line.rowNumber)} className="h-5 w-5" onChange={event => setRememberRows(toggleRow(rememberRows, line.rowNumber, event.target.checked))} type="checkbox" />
              : <span className="text-xs text-slate-400">{skipRows.has(line.rowNumber) ? "코드 없음" : "-"}</span> },
            { key: "code", label: "코드", value: line => line.code || "-" },
            { key: "rowNumber", label: "원본 행", value: line => line.rowNumber }, { key: "name", label: "품목(원문)", value: line => line.rawName },
            { key: "spec", label: "규격", value: line => line.spec || "-" }, { key: "unit", label: "단위", value: line => line.unit || "-" },
            { key: "purchaseDate", label: "적용일", value: line => line.purchaseDate }, { key: "cost", label: "단가(별도)", value: line => line.cost }, { key: "quantity", label: "수량", value: line => line.quantity ?? "-" }]} />
        {rememberRows.size ? <label className="flex flex-wrap items-center gap-2 text-sm"><span className="font-semibold">다음에도 제외할 범위</span>
          <select aria-label="다음에도 제외할 범위" className="maju-input min-h-[44px]" onChange={event => setRememberScope(event.target.value as "supplier" | "company")} value={rememberScope}><option value="supplier">이 매입처만</option><option value="company">회사 전체</option></select></label> : null}
      </> : null}
      {savedExcluded.length ? <details className="text-sm"><summary className="min-h-[44px] cursor-pointer font-semibold">저장된 제외 코드 {savedExcluded.length}개 보기·지우기</summary>
        <ul className="mt-2 space-y-1">{savedExcluded.map(entry => <li className="flex items-center gap-2" key={entry.id}><span className="font-mono">{entry.code}</span><span className="text-slate-500">{entry.supplierName ? `${entry.supplierName}만` : "회사 전체"}</span>
          <button aria-label={`${entry.code} 제외 코드 지우기`} className="maju-button-secondary min-h-[44px]" onClick={() => void removeExcluded(entry.id)} type="button">지우기</button></li>)}</ul></details> : null}
      {importPreview.error ? <p role="alert">{importPreview.error}</p> : <>
        {!checklistV2 && historyOnlyDefaultEnabled ? <p className="rounded border border-slate-200 p-3 text-sm text-slate-600">{updateCurrentPrices ? "현재 매입가 변경: 연결된 행의 현재 매입가가 바뀌고 판매가를 다시 계산합니다." : "이력만 저장: 연결된 모든 행은 매입 이력에만 저장되고 현재 매입가·판매가는 바뀌지 않습니다."} (위 선택에서 바꿀 수 있습니다)</p> : null}
        {checklistV2 ? null : importPreview.conflicts.length && (!historyOnlyDefaultEnabled || updateCurrentPrices) ? <><div className="flex flex-wrap items-center gap-2"><p className="mr-auto font-semibold" role="status">가격이 2개인 상품 {importPreview.conflicts.length}개 · 정리 필요 {unresolvedConflicts}개. 원본 행을 하나 고르거나 이번 가격 반영을 보류해 주세요.</p>
          {unresolvedConflicts ? <button className="maju-button-secondary min-h-[44px]" onClick={() => setConflictChoices(current => ({ ...current, ...Object.fromEntries(importPreview.conflicts.filter(group => !current[group.key]).map(group => [group.key, "hold"])) }))} type="button">미선택 {unresolvedConflicts}개 모두 이번 가격 반영 보류</button> : null}</div>
          {conflictTable(importPreview.conflicts, (key, choice) => setConflictChoices(current => ({ ...current, [key]: choice })))}
        </> : importPreview.conflicts.length ? <p role="status">상이 단가 {importPreview.conflicts.length}품목의 모든 원문 행을 매입 이력에 보존합니다. 현재 가격 변경은 0품목입니다.</p> : <p>같은 품목·같은 적용일의 상이 단가가 없습니다.</p>}
      </>}
    </section> : null}
    {importedLines.length ? <section aria-label="저장 전 적용일 확인" className="maju-section-card space-y-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2"><p>{historyOnlyDefaultEnabled ? <>매입 이력 {importedLines.length}행 · 현재 가격 변경 {effectivePriceChangeCount}품목{excludedImportRows ? ` · 연결되지 않은 원문 ${excludedImportRows}행 제외` : ""}.</> : <>원본 거래 {importedLines.length}행 · 가격 반영 보류 {heldCount + unitConversionHolds.length}그룹. 원본 거래는 선택·보류와 별도로 저장합니다.</>} 완료 전에는 원본 파일을 보관해 주세요.{excludedImportRows ? <> <Button size="inline" variant="link" onClick={() => fileInput.current?.click()} type="button">원본 수정 후 다시 올리기</Button></> : null}</p>
        <button className="maju-button-secondary min-h-[44px]" onClick={resetCurrentImport} type="button">이번 업로드 초기화</button>
      </div>
      {importedLines.some(line => !line.unit.trim()) ? <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
        <p className="text-sm font-semibold text-amber-900">단위 미기재 {importedLines.filter(line => !line.unit.trim()).length}행을 이 화면에서 채워 주세요.</p>
        <div className="flex flex-wrap items-center gap-2">
          <input aria-label="저장 전 일괄 입력할 단위" className="maju-input min-h-[44px] w-32" list="purchase-unit-options" onChange={event => setImportBulkUnit(event.target.value)} placeholder="EA·BOX·KG" value={importBulkUnit} />
          <button className="maju-button-secondary min-h-[44px]" disabled={!importUnitPick.length || !importBulkUnit.trim()} onClick={() => updateImportedUnits(importUnitPick, importBulkUnit)} type="button">선택 {importUnitPick.length}행에 넣기</button>
          <button className="maju-button-secondary min-h-[44px]" disabled={!importBulkUnit.trim()} onClick={() => updateImportedUnits(importedLines.filter(line => !line.unit.trim()).map(line => line.rowNumber), importBulkUnit)} type="button">빈 단위 모두 넣기</button>
        </div>
      </div> : null}
      {unitRelinkBlockedRows.length ? <p id="purchase-relink" tabIndex={-1} className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm font-semibold text-rose-800" role="alert">단위 변경으로 상품 연결을 다시 확인해야 하는 원본 행: {unitRelinkBlockedRows.join(", ")}행. 잘못된 상품에 가격이 반영되지 않도록 저장을 막았습니다. 단위 열을 채운 원본 파일을 다시 올려 열 확인하고 상품 연결을 눌러 주세요.</p> : null}
      {blockingImportRows.length ? <section aria-label="저장 차단 오류 행" className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950" role="status">
        <p className="font-semibold">거래 저장 차단 오류 {blockingImportRows.length}행 · 바로 저장 가능 {saveableImportCount}행 · 보류 {deferredReturnRows.length}행</p>
        <ul className="space-y-1">{blockingImportRows.map(({ row, fields, reasons }) => <li key={row.rowId}>원본 {row.rowId}행 · {row.rawName || row.name || "품목명 없음"}{fields.length ? ` · 오류 열 ${fields.join(" · ")}` : ""} · {reasons.join(" · ")}</li>)}</ul>
        <p>현재 매입가만 보류되는 행은 거래 이력 저장 대상이므로 이 오류 수에 포함하지 않습니다.</p>
        <div className="flex flex-wrap gap-2">
          <Button className="min-h-[44px]" disabled={busy || !blockingUndeferredRows.length || (!recoveryEnabled && saveableImportCount === 0)} onClick={() => void deferBlockingImportRows()} type="button">{saveableImportCount === 0 ? recoveryEnabled ? "오류 행 복구 이력에 보관" : "저장 가능한 정상 행 없음" : `오류 ${blockingImportRows.length}행 보류하고 정상 ${saveableImportCount}행 저장`}</Button>
          <button className="maju-button-secondary min-h-[44px]" onClick={() => openUnmatchedRow(blockingRowNumbers[0])} type="button">첫 오류 행 수정</button>
          {!recoveryEnabled ? <button className="maju-button-secondary min-h-[44px]" onClick={() => downloadDeferredRows(blockingImportRows)} type="button">미저장 행만 내려받기</button> : null}
          {deferredReturnRows.length ? <button className="maju-button-secondary min-h-[44px]" onClick={() => setDeferredReturnRows([])} type="button">오류 행 보류 취소</button> : null}
        </div>
        <p className="text-xs">{recoveryEnabled ? "보류한 행은 회사 복구 이력에 저장되며 새로고침 뒤에도 다시 내려받을 수 있습니다." : "내려받은 파일은 현재 화면 복구용입니다. 새로고침 뒤 조회 가능한 이력은 별도 저장 계약이 필요합니다."}</p>
      </section> : null}
      {unitConversionHolds.length ? <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" role="status">
        <p className="font-semibold">단위 확인 대상 {unitConversionHolds.length}행 · 서버에서 검증된 환산이 없으면 원본 이력만 저장하고 현재 매입가는 보류합니다.</p>
        <p>매입 단위를 입력하거나 상품관리에서 환산을 확인한 뒤 다시 반영해 주세요.</p>
        <PurchaseUnitChecks companyId={companyId} rows={unitConversionHolds} />
      </div> : null}
      {priceJumpReviews.length ? <section aria-label="급변 매입가 확인" className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
        <p className="font-semibold">가격 급변 확인 {priceJumpReviews.length}품목 · 30% 넘으면 기본 보류</p>
        <ul className="space-y-2">{priceJumpReviews.map(line => <li className="flex flex-wrap items-center gap-2" key={line.rowNumber}><span className="mr-auto">원본 {line.rowNumber}행 · {line.rawName} · {money(line.previous)} → {money(line.cost)} ({line.ratio >= 1 ? `${line.ratio.toFixed(1)}배` : `${Math.round((line.ratio - 1) * 100)}%`})</span><button className="maju-button-secondary min-h-[44px]" onClick={() => setPriceJumpHeldRows(current => current.filter(row => row !== line.rowNumber))} type="button">맞음</button></li>)}</ul>
      </section> : null}
      {matchingUnitGroups.length ? <div className="flex flex-wrap items-center gap-2 rounded-lg border border-teal-200 bg-teal-50 p-3 text-sm text-teal-900" role="status"><span>매입처·품목·단위가 같은 묶음 {matchingUnitGroups.length}개 · 확인 {matchingUnitGroups.filter(group => confirmedUnitGroups.includes(group.key)).length}개 · 미확인 {matchingUnitGroups.filter(group => !confirmedUnitGroups.includes(group.key)).length}개</span><button className="maju-button-secondary min-h-[44px]" disabled={matchingUnitGroups.every(group => confirmedUnitGroups.includes(group.key))} onClick={() => setConfirmedUnitGroups(matchingUnitGroups.map(group => group.key))} type="button">단위 같음 — 한 번에 확인</button><small>서버가 저장 때 단위를 다시 검사합니다. 다른 단위는 환산 확인 전까지 현재가를 보류합니다.</small></div> : null}
      {zeroHeldCount ? <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-900" role="status"><span>0원 {zeroHeldCount}행은 기본 보류했습니다 · 이력만 저장하고 현재 매입가는 그대로 둡니다.</span><button className="maju-button-secondary min-h-[44px]" onClick={() => setZeroHeldCount(0)} type="button">반영하지 않음 확인</button></div> : null}
      {usesDateBatch && replaceUndatedCurrent && undatedTargets.length ? <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-900" role="status">기준일 없는 기존가 자동 교체 {undatedTargets.length}품목 · 저장하면 이번 적용일 가격으로 바뀝니다.</p> : null}
      {futurePriceHoldProducts.size ? <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-900" role="status">미래 적용일 현재가 보류 {futurePriceHoldProducts.size}품목 · 원본 이력은 저장하지만 적용일이 오기 전에는 현재 매입가를 바꾸지 않습니다.</p> : null}
      {priceChoiceReview.length ? <section aria-label="현재 매입가 선택 결과" className="space-y-2 rounded-lg border border-teal-200 bg-teal-50 p-3 text-sm text-teal-950">
        <p className="font-semibold">현재 매입가 후보 {priceChoiceReview.length}그룹 · 원본 행은 모두 이력에 저장합니다.</p>
        <ul className="space-y-2">{priceChoiceReview.map(({ lines, selected, held }) => <li key={`${lines[0].rowNumber}-${lines[0].purchaseDate}`}>
          <p>{lines[0].rawName} · {lines[0].purchaseDate || receiptDate} · {held ? "이번 현재가 반영 보류" : selected ? `현재가로 선택: 원본 ${selected.rowNumber}행 · ${selected.supplier || "매입처 미지정"} · ${money(selected.cost)}` : "선택 확인 필요"}</p>
          <p className="text-xs text-teal-800">이력 저장: {lines.map(line => `원본 ${line.rowNumber}행 ${money(line.cost)}`).join(" · ")}</p>
        </li>)}</ul>
      </section> : null}
      <CommonDataTable<DatedPurchaseLine> selectable={false} settingsKey={`purchase-save-review:${companyId}`} filename="매입가_저장전확인.csv" rowKey={line => String(line.rowNumber)} rows={importedLines}
        columns={[
          { key: "pick", label: "선택", width: 56, value: line => importUnitPick.includes(line.rowNumber) ? "선택" : "", render: line => <input aria-label={`${line.rowNumber}행 단위 입력 선택`} checked={importUnitPick.includes(line.rowNumber)} className="h-5 w-5" onChange={event => setImportUnitPick(current => event.target.checked ? Array.from(new Set([...current, line.rowNumber])) : current.filter(rowNumber => rowNumber !== line.rowNumber))} type="checkbox" /> },
          { key: "rowNumber", label: "원본 행", priority: 3, value: line => line.rowNumber },
          { key: "link", label: "상품 연결", width: 176, value: line => line.productId ? "연결됨" : deferredReturnRows.includes(line.rowNumber) ? "오류 보류" : unmatched.some(row => row.rowId === String(line.rowNumber)) ? "연결 입력" : "확인 필요", render: line => line.productId ? "연결됨" : unmatched.some(row => row.rowId === String(line.rowNumber)) ? <div className="flex flex-wrap gap-1"><button aria-label={`원본 ${line.rowNumber}행 연결 입력`} className="maju-button-secondary min-h-[44px] whitespace-nowrap" onClick={() => openUnmatchedRow(line.rowNumber)} type="button">연결 입력</button></div> : "확인 필요" },
          { key: "name", label: "품목(원문)", width: 140, value: line => line.rawName },
          { key: "spec", label: "규격", priority: 3, value: line => line.spec || "-" },
          { key: "unit", label: "단위", width: 120, value: line => line.unit || "", render: line => <input aria-label={`${line.rowNumber}행 단위`} className={`maju-input min-h-[44px] min-w-24 ${line.unit.trim() ? "" : "border-amber-400"}`} list="purchase-unit-options" onChange={event => updateImportedUnits([line.rowNumber], event.target.value)} placeholder="EA·BOX·KG" value={line.unit} /> },
          { key: "purchaseDate", label: "적용일", priority: 3, value: line => line.purchaseDate || receiptDate },
          { key: "cost", label: "단가(별도)", priority: 3, value: line => line.cost, render: line => money(line.cost) }
        ]} />
      <ul>{reviewDates.map(([date, count]) => <li key={date}>{date || "날짜 없음"} · {count}행</li>)}</ul>
      {batchEnabled && !usesDateBatch && priceChangeCount > 100 ? <p role="alert">가격 변경 {priceChangeCount}건은 최대 100건을 초과합니다. 저장 전 선택 건수를 줄여 주세요. 새 상품·이력을 먼저 저장하지 않습니다.</p> : null}
      {dateSaveBlocked ? <p role="status">구매일 기준 저장은 준비 중입니다. 현재 가격일보다 과거인 단가는 현재 매입가에 반영하지 않는 저장 경로가 필요합니다.</p> : null}
      {batchProgress && <p role="status">{batchProgress}</p>}
      {datePartial ? <p role="status">{datePartial}</p> : null}
      {datePartial && !retryBatch ? <p>확정 연결 상품 {dateMappedIds.length}개 · 새로 등록한 미가격 상품 {dateCreatedCount}개 · 날짜별 가격 적용 미완료: {importedLines.length}행 · 연결 미완료 {importedLines.filter(line => !line.productId).length}행. 상품 등록 결과와 구분해 확인해 주세요.</p> : null}
      {saveReview ? <>
        {usesDateBatch && reviewDates.length ? <p>파일에 있는 날짜({reviewDates.length === 1 ? reviewDates[0][0] : `${reviewDates[0][0]} ~ ${reviewDates[reviewDates.length - 1][0]}`})에 예전에 올린 매입 기록이 있으면 이 파일을 최신본으로 보고 바꿔 넣습니다. 날짜 없이 업로드한 날로 저장된 기록은 그대로 둡니다. 저장 뒤 [되돌리기]로 원래대로 돌릴 수 있습니다.</p> : null}
        {usesDateBatch && importedLines.some(line => !line.productId) ? <p>연결 미완료 원문 {importedLines.filter(line => !line.productId).length}행은 먼저 상품 연결을 확정합니다. 가격 반영을 보류한 품목도 원문 연결에 필요한 새 미가격 상품이 등록될 수 있습니다.</p> : null}
        <section aria-label="저장 요약" className="rounded-lg border border-teal-300 bg-teal-50 p-4 text-teal-950">
          <h3 className="font-semibold">저장 요약</h3>
          <p className="mt-1 font-bold">현재 매입가 바뀜 {effectivePriceChangeCount}품목 (인상 {changeCounts.up} · 인하 {changeCounts.down}) · 새 상품 {unmatched.length}개 · 단위 확인 {unitConversionHolds.length}개 · 가격 급변 {priceJumpReviews.length}개 · 보류 {heldCount}개 · 이력 {importedLines.length}행</p>
          <p className="mt-1 font-bold">판매가 바뀜 {impactItems === "failed" || !pricing ? "저장 후 확인" : impactItems === null ? "확인 중…" : `${countSalePriceChanges(impactItems, pricing, new Map(changingProductIds.map(id => [id, candidates[id].cost])))}품목`} · 영향 문서 {documentError ? "저장 후 확인" : !documentsReady ? "확인 중…" : `${countAffectedDocuments(documents, new Set(changingProductIds))}개`}</p>
          {excludedImportRows ? <p className="mt-1 text-sm">연결되지 않은 원문 {excludedImportRows}행은 제외됩니다.</p> : null}
        </section>
        {usesDateBatch && undatedTargets.length ? <div>
          <p>기준일 미확정 기존가 {undatedTargets.length}품목 · 이전 가격과 선택 날짜를 확인해 주세요.</p>
          <CommonDataTable selectable={false} rows={undatedTargets} columns={undatedColumns} rowKey={row => row.productId} settingsKey={`purchase-date-undated-confirm:${companyId}`} emptyMessage="확인할 기존가가 없습니다." />
          <p className="rounded border border-teal-200 bg-teal-50 p-3 font-semibold text-teal-900">현재 매입가 변경을 저장하면 기준일 없는 상품은 이번 적용일의 현재 매입가로 자동 교체합니다.</p>
        </div> : null}
        {error ? <p aria-live="assertive" className="rounded border border-rose-300 bg-rose-50 p-3 text-rose-700">{error}</p> : null}
        {busy || message ? <p aria-live="polite" className="rounded border border-slate-200 bg-slate-50 p-3 text-slate-700">{busy ? (message || "저장 중…") : message}</p> : null}
        {pendingPrices > 0 && <span role="status">최저가 확인 전 {pendingPrices}건</span>}
        <Button className="min-h-[44px]" disabled={!catalogReady || busy || blockingUndeferredRows.length > 0 || unitRelinkBlockedRows.length > 0 || dateSaveBlocked || (batchEnabled && !usesDateBatch && priceChangeCount > 100)} onClick={() => void save().catch((cause) => { setBusy(false); setError(`저장 중 화면 오류가 났습니다: ${cause instanceof Error ? cause.message : String(cause)}. 이 문구를 캡처해 담당자에게 보내 주세요. 아무것도 저장되지 않았습니다.`); })}>{retryBatch ? `${retryBatch}번째 묶음부터 다시 저장` : "확인한 날짜로 저장"}</Button>
      </> : null}
    </section> : null}
    {selected.length && tab !== "신규" ? <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-600"><span>선택 {selected.length}개 단가 기준</span><button className="maju-button-secondary h-8 px-2.5 text-xs" disabled={busy} onClick={() => setVatIncluded(selected, true)} type="button">부가세 포함으로</button><button className="maju-button-secondary h-8 px-2.5 text-xs" disabled={busy} onClick={() => setVatIncluded(selected, false)} type="button">부가세 별도로</button><span className="font-semibold text-slate-400">저장되는 매입가는 항상 부가세 별도 금액입니다.</span></div> : null}
    {(!purchaseDateEnabled || saveResult || documentError) ? <details className="maju-section-card space-y-3 p-4" open={Boolean(documentError || saveResult)}><summary className="min-h-[44px] cursor-pointer font-semibold">영향받는 문서 {affected.length}개 · 자세히</summary><p className="text-sm text-slate-600">확정 전에는 문서와 가격이 바뀌지 않습니다. 저장된 변경은 서버 이력으로 확인합니다. 다시 계산한 초안도 새 버전을 게시할 때까지 표시를 유지합니다.</p><div className="flex flex-wrap gap-2">{documentError ? <span role="alert">{documentError} <Button size="inline" variant="link" type="button" onClick={() => void load().catch(cause => setError(String(cause)))}>다시 시도</Button></span> : affected.length ? affected.map(({ document, count, changed }) => <Link className="rounded border p-2 text-sm" href="/revenue/pricing/documents" key={document.id}>{document.content.kind === "sheet" ? "단가표" : "견적서"} · {document.content.title} · {changed ? `${changed}개 품목 다시 계산 필요` : `${count}개 품목 변경 후보`}{changed && count ? ` · 후보 ${count}개` : ""}</Link>) : <span className="text-sm text-slate-500">다시 계산할 문서나 변경 후보와 연결된 문서가 없습니다.</span>}</div></details> : null}
    <nav aria-label="매입가 보기" id="purchase-view-tabs" className="flex flex-wrap gap-2" title="현재 매입가와 비교한 인상·인하·확인 필요 품목을 각각 봅니다. 신규는 이번 업로드에서 연결되지 않은 품목입니다.">{["인상", "인하", "확인 필요", "신규", "전체", "매입 이력"].map((name) => <button aria-pressed={tab === name} className={tab === name ? "maju-button-primary" : "maju-button-secondary"} key={name} onClick={() => setTab(name)} type="button">{name}{name === "인상" ? ` ${changeCounts.up}` : name === "인하" ? ` ${changeCounts.down}` : name === "확인 필요" ? ` ${changeCounts.review}` : name === "신규" ? ` ${unmatched.length}${missingTotal ? ` · 단위 빈 칸 ${missingTotal}` : ""}${suspectCount ? ` · 중복 의심 ${suspectCount}` : ""}` : ""}</button>)}</nav>
    {historyError ? <p className="text-sm text-amber-800" role="alert">{historyError}</p> : null}
    {tab !== "매입 이력" ? <div className="flex flex-wrap items-center gap-2"><SearchInput aria-label="매입처 검색" className="min-h-[44px]" onChange={setSupplierSearch} placeholder="매입처 찾기" value={supplierSearch} /><select aria-label="매입처" className="maju-input min-h-[44px]" onChange={(event) => setSupplier(event.target.value)} value={supplier}><option value="">매입처 전체</option>{supplierNames.filter(name => name === supplier || name.toLocaleLowerCase("ko").includes(supplierSearch.toLocaleLowerCase("ko"))).map(name => <option key={name} value={name}>{name}</option>)}</select><select aria-label="바꾼 방법" className="maju-input min-h-[44px]" onChange={(event) => setMethod(event.target.value)} value={method}><option value="">바꾼 방법 전체</option><option>직접</option><option>엑셀</option><option>매입처</option></select><SearchInput aria-label="품목 검색" className="min-h-[44px]" onChange={setSearch} placeholder="품목·코드 검색" value={search} /><button aria-pressed={sheetOnly} className="maju-button-secondary min-h-[44px]" disabled={Boolean(documentError) && !sheetOnly} onClick={() => setSheetOnly(value => !value)} type="button">단가표 품목만 보기</button><button aria-pressed={emptyOnly || (tab === "신규" && newFilter === "unit")} className="maju-button-secondary min-h-[44px]" onClick={() => { if (missingTotal) { setEmptyOnly(false); openFilter("unit"); } else { setEmptyOnly((value) => !value); setTab("전체"); } }} type="button">단위 빈 칸 {missingTotal + unique.filter((product) => !product.unit).length}개 채우기</button></div> : null}
    {tab !== "매입 이력" && unknownTaxCount ? <p className="text-xs text-amber-800" role="status">과세 미정 {unknownTaxCount}품목 · <Link className="underline" href={`/revenue/products?companyId=${encodeURIComponent(companyId)}`}>상품관리에서 정하기</Link></p> : null}
    {tab !== "매입 이력" && tab !== "신규" ? <p className="text-xs text-slate-600">{purchaseDateEnabled ? "변경 후 매입가는 원본 파일에서 선택한 단가입니다. 잘못 읽힌 값은 파일을 고쳐 다시 올려 주세요. 날짜별 저장에서는 직접 원가 수정을 사용할 수 없습니다." : "변경 후 매입가는 업로드한 값입니다. 잘못 읽힌 값은 이 칸에서 고치고 저장하세요. 후보가 없는 품목은 현재가를 유지하며, 직접 수정 버튼으로 바꿀 수 있습니다."} 변동이 없으면 –로 표시합니다.</p> : null}
    {canPickProducts && tab !== "매입 이력" && tab !== "신규" ? <div aria-label="상품 삭제" className="flex flex-wrap items-center gap-2" role="group">
      <Button disabled={busy || !productPick.size} onClick={() => void deletePickedProducts()} title={productPick.size ? undefined : "표에서 지울 상품을 먼저 선택해 주세요"} type="button" variant="danger">{productPick.size ? `선택 ${productPick.size}개 삭제` : "상품 선택 후 삭제"}</Button>
      {productPick.size ? <Button onClick={() => setProductPick(new Set())} size="inline" type="button" variant="link">선택 해제</Button> : null}
    </div> : null}
    {tab === "매입 이력" ? <PurchaseHistoryPanel uploadsEnabled={purchaseDateEnabled} latestId={dateBatch?.id} pending={recoveryEnabled ? pendingRecoveryRows : undefined} batch={dateBatch ? { fileName: dateBatch.sourceFileName, receiptDate: dateBatch.receiptDate, rowCount: dateBatch.rowCount, status: dateBatch.status } : undefined} companyId={companyId} refreshKey={historyKey} restore={{ disabled: restoreDisabled, label: restoreLabel, run: () => void restore() }} /> : tab === "신규" && unmatched.length ? newProductEditor() : <CommonDataTable selectable={canPickProducts} selection={canPickProducts ? { selected: productPick, onChange: setProductPick } : undefined} columns={columns} emptyMessage={tab === "신규" ? "이번 업로드에서 새로 연결할 상품이 없습니다. 엑셀을 올려 확인해 주세요." : "상품이 없습니다. 엑셀을 올리거나 상품관리에서 상품을 등록해 주세요."} exportAllColumns filename="매입가_변경후보.csv" pageSizeMode="order" phoneCards rowKey={(row) => row.id} rows={displayed} settingsKey={`purchase-cost:v3:${companyId}`} />}
    <div className="flex flex-wrap items-center gap-3 text-sm"><span>상품 {displayed.length}개 · 현재 합 {money(displayed.reduce((sum, row) => sum + row.cost, 0))} · 변경 후 합 {money(displayed.reduce((sum, row) => sum + (candidates[row.id]?.cost ?? row.cost), 0))}</span>{tab !== "매입 이력" ? <button className="maju-button-secondary" disabled={restoreDisabled} onClick={() => void restore()} type="button">{restoreLabel}</button> : null}<Link className="text-teal-700 underline" href="/revenue/pricing/margins">마진 그룹 설정</Link></div>
    {purchaseDateEnabled ? <p>날짜별 저장을 사용 중입니다. 직접 원가 수정과 이전 방식 복구는 차단됩니다. 적용일이 있는 파일로 저장하고 날짜별 저장 복구를 이용해 주세요.</p> : null}
    <p className="text-sm text-slate-600">직접 정한 판매가는 그대로 두고, 마진으로 계산하는 상품만 판매가를 다시 계산합니다. 저장 전 후보는 새로고침하면 사라집니다. {batchEnabled ? "원자적으로 저장한 직전 매입가·판매가는 새로고침 뒤에도 함께 되돌릴 수 있습니다." : "매입가 되돌리기는 저장한 화면에서만 가능하며, 새로고침 뒤에는 매입 이력에서 정정해 주세요."}</p>
  </div>;
  return <>
    {confirmDialog}
    {documentsEnabled && <PurchaseDocumentResult key={companyId} companyId={companyId} busy={busy} setBusy={setBusy}
      results={documentResults} onResult={result => setDocumentResults([result])} />}
    {checklistV2 ? <>
      <PurchaseMobileHome batch={dateBatch} companyId={companyId} history={history} />
      <div className="hidden md:block">{v2View || workspace}</div>
    </> : workspace}
  </>;
}
