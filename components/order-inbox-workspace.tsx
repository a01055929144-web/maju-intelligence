"use client";

import { formatWon } from "@/domains/shared/money";
import { useCallback, useEffect, useRef, useState } from "react";
import { CommonDataTable, type CommonTableColumn } from "./common-data-table";
import { Button } from "./ui/button";
import { useConfirm } from "./ui/confirm-dialog";
import { TabButton, tabSegmentGroupClass } from "./ui/tab-button";
import { ClipboardList } from "lucide-react";
import { SearchInput } from "./ui/search-input";
import { ErrorState, LoadingState } from "./ui/state";
import { isPastDelivery, kstOrderDay } from "@/domains/order/past-delivery";
import { STORE_ORDER_STATUSES, canConfirmStoreOrder, storeOrderStatusLabel } from "../domains/order/store-order-status";
import { StoreNotificationSettings } from "./store-notification-settings";
import { OrderDeliveryPhotos } from "./order-delivery-photos";
import { OrderLineRequestNote } from "./orders/order-line-request-note";
import { Dialog } from "./ui/dialog";
import { OrderListDetail } from "./orders/order-list-detail";
import { OrderStatusBadge } from "./orders/order-status-badge";
import { OrderAddLines } from "./order-add-lines";
import { OrderCompleteDelivery } from "./order-complete-delivery";
import { buildStatusTimeline } from "../domains/order/status-timeline";
import { nextOrderAction } from "../domains/order/order-next-action";
import { hasOrderAmounts } from "./orders/order-amount-response";
import type { ExportOrder } from "../domains/order/order-export";
import { buildOrderExportSheets } from "../domains/order/order-export";
import { buildOrderPrintHtml } from "../domains/order/order-print";
import { readOrderPrintPreferences } from "@/lib/order-print-preferences";
import { Tabs, type TabItem } from "./ui/tabs";
import { StatusBadge } from "./ui/status-badge";

type Line = { id?: string; memo?: string; memoKind?: string | null; memoTags?: string[]; name: string; spec: string; unit: string; quantity: number; unitPrice?: number | null; supply?: number | null; tax?: number | null; total?: number | null; marketPrice?: boolean; promotion: boolean };
type Order = {
  id: string; storeAccountId: string | null; customerName: string; deliveryAddress: string | null; orderedBy: string;
  deliveryDate: string | null; status: string; knownTotal?: number; hasMarketPrice?: boolean;
  requestMemo: string; submittedAt: string; updatedAt: string; revision: number; lines: Line[];
  loadingPosition: string | null; recipientPhone?: string | null; recipientPhoneLast4: string | null; deliveryPasswordSet: boolean;
  supplyAmount?: number; taxAmount?: number; justConfirmed?: boolean;
  draftReceipt?: boolean;
  orderDocument?: { status: "draft" | "confirmed"; number: string; receipt?: { status: "confirmed" | "disputed"; confirmedAt: string } } | { status: "unlinked" };
  /** CX-157: 열린 주문 한 줄 기능을 켠 회사만 내려온다. */
  needsReconfirm?: boolean;
  lineActivity?: Array<{ lineId?: string; name: string; addedBy: string; addedAt: string | null; updatedBy?: string; updatedAt?: string | null }>;
  history?: Array<{ kind: "created" | "merged" | "edited" | "reopened" | "customer_added" | "manual_delivery_completed"; by: string; at: string; detail: { previousLineCount?: number; lineCount?: number; added?: number; changed?: number; removed?: number } }>;
  deliveryStatus?: { attachmentCount: number; completedAt: string; confirmedVehicle?: string };
};
const HISTORY_LABEL = { created: "주문 작성", merged: "기존 주문에 추가", edited: "주문 수정", reopened: "확인 뒤 추가(재확인 요청)", customer_added: "유통사가 품목 추가", manual_delivery_completed: "고객사 수동 배송 완료" } as const;
const historySummary = (event: NonNullable<Order["history"]>[number]) => {
  const d = event.detail;
  return (event.kind === "merged" || event.kind === "reopened" || event.kind === "customer_added") && d.lineCount !== undefined ? `${d.previousLineCount ?? 0}품목 → ${d.lineCount ?? 0}품목`
    : event.kind === "created" ? "" : `추가 ${d.added ?? 0} · 수량 변경 ${d.changed ?? 0} · 삭제 ${d.removed ?? 0}`;
};

type Candidate = { customerId: string; name: string; address: string | null; reason: "business_number" | "name_address" };
type DetailTab = "lines" | "history" | "status" | "photos";
const kst = (iso: string) => new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "short", timeStyle: "short" });
const won = (value: number | null | undefined) => typeof value === "number" && Number.isFinite(value) ? formatWon(value) : "금액 비공개";
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const PERIODS = ["today", "tomorrow", "week", "last7", "month", "custom"] as const;
type Period = typeof PERIODS[number];
type DateBasis = "delivery" | "submitted";
const dateValue = (date: Date) => date.toISOString().slice(0, 10);

function rangeFor(period: Period) {
  const today = new Date(`${kstOrderDay()}T00:00:00Z`);
  const from = new Date(today), to = new Date(today);
  if (period === "tomorrow") { from.setDate(from.getDate() + 1); to.setDate(to.getDate() + 1); }
  else if (period === "week") { const mondayOffset = (today.getUTCDay() + 6) % 7; from.setUTCDate(from.getUTCDate() - mondayOffset); to.setUTCDate(from.getUTCDate() + 6); }
  else if (period === "last7") from.setUTCDate(from.getUTCDate() - 6);
  else if (period === "month") { from.setUTCDate(1); to.setUTCMonth(to.getUTCMonth() + 1, 0); }
  return { from: dateValue(from), to: dateValue(to) };
}

export async function confirmExistingCustomerLink({
  confirm,
  customerName,
  link,
}: {
  confirm: (options: { body: string; confirmLabel: string; title: string }) => Promise<boolean>;
  customerName: string;
  link: () => Promise<void>;
}) {
  if (!await confirm({
    body: `'${customerName}' 거래처에 연결합니다. 접수된 주문이 해당 거래처로 옮겨지며 되돌릴 수 없습니다.`,
    confirmLabel: "연결",
    title: "기존 거래처에 연결",
  })) return false;
  await link();
  return true;
}

type OrderInboxWorkspaceProps = { canConfirm: boolean; canManageSales?: boolean; companyId: string; initialOrderId?: string; initialPeriod?: string; initialBasis?: string; initialFrom?: string; initialTo?: string; deliveryPhotosEnabled?: boolean; fulfillmentEnabled?: boolean; listExportEnabled?: boolean; preview?: boolean; printPreferenceAccountId?: string };

export function OrderInboxWorkspace(props: OrderInboxWorkspaceProps) {
  // Reset detail and pending requests before displaying a different company or linked order.
  return <OrderInboxContent key={JSON.stringify([props.companyId, props.initialOrderId])} {...props} />;
}

function OrderInboxContent({ canConfirm, canManageSales = false, companyId, initialOrderId, initialPeriod, initialBasis, initialFrom, initialTo, deliveryPhotosEnabled = false, fulfillmentEnabled = false, listExportEnabled = false, preview = false, printPreferenceAccountId = "" }: OrderInboxWorkspaceProps) {
  const { confirm: confirmAction, confirmDialog } = useConfirm();
  const [status, setStatus] = useState("all");
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({});
  const firstPeriod: Period = PERIODS.includes(initialPeriod as Period) ? initialPeriod as Period : "week";
  const [period, setPeriod] = useState<Period>(firstPeriod);
  const [dateField, setDateField] = useState<DateBasis>(initialBasis === "submitted" ? "submitted" : "delivery");
  const initialRange = rangeFor(firstPeriod);
  const [from, setFrom] = useState(firstPeriod === "custom" && DATE.test(initialFrom || "") ? initialFrom! : initialRange.from);
  const [to, setTo] = useState(firstPeriod === "custom" && DATE.test(initialTo || "") ? initialTo! : initialRange.to);
  const [query, setQuery] = useState("");
  const [storeName, setStoreName] = useState("");
  const [page, setPage] = useState(1);
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [companyPhone, setCompanyPhone] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState("");
  const [failedDocumentOrder, setFailedDocumentOrder] = useState("");
  const [review, setReview] = useState<{ order: Order; candidates: Candidate[] | null } | null>(null);
  const [mobileOrderId, setMobileOrderId] = useState("");
  const mobileOrder = orders?.find(order => order.id === mobileOrderId);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>("lines");
  const [historyV2, setHistoryV2] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailAttempt, setDetailAttempt] = useState(0);
  const [exporting, setExporting] = useState(false);
  const detailController = useRef<AbortController | null>(null);
  const closeOrderDetail = () => {
    detailController.current?.abort();
    setSelectedOrder(null);
    setDetailTab("lines");
    setDetailLoading(false);
    setDetailError("");
  };
  async function openOrderDetail(order: Order) {
    detailController.current?.abort();
    const controller = new AbortController();
    detailController.current = controller;
    setSelectedOrder(order); setDetailTab("lines"); setDetailError(""); setDetailLoading(true);
    try {
      const params = new URLSearchParams({ companyId, orderId: order.id });
      const response = await fetch(`/api/orders?${params}`, { cache: "no-store", signal: controller.signal });
      const result = await response.json().catch(() => ({})) as { items?: Order[]; message?: string };
      if (!response.ok) throw new Error(result.message || "주문 상세를 불러오지 못했습니다.");
      const item = result.items?.find(candidate => candidate.id.toLowerCase() === order.id.toLowerCase());
      if (!item) throw new Error("주문을 찾을 수 없습니다.");
      if (!controller.signal.aborted) setSelectedOrder(item);
    } catch (error) {
      if (!controller.signal.aborted) setDetailError(error instanceof Error ? error.message : "주문 상세를 불러오지 못했습니다.");
    } finally {
      if (!controller.signal.aborted) setDetailLoading(false);
    }
  }
  useEffect(() => {
    if (initialOrderId === undefined) return;
    const controller = new AbortController();
    setSelectedOrder(null);
    setDetailError("");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(initialOrderId)) {
      setDetailError("조회할 주문을 다시 선택해 주세요.");
      return () => controller.abort();
    }
    setDetailLoading(true);
    const params = new URLSearchParams({ companyId, orderId: initialOrderId });
    void fetch(`/api/orders?${params}`, { cache: "no-store", signal: controller.signal })
      .then(async response => {
        const result = await response.json().catch(() => ({})) as { items?: Order[]; message?: string };
        if (controller.signal.aborted) return;
        if (!response.ok) throw new Error(result.message || "주문 상세를 불러오지 못했습니다.");
        const item = result.items?.length === 1 ? result.items[0] : undefined;
        if (!item || item.id.toLowerCase() !== initialOrderId.toLowerCase())
          throw new Error("주문을 찾을 수 없습니다.");
        setSelectedOrder(item);
      })
      .catch(error => {
        if (controller.signal.aborted) return;
        setSelectedOrder(null);
        setDetailError(error instanceof Error ? error.message : "주문 상세를 불러오지 못했습니다.");
      })
      .finally(() => { if (!controller.signal.aborted) setDetailLoading(false); });
    return () => controller.abort();
  }, [companyId, initialOrderId, detailAttempt]);
  useEffect(() => {
    setHistoryV2(false);
    if (preview) return;
    const controller = new AbortController();
    void fetch("/api/customer/order-notification-count", { cache: "no-store", signal: controller.signal })
      .then(async response => response.ok ? response.json() : null)
      .then(result => { if (!controller.signal.aborted) setHistoryV2(result?.historyV2 === true); })
      .catch(() => { /* Capability lookup fails closed; the existing order view remains available. */ });
    return () => controller.abort();
  }, [companyId, preview]);

  const load = useCallback(async () => {
    setError("");
    const params = new URLSearchParams({ companyId, status, page: String(page), dateField, from, to });
    if (storeName) params.set("q", storeName);
    const response = await fetch(`/api/orders?${params}`, { cache: "no-store" });
    const result = await response.json().catch(() => ({})) as { items?: Order[]; companyPhone?: string | null; hasMore?: boolean; statusCounts?: Record<string, number>; message?: string };
    if (!response.ok) { setOrders([]); setError(result.message || "주문을 불러오지 못했습니다."); return; }
    setMobileOrderId("");
    setOrders(result.items ?? []);
    setHasMore(result.hasMore === true);
    setCompanyPhone(result.companyPhone ?? null);
    setStatusCounts(result.statusCounts ?? {});
  }, [companyId, dateField, from, page, status, storeName, to]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set("period", period);
    url.searchParams.set("basis", dateField);
    url.searchParams.set("from", from);
    url.searchParams.set("to", to);
    window.history.replaceState(window.history.state, "", `${url.pathname}?${url.searchParams}${url.hash}`);
  }, [dateField, from, period, to]);

  async function confirm(order: Order) {
    setBusyId(order.id); setNotice("");
    try {
      const response = await fetch("/api/orders", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "confirm", companyId, orderId: order.id, revision: order.revision }),
      });
      const result = await response.json().catch(() => ({})) as { message?: string; code?: string; order?: { status: string; revision: number } };
      setFailedDocumentOrder(result.code === "order_document_failed" ? order.id : "");
      setNotice(response.ok ? `${order.customerName} 주문을 확인했습니다.` : result.message || "확인 처리하지 못했습니다.");
      if (response.ok) {
        const saved = { ...order, status: result.order?.status || "received", revision: result.order?.revision || order.revision + 1, updatedAt: new Date().toISOString(), justConfirmed: true };
        setOrders((current) => current?.map((item) => item.id === order.id ? saved : item) ?? []);
        setSelectedOrder((current) => current?.id === order.id ? saved : current);
        setStatusCounts((current) => ({ ...current, submitted: Math.max(0, (current.submitted || 0) - 1), received: (current.received || 0) + 1 }));
        window.dispatchEvent(new Event("company-notifications:reload"));
      }
    } catch {
      setNotice("확인 결과를 불러오지 못했습니다. 다시 시도해 주세요.");
    } finally {
      setBusyId("");
    }
  }

  async function dispatch(order: Order) {
    setBusyId(order.id); setNotice("");
    try {
      const response = await fetch("/api/orders/fulfillment", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyId, orderIds: [order.id], idempotencyKey: crypto.randomUUID() }),
      });
      const result = await response.json().catch(() => ({})) as { items?: Array<{ status: string; revision: number }>; message?: string };
      const saved = result.items?.[0];
      if (!response.ok || !saved) { setNotice(result.message || "배송 출발 처리에 실패했습니다."); return; }
      const next = { ...order, status: saved.status, revision: saved.revision, updatedAt: new Date().toISOString(), justConfirmed: false };
      setOrders((current) => current?.map((item) => item.id === order.id ? next : item) ?? []);
      setSelectedOrder(next);
      setStatusCounts((current) => ({ ...current, received: Math.max(0, (current.received || 0) - 1), in_delivery: (current.in_delivery || 0) + 1 }));
      setNotice(`${order.customerName} 주문이 배송 중으로 바뀌었습니다.`);
    } catch {
      setNotice("배송 출발 결과를 불러오지 못했습니다. 다시 시도해 주세요.");
    } finally {
      setBusyId("");
    }
  }

  // CC-08: 첫 거래 거래처 확인 — 후보 보기, 새 거래처로 확인, 기존 거래처에 연결. 규칙은 서버(DB 함수)가 정한다.
  async function post(payload: Record<string, unknown>) {
    const response = await fetch("/api/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ companyId, ...payload }) });
    const result = await response.json().catch(() => ({})) as { message?: string; candidates?: Candidate[] };
    if (!response.ok) throw new Error(result.message || "처리하지 못했습니다.");
    return result;
  }
  async function retryOrderDocument(order: Order) {
    setBusyId(order.id);
    setNotice("");
    try {
      await post({ action: "retry_order_document", orderId: order.id, revision: order.revision });
      setNotice("전표를 연결했습니다. 주문을 확인할 수 있습니다.");
      await load();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "전표 연결에 실패했습니다.");
    } finally {
      setBusyId("");
    }
  }
  async function openReview(order: Order) {
    setNotice(""); setReview({ order, candidates: null });
    try { setReview({ order, candidates: (await post({ action: "candidates", storeAccountId: order.storeAccountId })).candidates ?? [] }); }
    catch (e) { setReview(null); setNotice(e instanceof Error ? e.message : "후보를 불러오지 못했습니다."); }
  }
  async function decide(order: Order, action: "confirm_customer" | "link_customer", customerId?: string) {
    setBusyId(order.id);
    try { await post({ action, storeAccountId: order.storeAccountId, customerId }); setNotice(action === "confirm_customer" ? `${order.customerName}을(를) 새 거래처로 확인했습니다.` : "기존 거래처에 연결했습니다."); setReview(null); }
    catch (e) { setNotice(e instanceof Error ? e.message : "처리하지 못했습니다."); }
    setBusyId(""); await load();
  }
  async function linkCustomer(order: Order, customer: Candidate) {
    await confirmExistingCustomerLink({
      confirm: confirmAction,
      customerName: customer.name,
      link: () => decide(order, "link_customer", customer.customerId),
    });
  }

  function choosePeriod(value: Period) {
    setPeriod(value);
    if (value === "custom") return;
    if (value === "tomorrow") setDateField("delivery");
    const range = rangeFor(value);
    setFrom(range.from); setTo(range.to); setPage(1);
  }

  // F5: 선택한 주문(없으면 현재 필터로 불러온 주문 전체)을 엑셀 2시트로: 주문 요약 + 품목 상세. 매입가는 없다. 금액·수량은 숫자 셀.
  const withAuthors = (rows: (Order & ExportOrder)[]) => rows.map((order) => {
    const monetaryOrder: ExportOrder = order;
    const author = new Map((order.lineActivity ?? []).map((item) => [item.lineId, item.addedBy]));
    return { ...order, lines: monetaryOrder.lines.map((line) => ({ ...line, addedBy: line.id ? author.get(line.id) : undefined })) };
  });
  async function readAllFilteredOrders() {
    const collected: Order[] = [];
    for (let exportPage = 1; exportPage <= 500; exportPage += 1) {
      const params = new URLSearchParams({ companyId, status, page: String(exportPage), dateField, from, to });
      if (storeName) params.set("q", storeName);
      const response = await fetch(`/api/orders?${params}`, { cache: "no-store" });
      const result = await response.json().catch(() => ({})) as { items?: Order[]; hasMore?: boolean; message?: string };
      if (!response.ok) throw new Error(result.message || "주문 전체를 불러오지 못했습니다.");
      collected.push(...(result.items ?? []));
      if (!result.hasMore) return collected;
    }
    throw new Error("주문이 너무 많습니다. 조회 기간이나 매장 이름을 좁혀 주세요.");
  }
  async function downloadWorkbook(rows: Order[], onlySelected = true) {
    if (exporting) return;
    setExporting(true); setNotice(onlySelected ? "" : "현재 조건의 주문 전체를 모으는 중입니다.");
    try {
      const exportRows = onlySelected ? rows : await readAllFilteredOrders();
      if (!exportRows.length) { setNotice("내려받을 주문이 없습니다."); return; }
      if (!exportRows.every(hasOrderAmounts)) { setNotice("금액 정보가 없는 주문은 엑셀로 내려받을 수 없습니다. 금액 보기 권한을 확인해 주세요."); return; }
      const { summary, detail } = buildOrderExportSheets(withAuthors(exportRows));
      const XLSX = await import("xlsx");
      const book = XLSX.utils.book_new();
      for (const [name, cells] of [["주문 요약", summary], ["품목 상세", detail]] as const) {
        const sheet = XLSX.utils.aoa_to_sheet(cells);
        sheet["!cols"] = cells[0].map((_, column) => ({ wch: Math.min(40, Math.max(8, ...cells.map((row) => String(row[column] ?? "").length + 2))) }));
        for (const [address, cell] of Object.entries(sheet)) if (!address.startsWith("!") && typeof (cell as { v?: unknown }).v === "number") (cell as { z?: string }).z = "#,##0.###";
        XLSX.utils.book_append_sheet(book, sheet, name);
      }
      const url = URL.createObjectURL(new Blob([XLSX.write(book, { type: "array", bookType: "xlsx" })]));
      const link = document.createElement("a"); link.href = url; link.download = `주문목록_${from}_${to}.xlsx`; link.click(); URL.revokeObjectURL(url);
      setNotice(`${exportRows.length}건·${detail.length - 1}품목을 내려받았습니다.`);
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "주문 전체를 내려받지 못했습니다.");
    } finally {
      setExporting(false);
    }
  }
  // 주문서 인쇄: 주문 1건 = A4 세로 1장(보이지 않는 iframe에서 인쇄 창을 연다).
  function requestPrint(rows: Order[]) {
    if (!rows.length) { setNotice("인쇄할 주문이 없습니다."); return; }
    if (!rows.every(hasOrderAmounts)) { setNotice("금액 정보가 없는 주문은 주문서로 인쇄할 수 없습니다. 금액 보기 권한을 확인해 주세요."); return; }
    const frame = document.createElement("iframe");
    frame.title = "주문서 인쇄"; frame.setAttribute("aria-hidden", "true");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
    frame.srcdoc = buildOrderPrintHtml(withAuthors(rows as (Order & ExportOrder)[]), companyPhone, readOrderPrintPreferences(companyId, printPreferenceAccountId));
    frame.onload = () => { frame.contentWindow?.focus(); frame.contentWindow?.print(); window.setTimeout(() => frame.remove(), 120_000); };
    document.body.appendChild(frame);
    setNotice(`주문서 ${rows.length}장(주문당 1장, A4 세로)을 인쇄 창으로 보냈습니다.`);
  }

  const todayKst = kstOrderDay();
  const overdue = (orders ?? []).filter((row) => (row.status === "received" || row.status === "in_delivery") && row.deliveryDate !== null && row.deliveryDate < todayKst).length;

  const amountsVisible = !orders?.length || orders.every(order => typeof order.knownTotal === "number" && Number.isFinite(order.knownTotal));
  const columns: CommonTableColumn<Order>[] = [
    ...(listExportEnabled ? [{ key: "id", label: "주문 ID", defaultHidden: true, value: (row: Order) => row.id }] : []),
    { key: "status", label: "상태", sortable: true, value: (row) => storeOrderStatusLabel(row.status), render: (row) => <span className={row.justConfirmed ? "font-bold text-slate-500" : ""}><OrderStatusBadge status={row.status} />{isPastDelivery(row, todayKst) && <span className="ml-1 inline-block rounded bg-rose-100 px-2 py-1 text-xs font-bold text-rose-900">배송일 지남</span>}{row.needsReconfirm && <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-bold text-amber-900" data-testid="reconfirm-badge">재확인 필요</span>}{row.deliveryStatus ? <span className="mt-1 block text-xs text-slate-600">{row.deliveryStatus.confirmedVehicle ? `${row.deliveryStatus.confirmedVehicle} · ` : ""}{kst(row.deliveryStatus.completedAt)} · 사진 있음</span> : null}</span> },
    { key: "deliveryDate", label: "배송일", sortable: true, value: (row) => row.deliveryDate ?? "", render: (row) => row.deliveryDate ?? "배송일 확인 대기" },
    { key: "customer", label: "매장", mobileTitle: true, sortable: true, value: (row) => row.customerName, render: (row) => <button aria-label={row.customerName} className={`min-h-11 text-left font-semibold text-teal-800 underline-offset-2 hover:underline ${row.justConfirmed ? "opacity-60" : ""}`} onClick={() => void openOrderDetail(row)} type="button"><span>{row.customerName}</span><span aria-hidden="true" className="mt-0.5 block text-xs font-medium text-slate-600">상세 보기 · {row.lines.length}개 품목</span>{row.storeAccountId ? <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-bold text-amber-800">거래처 확인 필요</span> : null}</button> },
    { key: "total", label: "금액", align: "right", sortable: true, value: (row) => row.knownTotal ?? "",
      render: (row) => `${won(row.knownTotal)}${row.hasMarketPrice ? " + 시가" : ""}` },
    { key: "lines", label: "주문 내용", value: (row) => row.lines.length, render: (row) => <details>
      <summary className="min-h-11 cursor-pointer content-center font-semibold">{row.lines[0]?.name || "품목 없음"}{row.lines.length > 1 ? ` 외 ${row.lines.length - 1}개` : ""}<span className="ml-1 font-normal text-slate-500">· 배송지·주문자</span></summary>
      <dl className="mt-1 space-y-1 text-sm text-slate-600">
        <div><dt className="inline font-semibold">배송지 </dt><dd className="inline break-words">{row.deliveryAddress || "거래처 주소 미등록"}</dd></div>
        <div><dt className="inline font-semibold">주문자 </dt><dd className="inline">{row.orderedBy}</dd></div>
      </dl>
      <ul className="mt-1 space-y-1 text-sm text-slate-600">{row.lines.map((line, index) => <li key={index}>
        {line.name}{line.spec ? ` ${line.spec}` : ""} · {line.quantity}{line.unit}{amountsVisible ? <> · {line.marketPrice || line.total === null ? "시가" : won(line.total)}</> : null}
      <OrderLineRequestNote memo={line.memo} memoKind={line.memoKind} memoTags={line.memoTags} />
      </li>)}</ul>
      {deliveryPhotosEnabled ? <OrderDeliveryPhotos audience="customer" companyId={companyId} orderId={row.id} /> : null}
    </details> },
    ...(listExportEnabled ? [
      { key: "deliveryAddress", label: "배송지", defaultHidden: true, value: (row: Order) => row.deliveryAddress ?? "" },
      { key: "orderedBy", label: "주문자", defaultHidden: true, value: (row: Order) => row.orderedBy },
      { key: "lineDetails", label: "품목 전체", defaultHidden: true, value: (row: Order) => row.lines.map((line) =>
        `${line.name}${line.spec ? ` ${line.spec}` : ""} · ${line.quantity}${line.unit}${amountsVisible ? ` · ${line.marketPrice || line.total === null ? "시가" : won(line.total)}` : ""}`
      ).join(" | ") },
      { key: "marketPrice", label: "시가 포함", defaultHidden: true, value: (row: Order) => row.hasMarketPrice ? "예" : "아니오" },
      { key: "revision", label: "수정 번호", defaultHidden: true, value: (row: Order) => row.revision },
    ] : []),
    { key: "memo", label: "요청사항", value: (row) => row.requestMemo, render: (row) => <p className="line-clamp-2 max-w-md break-words" title={row.requestMemo}>{row.requestMemo || "-"}</p> },
    { key: "submittedAt", label: "접수 시각", sortable: true, value: (row) => row.submittedAt, render: (row) => kst(row.submittedAt) },
    ...(orders?.some(row => row.orderDocument) ? [{
      key: "orderDocument", label: "매출 전표", value: (row: Order) => row.orderDocument?.status === "draft"
        ? `작성중 · ${row.orderDocument.number}` : row.orderDocument?.status === "confirmed"
        ? row.orderDocument.number : row.status === "submitted" ? (row.draftReceipt ? "접수 시 전표 연결" : "전표 연결 실패 또는 대기") : "미연결",
      render: (row: Order) => {
        const failed = failedDocumentOrder === row.id;
        const label = failed ? "전표 연결 실패" : row.orderDocument?.status === "draft" ? "작성 중" : row.orderDocument?.status === "confirmed" ? "확정"
          : row.status === "submitted" ? row.draftReceipt ? "접수 시 전표 연결" : "전표 연결 실패 또는 대기" : "미연결";
        const tone = failed || (row.status === "submitted" && !row.draftReceipt && row.orderDocument?.status === "unlinked") ? "danger"
          : row.orderDocument?.status === "confirmed" ? "success" : row.orderDocument?.status === "draft" || row.status === "submitted" ? "warning" : "neutral";
        return <span className="flex flex-wrap items-center gap-1"><StatusBadge tone={tone}>{label}</StatusBadge>{row.orderDocument && row.orderDocument.status !== "unlinked" ? <span className="whitespace-nowrap text-xs text-slate-600">{row.orderDocument.number}</span> : null}</span>;
      },
    }] : []),
    { key: "action", label: "처리", exportable: false, value: () => "", render: (row) => canConfirm && row.storeAccountId && canConfirmStoreOrder(row.status)
      ? <Button className="min-h-11" disabled={busyId !== ""} onClick={() => void openReview(row)} size="sm" variant="outline">거래처 확인</Button>
      : canConfirm && canConfirmStoreOrder(row.status) && !row.draftReceipt && row.orderDocument?.status === "unlinked"
      ? <Button className="min-h-11" disabled={busyId !== ""} onClick={() => void retryOrderDocument(row)} size="sm" variant="outline">전표 연결 다시 시도</Button>
      : canConfirm && canConfirmStoreOrder(row.status) && failedDocumentOrder === row.id
      ? <Button className="min-h-11" disabled={busyId !== ""} onClick={() => void confirm(row)} size="sm" variant="outline">전표 연결 다시 시도</Button>
      : canConfirm && canConfirmStoreOrder(row.status)
      ? <Button className="min-h-11" disabled={busyId !== ""} onClick={() => void confirm(row)} size="sm">{busyId === row.id ? "확인 중…" : "확인"}</Button>
      : row.status === "received" && fulfillmentEnabled
      ? <a className="maju-button inline-flex min-h-11 items-center" href={`/orders/fulfillment?companyId=${encodeURIComponent(companyId)}${row.deliveryDate ? `&deliveryDate=${encodeURIComponent(row.deliveryDate)}` : ""}`}>출고 준비</a>
      : <Button className="min-h-11" onClick={() => void openOrderDetail(row)} size="sm" variant="outline">{row.status === "in_delivery" ? "배송 현황" : "상세"}</Button> },
  ];

  const emptyMessage = storeName ? "검색한 매장의 주문이 없습니다. 검색어를 지우거나 기간을 넓혀 주세요." : status === "all" ? "선택한 기간의 주문이 없습니다. 기간을 바꿔 확인해 주세요." : "이 상태의 주문이 없습니다. 다른 상태를 선택해 주세요.";
  const orderList = <section aria-labelledby="order-list-title" className="space-y-3 rounded-lg border bg-white p-3 sm:p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><h2 className="font-bold text-slate-900" id="order-list-title">주문 목록</h2><p className="text-sm text-slate-600">상태·배송일·매장·금액을 비교하고 주문을 선택해 처리하세요.</p>{listExportEnabled ? <a className="text-sm font-semibold text-teal-700 underline" href="/dashboard/settings/maju#order-print-defaults">인쇄 기본값</a> : null}</div>
      {orders ? <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-700">현재 페이지 {orders.length}건</span> : null}
    </div>
    {listExportEnabled && orders?.length ? <div className="grid grid-cols-2 gap-2 sm:hidden">
      <Button className="min-h-11" disabled={exporting} onClick={() => void downloadWorkbook(orders)} type="button" variant="outline">{exporting ? "엑셀 준비 중…" : "현재 페이지 엑셀"}</Button>
      <Button className="min-h-11" onClick={() => requestPrint(orders)} type="button" variant="outline">현재 페이지 인쇄</Button>
    </div> : null}
{error ? <ErrorState message={error} onRetry={() => void load()} /> : orders === null ? <LoadingState label="주문을 불러오는 중입니다..." /> :
      <CommonDataTable columns={columns.filter(column => amountsVisible || !["total", "marketPrice"].includes(column.key))} emptyMessage={emptyMessage}
        exportAllColumns={listExportEnabled} exportOverride={listExportEnabled ? { onExport: (rows, context) => downloadWorkbook(rows, context.onlySelected), selectedLabel: "선택 주문 엑셀" } : undefined} printOverride={listExportEnabled ? { label: "주문서 인쇄", onPrint: requestPrint } : undefined} filename="주문목록.csv" pageSizeMode={listExportEnabled ? "order" : "list"} phoneCards={listExportEnabled}
        rowKey={(row) => row.id} rows={orders} settingsKey={`orders:${companyId}`} />}
    {(page > 1 || hasMore) && <div className="flex justify-center gap-2">
      <Button disabled={page === 1} onClick={() => setPage(page - 1)} variant="outline">이전</Button>
      <Button disabled={!hasMore} onClick={() => setPage(page + 1)} variant="outline">다음</Button>
    </div>}
  </section>;
  const detailAmountsVisible = typeof selectedOrder?.knownTotal === "number" && Number.isFinite(selectedOrder.knownTotal);
  const detailNextAction = selectedOrder ? nextOrderAction(selectedOrder, { confirm: canConfirm, fulfillment: fulfillmentEnabled }) : null;
  const detailStatusTimeline = selectedOrder ? buildStatusTimeline(selectedOrder) : [];
  const detailTabs: TabItem[] = selectedOrder ? [
    { id: "lines", label: `품목 ${selectedOrder.lines.length}`, panelId: "order-detail-lines-panel" },
    { id: "history", label: `변경 이력 ${selectedOrder.history?.length ?? 0}`, panelId: "order-detail-history-panel" },
    { id: "status", label: `상태 이력 ${detailStatusTimeline.length}`, panelId: "order-detail-status-panel" },
    { id: "photos", label: `배송 사진 ${selectedOrder.deliveryStatus?.attachmentCount ?? 0}`, panelId: "order-detail-photos-panel" },
  ] : [];
  const detailDocumentStatus = !selectedOrder?.orderDocument
    ? selectedOrder?.status === "submitted" ? selectedOrder.draftReceipt ? "접수 확인 시 연결 예정" : "연결 대기" : "전표 없음"
    : selectedOrder.orderDocument.status === "unlinked" ? "미연결"
    : `${selectedOrder.orderDocument.status === "draft" ? "작성중" : "확정"} · ${selectedOrder.orderDocument.number}`;
  const orderDetail = selectedOrder ? <div className="mt-4 flex flex-col gap-4 text-sm">
        {detailError ? <ErrorState message={detailError} onRetry={() => void openOrderDetail(selectedOrder)} /> : null}
        {listExportEnabled ? <div className="flex flex-wrap justify-end gap-2"><Button className="min-h-11" onClick={() => void downloadWorkbook([selectedOrder])} type="button" variant="outline">이 주문 엑셀</Button><Button className="min-h-11" onClick={() => requestPrint([selectedOrder])} type="button" variant="outline">이 주문서 인쇄</Button></div> : null}
        {notice ? <p className="rounded-lg bg-teal-50 p-3 text-teal-800" role="status">{notice}</p> : null}
        <section aria-label="주문 처리 요약" className="order-10 grid grid-cols-2 gap-2 rounded-lg border bg-white p-3 sm:grid-cols-4">
          <div><p className="text-xs font-semibold text-slate-600">상태</p><OrderStatusBadge status={selectedOrder.status} /></div>
          <div><p className="text-xs font-semibold text-slate-600">배송일</p><p className="font-semibold">{selectedOrder.deliveryDate || "확인 대기"}</p></div>
          <div><p className="text-xs font-semibold text-slate-600">합계</p><p className="font-semibold">{detailAmountsVisible ? `${won(selectedOrder.knownTotal)}${selectedOrder.hasMarketPrice ? " + 시가" : ""}` : "금액 보기 권한 필요"}</p></div>
          <div><p className="text-xs font-semibold text-slate-600">전표 상태</p><p className="font-semibold">{detailDocumentStatus}</p>{canManageSales && selectedOrder.orderDocument && selectedOrder.orderDocument.status !== "unlinked" ? <a className="mt-1 inline-block font-semibold text-teal-700 underline" href={`/operations/documents?orderId=${encodeURIComponent(selectedOrder.id)}`}>연결 매출전표 보기</a> : null}</div>
        </section>
        <dl className="order-30 grid gap-2 rounded-lg bg-slate-50 p-3 sm:grid-cols-2">
          <div><dt className="font-semibold">접수 시각</dt><dd>{kst(selectedOrder.submittedAt)}</dd></div>
          {selectedOrder.needsReconfirm ? <div className="sm:col-span-2"><dt className="font-semibold">재확인</dt><dd className="font-bold text-amber-900">매장이 확인 뒤 품목을 추가했습니다. 다시 확인해 주세요.</dd></div> : null}
          {selectedOrder.deliveryStatus ? <div data-testid="delivery-status-detail"><dt className="font-semibold">배송 상태</dt><dd>{selectedOrder.deliveryStatus.confirmedVehicle ? `확정 호차 ${selectedOrder.deliveryStatus.confirmedVehicle} · ` : ""}{kst(selectedOrder.deliveryStatus.completedAt)} · 사진 있음</dd></div> : null}
          <div className="sm:col-span-2"><dt className="font-semibold">배송지</dt><dd>{selectedOrder.deliveryAddress || "미등록"}</dd></div>
          <div><dt className="font-semibold">적재 위치</dt><dd>{selectedOrder.loadingPosition || "미등록"}</dd></div>
          <div className="print:hidden"><dt className="font-semibold">배송 연락처</dt><dd>{selectedOrder.recipientPhone || (selectedOrder.recipientPhoneLast4 ? `끝 4자리 ${selectedOrder.recipientPhoneLast4}` : "미등록")}</dd></div>
          <div><dt className="font-semibold">배송 비밀번호</dt><dd>{selectedOrder.deliveryPasswordSet ? "설정됨" : "미설정"}</dd></div>
          <div><dt className="font-semibold">주문자</dt><dd>{selectedOrder.orderedBy}</dd></div>
          <div className="sm:col-span-2"><dt className="font-semibold">요청사항</dt><dd className="whitespace-pre-wrap">{selectedOrder.requestMemo || "없음"}</dd></div>
          <details className="sm:col-span-2"><summary className="min-h-11 cursor-pointer content-center font-semibold">내부 상세</summary><Button onClick={() => void navigator.clipboard.writeText(selectedOrder.id).then(() => setNotice("주문 번호를 복사했습니다."))} size="sm" type="button" variant="outline">주문 번호 복사</Button></details>
        </dl>
        <Tabs ariaLabel="주문 상세 영역" className="order-40" items={detailTabs} onChange={(value) => setDetailTab(value as DetailTab)} value={detailTab} />
        <section aria-labelledby={`order-detail-${detailTab}-panel-tab`} className="order-20" id={`order-detail-${detailTab}-panel`} role="tabpanel">
        {detailTab === "lines" ? <>
        <ul className="space-y-2 sm:hidden" aria-label="주문 품목">
          {selectedOrder.lines.map((line, index) => <li className="rounded-lg border bg-white p-3" key={index}>
            <div className="flex items-start justify-between gap-3"><p className="min-w-0 break-words font-semibold">{line.name}{line.spec ? ` · ${line.spec}` : ""}{line.promotion ? <span className="ml-1 rounded bg-rose-100 px-1.5 py-0.5 text-xs font-bold text-rose-700">행사</span> : null}</p><span className="shrink-0 font-semibold">{line.quantity}{line.unit}</span></div>
            <OrderLineRequestNote memo={line.memo} memoKind={line.memoKind} memoTags={line.memoTags} />
            {detailAmountsVisible ? <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 border-t pt-2 text-sm"><dt className="text-slate-600">단가</dt><dd className="text-right">{line.marketPrice || line.unitPrice === null ? "시가" : won(line.unitPrice)}</dd><dt className="text-slate-600">공급가</dt><dd className="text-right">{line.supply === null ? "-" : won(line.supply)}</dd><dt className="text-slate-600">세액</dt><dd className="text-right">{line.tax === null ? "-" : won(line.tax)}</dd><dt className="font-semibold">합계</dt><dd className="text-right font-semibold">{line.marketPrice || line.total === null ? "시가" : won(line.total)}</dd></dl> : null}
          </li>)}
        </ul>
        <div className="hidden overflow-x-auto sm:block"><table className={detailAmountsVisible ? "w-full min-w-[620px] text-left" : "w-full text-left"}><thead><tr className="border-b"><th className="p-2">품목</th><th className="p-2">수량</th>{detailAmountsVisible ? <><th className="p-2 text-right">단가</th><th className="p-2 text-right">공급가</th><th className="p-2 text-right">세액</th><th className="p-2 text-right">합계</th></> : null}</tr></thead><tbody>
          {selectedOrder.lines.map((line, index) => <tr className="border-b" key={index}><td className="p-2">{line.name}{line.spec ? ` · ${line.spec}` : ""}{line.promotion ? <span className="ml-1 rounded bg-rose-100 px-1.5 py-0.5 text-xs font-bold text-rose-700">행사</span> : null}<OrderLineRequestNote memo={line.memo} memoKind={line.memoKind} memoTags={line.memoTags} /></td><td className="p-2">{line.quantity}{line.unit}</td>{detailAmountsVisible ? <><td className="p-2 text-right">{line.marketPrice || line.unitPrice === null ? "시가" : won(line.unitPrice)}</td><td className="p-2 text-right">{line.supply === null ? "-" : won(line.supply)}</td><td className="p-2 text-right">{line.tax === null ? "-" : won(line.tax)}</td><td className="p-2 text-right">{line.marketPrice || line.total === null ? "시가" : won(line.total)}</td></> : null}</tr>)}
        </tbody></table></div>
        {detailAmountsVisible ? <dl className="ml-auto grid max-w-sm grid-cols-2 gap-2 rounded-lg border p-3"><dt>공급가</dt><dd className="text-right">{won(selectedOrder.supplyAmount)}</dd><dt>세액</dt><dd className="text-right">{won(selectedOrder.taxAmount)}</dd><dt className="font-bold">저장된 주문 합계</dt><dd className="text-right font-bold">{won(selectedOrder.knownTotal)}{selectedOrder.hasMarketPrice ? " + 시가" : ""}</dd></dl> : <p className="text-slate-600">금액 정보가 제공되지 않았습니다. 금액 보기 권한을 확인해 주세요.</p>}
        {selectedOrder.lineActivity?.length ? <div><h3 className="font-bold">품목별 작성자</h3><ul className="mt-1 list-disc pl-5" data-testid="line-authors">{selectedOrder.lineActivity.map((item, index) => <li key={index}>{item.name} · {item.addedBy}{item.addedAt ? ` ${kst(item.addedAt)} 추가` : ""}{item.updatedBy ? ` · ${item.updatedBy}${item.updatedAt ? ` ${kst(item.updatedAt)}` : ""} 수량 변경` : ""}</li>)}</ul></div> : null}
        </> : null}
        {detailTab === "history" ? selectedOrder.history?.length ? <div><h3 className="font-bold">변경 이력</h3><ul className="mt-1 list-disc pl-5" data-testid="order-history">{selectedOrder.history.map((event, index) => <li key={index}>{HISTORY_LABEL[event.kind] ?? event.kind} · {event.by} · {kst(event.at)}{historySummary(event) ? ` · ${historySummary(event)}` : ""}</li>)}</ul></div> : <p className="rounded-lg bg-slate-50 p-4 text-slate-600">표시할 변경 이력이 없습니다.</p> : null}
        {detailTab === "status" ? <><div><h3 className="font-bold">상태 이력</h3><ul className="mt-1 list-disc pl-5" data-testid="status-timeline">{detailStatusTimeline.map((entry, index) => <li key={index}>{entry.label} · {kst(entry.at)}{entry.note ? ` · ${entry.note}` : ""}</li>)}</ul></div>
        {selectedOrder.orderDocument?.status === "confirmed" && selectedOrder.orderDocument.receipt ? <p data-testid="store-receipt-status"><b>매장 수령</b> · {selectedOrder.orderDocument.receipt.status === "confirmed" ? "수량 맞음 확인됨" : "수량 다름 신고됨"} · {kst(selectedOrder.orderDocument.receipt.confirmedAt)}</p> : null}</> : null}
        {detailTab === "photos" ? deliveryPhotosEnabled ? <OrderDeliveryPhotos audience="customer" companyId={companyId} orderId={selectedOrder.id} /> : <p className="rounded-lg bg-slate-50 p-4 text-slate-600">배송 사진 기능이 꺼져 있습니다.</p> : null}
        </section>
        <section aria-label="다음 처리" className="order-50 sticky bottom-0 z-20 space-y-2 border-t bg-white p-3 shadow-lg" data-testid="next-action">
          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1"><p className="font-bold">다음 처리</p><p className="text-slate-700">{detailNextAction?.hint}</p></div>
            {detailNextAction?.kind === "review" ? <Button className="min-h-11" disabled={busyId !== ""} onClick={() => { setSelectedOrder(null); void openReview(selectedOrder); }}>{detailNextAction.label}</Button> : null}
            {detailNextAction?.kind === "confirm" ? <Button className="min-h-11" disabled={busyId !== ""} onClick={() => void confirm(selectedOrder)}>{busyId === selectedOrder.id ? "확인 중…" : detailNextAction.label}</Button> : null}
            {detailNextAction?.kind === "fulfillment" ? <a className="maju-button inline-flex min-h-11 items-center" href={`/orders/fulfillment?companyId=${encodeURIComponent(companyId)}${selectedOrder.deliveryDate ? `&deliveryDate=${encodeURIComponent(selectedOrder.deliveryDate)}` : ""}`}>{detailNextAction.label}</a> : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
          {canConfirm && fulfillmentEnabled && selectedOrder.status === "received"
            ? <Button disabled={busyId !== ""} onClick={() => void dispatch(selectedOrder)} variant="outline">{busyId === selectedOrder.id ? "처리 중…" : "배송 출발"}</Button> : null}
          {canConfirm && selectedOrder.needsReconfirm !== undefined && (selectedOrder.status === "received" || selectedOrder.status === "in_delivery")
            ? <OrderCompleteDelivery companyId={companyId} onDone={(message) => { setNotice(message); setSelectedOrder(null); void load(); }} orderId={selectedOrder.id} revision={selectedOrder.revision} />
            : null}
          {canConfirm && selectedOrder.needsReconfirm !== undefined && (selectedOrder.status === "submitted" || selectedOrder.status === "received")
            ? <OrderAddLines companyId={companyId} onAdded={(message) => { setNotice(message); setSelectedOrder(null); void load(); }} orderId={selectedOrder.id} revision={selectedOrder.revision} />
            : null}
          </div>
        </section>
      </div> : null;

  return <section className="space-y-4">
    {!preview ? <StoreNotificationSettings compactEmpty /> : null}
    {fulfillmentEnabled ? <div className="flex sm:justify-end"><a className="maju-button-secondary min-h-11 w-full sm:w-auto" href={`/orders/fulfillment?companyId=${encodeURIComponent(companyId)}`}>출고 준비·인쇄</a></div> : null}
    {overdue > 0 ? <div className="flex flex-wrap items-center gap-2 rounded-lg border-2 border-rose-400 bg-rose-50 p-3 text-sm" data-testid="overdue-complete"><b>완료 처리 필요 {overdue}건</b><span className="text-slate-700">배송일이 지났는데 아직 확인됨·배송 중입니다. 상세에서 [배송 완료 처리]를 해 주세요.</span></div> : null}
    <section aria-labelledby="order-search-title" className="space-y-3 rounded-lg border bg-white p-3 sm:p-4">
    <div><h2 className="flex items-center gap-2 font-bold text-slate-900" id="order-search-title"><ClipboardList aria-hidden="true" className="h-5 w-5 text-teal-700 sm:hidden" />주문 찾기</h2><p className="hidden text-sm text-slate-600 sm:block">배송·접수 기간과 상태를 먼저 고른 뒤 매장 이름으로 좁혀 보세요.</p></div>
    {orders && !error && <div className="space-y-2 sm:hidden">
      <p className="text-[15px] font-semibold">새 주문 {statusCounts.submitted ?? 0}건 · 현재 목록 {orders.length}건</p>
      {orders.length > 0 && <div className="flex items-center gap-2">
        <select aria-label="상세를 볼 주문" className="maju-input h-11 min-w-0 flex-1 text-[15px]" value={mobileOrder?.id ?? ""} onChange={event => setMobileOrderId(event.target.value)}>
          <option value="">주문 선택</option>
          {orders.map(order => <option key={order.id} value={order.id}>{order.customerName} · {order.lines.length}품목 · {order.deliveryDate} · {storeOrderStatusLabel(order.status)}</option>)}
        </select>
        <Button className="min-h-12 shrink-0 text-[15px]" disabled={!mobileOrder} onClick={() => mobileOrder && void openOrderDetail(mobileOrder)} type="button">상세 보기</Button>
      </div>}
    </div>}
    <div className="flex flex-wrap items-center gap-2">
      <div aria-label="조회 기간" className="flex gap-2 overflow-x-auto pb-1 max-sm:grid max-sm:w-full max-sm:grid-cols-3 max-sm:[&>button]:px-1 max-sm:[&>button]:text-[15px]" role="group">
        {([['today','오늘'],['tomorrow','내일 배송'],['week','이번 주'],['last7','지난 7일'],['month','이번 달'],['custom','직접 선택']] as const).map(([value,label]) => <Button aria-pressed={period === value} className="min-h-11 shrink-0" key={value} onClick={() => choosePeriod(value)} size="sm" variant={period === value ? "default" : "outline"}>{label}</Button>)}
      </div>
      <div aria-label="날짜 기준" className={tabSegmentGroupClass + " ml-auto sm:gap-0 sm:border sm:bg-transparent"} role="group">
        {([['delivery','배송일'],['submitted','접수일']] as const).map(([value,label]) => <TabButton role="button" selected={dateField === value} variant="segment" className="max-sm:text-[15px] sm:text-sm sm:font-semibold sm:aria-pressed:bg-teal-700 sm:aria-pressed:text-white" key={value} onClick={() => { setDateField(value); setPage(1); }} type="button">{label}</TabButton>)}
      </div>
    </div>
    {period === "custom" ? <div className="flex flex-wrap gap-2"><label className="text-sm font-semibold text-slate-700">시작일<input aria-label="시작일" className="maju-input mt-1 block h-11" onChange={(event) => { setFrom(event.target.value); setPage(1); }} type="date" value={from} /></label>
      <label className="text-sm font-semibold text-slate-700">종료일<input aria-label="종료일" className="maju-input mt-1 block h-11" onChange={(event) => { setTo(event.target.value); setPage(1); }} type="date" value={to} /></label></div> : null}
    <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); setStoreName(query.trim()); setPage(1); }} role="search">
      <div aria-label="주문 상태" className="flex max-w-full gap-2 overflow-x-auto pb-1 max-sm:[&>button]:text-[15px]" role="tablist">
        {["all", "overdue", ...STORE_ORDER_STATUSES].map((key) => <Button aria-selected={status === key} className="min-h-11 shrink-0" key={key} onClick={() => { setStatus(key); setPage(1); }} role="tab" size="sm" variant={status === key ? "default" : "outline"}>
          {key === "all" ? "전체" : key === "overdue" ? "배송일 지남" : `${key === "submitted" ? "새 주문" : storeOrderStatusLabel(key)} ${statusCounts[key] || 0}`}
        </Button>)}
      </div>
      <div className="flex w-full items-end gap-2 sm:w-auto sm:min-w-0 sm:flex-1">
        <div className="min-w-0 flex-1 text-sm font-semibold text-slate-700"><span>매장 이름</span>
          <SearchInput aria-label="매장 이름 검색" className="mt-1 max-sm:!h-11 max-sm:w-full" inputProps={{ maxLength: 50, role: "textbox" }} onChange={setQuery} placeholder="두 글자 이상" value={query} />
        </div>
        <Button className="min-h-11 shrink-0" type="submit" variant="outline">검색</Button>
      </div>
    </form>
    </section>
    {!canConfirm && <p className="text-sm text-slate-600">{preview ? "관리자 미리보기입니다. 확인 처리는 고객사 계정에서 합니다." : "주문 관리는 대표·관리자가 합니다. 이 계정은 보기만 할 수 있습니다."}</p>}
    {notice && !selectedOrder && <p className="rounded-lg bg-teal-50 p-3 text-sm text-teal-800" role="status">{notice}</p>}
    {review ? <div aria-label="거래처 확인" className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm" role="region">
      <p className="font-bold">{review.order.customerName} — 처음 거래하는 매장입니다. 같은 거래처가 이미 있는지 확인해 주세요.</p>
      <p className="text-slate-600">확인하기 전에는 이 매장 주문을 확인·배송 처리할 수 없습니다. 기존 거래처에 연결하면 접수된 주문도 그 거래처로 옮겨지고, 자동으로 만든 거래처는 중복으로 표시됩니다.</p>
      {review.candidates === null ? <LoadingState bare label="후보를 찾는 중입니다..." /> : review.candidates.length ? <ul className="divide-y rounded border bg-white">
        {review.candidates.map((c) => <li className="flex flex-wrap items-center justify-between gap-2 p-2" key={c.customerId}>
          <span><b>{c.name}</b> <span className="text-slate-500">{c.address || "주소 없음"} · {c.reason === "business_number" ? "사업자번호 일치" : "이름·주소 비슷함"}</span></span>
          <Button disabled={busyId !== ""} onClick={() => void linkCustomer(review.order, c)} size="sm" variant="outline">이 거래처에 연결</Button></li>)}
      </ul> : <p className="text-slate-600">같은 거래처로 보이는 후보가 없습니다.</p>}
      <div className="flex gap-2"><Button disabled={busyId !== ""} onClick={() => void decide(review.order, "confirm_customer")} size="sm">새 거래처로 확인</Button>
        <Button onClick={() => setReview(null)} size="sm" variant="outline">닫기</Button></div>
    </div> : null}
    {detailLoading ? <LoadingState label="주문 상세를 불러오는 중입니다..." /> : null}
    {detailError && !selectedOrder ? <ErrorState message={detailError} description="주문 목록에서 다시 선택하거나 링크를 확인해 주세요." onRetry={() => setDetailAttempt(value => value + 1)} /> : null}
    {historyV2 ? <div className="xl:[&>[data-order-audience=company]]:grid-cols-[minmax(0,0.85fr)_minmax(560px,1.15fr)]"><OrderListDetail audience="company" detail={orderDetail} list={orderList} onClose={closeOrderDetail} title={selectedOrder ? `${selectedOrder.customerName} 주문 상세` : "주문 상세"} /></div> : <>
      {orderList}
      {selectedOrder ? <Dialog fullScreenOnMobile onClose={closeOrderDetail} size="lg" title={`${selectedOrder.customerName} 주문 상세`}>{orderDetail}</Dialog> : null}
    </>}

    {confirmDialog}
  </section>;
}
