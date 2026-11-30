import { storeOrderStatusLabel } from "./store-order-status";
import { deliveryDateLabel, type ExportOrder } from "./order-export";
import { orderLineRequestText } from "./order-line-request";

/** F5 후속: 주문서 인쇄 — 주문 1건 = A4 세로 1장. 매입가는 없다. 모든 글자는 HTML 이스케이프한다. */
export type PrintOrder = ExportOrder & { loadingPosition?: string | null };

const escapeHtml = (value: string | number) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
const won = (value: number | null, market = false) => (market || value === null ? "시가" : `${value.toLocaleString("ko-KR")}원`);

/** companyPhone: 고객사(유통사) 대표번호. 매장 휴대폰은 인쇄물에 넣지 않는다(대표 결정 11/30). */
export function buildOrderPrintHtml(orders: PrintOrder[], companyPhone?: string | null): string {
  const sheets = orders.map((order) => `<section class="order">
  <h1>주문서 · ${escapeHtml(order.customerName)}</h1>
  <table class="info"><tbody>
    <tr><th>주문번호</th><td>${escapeHtml(order.id)}</td><th>상태</th><td>${escapeHtml(storeOrderStatusLabel(order.status))}</td></tr>
    <tr><th>배송일</th><td>${escapeHtml(deliveryDateLabel(order))}</td><th>주문자</th><td>${escapeHtml(order.orderedBy)}</td></tr>
    <tr><th>배송지</th><td colspan="3">${escapeHtml(order.deliveryAddress ?? "미등록")}</td></tr>
    <tr><th>적치 위치</th><td>${escapeHtml(order.loadingPosition || "미등록")}</td><th>대표번호</th><td>${escapeHtml(companyPhone || "미등록")}</td></tr>
  </tbody></table>
  <table class="lines"><thead><tr><th>품목</th><th>규격</th><th>단위</th><th class="n">수량</th><th class="n">단가</th><th class="n">공급가</th><th class="n">세액</th><th class="n">합계</th><th>요청사항</th></tr></thead><tbody>
${order.lines.map((line) => `    <tr><td>${escapeHtml(line.name)}</td><td>${escapeHtml(line.spec)}</td><td>${escapeHtml(line.unit)}</td><td class="n">${escapeHtml(line.quantity)}</td><td class="n">${won(line.unitPrice, line.marketPrice)}</td><td class="n">${won(line.supply, line.marketPrice)}</td><td class="n">${won(line.tax, line.marketPrice)}</td><td class="n">${won(line.total, line.marketPrice)}</td><td>${escapeHtml(orderLineRequestText(line))}</td></tr>`).join("\n")}
  </tbody></table>
  <p class="total">공급가 ${won(order.supplyAmount)} · 세액 ${won(order.taxAmount)} · <b>합계 ${won(order.knownTotal)}${order.hasMarketPrice ? " + 시가" : ""}</b></p>
  <p class="memo"><b>요청사항</b> ${escapeHtml(order.requestMemo || "없음")}</p>
</section>`).join("\n");
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>주문서</title><style>
@page{size:A4 portrait;margin:12mm}
body{font:12px/1.5 "Malgun Gothic","Apple SD Gothic Neo",sans-serif;color:#000;margin:0}
.order{page-break-after:always;break-after:page}.order:last-child{page-break-after:auto;break-after:auto}
h1{font-size:18px;margin:0 0 8px}
table{width:100%;border-collapse:collapse;margin-bottom:8px}th,td{border:1px solid #444;padding:3px 5px;text-align:left;vertical-align:top;word-break:break-all}
th{background:#eee;white-space:nowrap}.n{text-align:right;white-space:nowrap}.info th{width:14%}
.total{text-align:right;font-size:13px;margin:4px 0}.memo{margin:4px 0}
</style></head><body>${sheets}</body></html>`;
}
