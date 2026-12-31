"use client";
import { MoneyInput } from "@/components/money-input";
import { PricingPublishReview } from "./pricing-publish-review";
import { fetchDocumentPrices } from "@/lib/pricing/fetch-all-price-items";
import { documentPriceEdit, reviewSheetLines, type ReviewPrices } from "@/domains/pricing/document-publish-review";
import { useCallback, useEffect, useRef, useState } from "react";
import { decodeCsvText } from "@/lib/csv-text";
import { Tabs } from "@/components/ui/tabs";
import { Toolbar } from "@/components/ui/toolbar";
import { DropdownMenu } from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";
import { SearchInput } from "@/components/ui/search-input";
import { formatWon } from "@/domains/shared/money";
import { useSearchParams } from "next/navigation";
import { documentRequest } from "@/lib/pricing/document-client";
import {
  isId,
  koreaDay,
  lineFromCatalog,
  MAX_DOCUMENT_LINES,
  parseDocument,
  parseDisplay,
  FIXED_PROMOTION_PRICE_CONTRACT,
  withMargin,
  type CatalogChoice,
  fillBlankDocumentSpecs,
  countUnpublishedActivePromotions,
  documentDisplayPrice,
  documentOutput,
  refreshedDocumentVersion,
  type DocumentContent,
  type DocumentDraft,
  type DocumentKind,
  type DocumentVersion,
  type PrintLine,
  type Promotion,
  withLivePromotions,
} from "@/domains/pricing/document";
import { PricingDocumentPreview } from "./pricing-document-preview";
import Link from "next/link";
import { Button, buttonClass } from "./ui/button";
import { PricingDocPaper } from "./pricing-doc-paper";
import { PricingProductPicker } from "./pricing-product-picker";
import { PricingInfoPanel } from "./pricing-info-panel";
import { PricingStartGallery } from "./pricing-start-gallery";
import { applyPreset, type DocumentPreset } from "@/domains/pricing/document-presets";
import { PricingDocumentSheets } from "./pricing-document-sheets";
import { importDocumentExcelRows, parseDocumentExcelRows } from "@/domains/pricing/document-excel";
import { customerErpCode } from "@/domains/product/customer-erp-code";
import type { LeadDocumentContext } from "@/application/pricing/document-entry";
import { PricingLeadDocumentShare } from "./pricing-lead-document-share";
import { reviewDocumentExtension, publishDocumentExtension, readDocumentExtensionCatalog, readDocumentExtensionPolicy, type ExtensionPolicy, type ExtensionMode, type ExtensionReview } from "@/lib/pricing/document-extension-client";
import { PricingDocumentExtensionChoice, PricingDocumentExtensionReport } from "./pricing-document-extension";
import { Dialog } from "./ui/dialog";
import { useConfirm, usePrompt } from "./ui/confirm-dialog";
import { countDocumentTaxMismatches, reviewDocumentTaxes } from "@/domains/pricing/document-tax";
import { Notice } from "./ui/notice";
import { PricingPromotionBasket } from "./pricing-promotion-basket";

const box = "rounded border border-slate-300 px-3 py-2";
const hiddenVersionsKey = (companyId: string, documentId: string) => `maju:pricing-document-hidden-versions:${companyId}:${documentId}`;
function readHiddenVersions(companyId: string, documentId: string) {
  try {
    const saved = JSON.parse(localStorage.getItem(hiddenVersionsKey(companyId, documentId)) || "[]");
    return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}
function saveHiddenVersions(companyId: string, documentId: string, ids: string[]) {
  try { localStorage.setItem(hiddenVersionsKey(companyId, documentId), JSON.stringify(ids)); } catch { /* 개인 브라우저 설정을 저장할 수 없으면 현재 화면에서만 유지 */ }
}
type Profile = {
  revision: number;
  content: { companyName: string; businessType: string; contact: string; footer: string };
};
export function PricingDocumentsWorkspace({
  companyId,
  manager,
  storeLinksEnabled = false,
  initialStartKind,
  leadContext,
  sharingEnabled = false,
  publicSharingAvailable = false,
  salesLinkUrl,
  promotionAudienceEnabled = false,
  extensionEnabled = false,
  footerFormattingEnabled = false,
  offlineFlyerEnabled = false,
  vatEnabled = false,
}: {
  companyId: string;
  manager: boolean;
  storeLinksEnabled?: boolean;
  initialStartKind?: DocumentKind;
  leadContext?: LeadDocumentContext;
  sharingEnabled?: boolean;
  publicSharingAvailable?: boolean;
  /** 회사 영업 링크. 있으면 미리보기 QR이 "영업 QR 넣기" 한 번으로 바뀐다. */
  salesLinkUrl?: string;
  promotionAudienceEnabled?: boolean;
  extensionEnabled?: boolean;
  footerFormattingEnabled?: boolean;
  offlineFlyerEnabled?: boolean;
  vatEnabled?: boolean;
}) {
  const { confirm, confirmDialog } = useConfirm();
  const { prompt, promptDialog } = usePrompt();
  const [docs, setDocs] = useState<DocumentDraft[]>([]),
    [total, setTotal] = useState(0),
    [page, setPage] = useState(1),
    [search, setSearch] = useState("");
  const [draft, setDraft] = useState<DocumentDraft | null>(null),
    [dirty, setDirty] = useState(false),
    [versions, setVersions] = useState<DocumentVersion[]>([]),
    [hiddenVersionIds, setHiddenVersionIds] = useState<string[]>([]),
    [preview, setPreview] = useState<DocumentVersion | null>(null),
    [openPublicQr, setOpenPublicQr] = useState(false),
    [fontScale, setFontScale] = useState(1);
  const [publishReview, setPublishReview] = useState<{ id: string; companyId: string; prices: ReviewPrices | null } | null>(null);
  const currentDraft = useRef(draft);
  currentDraft.current = draft;
  const documentId = draft?.id;
  useEffect(() => setHiddenVersionIds(documentId ? readHiddenVersions(companyId, documentId) : []), [companyId, documentId]);
  const [catalog, setCatalog] = useState<CatalogChoice[]>([]),
    [catalogQuery, setCatalogQuery] = useState(""),
    [catalogInput, setCatalogInput] = useState(""),
    [catalogPage, setCatalogPage] = useState(1),
    [catalogTotal, setCatalogTotal] = useState(0);
  const [promotions, setPromotions] = useState<Promotion[]>([]),
    [profile, setProfile] = useState<Profile>({
      revision: 0,
      content: { companyName: "", businessType: "", contact: "", footer: "" },
    });
  const [promotionBasketKind, setPromotionBasketKind] = useState<Promotion["badge"] | null>(null);
  const [error, setError] = useState(""),
    [publishedLink, setPublishedLink] = useState<DocumentVersion | null>(null),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [tab, setTab] = useState("documents");
  const [view, setView] = useState<"list" | "editor">("list");
  const [extensionChoice, setExtensionChoice] = useState<(DocumentDraft & { extensionPolicy: ExtensionPolicy }) | null>(null);
  const [extension, setExtension] = useState<{ mode: ExtensionMode; initial: ExtensionReview; policy: ExtensionPolicy } | null>(null);
  const [extensionReview, setExtensionReview] = useState<ExtensionReview | null>(null);
  const extensionRetry = useRef<string | null>(null);
  const [orderFooterAvailable, setOrderFooterAvailable] = useState(false);
  const [qrDisplayAvailable, setQrDisplayAvailable] = useState(false);
  const zeroPriceCount = view === "editor" && tab === "documents" && draft?.content.kind === "sheet" ? draft.content.lines.filter(line => line.price === 0).length : 0;
  const [taxMismatchCount, setTaxMismatchCount] = useState(0);
  /* 11/4: 같은 데이터를 문서(A4 종이)로 보거나 표로 봅니다. 기본은 문서 보기. */
  const [docView, setDocView] = useState<"doc" | "table">("doc"),
    [autoPrint, setAutoPrint] = useState(false),
    [starting, setStarting] = useState<DocumentKind | null>(initialStartKind ?? null),
    [picked, setPicked] = useState<Set<string>>(new Set());
  const lineKey = (l: PrintLine) => `${l.productId}:${l.promotionId}`;
  // 11/4: 왼쪽 메뉴 '행사·템플릿'·'인쇄 기본값'에서 바로 열기(?tab=library|profile)
  const requestedTab = useSearchParams()?.get("tab") || "";
  useEffect(() => {
    if (!initialStartKind && (requestedTab === "profile")) { setTab(requestedTab); setView("editor"); }
    else { setTab("documents"); setView("list"); }
  }, [requestedTab, initialStartKind]);
  const [bulkMargin, setBulkMargin] = useState("12"),
    [baselines, setBaselines] = useState<Record<string, number>>({});
  const excelInput = useRef<HTMLInputElement>(null);
  const draggedLine = useRef<number | null>(null);
  const commonExtension = extension?.policy.canAddProducts === false;
  const read = useCallback(
    <T,>(action: string, payload: Record<string, unknown> = {}) => {
      if (extension && action === "catalog") {
        if (commonExtension) return Promise.reject(new Error("회사 공용 단가표는 새 품목·가격을 조회하지 않고 기존 게시 가격 그대로 연장합니다."));
        if (!draft) return Promise.reject(new Error("연장할 문서를 다시 선택해 주세요."));
        return readDocumentExtensionCatalog(companyId, { id: draft.id, expected: draft.revision, mode: extension.mode }, payload).then(result => result as T);
      }
      return documentRequest<T>(companyId, action, payload).then(r => {
        setQrDisplayAvailable(r.qrDisplayAvailable === true);
        setOrderFooterAvailable(r.orderFooterAvailable === true);
        return r.result;
      });
    },
    [companyId, extension?.mode, commonExtension, draft?.id, draft?.revision],
  );
  const loadList = useCallback(async () => {
    const r = await read<{ items: DocumentDraft[]; total: number }>("list", {
      page,
      search,
    });
    setDocs(r.items);
    setTotal(r.total);
  }, [read, page, search]);
  const [libraryReady, setLibraryReady] = useState(false);
  const startSheet = useSearchParams()?.get("startSheet") === "products";
  const sheetStarted = useRef(false);
  const loadLibrary = useCallback(async () => {
    const [p, h] = await Promise.all([
      read<Promotion[]>("promotions"),
      read<Profile>("profile"),
    ]);
    setPromotions(p);
    setProfile(h);
    setLibraryReady(true);
    return p;
  }, [read]);
  async function task(action: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    setPublishedLink(null);
    setMessage("");
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : "처리하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    let active = true;
    setBusy(true);
    void loadList()
      .catch((e) => {
        if (active)
          setError(
            e instanceof Error ? e.message : "목록을 불러오지 못했습니다.",
          );
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [loadList]);
  useEffect(() => {
    void loadLibrary().catch((e) =>
      setError(
        e instanceof Error ? e.message : "기본값을 불러오지 못했습니다.",
      ),
    );
  }, [loadLibrary]);
  // CC-35-2: 새 탭에서 행사를 등록하고 돌아오면(창에 다시 들어올 때) 행사 목록을 자동으로 다시 읽는다.
  useEffect(() => {
    const refresh = () => { void loadLibrary().catch(() => undefined); };
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [loadLibrary]);
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);
  const taxReviewKey = draft?.content.lines.map(line => `${line.productId}:${line.taxType}`).join("|") ?? "";
  useEffect(() => {
    if (commonExtension || !draft || draft.archivedAt || !taxReviewKey) { setTaxMismatchCount(0); return; }
    let active = true;
    const ids = Array.from(new Set(draft.content.lines.map(line => line.productId)));
    const batches = Array.from({ length: Math.ceil(ids.length / 100) }, (_, index) => ids.slice(index * 100, index * 100 + 100));
    void Promise.all(batches.map(productIds => read<{ items: CatalogChoice[] }>("catalog", { productIds })))
      .then(results => { if (active) setTaxMismatchCount(countDocumentTaxMismatches(draft.content.lines, results.flatMap(result => result.items))); })
      .catch(() => { if (active) setTaxMismatchCount(0); });
    return () => { active = false; };
  }, [draft?.id, read, commonExtension, taxReviewKey]);
  function change(content: DocumentContent) {
    if (commonExtension) { setError("회사 공용 단가표는 기존 게시 가격과 품목을 유지합니다. 기간을 바꾸려면 목록에서 연장을 다시 시작해 주세요."); return; }
    if (draft && !draft.archivedAt) {
      setExtensionReview(null);
      extensionRetry.current = null;
      setDraft({ ...draft, content });
      setDirty(true);
      setPreview(null);
    }
  }
  function rows(lines: PrintLine[]) {
    if (draft) change({ ...draft.content, lines });
  }
  // CC-20: "행사·임박 자동 포함"을 켠 문서는 진행 중인 행사·임박을 빠짐없이 넣는다(이미 넣은 줄·찾지 못한 상품은 건너뜀).
  const autoPromos = draft?.content.display?.autoPromos === true;
  const autoTried = useRef(new Set<string>());
  useEffect(() => {
    if (commonExtension || !draft || draft.archivedAt || !autoPromos) return;
    const day = koreaDay();
    const missing = promotions.filter((p) => day >= p.startsOn && day <= p.endsOn && p.stock !== 0 && (draft.content.kind === "quote" || p.allowSheet)
      && !draft.content.lines.some((l) => l.promotionId === p.id) && !autoTried.current.has(`${draft.id}:${p.id}`));
    if (!missing.length) return;
    missing.forEach((p) => autoTried.current.add(`${draft.id}:${p.id}`));
    void read<{ items: CatalogChoice[] }>("catalog", { productIds: missing.map((p) => p.productId) }).then((r) => {
      const byId = new Map(r.items.map((item) => [item.id, item]));
      const added = missing.flatMap((p) => { const item = byId.get(p.productId); return item ? [{ p, item }] : []; });
      if (!added.length) return;
      setBaselines((previous) => ({ ...previous, ...Object.fromEntries(added.map(({ p, item }) => [p.productId, item.price])) }));
      change({ ...draft.content, lines: [...draft.content.lines, ...added.map(({ p, item }) => ({ ...lineFromCatalog(item), displayName: p.displayName, price: p.price, promotionId: p.id, startsOn: p.startsOn, endsOn: p.endsOn, remaining: p.stock, badge: p.badge, taxType: p.taxType, ...(draft.content.priceContract === FIXED_PROMOTION_PRICE_CONTRACT ? { priceIncludesTax: true } : {}) }))] });
    }).catch((e) => setError(e instanceof Error ? e.message : "행사·임박을 자동으로 넣지 못했습니다."));
  }, [draft, autoPromos, promotions, commonExtension]); // eslint-disable-line react-hooks/exhaustive-deps
  function discard() {
    // shared-ui-exception: 링크·버튼·드롭다운이 공유하는 동기식 이탈 차단 계약
    return !dirty || window.confirm("저장하지 않은 변경을 버리고 이동할까요?");
  }
  // CC-18: 마진 설정의 "이 판매가로 단가표 만들기"에서 넘어온 상품으로 새 단가표를 시작한다(가격은 현재 회사 가격 규칙으로 다시 불러옴).
  useEffect(() => {
    if (!startSheet || !libraryReady || sheetStarted.current) return;
    sheetStarted.current = true;
    void (async () => {
      try {
        const raw = sessionStorage.getItem("maju:new-sheet-product-ids");
        sessionStorage.removeItem("maju:new-sheet-product-ids");
        const handoff = JSON.parse(raw || "null") as { ids?: unknown; label?: unknown } | null;
        const ids = Array.isArray(handoff?.ids) ? handoff.ids.filter((id): id is string => typeof id === "string" && isId(id)).slice(0, MAX_DOCUMENT_LINES) : [];
        if (!ids.length) throw new Error("담을 품목을 찾지 못했습니다. 마진 설정에서 다시 시작해 주세요.");
        const byId = new Map<string, CatalogChoice>();
        for (let start = 0; start < ids.length; start += 100) {
          const r = await read<{ items: CatalogChoice[] }>("catalog", { productIds: ids.slice(start, start + 100) });
          for (const item of r.items) byId.set(item.id, item);
        }
        const lines = ids.flatMap((id) => (byId.has(id) ? [lineFromCatalog(byId.get(id)!)] : []));
        if (!lines.length) throw new Error("활성 상품·노출 상품명 설정을 확인해 주세요.");
        const label = typeof handoff?.label === "string" ? handoff.label.trim().slice(0, 60) : "";
        create("sheet", { ...blankContent("sheet"), title: label ? `${label} 단가표` : "단가표", lines });
        const skipped = ids.length - lines.length;
        setMessage(`${lines.length}개 품목을 담았습니다.${skipped ? ` 노출 설정이 없는 ${skipped}개는 제외했습니다.` : ""}`);
      } catch (e) { setError(e instanceof Error ? e.message : "단가표를 시작하지 못했습니다."); }
    })();
  }, [startSheet, libraryReady]); // eslint-disable-line react-hooks/exhaustive-deps
  function blankContent(kind: DocumentKind): DocumentContent {
    return {
      kind,
      title: kind === "sheet" ? "단가표" : "식자재 견적서",
      companyName: profile.content.companyName,
      industry: profile.content.businessType,
      contact: profile.content.contact,
      footer: profile.content.footer,
      recipient: leadContext?.name.slice(0, 100) || "",
      validUntil: koreaDay(new Date(Date.now() + 14 * 86400000)),
      theme: "blue",
      layout: "auto",
      showPrice: true,
      showBrand: true,
      showSpec: true,
      lines: [],
      ...(vatEnabled ? { priceContract: FIXED_PROMOTION_PRICE_CONTRACT, display: { ...parseDisplay(undefined), priceIncludesTax: true } } : {}),
    };
  }
  function startPreset(preset: DocumentPreset, kind: DocumentKind) {
    setStarting(null);
    create(kind, applyPreset(blankContent(kind), preset));
  }
  const loadPrices = useCallback(
    (ids: string[]) => read<{ items: CatalogChoice[] }>("catalog", { productIds: ids.slice(0, 100) }).then((r) => r.items),
    [read],
  );
  async function fillMissingSpecs() {
    if (!draft) return;
    const ids = Array.from(new Set(draft.content.lines.filter((line) => !(line.spec || "").trim()).map((line) => line.productId)));
    if (!ids.length) return;
    const products = await read<{ items: CatalogChoice[] }>("catalog", { productIds: ids });
    const updated = fillBlankDocumentSpecs(draft.content.lines, products.items);
    rows(updated);
    setMessage(`원장 규격 ${updated.filter((line, index) => (line.spec || "").trim() && !(draft.content.lines[index].spec || "").trim()).length}개를 채웠습니다. 확인 후 저장해 주세요.`);
  }
  const quickSearch = useCallback(
    (query: string) => read<{ items: CatalogChoice[]; total: number }>("catalog", { search: query, page: 1 }).then((r) => r.items),
    [read],
  );
  const loadStartDocuments = useCallback(
    () => read<{ items: DocumentDraft[]; total: number }>("list", { page: 1, search: "" }).then((r) => r.items),
    [read],
  );
  function create(kind: DocumentKind, content?: DocumentContent) {
    if (!discard()) return;
    setExtension(null); setExtensionReview(null); extensionRetry.current = null;
    const basis: Record<string, number> = {};
    for (const l of content?.lines || []) basis[l.productId] = l.price;
    setBaselines(basis);
    setDraft({
      id: crypto.randomUUID(),
      revision: 0,
      updatedAt: "",
      content: content
        ? { ...structuredClone(content), kind, recipient: leadContext?.name.slice(0, 100) ?? content.recipient }
        : blankContent(kind),
    });
    setDirty(true);
    setPreview(null);
    setVersions([]);
    setTab("documents");
    setView("editor");
    setTab("documents");
  }
  async function select(d: DocumentDraft) {
    if (!discard()) return;
    setExtension(null); setExtensionReview(null); extensionRetry.current = null;
    setVersions([]);
    setDraft(structuredClone(d));
    setDirty(false);
    setPreview(null);
    setVersions((await read<DocumentVersion[]>("versions", { id: d.id })).filter(v => v.documentId === d.id));
    const products = await read<{ items: CatalogChoice[] }>("catalog", {
      productIds: Array.from(new Set(d.content.lines.map((l) => l.productId))),
    });
    const basis: Record<string, number> = {};
    for (const p of products.items) basis[p.id] = p.price;
    setBaselines(basis);
    setView("editor");
    setTab("documents");
  }
  async function save(): Promise<DocumentDraft | null> {
    if (!draft || draft.archivedAt) return null;
    const content = parseDocument(draft.content);
    const r = await documentRequest<DocumentDraft>(
      companyId,
      extension ? "extension-save" : "save",
      { id: draft.id, expected: draft.revision, content, ...(extension ? { mode: extension.mode } : {}) },
      true,
    );
    setDraft(r.result);
    setDirty(false);
    setMessage("초안을 저장했습니다.");
    await loadList();
    return r.result;
  }
  async function checkSheet(alwaysOpen = false) {
    if (!draft || busy || !editable) return;
    if (checkBeforePublish) {
      const prices = await fetchDocumentPrices(companyId).catch(() => null);
      if (currentDraft.current !== draft) throw new Error("문서가 변경됐습니다. 다시 점검해 주세요.");
      if (alwaysOpen || !prices || !draft.content.lines.some(line => line.visible) || reviewSheetLines(draft.content.lines, prices).some(row => row.needsReview)) {
        setPublishReview({ id: draft.id, companyId, prices });
        return;
      }
    }
    if (dirty) await saveAndPublish();
    else await publish();
  }

  // 12/27 대표 "초안을 왜 저장해야 해?": 저장 안 된 변경이 있으면 한 번에 저장 → 그 저장본으로 확정(저장 실패면 확정 안 함).
  async function saveAndPublish() {
    const saved = await save();
    if (saved) await publish(saved);
  }
  async function refreshTaxes() {
    const source = currentDraft.current;
    if (!source || source.archivedAt) return;
    const ids = Array.from(new Set(source.content.lines.map(line => line.productId)));
    const batches = Array.from({ length: Math.ceil(ids.length / 100) }, (_, index) => ids.slice(index * 100, index * 100 + 100));
    const [catalogs, offers] = await Promise.all([
      Promise.all(batches.map(productIds => read<{ items: CatalogChoice[] }>("catalog", { productIds }))),
      read<Promotion[]>("promotions"),
    ]);
    if (currentDraft.current !== source) throw new Error("편집 내용이 바뀌었습니다. 현재 세금 구분 반영을 다시 눌러 주세요.");
    const review = reviewDocumentTaxes(source.content.lines, catalogs.flatMap(result => result.items), offers);
    if (!review.changed) { setMessage("현재 상품·행사와 세금 구분이 같습니다."); return; }
    if (!(await confirm({ title: "현재 세금 구분 반영", body: `면세로 ${review.toExempt}개·과세로 ${review.toTaxable}개를 바꿉니다. 저장 단가와 기존 발행본은 유지됩니다. 변경 후 초안을 저장해야 적용됩니다.`, confirmLabel: "초안에 반영", tone: "default" }))) return;
    if (currentDraft.current !== source) throw new Error("편집 내용이 바뀌었습니다. 현재 세금 구분 반영을 다시 눌러 주세요.");
    change({ ...source.content, lines: review.lines });
    setMessage(`${review.changed}개 품목의 세금 구분을 초안에 반영했습니다. 확인 후 초안을 저장해 주세요. 기존 발행본은 유지됩니다.`);
  }
  async function publish(savedDraft?: DocumentDraft) {
    const target = savedDraft ?? draft;
    if (!target || target.archivedAt || (!savedDraft && dirty)) return;
    if (extension) {
      const review = await reviewDocumentExtension(companyId, { id: target.id, expected: target.revision,
        mode: extension.mode, validUntil: target.content.validUntil, stage: "review", content: target.content });
      setExtensionReview(review);
      extensionRetry.current = crypto.randomUUID();
      return;
    }
    const r = await documentRequest<DocumentVersion>(
      companyId,
      "publish",
      { id: target.id, expected: target.revision },
      true,
    );
    // 11/4: 확정 후 미리보기 창을 자동으로 띄우지 않습니다(필요할 때 '미리보기·인쇄' 또는 버전 미리보기).
    setPublishReview(null);
    setVersions(await read<DocumentVersion[]>("versions", { id: target.id }));
    setPublishedLink(r.result);
    setMessage(`버전 ${r.result.version}을 확정했습니다. 아래 '버전 ${r.result.version} 미리보기'에서 인쇄할 수 있습니다.${leadContext ? " 작성·게시만 완료됐으며 리드에게 전달하지 않았습니다." : ""}`);
  }
  useEffect(() => {
    if (commonExtension) return;
    let active = true;
    void read<{ items: CatalogChoice[]; total: number }>("catalog", {
      search: catalogQuery,
      page: catalogPage,
    })
      .then((r) => {
        if (active) {
          setCatalog(r.items);
          setCatalogTotal(r.total);
        }
      })
      .catch((e) => {
        if (active)
          setError(
            e instanceof Error ? e.message : "품목을 불러오지 못했습니다.",
          );
      });
    return () => {
      active = false;
    };
  }, [read, commonExtension, catalogQuery, catalogPage]);
  function add(items: CatalogChoice[]) {
    if (!draft) return;
    setBaselines((previous) => {
      const next = { ...previous };
      for (const i of items) next[i.id] = i.price;
      return next;
    });
    const keys = new Set(
      draft.content.lines.map((l) => `${l.productId}:${l.promotionId}`),
    );
    const appended = items
      .filter((i) => !keys.has(`${i.id}:null`))
      .map(lineFromCatalog);
    if (draft.content.lines.length + appended.length > MAX_DOCUMENT_LINES)
      throw new Error(`문서당 최대 ${MAX_DOCUMENT_LINES}개 품목을 담을 수 있습니다.`);
    rows([...draft.content.lines, ...appended]);
  }
  // 폴더 끌어 담기: 이미 담긴 상품은 건너뛰고 100개씩 가격을 불러와 한 번에 담는다.
  async function addByIds(ids: string[]) {
    const have = new Set(draft?.content.lines.map((l) => l.productId));
    const todo = ids.filter((id) => !have.has(id));
    const choices: CatalogChoice[] = [];
    for (let start = 0; start < todo.length; start += 100) choices.push(...await loadPrices(todo.slice(start, start + 100)));
    if (choices.length) add(choices);
  }
  // 여러 행사를 한 번에 담는다(rows()를 한 번만 불러야 앞서 담은 줄이 덮어써지지 않는다).
  async function addPromotions(list: Promotion[]) {
    if (!draft) throw new Error("먼저 문서를 작성해 주세요.");
    const todo = list.filter((p) => !draft.content.lines.some((l) => l.promotionId === p.id));
    if (draft.content.kind === "sheet" && todo.some((p) => !p.allowSheet))
      throw new Error("이 행사는 견적서에만 넣을 수 있습니다.");
    if (!todo.length) return;
    const r = await read<{ items: CatalogChoice[] }>("catalog", {
      productIds: todo.map((p) => p.productId),
    });
    const found = todo.flatMap((p) => { const item = r.items.find((x) => x.id === p.productId); return item ? [{ p, item }] : []; });
    if (!found.length) throw new Error("행사 상품을 확인해 주세요.");
    setBaselines((previous) => ({
      ...previous,
      ...Object.fromEntries(found.map(({ p, item }) => [p.productId, item.price])),
    }));
    rows([
      ...draft.content.lines,
      ...found.map(({ p, item }) => ({
        ...lineFromCatalog(item),
        displayName: p.displayName,
        price: p.price,
        promotionId: p.id,
        startsOn: p.startsOn,
        endsOn: p.endsOn,
        remaining: p.stock,
        badge: p.badge,
        taxType: p.taxType,
        ...(draft.content.priceContract === FIXED_PROMOTION_PRICE_CONTRACT ? { priceIncludesTax: true } : {}),
      })),
    ]);
    setTab("documents");
  }
  const addPromotion = (p: Promotion) => addPromotions([p]);
  useEffect(() => { setPicked(new Set()); }, [draft?.id]);
  function bulkRows(update: (line: PrintLine) => PrintLine | null) {
    if (!draft) return;
    rows(draft.content.lines.flatMap((l) => {
      if (!picked.has(lineKey(l))) return [l];
      const next = update(l);
      return next ? [next] : [];
    }));
  }
  async function applyMargin(index?: number, only?: Set<string>) {
    if (!draft || !draft.content.lines.length) return;
    if (extension) throw new Error("연장 중 마진 변경은 아직 지원하지 않습니다. 단가를 직접 수정한 뒤 서버 가격을 다시 확인해 주세요.");
    const ids = Array.from(
      new Set(
        draft.content.lines
          .filter((l) => !l.promotionId)
          .map((l) => l.productId),
      ),
    );
    const r = await read<{ items: CatalogChoice[] }>("catalog", {
      productIds: ids,
    });
    const byId = new Map(r.items.map((i) => [i.id, i]));
    const entered =
      index === undefined
        ? bulkMargin
        : await prompt({ title: "이 품목 마진율", label: "마진율(매입가 대비) 0~1000%", defaultValue: bulkMargin, required: true, confirmLabel: "적용" });
    if (entered === null) return;
    const rate = Number(entered);
    rows(
      draft.content.lines.map((l, i) => {
        if (l.promotionId || (index !== undefined && i !== index) || (only && !only.has(lineKey(l)))) return l;
        const item = byId.get(l.productId);
        if (item?.cost === undefined)
          throw new Error("매입가 확인 권한이 필요합니다.");
        return withMargin(l, item.cost, rate);
      }),
    );
  }
  function move(i: number, delta: number) {
    if (!draft) return;
    const next = [...draft.content.lines],
      j = i + delta;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    rows(next);
  }
  function dropLine(target: number) {
    if (!draft || draggedLine.current === null) return;
    const source = draggedLine.current;
    draggedLine.current = null;
    if (source === target) return;
    const next = [...draft.content.lines];
    next.splice(target, 0, next.splice(source, 1)[0]);
    rows(next);
  }
  async function refreshPreview(selected: DocumentVersion) {
    if (selected.id.startsWith("preview-")) return withLivePromotions(selected, await read<Promotion[]>("promotions"));
    const list = await read<DocumentVersion[]>("versions", { id: selected.documentId });
    const found = list.find(v => v.id === selected.id);
    if (!found) throw new Error("버전을 다시 선택해 주세요.");
    return refreshedDocumentVersion(selected, found);
  }
  async function exportLines(selected?: DocumentVersion) {
    if (!draft && !selected) return;
    const XLSX = await import("xlsx");
    let sheet, title: string;
    if (selected) {
      const output = documentOutput(await refreshPreview(selected));
      sheet = XLSX.utils.json_to_sheet(output.lines.map(line => ({
        "품목명": line.displayName, "규격": line.spec, "단위": line.unit, "판매가": line.price,
        "과세": line.taxType === "taxable" ? "과세" : "면세",
      })));
      title = `${output.title}-v${selected.version}`;
    } else {
      const content = draft!.content;
      const ids = Array.from(new Set(content.lines.map(line => line.productId)));
      const current = await read<{ items: CatalogChoice[] }>("catalog", { productIds: ids });
      const codes = new Map(current.items.map(item => [item.id, customerErpCode(item.productCode)]));
      sheet = XLSX.utils.json_to_sheet(content.lines.map(line => ({
        "ERP 코드": codes.get(line.productId) || "", "품목명": line.displayName,
        "규격": line.spec, "단위": line.unit, "판매가": line.price,
        "과세": line.taxType === "taxable" ? "과세" : line.taxType === "exempt" ? "면세" : "확인 필요",
      })));
      title = content.title || "품목";
    }
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, "품목");
    const data = XLSX.write(workbook, { type: "array", bookType: "xlsx" });
    const url = URL.createObjectURL(new Blob([data], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = `${title}.xlsx`; anchor.click();
    URL.revokeObjectURL(url);
  }
  async function importLines(file: File) {
    if (!draft) return;
    const XLSX = await import("xlsx");
    const buffer = await file.arrayBuffer();
    const workbook = file.name.toLocaleLowerCase().endsWith(".csv")
      ? XLSX.read(decodeCsvText(buffer), { type: "string" })
      : XLSX.read(buffer, { type: "array" });
    const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[workbook.SheetNames[0]], { defval: "", raw: false });
    const imported = parseDocumentExcelRows(raw);
    const codes = imported.map((row) => row.code).filter(Boolean);
    const found = new Map(catalog.map((item) => [item.id, item]));
    if (codes.length) {
      const result = await read<{ items: CatalogChoice[] }>("catalog", { productCodes: codes });
      for (const item of result.items) found.set(item.id, item);
    }
    const names = Array.from(new Set(imported.map((row) => row.name).filter(Boolean)));
    for (const name of names) {
      const result = await read<{ items: CatalogChoice[] }>("catalog", { search: name, page: 1 });
      for (const item of result.items) found.set(item.id, item);
    }
    const result = importDocumentExcelRows(imported, Array.from(found.values()), draft.content.lines);
    if (result.added.length) rows([...draft.content.lines, ...result.added]);
    setMessage(`${result.added.length}개 품목을 담았습니다.${result.unmatched.length ? ` 연결되지 않은 ${result.unmatched.length}개: ${result.unmatched.slice(0, 5).join(", ")}` : ""}`);
  }
  async function openPublishedPreview(version: DocumentVersion, publicQr = false) {
    const current = await read<DocumentVersion[]>("versions", { id: version.documentId });
    const selected = current.find(item => item.id === version.id);
    if (!selected) throw new Error("버전을 찾을 수 없습니다. 문서를 다시 열어 주세요.");
    setAutoPrint(false);
    setOpenPublicQr(publicQr);
    setPreview(selected);
  }
  const openPreview = (print: boolean) => {
    if (!draft) return;
    setOpenPublicQr(false);
    void task(async () => {
                        const content = parseDocument(draft.content),
                          p = await read<Promotion[]>("promotions");
                        setAutoPrint(print);
                        setPreview(
                          withLivePromotions(
                            {
                              id: `preview-${draft.id}`,
                              documentId: draft.id,
                              version: 0,
                              revision: draft.revision,
                              publishedAt: new Date().toISOString(),
                              content,
                              unavailablePromotions: [],
                            },
                            p,
                          ),
                        );
                      });
  };
  const vatLocked = Boolean(draft?.content.priceContract && !vatEnabled);
  const editable = Boolean(
    draft && !draft.archivedAt && !vatLocked && (draft.content.kind === "quote" || manager),
  );
  const checkBeforePublish = manager && draft?.content.kind === "sheet" && !extension;
  const publishDisabled = busy || !editable || !draft || (dirty
    ? !checkBeforePublish && draft.content.lines.some(line => line.taxType === "unknown") : !draft.revision);
  const latestPublished = versions.reduce<DocumentVersion | null>((latest, version) =>
    !latest || version.version > latest.version ? version : latest, null);
  const unpublishedPromotionCount = draft
    ? countUnpublishedActivePromotions(draft.content, latestPublished, promotions)
    : 0;
  const previousVersions = versions.filter(version => version.id !== latestPublished?.id);
  const hiddenVersions = previousVersions.filter(version => hiddenVersionIds.includes(version.id));
  const visiblePreviousVersions = previousVersions.filter(version => !hiddenVersionIds.includes(version.id));
  function setVersionHidden(versionId: string, hidden: boolean) {
    if (!draft || versionId === latestPublished?.id) return;
    setHiddenVersionIds(current => {
      const next = hidden ? Array.from(new Set([...current, versionId])) : current.filter(id => id !== versionId);
      saveHiddenVersions(companyId, draft.id, next);
      return next;
    });
  }
  const leadNotice = leadContext ? <aside className="pricing-no-print flex flex-wrap items-center gap-2 rounded border p-3 text-sm" aria-label="리드 문서 작성 문맥">
    <p className="mr-auto">{leadContext.name} · {sharingEnabled ? "작성·게시는 전달이 아닙니다. 게시 버전으로 링크를 준비한 뒤 실제 전달을 별도로 기록해 주세요." : "작성·게시 전용입니다. 공개 링크 준비 전이며 아직 전달되지 않았습니다."}</p>
    <a className="inline-flex min-h-[44px] items-center rounded border px-3" href={leadContext.backHref} onClick={event => { if (!discard()) event.preventDefault(); }}>리드 상세로 돌아가기</a>
  </aside> : null;
  if (view === "list" && tab === "documents") return <div className="space-y-3">
    {leadNotice}
    {/* 11/4: 인쇄 기본값은 목록 위 버튼으로(편집 화면을 단순하게).  CC-35: 품목 묶음 기능은 없앴다. */}
    <div className="flex flex-wrap justify-end gap-2">
      <button className="maju-button-secondary min-h-11 w-full px-3 text-sm sm:h-9 sm:min-h-0 sm:w-auto sm:text-xs" onClick={() => { setTab("profile"); setView("editor"); }} type="button">인쇄 기본값</button>
    </div>
    <PricingDocumentSheets companyId={companyId} manager={manager}
      onCreate={(kind, items) => {
        if (!items) { setStarting(kind); return; }
        create("sheet", { ...blankContent("sheet"), lines: items.map(lineFromCatalog) });
      }} onOpen={select}
      onExtend={extensionEnabled ? document => void task(async () => {
        const published = (await read<DocumentVersion[]>("versions", { id: document.id })).filter(v => v.documentId === document.id)
          .sort((a, b) => b.version - a.version)[0];
        if (!published) throw new Error("게시한 문서만 연장할 수 있습니다. 먼저 문서를 게시해 주세요.");
        const policy = await readDocumentExtensionPolicy(companyId, document.id);
        setExtensionChoice({ ...document, content: published.content, extensionPolicy: policy });
      }) : undefined}
      onCopy={(document) => create(document.content.kind, document.content)} />
    {extensionChoice && <PricingDocumentExtensionChoice policy={extensionChoice.extensionPolicy} validUntil={extensionChoice.content.validUntil} busy={busy} error={error}
      onClose={() => { if (!busy) setExtensionChoice(null); }} onContinue={(mode, validUntil) => void task(async () => {
        if (!extensionChoice.extensionPolicy.allowedModes.includes(mode)) throw new Error("이 문서에서 사용할 수 없는 연장 방식입니다. 문서를 다시 선택해 주세요.");
        const review = await reviewDocumentExtension(companyId, { id: extensionChoice.id, expected: extensionChoice.revision, mode, validUntil, stage: "start" });
        if (extensionChoice.extensionPolicy.canAddProducts) await select(extensionChoice);
        else {
          setVersions(await read<DocumentVersion[]>("versions", { id: extensionChoice.id }));
          setBaselines({}); setView("editor"); setTab("documents");
        }
        setDraft({ ...extensionChoice, content: review.content }); setDirty(true);
        setExtension({ mode, initial: review, policy: extensionChoice.extensionPolicy }); setExtensionChoice(null);
      })} />}
    {error ? <p className="rounded border border-rose-300 bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p> : null}
    {starting ? <PricingStartGallery kind={starting} loadDocuments={loadStartDocuments} manager={manager} onBlank={(kind) => { setStarting(null); create(kind); }} onClose={() => setStarting(null)} onCopy={(document, kind) => { setStarting(null); create(kind, document.content); }} onPreset={startPreset} /> : null}
  </div>;
  return (
    <div className="min-w-0 max-w-full space-y-5 overflow-x-clip" aria-busy={busy}>
      {confirmDialog}
      {promptDialog}
      {vatLocked ? <Notice kind="error">포함 행사 가격 문서 편집이 꺼져 있습니다. 관리자에게 설정을 확인해 주세요. 기존 발행본은 미리보기에서 확인할 수 있습니다.</Notice> : null}
      {leadNotice}
      {extension && draft && <aside className="space-y-3 rounded border p-3" aria-label="약속가 연장 편집">
        <p>{commonExtension ? "회사 공용 단가표: 기존 일반·행사 가격 그대로 기간만 연장합니다. 최신가 재계산·새 품목 추가·가격 수정은 사용할 수 없습니다. 선택한 기간을 확인하고 초안을 저장해 주세요." : (extension.mode === "keep" ? "약속가 그대로 연장" : "최신 가격으로 연장") + " · 기존 편집기에서 품목·직접 단가·순서·숨김·유효기간을 수정한 뒤 저장하고 게시 전 요약을 확인해 주세요."}</p>
        <p>{commonExtension ? "아래는 기존 게시 가격 확인 결과입니다. 선택한 새 유효기간과 함께 확인해 주세요." : "아래는 마지막 가격 확인 결과입니다. 편집 후 다시 확인해 주세요."}</p>
        <Button className="min-h-[52px]" disabled={busy} onClick={() => void task(async () => {
          const review = await reviewDocumentExtension(companyId, { id: draft.id, expected: draft.revision, mode: extension.mode,
            validUntil: draft.content.validUntil, stage: "review", content: draft.content });
          setExtension({ ...extension, initial: review });
        })}>편집 내용 가격 확인</Button>
        <PricingDocumentExtensionReport review={extension.initial} publishedPrices={commonExtension} />
      </aside>}
      {extensionReview && extension && draft && <Dialog title="연장 게시 확인" fullScreenOnMobile onClose={() => { if (!busy) setExtensionReview(null); }}>
        {error && <p role="alert">{error}</p>}
        <PricingDocumentExtensionReport review={extensionReview} publishedPrices={commonExtension} />
        <p>새 게시본이 새 약속가가 됩니다. 같은 링크와 기존 게시 기록을 유지합니다.</p>
        <Button className="min-h-[52px]" disabled={busy} onClick={() => void task(async () => {
          if (!extensionRetry.current) return;
          const version = await publishDocumentExtension(companyId, { id: draft.id, expected: draft.revision,
            mode: extension.mode, token: extensionReview.token, idempotencyKey: extensionRetry.current });
          setVersions(await read<DocumentVersion[]>("versions", { id: draft.id }));
          setPublishedLink(version);
          setMessage(`버전 ${version.version} 연장 게시 완료 · 같은 링크 유지 · 연장 방법 기록 완료`);
          setExtensionReview(null); setExtension(null); extensionRetry.current = null;
        })}>새 약속가로 게시</Button>
      </Dialog>}
      {/* 화면 고정 줄은 앱 상단 줄 하나만 둔다. 이 줄까지 top-0에 고정하면 스크롤 때 페이지 제목을 덮는다(대표 11/10). */}
      <header className="pricing-no-print -mx-1 border-b border-slate-200 bg-white px-1 py-2">
        {draft && tab === "documents" ? (
          <>
            <Toolbar
              className="max-sm:[&>div]:basis-full max-sm:[&>div]:w-full max-sm:[&_button]:shrink-0 max-sm:[&_button]:whitespace-nowrap"
              left={<>
                <Button onClick={() => { if (discard()) { setView("list"); setTab("documents"); void loadList(); } }} type="button" variant="outline">← 문서 목록</Button>
                <input aria-label="문서 제목" className="h-9 min-w-[120px] flex-1 rounded-md border border-transparent px-2 text-base font-bold hover:border-slate-200 focus:border-teal-400 sm:text-lg" disabled={!editable || commonExtension} maxLength={100} onChange={(e) => change({ ...draft.content, title: e.target.value })} value={draft.content.title} />
                <Badge className="max-sm:hidden">{draft.content.kind === "sheet" ? "단가표" : "작성자 전용 견적서"} · {dirty ? "저장 안 된 변경 있음" : `저장 ${draft.revision}`}</Badge>
              </>}
              center={<Tabs ariaLabel="보기 방식" items={[{ id: "doc", label: "문서" }, { id: "table", label: "표" }]} onChange={(id) => setDocView(id as "doc" | "table")} value={docView} variant="chip" />}
              right={<>
                <Button className="max-sm:hidden" disabled={busy} onClick={() => openPreview(false)} type="button" variant="outline">미리보기·인쇄</Button>
                <Button className="max-sm:hidden" disabled={busy || !editable || draft.content.lines.some((l) => l.taxType === "unknown")} onClick={() => void task(save)} type="button" variant="outline">초안 저장</Button>
                <Button disabled={publishDisabled} onClick={() => void task(() => checkSheet())} title={dirty ? "저장 안 된 변경을 저장한 뒤 그 내용으로 버전을 확정합니다" : undefined} type="button">{dirty ? "저장하고 버전 확정" : "판매가 버전 확정"}</Button>
                {publicSharingAvailable && !leadContext && !draft.archivedAt ? <Button className="max-sm:hidden" disabled={busy || !latestPublished} onClick={() => latestPublished && void task(() => openPublishedPreview(latestPublished, true))} title={latestPublished ? undefined : "판매가 버전을 확정하면 쓸 수 있습니다"} type="button" variant="outline">{latestPublished ? `공개 링크·QR · 버전 ${latestPublished.version}` : "버전 확정 후 링크 공유"}</Button> : null}
                <DropdownMenu items={[
                  { label: "미리보기·인쇄", mobileOnly: true, disabled: busy, onSelect: () => openPreview(false) },
                  { label: "초안 저장", mobileOnly: true, disabled: busy || !editable || draft.content.lines.some((l) => l.taxType === "unknown"), onSelect: () => void task(save) },
                  ...(publicSharingAvailable && !leadContext && !draft.archivedAt ? [{ label: latestPublished ? `공개 링크·QR · 버전 ${latestPublished.version}` : "공개 링크·QR (버전 확정 후)", mobileOnly: true, disabled: busy || !latestPublished, onSelect: () => latestPublished && void task(() => openPublishedPreview(latestPublished, true)) }] : []),
                  { label: docView === "doc" ? "표로 보기" : "문서로 보기", mobileOnly: true, onSelect: () => setDocView(docView === "doc" ? "table" : "doc") },
                  { label: "견적서로 복사", disabled: busy, onSelect: () => create("quote", draft.content) },
                  { label: "품목 엑셀 내보내기", disabled: busy, onSelect: () => void task(exportLines) },
                  { label: "품목 엑셀로 담기", disabled: busy || !editable, onSelect: () => excelInput.current?.click() },
                  { label: "현재 세금 구분 반영", disabled: busy || !editable || !draft.content.lines.length, onSelect: () => void task(refreshTaxes) },
                  ...(editable && draft.content.lines.some((line) => !(line.spec || "").trim()) ? [{ label: "빈 규격 원장에서 채우기", disabled: busy, onSelect: () => void task(fillMissingSpecs) }] : []),
                ]} />
                <input accept=".xlsx,.xls,.csv" className="sr-only" ref={excelInput} type="file" onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void task(() => importLines(file));
                  event.target.value = "";
                }} />
              </>}
            />
            {!leadContext && publicSharingAvailable ? <p className="mt-1 text-xs text-slate-500">공개 링크·QR은 최신 발행 버전 기준입니다.{!versions.length ? " 먼저 초안을 저장하고 판매가 버전을 확정해 주세요." : " 작성 중인 변경은 새 버전 확정 후 반영됩니다."}</p> : null}
            {latestPublished ? <div aria-label="발행 버전" className="mt-1 w-full space-y-2" role="group">
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label={`최신 버전 ${latestPublished.version}`}>
                <span className="text-sm font-semibold text-slate-600">최신 버전</span>
                <Button disabled={busy} onClick={() => void task(() => openPublishedPreview(latestPublished))} type="button" variant="outline">
                  버전 {latestPublished.version} 미리보기 · {latestPublished.publishedAt.slice(0, 10)}
                </Button>
              </div>
              {previousVersions.length ? <details>
                <summary className="cursor-pointer text-sm font-semibold text-slate-600">이전 버전 ({visiblePreviousVersions.length})</summary>
                <div className="mt-2 space-y-2">
                  {visiblePreviousVersions.map(version => <div className="flex flex-wrap items-center gap-2" key={version.id} role="group" aria-label={`이전 버전 ${version.version}`}>
                    <Button disabled={busy} onClick={() => void task(() => openPublishedPreview(version))} type="button" variant="outline">
                      버전 {version.version} 미리보기 · {version.publishedAt.slice(0, 10)}
                    </Button>
                    <Button disabled={busy} onClick={() => setVersionHidden(version.id, true)} type="button" variant="ghost">목록에서 숨기기</Button>
                  </div>)}
                  {!visiblePreviousVersions.length ? <p className="text-sm text-slate-500">표시할 이전 버전이 없습니다.</p> : null}
                </div>
              </details> : null}
              {hiddenVersions.length ? <details>
                <summary className="cursor-pointer text-sm font-semibold text-slate-600">숨긴 버전 복원 ({hiddenVersions.length})</summary>
                <div className="mt-2 space-y-2">
                  {hiddenVersions.map(version => <div className="flex flex-wrap items-center gap-2" key={version.id} role="group" aria-label={`숨긴 버전 ${version.version}`}>
                    <span className="text-sm text-slate-600">버전 {version.version} · {version.publishedAt.slice(0, 10)}</span>
                    <Button disabled={busy} onClick={() => setVersionHidden(version.id, false)} type="button" variant="outline">복원</Button>
                  </div>)}
                </div>
              </details> : null}
              <p className="text-xs text-slate-500">숨김 설정은 이 브라우저의 현재 회사·문서 목록에만 적용되며 발행 원본·공유 링크·주문은 유지됩니다.</p>
            </div> : null}
          </>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => { if (discard()) { setView("list"); setTab("documents"); void loadList(); } }} type="button" variant="outline">← 문서 목록</Button>
            <h1 className="text-xl font-bold">{tab === "profile" ? "인쇄 기본값" : "견적서·단가표"}</h1>
          </div>
        )}
      </header>
      {view === "editor" && tab === "documents" && draft && editable && checkBeforePublish && <>
        <Button type="button" variant="outline" disabled={busy || !draft.content.lines.length} onClick={() => void task(() => checkSheet(true))}>발행 전 점검</Button>
        {publishReview?.id === draft.id && publishReview.companyId === companyId && <PricingPublishReview
          key={draft.id} content={draft.content} prices={publishReview.prices} busy={busy} error={error}
          onRows={rows} onClose={() => { if (!busy) setPublishReview(null); }}
          onRefresh={() => void task(() => checkSheet(true))}
          onPublish={() => void task(dirty ? saveAndPublish : () => publish())}
        />}
      </>}
      {zeroPriceCount > 0 && <Notice kind="error">
        이 초안에 판매가가 0원인 품목이 {zeroPriceCount}개 있습니다. 확정 전에 품목별 판매가를 확인해 주세요.
      </Notice>}
      {draft && taxMismatchCount > 0 ? <Notice kind="error">
        <div className="flex flex-wrap items-center gap-2">
          <p className="mr-auto">상품 원장과 세금 구분이 다른 품목이 {taxMismatchCount}개 있습니다. 확인 후 초안에 반영하고 저장해 주세요.</p>
          <Button className="min-h-[44px]" disabled={busy || !editable} onClick={() => void task(refreshTaxes)} type="button" variant="outline">현재 세금 구분 반영</Button>
        </div>
      </Notice> : null}
      {draft && unpublishedPromotionCount > 0 ? <Notice kind="success">
        <div className="flex flex-wrap items-center gap-2">
          <p className="mr-auto">새 행사 {unpublishedPromotionCount}개가 단가표에 아직 없음 ·</p>
          <Button className="min-h-[44px]" disabled={busy || dirty || !draft.revision || !editable} onClick={() => void task(publish)} type="button">판매가 버전 확정</Button>
        </div>
      </Notice> : null}
      {draft?.archivedAt ? <p role="status" className="rounded border p-3 text-sm">보관된 문서입니다. 내용을 바꾸거나 새 버전을 발행하려면 문서 보관함에서 먼저 복원해 주세요. 기존 발행본과 주문 링크는 유지됩니다.</p> : null}
      {error && (
        <p
          role="alert"
          className="pricing-no-print rounded bg-rose-50 p-3 text-rose-800"
        >
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="pricing-no-print">
          {message}
          {manager && storeLinksEnabled && !leadContext && publishedLink && publishedLink.documentId === draft?.id && !dirty && !draft?.archivedAt && (
            <Link className={buttonClass({ variant: "outline", size: "touch", className: "mt-2 flex w-fit max-w-full" })}
              href={{ pathname: "/revenue/pricing/links", query: { companyId, documentId: publishedLink.documentId, versionId: publishedLink.id } }}>
              이 단가표로 매장 링크 만들기
            </Link>
          )}
        </p>
      )}
      {tab === "profile" && (
        <form
          className="pricing-no-print maju-section-card space-y-3 p-4"
          key={profile.revision}
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            void task(async () => {
              await documentRequest(
                companyId,
                "save-profile",
                {
                  id: companyId,
                  expected: profile.revision,
                  content: {
                    companyName: String(data.get("companyName")),
                    contact: String(data.get("contact")),
                    footer: String(data.get("footer")),
                  },
                },
                true,
              );
              await loadLibrary();
              setMessage("회사 인쇄 기본값을 저장했습니다.");
            });
          }}
        >
          <h2 className="font-bold">회사 인쇄 기본값</h2>
          {(
            [
              ["companyName", "회사명"],
              ["contact", "담당·연락처"],
              ["footer", "마감·배송·최소 주문·시세 안내"],
            ] as const
          ).map(([key, label]) => (
            <label className="block" key={key}>
              {label}
              <input
                name={key}
                disabled={!manager}
                defaultValue={profile.content[key]}
                required={key === "companyName"}
                maxLength={key === "footer" ? 400 : 100}
                className={`${box} ml-2 w-full max-w-xl`}
              />
            </label>
          ))}
          <button disabled={busy || !manager} className={box}>
            기본값 저장
          </button>
          <p className="text-sm">
            새 문서에 적용되며 이미 확정된 버전은 바뀌지 않습니다.
          </p>
        </form>
      )}
      {tab === "documents" && (
        <div className="pricing-no-print min-w-0">
          {!draft ? (
            <p className="rounded border p-8">문서를 선택하거나 새로 작성하세요.</p>
          ) : (
            commonExtension ? <PricingDocPaper content={draft.content} baselines={{}} editable={false} onContent={change} /> :
            /* 11/4: 문서 목록(왼쪽)은 목록 화면에만 두고, 편집은 가운데 품목 · 오른쪽 문서 설정 두 칸으로 단순화 */
            <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
              <div className="min-w-0 space-y-4">
                {versions.some((version) => version.content.lines.some((line) => !(line.spec || "").trim())) ? <p className="text-sm text-slate-600" role="status">기존 발행본의 규격은 그대로 유지됩니다. 초안에서 규격을 확인하고 저장한 뒤 새 버전을 확정해 공유 링크를 다시 발급해 주세요.</p> : null}
                {docView === "doc" ? (
                  <>
                    {draft.content.lines.some((l) => l.taxType === "unknown") ? <p className="rounded border border-amber-400 bg-amber-50 p-3 text-sm" role="status">과세 미확정 품목이 있습니다 — <button className="font-bold underline" onClick={() => setDocView("table")} type="button">표 보기</button>에서 과세·면세를 고른 뒤 저장해 주세요.</p> : null}
                    <div className={`grid min-w-0 items-start gap-3 ${editable ? "lg:grid-cols-[minmax(260px,340px)_minmax(0,1fr)]" : ""}`}>
                      {editable ? (
                        <PricingProductPicker
                          added={new Set(draft.content.lines.flatMap((l) => (l.promotionId ? [`promo:${l.promotionId}`] : [l.productId])))}
                          busy={busy}
                          companyId={companyId}
                          loadPrices={loadPrices}
                          manager={manager}
                          onAdd={(items) => void task(async () => add(items))}
                          onAddPromotion={(p) => void task(() => addPromotion(p))}
                          onAddPromotions={(list) => void task(() => addPromotions(list))}
                          onOpenLibrary={setPromotionBasketKind}
                          onRefreshPromotions={() => void task(async () => { await loadLibrary(); })}
                          promotions={promotions.filter((p) => koreaDay() >= p.startsOn && koreaDay() <= p.endsOn && p.stock !== 0 && (draft.content.kind === "quote" || p.allowSheet))}
                        />
                      ) : null}
                      <div className="min-w-0 rounded-lg bg-slate-100 p-2 sm:p-5">
                        <PricingDocPaper baselines={baselines} content={draft.content} editable={editable} footerFormattingEnabled={footerFormattingEnabled} onContent={change} onDropProducts={(ids) => void task(() => addByIds(ids))} onDropPromotions={(ids) => void task(() => addPromotions(promotions.filter((x) => ids.includes(x.id))))} onQuickAdd={(item) => void task(async () => add([item]))} onQuickSearch={quickSearch} />
                      </div>
                    </div>
                  </>
                ) : (
                <>
                {editable && (
                  <div className="space-y-2 rounded border p-3">
                    <form
                      className="flex flex-wrap gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        setCatalogPage(1);
                        setCatalogQuery(catalogInput);
                      }}
                    >
                      <SearchInput
                        value={catalogInput}
                        onChange={setCatalogInput}
                        placeholder={
                          manager ? "관리 상품명 검색" : "노출 상품명 검색"
                        }
                        aria-label="추가할 품목 검색"
                        className={box}
                        inputProps={{ maxLength: 100 }}
                      />
                      <button disabled={busy} className={box}>
                        품목 찾기
                      </button>
                    </form>
                    <div className="max-h-40 overflow-auto">
                      {catalog.map((item) => (
                        <button
                          key={item.id}
                          disabled={busy}
                          onClick={() => void task(async () => add([item]))}
                          className={`${box} m-1 text-left`}
                        >
                          {item.name}
                          {item.taxType === "unknown"
                            ? " (과세 확인 필요)"
                            : ""}{" "}
                          · {formatWon(item.price)}{" "}
                          {manager && item.cost !== undefined
                            ? `(매입 ${formatWon(item.cost)})`
                            : ""}{" "}
                          +
                        </button>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <button
                        disabled={catalogPage <= 1 || busy}
                        onClick={() => setCatalogPage((p) => p - 1)}
                        className={box}
                      >
                        품목 이전
                      </button>
                      <span>
                        {catalogPage} /{" "}
                        {Math.max(1, Math.ceil(catalogTotal / 50))}
                      </span>
                      <button
                        disabled={busy || catalogPage * 50 >= catalogTotal}
                        onClick={() => setCatalogPage((p) => p + 1)}
                        className={box}
                      >
                        품목 다음
                      </button>
                    </div>
                    <p className="text-xs">
                      노출 상품명이 없는 품목은 매장에 보일 이름을 직접 입력해
                      주세요. 관리 상품명은 출력에 자동 사용하지 않습니다.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {promotions
                        .filter(
                          (p) =>
                            koreaDay() >= p.startsOn &&
                            koreaDay() <= p.endsOn &&
                            p.stock !== 0 &&
                            (draft.content.kind === "quote" || p.allowSheet),
                        )
                        .map((p) => (
                          <button
                            key={p.id}
                            className={box}
                            disabled={busy}
                            onClick={() => void task(() => addPromotion(p))}
                          >
                            {p.badge} {p.displayName} 추가
                          </button>
                        ))}
                    </div>
                    {manager && (
                      <div className="flex gap-2">
                        <label>
                          일괄 마진율(매입가 대비)
                          <input
                            type="number"
                            min="0"
                            max="1000"
                            step="0.01"
                            value={bulkMargin}
                            onChange={(e) => setBulkMargin(e.target.value)}
                            className={`${box} w-24`}
                          />
                        </label>
                        <button
                          disabled={busy}
                          onClick={() => void task(() => applyMargin())}
                          className={box}
                        >
                          일괄 적용
                        </button>
                      </div>
                    )}
                  </div>
                )}
                {draft.content.lines.some((l) => l.taxType === "unknown") && (
                  <p
                    role="status"
                    className="rounded border border-amber-400 bg-amber-50 p-3"
                  >
                    과세 미확정{" "}
                    {
                      draft.content.lines.filter((l) => l.taxType === "unknown")
                        .length
                    }
                    개 — 표의 과세 항목에서 과세·면세를 확인한 후 저장해 주세요.
                  </p>
                )}
                {picked.size && editable ? (
                  <div className="sticky top-14 z-10 flex flex-wrap items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-sm text-white" role="toolbar" aria-label="선택한 품목 일괄 변경">
                    <strong className="mr-1">{picked.size}개 선택</strong>
                    <button className="rounded bg-white/10 px-2 py-1 font-bold hover:bg-white/20" onClick={() => bulkRows((l) => ({ ...l, visible: true }))} type="button">보이기</button>
                    <button className="rounded bg-white/10 px-2 py-1 font-bold hover:bg-white/20" onClick={() => bulkRows((l) => ({ ...l, visible: false }))} type="button">숨기기</button>
                    <button className="rounded bg-white/10 px-2 py-1 font-bold hover:bg-white/20" onClick={() => bulkRows((l) => (l.promotionId ? l : { ...l, taxType: "taxable" }))} type="button">과세로</button>
                    <button className="rounded bg-white/10 px-2 py-1 font-bold hover:bg-white/20" onClick={() => bulkRows((l) => (l.promotionId ? l : { ...l, taxType: "exempt" }))} type="button">면세로</button>
                    {manager ? <button className="rounded bg-white/10 px-2 py-1 font-bold hover:bg-white/20" disabled={busy} onClick={() => void task(() => applyMargin(undefined, picked))} type="button">마진 {bulkMargin}% 적용</button> : null}
                    <button className="rounded bg-rose-500/80 px-2 py-1 font-bold hover:bg-rose-500" onClick={() => { bulkRows(() => null); setPicked(new Set()); }} type="button">빼기</button>
                    <button className="ml-auto rounded px-2 py-1 text-white/80 hover:text-white" onClick={() => setPicked(new Set())} type="button">선택 해제</button>
                  </div>
                ) : null}
                <div className="overflow-auto rounded border">
                  <table className="w-full min-w-[850px] text-left text-sm">
                    <thead className="sticky top-0 bg-slate-100">
                      <tr>
                        <th className="w-8 p-2">{editable ? <input aria-label="품목 전체 선택" checked={draft.content.lines.length > 0 && picked.size === draft.content.lines.length} onChange={(e) => setPicked(e.target.checked ? new Set(draft.content.lines.map(lineKey)) : new Set())} type="checkbox" /> : null}</th>
                        {[
                          "순서·표시",
                          "노출 상품명 / 브랜드",
                          "규격·단위",
                          "과세",
                          "판매가",
                          "편집",
                        ].map((t) => (
                          <th key={t} className="p-2">
                            {t}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {draft.content.lines.map((l, i) => (
                        <tr
                          key={`${l.productId}:${l.promotionId}`}
                          className={`border-t ${picked.has(lineKey(l)) ? "bg-teal-50" : ""} ${l.price < (baselines[l.productId] ?? 0) ? "bg-orange-50 outline outline-1 outline-orange-300" : ""}`}
                          onDragOver={(event) => { if (draggedLine.current !== null) event.preventDefault(); }}
                          onDrop={(event) => { event.preventDefault(); dropLine(i); }}
                        >
                          <td className="p-2">{editable ? <input aria-label={`품목 ${i + 1} 선택`} checked={picked.has(lineKey(l))} onChange={(e) => setPicked((prev) => { const next = new Set(prev); if (e.target.checked) next.add(lineKey(l)); else next.delete(lineKey(l)); return next; })} type="checkbox" /> : null}</td>
                          <td className="p-2">
                            {editable ? <span aria-hidden="true" className="mr-1 cursor-grab text-slate-500" draggable onDragEnd={() => { draggedLine.current = null; }} onDragStart={() => { draggedLine.current = i; }} title="끌어서 순서 변경">⠿</span> : null}
                            <label>
                              <input
                                disabled={!editable}
                                type="checkbox"
                                checked={l.visible}
                                onChange={(e) =>
                                  rows(
                                    draft.content.lines.map((x, j) =>
                                      j === i
                                        ? { ...x, visible: e.target.checked }
                                        : x,
                                    ),
                                  )
                                }
                              />{" "}
                              {i + 1}
                            </label>
                          </td>
                          <td className="p-2">
                            {l.badge && (
                              <span className="text-amber-800">
                                {l.badge} · {l.endsOn}까지 ·{" "}
                                {l.remaining ?? "재고 미설정"}
                              </span>
                            )}
                            <input
                              aria-label={`품목 ${i + 1} 노출 상품명`}
                              disabled={!editable || !!l.promotionId}
                              value={l.displayName}
                              onChange={(e) =>
                                rows(
                                  draft.content.lines.map((x, j) =>
                                    j === i
                                      ? { ...x, displayName: e.target.value }
                                      : x,
                                  ),
                                )
                              }
                              maxLength={120}
                              className={`${box} block w-full`}
                            />
                            <input
                              aria-label={`품목 ${i + 1} 브랜드`}
                              disabled={!editable}
                              value={l.brand}
                              onChange={(e) =>
                                rows(
                                  draft.content.lines.map((x, j) =>
                                    j === i
                                      ? { ...x, brand: e.target.value }
                                      : x,
                                  ),
                                )
                              }
                              className={`${box} mt-1 w-full`}
                              maxLength={80}
                            />
                          </td>
                          <td className="p-2">
                            <input
                              aria-label={`품목 ${i + 1} 규격`}
                              disabled={!editable}
                              value={l.spec}
                              onChange={(e) =>
                                rows(
                                  draft.content.lines.map((x, j) =>
                                    j === i
                                      ? { ...x, spec: e.target.value }
                                      : x,
                                  ),
                                )
                              }
                              maxLength={80}
                              className={`${box} w-28`}
                            />
                            <input
                              aria-label={`품목 ${i + 1} 단위`}
                              disabled={!editable}
                              value={l.unit}
                              onChange={(e) =>
                                rows(
                                  draft.content.lines.map((x, j) =>
                                    j === i
                                      ? { ...x, unit: e.target.value }
                                      : x,
                                  ),
                                )
                              }
                              maxLength={20}
                              className={`${box} mt-1 w-28`}
                            />
                          </td>
                          <td className="p-2">
                            <select
                              disabled={!editable || Boolean(l.promotionId)}
                              aria-label={`품목 ${i + 1} 과세`}
                              title={l.promotionId ? "행사 원본에서 세금 구분을 수정한 뒤 현재 세금 구분 반영을 눌러 주세요." : undefined}
                              value={l.taxType}
                              onChange={(e) =>
                                rows(
                                  draft.content.lines.map((x, j) =>
                                    j === i
                                      ? {
                                          ...x,
                                          taxType: e.target
                                            .value as PrintLine["taxType"],
                                        }
                                      : x,
                                  ),
                                )
                              }
                              className={box}
                            >
                              <option value="unknown">확인 필요</option>
                              <option value="taxable">과세</option>
                              <option value="exempt">면세</option>
                            </select>
                            {l.promotionId ? <Button className="mt-1 min-h-[44px]" disabled={!editable || !manager} onClick={() => window.open("/revenue/pricing/promotions", "_blank", "noopener")} title={!manager ? "행사 세금 수정은 대표·관리자에게 요청해 주세요." : undefined} type="button" variant="outline">행사 세금 수정</Button> : null}
                          </td>
                          <td className="p-2">
                            <MoneyInput
                              ariaLabel={`품목 ${i + 1} 판매가`}
                              className={`${box} w-32`}
                              disabled={!editable || !!l.promotionId}
                              onCommit={(next) => {
                                const shown = next ?? 0;
                                rows(draft.content.lines.map((x, j) => j === i ? documentPriceEdit(x, shown, !!draft.content.display?.priceIncludesTax) : x));
                              }}
                              value={documentDisplayPrice(l.price, l.taxType, draft.content.display?.priceIncludesTax || false, l.priceIncludesTax)}
                            />
                            {l.priceIncludesTax ? <p className="text-xs">{l.taxType === "exempt" ? "면세 고정가" : "부가세 포함 고정가"}</p> : null}
                          </td>
                          <td className="p-2">
                            <div className="flex flex-wrap gap-1">
                              <button
                                disabled={!editable || i === 0}
                                onClick={() => move(i, -1)}
                                className={box}
                                aria-label={`품목 ${i + 1} 위로`}
                              >
                                위
                              </button>
                              <button
                                disabled={
                                  !editable ||
                                  i === draft.content.lines.length - 1
                                }
                                onClick={() => move(i, 1)}
                                className={box}
                                aria-label={`품목 ${i + 1} 아래로`}
                              >
                                아래
                              </button>
                              <button
                                disabled={!editable}
                                onClick={() =>
                                  rows(
                                    draft.content.lines.filter(
                                      (_, j) => j !== i,
                                    ),
                                  )
                                }
                                className={box}
                              >
                                삭제
                              </button>
                              {manager && !l.promotionId && (
                                <button
                                  disabled={busy || !editable}
                                  onClick={() =>
                                    void task(() => applyMargin(i))
                                  }
                                  className={box}
                                >
                                  개별 마진
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p>
                  {draft.content.lines.length}개 품목 · 기준가보다 낮은 단가는
                  주황색으로 표시합니다. 왼쪽 칸을 체크하면 여러 품목을 한 번에 바꿀 수 있습니다.
                </p>
                </>
                )}
              </div>
              {docView === "doc" ? <PricingInfoPanel orderFooterAvailable={orderFooterAvailable} companyId={companyId} content={draft.content} editable={editable} onContent={change} /> : (
              <aside className="min-w-0 space-y-3 rounded-lg border border-slate-200 bg-white p-3 xl:sticky xl:top-24">
                <h2 className="text-sm font-black text-slate-900">문서 설정</h2>
                <div className="grid gap-2">
                  {(
                    [
                      ["title", "문서 제목"],
                      ["companyName", "회사명"],
                      ["contact", "담당·연락처"],
                      ["recipient", "받는 곳"],
                      ["validUntil", "유효기간"],
                      ["footer", "하단 안내"],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="block">
                      {label}
                      <input
                        disabled={!editable}
                        type={key === "validUntil" ? "date" : "text"}
                        value={draft.content[key]}
                        onChange={(e) =>
                          change({ ...draft.content, [key]: e.target.value })
                        }
                        className={`${box} block w-full`}
                        maxLength={key === "footer" ? 400 : 100}
                      />
                    </label>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-slate-100 pt-3 text-sm">
                  <label>
                    테마
                    <select
                      disabled={!editable}
                      value={draft.content.theme}
                      onChange={(e) =>
                        change({
                          ...draft.content,
                          theme: e.target.value as DocumentContent["theme"],
                        })
                      }
                      className={box}
                    >
                      <option value="blue">청색</option>
                      <option value="green">녹색</option>
                      <option value="mono">흑백</option>
                    </select>
                  </label>
                  <label>
                    형식
                    <select
                      disabled={!editable}
                      value={draft.content.layout}
                      onChange={(e) =>
                        change({
                          ...draft.content,
                          layout: e.target.value as DocumentContent["layout"],
                        })
                      }
                      className={box}
                    >
                      <option value="auto">자동(20개 초과 표)</option>
                      <option value="table">표형</option>
                      <option value="cards">카드형</option>
                      {offlineFlyerEnabled || draft.content.layout === "flyer" ? <option value="flyer">전단지(A4 · 행사 품목 크게)</option> : null}
                    </select>
                  </label>
                  {(
                    [
                      ["showPrice", "단가"],
                      ["showBrand", "브랜드"],
                      ["showSpec", "규격·단위"],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key}>
                      <input
                        disabled={!editable}
                        type="checkbox"
                        checked={draft.content[key]}
                        onChange={(e) =>
                          change({ ...draft.content, [key]: e.target.checked })
                        }
                      />{" "}
                      {label}
                    </label>
                  ))}
                </div>
              </aside>
              )}
            </div>
          )}
        </div>
      )}
      {leadContext && sharingEnabled && draft && versions.some(v => v.documentId === draft.id) ? <PricingLeadDocumentShare key={`${draft.id}:${leadContext.id}`} companyId={companyId} leadId={leadContext.id} documentId={draft.id} versions={versions} onDeliveryRecorded={() => setMessage("리드에게 실제 전달한 기록을 확인했습니다.")} /> : null}
      {promotionBasketKind ? <Dialog fullScreenOnMobile size="xl" onClose={() => setPromotionBasketKind(null)} title={`${promotionBasketKind} 상품 등록·문서 담기`}><PricingPromotionBasket audienceEnabled={promotionAudienceEnabled} companyId={companyId} kind={promotionBasketKind} onClose={() => setPromotionBasketKind(null)} onCreated={async (ids) => { const fresh = await loadLibrary(); await addPromotions(fresh.filter((promotion) => ids.includes(promotion.id))); }} onSaved={(text) => { setPromotionBasketKind(null); setMessage(`${text} 현재 문서 초안에 담았습니다.`); }} /></Dialog> : null}
      {preview && (
        /* 11/4: 와이어프레임 ④ — 미리보기는 큰 화면(모달)으로: 온라인(휴대폰)·오프라인(A4) 나란히, 글자 크기, 인쇄·PDF·PNG·엑셀 */
        <div aria-label="미리보기" aria-modal="true" className="pricing-preview-modal fixed inset-0 z-[60] overflow-y-auto bg-slate-100" role="dialog">
          <div className="pricing-no-print sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-4 py-2 shadow-sm">
            <strong className="mr-auto text-base">{preview.content.kind === "sheet" ? "단가표" : "견적서"} 미리보기 · {preview.content.title}{preview.version ? ` · 버전 ${preview.version}` : " · 작성 중"}</strong>
            <span className="text-xs font-bold text-slate-500">글자 크기</span>
            {[1, 1.15, 1.3].map((scale) => <button className={`${box} ${fontScale === scale ? "bg-slate-900 text-white" : ""}`} key={scale} onClick={() => setFontScale(scale)} type="button">{Math.round(scale * 100)}%</button>)}
            <Button className="min-h-[44px]" variant="outline" disabled={busy} onClick={() => void task(() => exportLines(preview))}>엑셀 내려받기</Button>
            <button className={`${box} bg-slate-900 text-white`} onClick={() => { setPreview(null); setAutoPrint(false); }} type="button">닫기</button>
          </div>
          {error ? <p role="alert" className="pricing-no-print mx-4 text-rose-700">{error} 미리보기를 닫고 버전을 다시 선택하거나 내려받기를 다시 시도해 주세요.</p> : null}
          <style>{`@media print{.pricing-preview-modal{position:static!important;overflow:visible!important;background:white!important}.pricing-preview-modal>div{max-width:none!important;padding:0!important}}`}</style>
          <div className="mx-auto max-w-[1400px] p-4">
        <PricingDocumentPreview
          key={`${preview.id}-${preview.publishedAt}-${JSON.stringify(preview.promotionStock)}-${preview.unavailablePromotions.join(",")}`}
          autoPrint={autoPrint}
          fontScale={fontScale}
          version={preview}
          previousVersion={versions.find(item => item.documentId === preview.documentId && item.version === preview.version - 1) ?? null}
          companyId={companyId}
            canManageLinks={manager && storeLinksEnabled && !leadContext}
            publicSharingAvailable={publicSharingAvailable && !leadContext}
            salesLinkUrl={leadContext ? undefined : salesLinkUrl}
            openPublicQr={openPublicQr}
            orderFooterAvailable={orderFooterAvailable}
            qrDisplayAvailable={qrDisplayAvailable}
            qrDisplayEditable={manager || preview.content.kind === "quote"}
            onQrSaved={(previousRevision, revision, settings) => {
              setDraft(current => current?.id === preview.documentId && current.revision === previousRevision
                ? { ...current, revision, content: { ...current.content, display: { ...parseDisplay(current.content.display), qr: settings } } } : current);
            }}
          refresh={() => refreshPreview(preview)}
        />
          </div>
        </div>
      )}
    </div>
  );
}
