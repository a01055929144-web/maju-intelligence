"use client";

import { useState } from "react";
import { Notice } from "@/components/ui/notice";
import { parseEcountDeliverySheet, type DeliveryImportRow, type EcountDeliveryFormat } from "@/domains/route/delivery-import";

const fields = [
  ["customerName", "매장 상호", true], ["productName", "상품명", true], ["quantity", "수량", true],
  ["specification", "규격", false], ["unit", "단위", false], ["unitPrice", "단가", false], ["vat", "부가세", false],
  ["businessNumber", "사업자번호", false], ["customerCode", "거래처코드", false], ["phone", "전화", false]
] as const;
type Mapping = Record<string, string>;
type PreviewItem = {
  candidates: Array<{ address?: string; id: string; name: string }>;
  defaultAssignment?: { driverName: string; vehicleId: string; vehicleName: string };
  index: number;
  key: string;
  method: string;
  routeRow?: { customerId: string; deliveryDate: string; items?: Array<{ productKey: string; productName: string; quantity: number; unit?: string }>; memo?: string; rowKey: string };
  row: DeliveryImportRow;
  status: "matched" | "needs_review";
};

export function routeImportRememberedChoices(items: PreviewItem[], choices: Record<number, string>) {
  const byKey = new Map<string, string>();
  for (const item of items) {
    const customerId = choices[item.index];
    if (item.status !== "needs_review" || !customerId) continue;
    const previous = byKey.get(item.key);
    if (previous && previous !== customerId) throw new Error("같은 매장 기억 키에 서로 다른 매장을 선택했습니다. 하나로 맞춰 주세요.");
    byKey.set(item.key, customerId);
  }
  return Array.from(byKey, ([matchKey, customerId]) => ({ customerId, matchKey }));
}

export function routeImportConfirmations(items: PreviewItem[], fallbackDriverName: string) {
  const byDriver = new Map<string, Set<string>>();
  for (const item of items) {
    if (!item.routeRow) continue;
    const driverName = item.defaultAssignment?.driverName || fallbackDriverName;
    if (!driverName) throw new Error("기본 호차·기사가 없는 매장에 적용할 배송차를 선택해 주세요.");
    const customerIds = byDriver.get(driverName) || new Set<string>();
    customerIds.add(item.routeRow.customerId);
    byDriver.set(driverName, customerIds);
  }
  return Array.from(byDriver, ([driverName, customerIds]) => ({ customerIds: Array.from(customerIds), driverName }));
}

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
const clean = (value: unknown) => String(value ?? "").trim();

export function DeliveryRouteImportPanel({ driverName, onConfirmed }: { readonly driverName?: string; readonly onConfirmed?: () => void }) {
  const [deliveryDate, setDeliveryDate] = useState(today);
  const [filename, setFilename] = useState("");
  const [fileHash, setFileHash] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [table, setTable] = useState<unknown[][]>([]);
  const [format, setFormat] = useState<Exclude<EcountDeliveryFormat, "unknown">>();
  const [mapping, setMapping] = useState<Mapping>({});
  const [presetName, setPresetName] = useState("default");
  const [items, setItems] = useState<PreviewItem[]>([]);
  const [choices, setChoices] = useState<Record<number, string>>({});
  const [state, setState] = useState<{ kind: "error" | "success"; message: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const rows = () => format
    ? parseEcountDeliverySheet(table, deliveryDate).rows
    : table.slice(1).filter((row) => row.some((cell) => clean(cell))).map((row) => Object.fromEntries(fields.map(([key]) => [key, mapping[key] ? clean(row[headers.indexOf(mapping[key])]) : undefined])) as DeliveryImportRow);
  const preview = async () => {
    if (!format && fields.filter(([, , required]) => required).some(([key]) => !mapping[key])) return setState({ kind: "error", message: "매장 상호·상품명·수량 칸을 먼저 맞춰 주세요." });
    if (!rows().length) return setState({ kind: "error", message: `${deliveryDate}에 올릴 전표가 없습니다.` });
    setBusy(true); setState(null);
    try {
      const body = format
        ? { deliveryDate, runId: fileHash, sheet: table, source: "manual" }
        : { headers, rows: rows().map((row) => ({ ...row, deliveryDate })) };
      const response = await fetch("/api/routes/delivery-import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message);
      setItems(payload.items); if (payload.mapping) setMapping(payload.mapping); if (payload.presetName) setPresetName(payload.presetName); setChoices({});
    } catch (error) { setState({ kind: "error", message: error instanceof Error ? error.message : "파일을 확인하지 못했습니다." }); }
    finally { setBusy(false); }
  };
  const rememberChoices = async () => {
    let selected: Array<{ customerId: string; matchKey: string }>;
    try { selected = routeImportRememberedChoices(items, choices); }
    catch (error) { return setState({ kind: "error", message: error instanceof Error ? error.message : "매장 선택을 확인해 주세요." }); }
    if (!selected.length) return;
    setBusy(true); setState(null);
    try {
      for (const selection of selected) {
        const response = await fetch("/api/routes/delivery-import", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(selection) });
        if (!response.ok) throw new Error((await response.json().catch(() => null))?.message || "매장 선택을 저장하지 못했습니다.");
      }
      await preview();
    } catch (error) { setState({ kind: "error", message: error instanceof Error ? error.message : "매장 선택을 저장하지 못했습니다." }); setBusy(false); }
  };
  const confirm = async () => {
    const needsSelectedDriver = items.some((item) => item.routeRow && !item.defaultAssignment);
    if (needsSelectedDriver && !driverName) return setState({ kind: "error", message: "기본 호차·기사가 없는 매장에 적용할 배송차를 먼저 선택하세요." });
    if (items.some((item) => item.status !== "matched" || !item.routeRow)) return setState({ kind: "error", message: "확인 필요 행을 모두 연결해 주세요." });
    if (items.some((item) => !item.candidates[0]?.address)) return setState({ kind: "error", message: "주소 확인이 필요한 매장은 자동 배차에서 제외됩니다. 거래처 주소를 먼저 확인해 주세요." });
    setBusy(true); setState(null);
    try {
      await fetch("/api/excel-mapping-presets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mapping, presetName, uploadType: "delivery-route" }) });
      const confirmations = routeImportConfirmations(items, driverName || "");
      const saveResponse = await fetch("/api/routes/delivery-import", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirmations, deliveryDate, fileHash, filename, mapping, rows: items.map((item) => ({ ...item.routeRow, matchKey: item.key, matchMethod: item.method, raw: item.row, rowNumber: item.index })) }) });
      const saved = await saveResponse.json();
      if (!saveResponse.ok) throw new Error(saved.message);
      setState({ kind: "success", message: saved.confirmed
        ? `${deliveryDate} 코스 ${saved.stops}곳을 확정했습니다. 같은 파일은 다시 올려도 중복되지 않습니다.`
        : saved.changeCount ? `이미 확정된 코스는 유지했습니다. 이카운트 변경 ${saved.changeCount}건 — 확인 필요` : "이미 확정된 코스와 같은 내용입니다. 변경 없음" });
      if (saved.confirmed) onConfirmed?.();
    } catch (error) { setState({ kind: "error", message: error instanceof Error ? error.message : "코스를 확정하지 못했습니다." }); }
    finally { setBusy(false); }
  };
  const readFile = async (file?: File) => {
    if (!file) return;
    setBusy(true); setState(null); setItems([]); setFormat(undefined);
    try {
      const XLSX = await import("xlsx");
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array" });
      const nextTable = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { header: 1, defval: "" }) as unknown[][];
      const parsed = parseEcountDeliverySheet(nextTable, deliveryDate);
      const fallbackHeaderIndex = nextTable.findIndex((row) => row.map(clean).some((value) => ["상호", "거래처명", "매장명", "고객명"].includes(value)));
      const nextHeaders = (nextTable[parsed.format === "unknown" ? (fallbackHeaderIndex >= 0 ? fallbackHeaderIndex : 0) : 1] || []).map(clean);
      if (!nextHeaders.length) throw new Error("첫 줄에서 칸 이름을 찾지 못했습니다.");
      const digest = await crypto.subtle.digest("SHA-256", buffer);
      const suggested = await fetch("/api/routes/delivery-import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ headers: nextHeaders }) }).then((response) => response.json());
      if (suggested.message) throw new Error(suggested.message);
      const automaticMapping = parsed.format === "item-detail"
        ? { customerName: "거래처명", productName: "품목명(규격)", quantity: "수량", unitPrice: "단가", vat: "부가세" }
        : parsed.format === "document-summary" ? { customerName: "거래처명" } : {};
      const headerIndex = nextTable.findIndex((row) => row.map(clean).join("\u0000") === nextHeaders.join("\u0000"));
      setFilename(file.name); setFileHash(Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("")); setHeaders(nextHeaders); setTable(parsed.format === "unknown" ? [nextHeaders, ...nextTable.slice(Math.max(0, headerIndex) + 1)] : nextTable); setMapping({ ...(suggested.mapping || {}), ...automaticMapping }); setPresetName(suggested.presetName || "default"); setFormat(parsed.format === "unknown" ? undefined : parsed.format);
    } catch (error) { setState({ kind: "error", message: error instanceof Error ? error.message : "엑셀 파일을 읽지 못했습니다." }); }
    finally { setBusy(false); }
  };

  const needsReview = items.filter((item) => item.status === "needs_review");
  const addressReview = items.filter((item) => item.status === "matched" && !item.candidates[0]?.address);
  const matchedStores = new Set(items.flatMap((item) => item.routeRow?.customerId ? [item.routeRow.customerId] : [])).size;
  const reviewStores = new Set(needsReview.map((item) => item.key)).size;
  const defaultAssignedStores = new Set(items.flatMap((item) => item.defaultAssignment && item.routeRow ? [item.routeRow.customerId] : [])).size;
  const defaultAssignmentLabels = Array.from(new Set(items.flatMap((item) => item.defaultAssignment
    ? [`${item.defaultAssignment.vehicleName} · ${item.defaultAssignment.driverName}`]
    : [])));
  const parsedEcount = format ? parseEcountDeliverySheet(table, deliveryDate) : undefined;
  return <section className="mt-3 rounded-md border border-slate-200 bg-white p-3">
    <p className="text-xs font-semibold text-slate-900">이카운트 주문 엑셀로 오늘 코스 확정</p>
    <p className="mt-1 text-xs font-bold leading-5 text-slate-500">매칭된 매장만 한 정류장으로 확정합니다. 앱 주문과 엑셀 수량은 합산하지 않습니다.</p>
    <div className="mt-3 grid gap-2 sm:grid-cols-[150px_1fr]">
      <input aria-label="배송일" className="maju-input min-h-11" type="date" value={deliveryDate} onChange={(event) => setDeliveryDate(event.target.value)} />
      <input aria-label="이카운트 주문 파일" accept=".xls,.xlsx,.csv" className="block min-h-11 w-full text-sm file:mr-2 file:rounded-md file:border-0 file:bg-teal-50 file:px-3 file:py-2 file:font-bold file:text-teal-900" type="file" onChange={(event) => void readFile(event.target.files?.[0])} />
    </div>
    {format ? <Notice className="mt-3" kind="success">{format === "item-detail" ? "판매현황내역 · 코스와 실제 품목을 함께 가져옵니다." : "판매조회 · 코스만 가져옵니다. 품목·수량은 추정하지 않습니다."} 선택일 {rows().length}행{parsedEcount?.excludedOtherDates ? ` · 다른 날짜 ${parsedEcount.excludedOtherDates}행 제외` : ""}{parsedEcount?.ignoredRows ? ` · 제목·집계 ${parsedEcount.ignoredRows}행 무시` : ""}</Notice> : null}
    {headers.length && !format ? <div className="mt-3 grid gap-2 sm:grid-cols-3">{fields.map(([key, label, required]) => <label className="text-xs font-bold text-slate-600" key={key}>{label}{required ? " *" : ""}<select className="maju-input mt-1 min-h-10 w-full" value={mapping[key] || ""} onChange={(event) => setMapping((current) => ({ ...current, [key]: event.target.value }))}><option value="">사용 안 함</option>{headers.map((header) => <option key={header} value={header}>{header}</option>)}</select></label>)}</div> : null}
    {headers.length ? <button className="maju-button-secondary mt-3 w-full" disabled={busy} onClick={() => void preview()} type="button">{busy ? "확인 중" : "매장 연결 미리보기"}</button> : null}
    {items.length ? <div className="mt-3 space-y-2 text-xs"><p className="font-bold text-slate-700">매장 {matchedStores}곳 · 기본 호차·기사 {defaultAssignedStores}곳 · 선택 호차 {matchedStores - defaultAssignedStores}곳 · 확인 필요 {reviewStores}곳 · 다른 날짜 {parsedEcount?.excludedOtherDates || 0}행 · 주소 확인 {addressReview.length}행</p>{defaultAssignmentLabels.length ? <p className="rounded-md bg-slate-50 px-2 py-1 font-semibold text-slate-600">기본 배정: {defaultAssignmentLabels.join(" · ")}</p> : null}{needsReview.map((item) => <div className="rounded-md border border-amber-200 bg-amber-50 p-2" key={item.index}><p className="font-bold text-amber-900">{item.index}행 {item.row.customerName || "매장명 없음"}</p>{item.candidates.length ? <select className="maju-input mt-2 min-h-10 w-full" value={choices[item.index] || ""} onChange={(event) => setChoices((current) => ({ ...current, [item.index]: event.target.value }))}><option value="">매장 선택</option>{item.candidates.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name}{candidate.address ? ` · ${candidate.address}` : " · 주소 확인 필요"}</option>)}</select> : <p className="mt-1 font-bold text-rose-700">후보 없음 — 거래처에서 먼저 확인해 주세요.</p>}</div>)}{needsReview.some((item) => choices[item.index]) ? <button className="maju-button-secondary w-full" disabled={busy} onClick={() => void rememberChoices()} type="button">선택 기억하고 다시 확인</button> : null}<button className="maju-button-primary w-full" disabled={busy || needsReview.length > 0 || addressReview.length > 0} onClick={() => void confirm()} type="button">{busy ? "확정 중" : defaultAssignedStores === matchedStores ? "기본 호차별 코스로 원자 확정" : `${driverName || "배송차 선택 필요"} 포함 코스로 원자 확정`}</button></div> : null}
    {state ? <Notice className="mt-3" kind={state.kind}>{state.message}</Notice> : null}
  </section>;
}
