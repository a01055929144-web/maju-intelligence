import { describe, expect, it } from "vitest";
import { buildOrderPrintHtml, type PrintOrder } from "../domains/order/order-print";
import { buildOrderExportSheets } from "../domains/order/order-export";

const order = (id: string, store: string): PrintOrder => ({
  id, customerName: store, deliveryAddress: "서울 <송파구>", orderedBy: "합성 점주", deliveryDate: "2026-12-01", status: "submitted", knownTotal: 6600, hasMarketPrice: false,
  supplyAmount: 6000, taxAmount: 600, requestMemo: "오전 \"배송\"", submittedAt: "2026-11-30T01:00:00Z", loadingPosition: "뒷문",
  lines: [{ name: "양파", spec: "1kg", unit: "봉", quantity: 3, unitPrice: 2000, supply: 6000, tax: 600, total: 6600, marketPrice: false, memo: "<b>작은 것</b>" },
    { name: "시가 생선", spec: "", unit: "kg", quantity: 1, unitPrice: null, supply: null, tax: null, total: null, marketPrice: true }],
});

describe("주문서 인쇄 HTML", () => {
  it("주문 1건 = 1장, A4 세로, 모든 글자는 이스케이프, 시가 줄은 '시가', 매입가 없음", () => {
    const html = buildOrderPrintHtml([order("o1", "합성 1호"), order("o2", "합성 2호")], "02-123-4567");
    expect(html).toContain("대표번호");
    expect(html).toContain("02-123-4567");
    expect(html).not.toContain("5678");   // 매장 번호(끝 4자리 포함)는 인쇄하지 않는다
    expect(html.match(/class="order"/g)).toHaveLength(2);
    expect(html).toContain("size:A4 portrait");
    expect(html).toContain("서울 &lt;송파구&gt;");
    expect(html).toContain("&lt;b&gt;작은 것&lt;/b&gt;");
    expect(html).not.toContain("<b>작은 것");
    expect(html).toContain("시가");
    expect(html).toContain("합계 6,600원");
    expect(html).not.toMatch(/매입|원가/);
  });

  it("선택하지 않은 부가 정보는 빼고 기본 주문 정보와 합계는 유지한다", () => {
    const item = order("00000000-0000-4000-8000-000000000001", "합성 1호");
    const html = buildOrderPrintHtml([item], "02-123-4567", {
      showDeliveryAddress: false,
      showLoadingPosition: false,
      showRequestMemo: false,
      showOrderedBy: false,
      showCompanyPhone: false,
    });
    expect(html).toContain("합성 1호");
    expect(html).toContain("2026-12-01");
    expect(html).toContain("접수");
    expect(html).toContain("양파");
    expect(html).toContain("합계 6,600원");
    expect(html).not.toMatch(/배송지|적치 위치|요청사항|주문자|대표번호/);
    expect(html).not.toContain(item.id);
  });
});

describe("엑셀 열은 한 곳에서 정한다", () => {
  it("금액·수량은 숫자 셀, 시가만 글자", () => {
    const { detail } = buildOrderExportSheets([order("o1", "합성 1호")]);
    expect(detail[1][7]).toBe(3);
    expect(detail[1][8]).toBe(2000);
    expect(detail[2][8]).toBe("시가");
    expect(typeof detail[1][11]).toBe("number");
  });
});

it("품목 배지·글을 인쇄하고 HTML 문자를 이스케이프한다", () => {
  const item = order("o1", "합성");
  item.lines[0] = { ...item.lines[0], memoTags: ["급함", "<대체 불가>"], memo: "작은 것" };
  const html = buildOrderPrintHtml([item]);
  expect(html).toContain("[급함] [&lt;대체 불가&gt;] 작은 것");
  expect(html).not.toContain("[<대체 불가>]");
});
