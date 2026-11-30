import { storeOrderStatusLabel } from "./store-order-status";

/** F5: 주문 관리 엑셀 — 시트 ① 주문 요약, ② 품목 상세. 매입가는 어느 시트에도 넣지 않는다(고객사 화면에서 내려오지 않는 값). */
export type ExportLine = { id?: string; name: string; spec: string; unit: string; quantity: number; unitPrice: number | null; supply: number | null; tax: number | null; total: number | null; marketPrice: boolean; memo?: string; addedBy?: string };
export type ExportOrder = {
  id: string; customerName: string; deliveryAddress: string | null; orderedBy: string; deliveryDate: string | null; status: string; knownTotal: number; hasMarketPrice: boolean;
  supplyAmount: number; taxAmount: number; requestMemo: string; submittedAt: string; lines: ExportLine[];
};
type Cell = string | number;

export const SUMMARY_HEADER = ["주문번호", "접수 시각", "매장", "배송일", "상태", "품목 수", "공급가", "세액", "합계", "시가 포함", "요청사항", "주문자", "배송지"] as const;
export const DETAIL_HEADER = ["주문번호", "매장", "배송일", "상태", "품목", "규격", "단위", "수량", "단가", "공급가", "세액", "합계", "요청사항", "작성자"] as const;

const kst = (iso: string) => new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "short", timeStyle: "short" });
const money = (value: number | null, market: boolean): Cell => (market || value === null ? "시가" : value);

export function buildOrderExportSheets(orders: ExportOrder[]): { summary: Cell[][]; detail: Cell[][] } {
  const summary: Cell[][] = [[...SUMMARY_HEADER]];
  const detail: Cell[][] = [[...DETAIL_HEADER]];
  for (const order of orders) {
    const status = storeOrderStatusLabel(order.status);
    summary.push([order.id, kst(order.submittedAt), order.customerName, order.deliveryDate ?? "배송일 확인 대기", status, order.lines.length,
      order.supplyAmount, order.taxAmount, order.knownTotal, order.hasMarketPrice ? "예" : "아니오", order.requestMemo, order.orderedBy, order.deliveryAddress ?? ""]);
    for (const line of order.lines)
      detail.push([order.id, order.customerName, order.deliveryDate ?? "배송일 확인 대기", status, line.name, line.spec, line.unit, line.quantity,
        money(line.unitPrice, line.marketPrice), money(line.supply, line.marketPrice), money(line.tax, line.marketPrice), money(line.total, line.marketPrice),
        line.memo ?? "", line.addedBy ?? order.orderedBy]);
  }
  return { summary, detail };
}
