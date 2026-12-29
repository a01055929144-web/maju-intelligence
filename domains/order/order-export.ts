import { storeOrderStatusLabel } from "./store-order-status";
import { orderLineRequestText } from "./order-line-request";

/** F5: 주문 관리 엑셀 — 시트 ① 주문 요약, ② 품목 상세. 매입가는 어느 시트에도 넣지 않는다(고객사 화면에서 내려오지 않는 값). */
export type ExportLine = { id?: string; name: string; spec: string; unit: string; quantity: number; unitPrice: number | null; supply: number | null; tax: number | null; total: number | null; marketPrice: boolean; memo?: string; memoTags?: string[]; addedBy?: string };
export type ExportOrder = {
  id: string; customerName: string; deliveryAddress: string | null; orderedBy: string; deliveryDate: string | null; status: string; knownTotal: number; hasMarketPrice: boolean;
  supplyAmount: number; taxAmount: number; requestMemo: string; submittedAt: string; lines: ExportLine[];
};
export type Cell = string | number;

const kst = (iso: string) => new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "short", timeStyle: "short" });
const money = (value: number | null, market: boolean): Cell => (market || value === null ? "시가" : value);
export const deliveryDateLabel = (order: Pick<ExportOrder, "deliveryDate">) => order.deliveryDate ?? "배송일 확인 대기";

/**
 * 열 이름·순서는 여기 한 곳에서만 정한다(ERP 양식 호환이 필요하면 이 두 목록만 바꾼다).
 * 금액·수량은 숫자 셀로 내보낸다(시가만 글자).
 */
export const SUMMARY_COLUMNS: Array<{ header: string; value: (order: ExportOrder) => Cell }> = [
  { header: "주문번호", value: (order) => order.id },
  { header: "접수 시각", value: (order) => kst(order.submittedAt) },
  { header: "매장", value: (order) => order.customerName },
  { header: "배송일", value: deliveryDateLabel },
  { header: "상태", value: (order) => storeOrderStatusLabel(order.status) },
  { header: "품목 수", value: (order) => order.lines.length },
  { header: "공급가", value: (order) => order.supplyAmount },
  { header: "세액", value: (order) => order.taxAmount },
  { header: "합계", value: (order) => order.knownTotal },
  { header: "시가 포함", value: (order) => (order.hasMarketPrice ? "예" : "아니오") },
  { header: "요청사항", value: (order) => order.requestMemo },
  { header: "주문자", value: (order) => order.orderedBy },
  { header: "배송지", value: (order) => order.deliveryAddress ?? "" },
];
export const DETAIL_COLUMNS: Array<{ header: string; value: (order: ExportOrder, line: ExportLine) => Cell }> = [
  { header: "주문번호", value: (order) => order.id },
  { header: "매장", value: (order) => order.customerName },
  { header: "배송일", value: (order) => deliveryDateLabel(order) },
  { header: "상태", value: (order) => storeOrderStatusLabel(order.status) },
  { header: "품목", value: (_, line) => line.name },
  { header: "규격", value: (_, line) => line.spec },
  { header: "단위", value: (_, line) => line.unit },
  { header: "수량", value: (_, line) => line.quantity },
  { header: "단가", value: (_, line) => money(line.unitPrice, line.marketPrice) },
  { header: "공급가", value: (_, line) => money(line.supply, line.marketPrice) },
  { header: "세액", value: (_, line) => money(line.tax, line.marketPrice) },
  { header: "합계", value: (_, line) => money(line.total, line.marketPrice) },
  { header: "요청사항", value: (_, line) => orderLineRequestText(line) },
  { header: "작성자", value: (order, line) => line.addedBy ?? order.orderedBy },
];
export const SUMMARY_HEADER = SUMMARY_COLUMNS.map((column) => column.header);
export const DETAIL_HEADER = DETAIL_COLUMNS.map((column) => column.header);

export function buildOrderExportSheets(orders: ExportOrder[]): { summary: Cell[][]; detail: Cell[][] } {
  const summary: Cell[][] = [[...SUMMARY_HEADER]];
  const detail: Cell[][] = [[...DETAIL_HEADER]];
  for (const order of orders) {
    summary.push(SUMMARY_COLUMNS.map((column) => column.value(order)));
    for (const line of order.lines) detail.push(DETAIL_COLUMNS.map((column) => column.value(order, line)));
  }
  return { summary, detail };
}
