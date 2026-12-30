"use client";

import { PurchaseOrderEditor } from "./purchase-order-editor";
import { aggregateFulfillment, aggregateSupplierOrder, numberFulfillmentStops, type FulfillmentLine, type FulfillmentMode } from "@/domains/order/fulfillment";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CommonDataTable, type CommonTableColumn } from "./common-data-table";
import { Button } from "./ui/button";
import { EmptyState, ErrorState, LoadingState } from "./ui/state";
import { Chip } from "@/components/ui/chip";
import { useConfirm } from "@/components/ui/confirm-dialog";

type View = "summary" | "purchase" | "picking" | "loading" | "supplier";
const labels: Record<View, string> = { summary: "선주문 집계", purchase: "사입표", picking: "피킹표", loading: "상차표", supplier: "매입처 발주서" };
const modeLabel: Record<FulfillmentMode, string> = { inventory: "재고", purchase: "사입", market: "시세" };
const sourceLabel = { app: "앱 주문", excel: "이카운트 엑셀" } as const;
type FulfillmentOverview = { deliveryDate: string; confirmedCount: number; needsConfirmationCount: number; afterCutoffCount?: number };

function download(dataUrl: string, filename: string) { const anchor = document.createElement("a"); anchor.href = dataUrl; anchor.download = filename; anchor.click(); }
export function fulfillmentImageFilename(deliveryDate: string, label: string, supplier = "") {
  return `${deliveryDate}-${label}${supplier ? `-${supplier}` : ""}.png`.replace(/[\\/:*?"<>|]/g, "-");
}

export function OrderFulfillmentWorkspace({ ordersEnabled = false, companyId, initialDeliveryDate = "", canDispatch = true, preview = false }: { ordersEnabled?: boolean; companyId: string; initialDeliveryDate?: string; canDispatch?: boolean; preview?: boolean }) {
  const { confirm, confirmDialog } = useConfirm();
  const [deliveryDate, setDeliveryDate] = useState(initialDeliveryDate);
  const [overview, setOverview] = useState<FulfillmentOverview | null>(null);
  const [items, setItems] = useState<FulfillmentLine[] | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [view, setView] = useState<View>("summary");
  const [supplier, setSupplier] = useState("");
  const [dispatching, setDispatching] = useState(false);
  const orderRef = useRef<HTMLDivElement>(null);
  const paperRef = useRef<HTMLDivElement>(null);
  const requestId = useRef(0);
  const load = useCallback(async () => {
    const current = ++requestId.current;
    setError(""); setSuccess(""); setItems(null); setOverview(null);
    const dateQuery = deliveryDate ? `&deliveryDate=${deliveryDate}` : "";
    const response = await fetch(`/api/orders/fulfillment?companyId=${encodeURIComponent(companyId)}${dateQuery}`, { cache: "no-store" });
    const result = await response.json().catch(() => ({})) as { items?: FulfillmentLine[]; message?: string; overview?: FulfillmentOverview };
    if (current !== requestId.current) return;
    if (!response.ok) { setItems([]); setError(result.message || "출고 준비 자료를 불러오지 못했습니다."); return; }
    if (result.overview) { setOverview(result.overview); if (!deliveryDate) setDeliveryDate(result.overview.deliveryDate); }
    setItems(result.items || []);
  }, [companyId, deliveryDate]);
  useEffect(() => { void load(); }, [load]);
  const summary = useMemo(() => aggregateFulfillment(items || []), [items]);
  const appOrderIds = useMemo(() => Array.from(new Set((items || []).filter((line) => line.source === "app").map((line) => line.orderId))), [items]);
  const suppliers = useMemo(() => Array.from(new Set((items || []).filter((line) => line.mode !== "inventory").map((line) => line.supplier))).sort((a, b) => a.localeCompare(b, "ko")), [items]);
  const supplierName = suppliers.includes(supplier) ? supplier : suppliers[0] || "";
  const supplierLines = useMemo(() => aggregateSupplierOrder(items || [], supplierName), [items, supplierName]);

  async function dispatchAll() {
    const orderIds = appOrderIds;
    if (!orderIds.length || !(await confirm({ body: `${orderIds.length}건을 출고 확정할까요? 전표·원장·재고가 함께 반영됩니다.`, confirmLabel: "이 주문 출고 확정", tone: "default" }))) return;
    setDispatching(true); setError(""); setSuccess("");
    try {
      const response = await fetch("/api/orders/fulfillment", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyId, orderIds, idempotencyKey: crypto.randomUUID() }),
      });
      const parsed = await response.json().catch(() => null);
      const result = parsed && typeof parsed === "object" ? parsed as { message?: string; orders?: unknown } : {};
      if (!response.ok) throw new Error(result.message || "출고를 확정하지 못했습니다.");
      const confirmed = Array.isArray(result.orders) ? result.orders : [];
      const confirmedIds = confirmed.map((order) => order && typeof order === "object" && "status" in order && order.status === "in_delivery" && "orderId" in order && typeof order.orderId === "string" ? order.orderId : "");
      if (!Array.isArray(result.orders) || confirmed.length !== orderIds.length || new Set(confirmedIds).size !== orderIds.length || confirmedIds.some((id) => !orderIds.includes(id))) {
        setItems(null);
        throw new Error("출고 결과를 확인하지 못했습니다. 새로고침해 주문 상태를 확인해 주세요.");
      }
      await load();
      setSuccess(`${confirmedIds.length.toLocaleString("ko-KR")}건 출고를 확정했습니다.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "출고를 확정하지 못했습니다."); }
    finally { setDispatching(false); }
  }

  async function saveImage() {
    const paper = view === "supplier" && orderRef.current ? orderRef.current : paperRef.current;
    if (!paper) return;
    try { const { toPng } = await import("html-to-image"); download(await toPng(paper, { backgroundColor: "#ffffff", pixelRatio: 2, ...(paper === orderRef.current ? { width: 700, height: 80 + (paper.textContent?.split("\n").length || 1) * 36, style: { display: "block" } } : {}) }), fulfillmentImageFilename(deliveryDate, labels[view], view === "supplier" ? supplierName : "")); }
    catch { setError("이미지를 만들지 못했습니다. PDF·인쇄를 사용해 주세요."); }
  }

  const summaryColumns: CommonTableColumn<(typeof summary)[number]>[] = [
    { key: "source", label: "출처", value: (row) => sourceLabel[row.source] }, { key: "date", label: "배송일", value: (row) => row.deliveryDate }, { key: "territory", label: "권역", value: (row) => row.territory },
    { key: "vehicle", label: "호차", value: (row) => row.vehicle }, { key: "mode", label: "처리", value: (row) => modeLabel[row.mode] },
    { key: "product", label: "품목", value: (row) => `${row.productName} ${row.specification}`.trim() },
    { key: "supplier", label: "매입처", value: (row) => row.mode === "inventory" ? "-" : row.supplier },
    { key: "requests", label: "품목별 요청", value: (row) => row.requests.join(" / ") || "-" },
    { key: "stores", label: "매장", align: "right", value: (row) => row.storeCount },
    { key: "quantity", label: "합계 수량", align: "right", total: true, value: (row) => row.quantity, render: (row) => `${row.quantity.toLocaleString("ko-KR")} ${row.unit}` },
  ];

  return <section className="space-y-4">{confirmDialog}
    <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
      <div className="flex flex-wrap items-end gap-2"><label className="text-sm font-bold text-slate-700">배송일<input className="maju-input mt-1 block h-11" onChange={(event) => { requestId.current += 1; setItems(null); setDeliveryDate(event.target.value); }} type="date" value={deliveryDate} /></label>
        <Button className="min-h-11" onClick={() => void load()} variant="outline">새로고침</Button></div>
      <div className="flex flex-wrap gap-2"><Button disabled={preview || !canDispatch || dispatching || !appOrderIds.length} onClick={() => void dispatchAll()}>{dispatching ? "확정 중..." : "출고 확정"}</Button><a className="maju-button-secondary min-h-11" href={`/orders?companyId=${encodeURIComponent(companyId)}`}>주문 관리로</a></div>
    </div>
    {overview && overview.deliveryDate === deliveryDate ? <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-700 print:hidden">
      <span>확인된 주문 {overview.confirmedCount.toLocaleString("ko-KR")}건</span>
      <span aria-hidden="true">·</span>
      <span className={overview.needsConfirmationCount ? "text-rose-700" : ""}>확인 필요 {overview.needsConfirmationCount.toLocaleString("ko-KR")}건</span>
      {overview.afterCutoffCount ? <span role="status" className="rounded-full bg-amber-50 px-3 py-1 text-amber-900">
        오늘 마감 이후 새 주문 {overview.afterCutoffCount.toLocaleString("ko-KR")}건
      </span> : null}
      {overview.needsConfirmationCount ? <a className="font-black text-teal-700 underline" href={`/orders?companyId=${encodeURIComponent(companyId)}`}>주문 관리에서 확인</a> : null}
    </div> : null}
    <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">출고 확정하면 작성중 전표·원장·재고가 한 번에 반영됩니다. 발주서 자동 발송은 하지 않습니다.{preview ? " 관리자 미리보기에서는 출고를 확정할 수 없습니다." : !canDispatch ? " 현재 계정은 자료 확인과 인쇄만 할 수 있습니다." : ""}</p>
    {success ? <p className="rounded-lg bg-emerald-50 p-3 text-sm font-bold text-emerald-900" role="status">{success}</p> : null}
    <div className="flex gap-2 overflow-x-auto pb-1 print:hidden" role="tablist">{(Object.keys(labels) as View[]).map((key) => <Chip aria-selected={view === key} className="shrink-0" selected={view === key} key={key} onClick={() => setView(key)} role="tab" type="button">{labels[key]}</Chip>)}</div>
    {error ? <ErrorState message={error} onRetry={() => void load()} /> : items === null ? <LoadingState label="출고 준비 자료를 불러오는 중입니다..." /> : !items.length ? <EmptyState message="확인된 주문이 없습니다." description="선택한 배송일에 출고할 확인 완료 주문이 없습니다. 확정된 엑셀도 없습니다." action={<a className="maju-button-secondary min-h-11" href={`/orders?companyId=${encodeURIComponent(companyId)}`}>주문 관리로</a>} /> : view === "summary" ? <div className="space-y-3"><p className="text-sm font-bold text-slate-700">앱 주문 {(items || []).filter((line) => line.source === "app").length.toLocaleString("ko-KR")}줄 · 이카운트 엑셀 {(items || []).filter((line) => line.source === "excel").length.toLocaleString("ko-KR")}줄 <span className="font-normal">· 출고 확정은 앱 주문만 처리합니다.</span></p><div className="grid gap-3 sm:grid-cols-3">{(["inventory", "purchase", "market"] as FulfillmentMode[]).map((mode) => <div className="maju-stat-card" key={mode}><p className="maju-muted-label">{modeLabel[mode]}</p><p className="text-2xl font-black">{summary.filter((row) => row.mode === mode).length.toLocaleString("ko-KR")}품목</p></div>)}</div><CommonDataTable columns={summaryColumns} emptyMessage="집계할 주문이 없습니다." filename={`${deliveryDate}-선주문-집계.csv`} rowKey={(row) => row.key} rows={summary} settingsKey={`fulfillment:${companyId}`} /></div> : <div className="space-y-3">
      <div className="flex flex-wrap justify-between gap-2 print:hidden">{view === "supplier" ? <label className="text-sm font-bold">매입처<select className="maju-input ml-2 h-11" onChange={(event) => setSupplier(event.target.value)} value={supplierName}>{suppliers.map((name) => <option key={name}>{name}</option>)}</select></label> : <span />}
        <div className="flex gap-2"><Button onClick={() => void saveImage()} variant="outline">이미지 저장</Button><Button onClick={() => window.print()}>PDF·인쇄</Button></div></div>
      {ordersEnabled && view === "supplier" && supplierLines.length > 0 && <div className="peer has-[[data-order-ready]]:print:block">
        <PurchaseOrderEditor paper={orderRef} key={JSON.stringify([supplierName, deliveryDate])} supplier={supplierName} date={deliveryDate} source={supplierLines} />
      </div>}
      <div className="peer-has-[[data-order-ready]]:print:hidden fulfillment-print-paper mx-auto min-h-[260mm] max-w-[210mm] bg-white p-8 text-slate-950 shadow print:min-h-0 print:max-w-none print:p-0 print:shadow-none" data-testid="fulfillment-print-paper" ref={paperRef}>
        <header className="mb-5 border-b-2 border-slate-900 pb-3"><h2 className="text-2xl font-black">{labels[view]}</h2><p className="mt-1 text-sm">배송일 {deliveryDate}{view === "supplier" ? ` · ${supplierName}` : ""}</p></header>
        {view === "purchase" ? <PrintTable headers={["출처", "매입처", "품목", "규격", "필요 수량", "예상 단가", "실제 단가", "메모"]} rows={summary.filter((row) => row.mode !== "inventory").map((row) => [sourceLabel[row.source], row.supplier, row.productName, row.specification || "-", `${row.quantity} ${row.unit}`, "", "", ""])} /> : null}
        {view === "picking" ? <PrintTable headers={["확인", "출처", "보관 위치", "품목", "규격", "총수량", "처리"]} rows={summary.map((row) => ["□", sourceLabel[row.source], "미등록", row.productName, row.specification || "-", `${row.quantity} ${row.unit}`, modeLabel[row.mode]])} /> : null}
        {view === "loading" ? <PrintTable headers={["확인", "출처", "호차", "정류장", "매장", "품목·수량", "보관", "메모 1", "메모 2"]} rows={numberFulfillmentStops(items || []).map((line) => ["□", sourceLabel[line.source], line.vehicle, String(line.stopNumber), line.customerName, `${line.productName} ${line.specification} ${line.quantity}${line.unit}`.replace(/\s+/g, " ").trim(), line.storageLocation || "미등록", line.requestMemo, ""])} /> : null}
        {view === "supplier" ? <PrintTable headers={["출처", "품목", "규격", "수량", "단위", "납품일", "비고"]} rows={supplierLines.map((line) => [sourceLabel[line.source], line.productName, line.specification || "-", String(line.quantity), line.unit, line.deliveryDate, line.requestMemo])} /> : null}
        <p className="mt-5 text-xs text-slate-500">이 문서는 읽기 전용 준비 자료입니다. 발주는 카카오톡 첨부·공유 등 사람이 직접 전달합니다.</p>
      </div>
      <style data-fulfillment-print>{`@page{size:A4 portrait;margin:12mm}@media print{body *{visibility:hidden!important}.fulfillment-print-paper,.fulfillment-print-paper *{visibility:visible!important}.fulfillment-print-paper{position:absolute;left:0;top:0;width:100%;}}`}</style>
    </div>}
  </section>;
}

function PrintTable({ headers, rows }: { headers: string[]; rows: string[][] }) {
  return <table className="w-full border-collapse text-xs"><thead><tr>{headers.map((header) => <th className="border border-slate-700 bg-slate-100 p-2 text-left" key={header}>{header}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={index}>{row.map((value, cell) => <td className="h-9 border border-slate-500 p-2 align-top" key={cell}>{value || " "}</td>)}</tr>)}</tbody></table>;
}
