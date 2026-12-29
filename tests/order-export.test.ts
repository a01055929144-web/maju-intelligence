import { describe, expect, it } from "vitest";
import { DETAIL_HEADER, SUMMARY_HEADER, buildOrderExportSheets, type ExportOrder } from "../domains/order/order-export";

const order = (id: string, store: string, lines: number): ExportOrder => ({
  id, customerName: store, deliveryAddress: "서울 송파구", orderedBy: "합성 점주 · 점주", deliveryDate: "2026-12-01", status: "submitted", knownTotal: 11000, hasMarketPrice: false,
  supplyAmount: 10000, taxAmount: 1000, requestMemo: "오전 배송", submittedAt: "2026-11-30T01:00:00Z",
  lines: Array.from({ length: lines }, (_, index) => ({ id: `${id}-l${index}`, name: `품목${index}`, spec: "1kg", unit: "박스", quantity: index + 1, unitPrice: 2000, supply: 2000, tax: 200, total: 2200, marketPrice: false })),
});

describe("F5 주문 엑셀 2시트", () => {
  it("주문 2건(5품목씩) → 요약 2줄, 품목 상세 10줄, 머리글 고정", () => {
    const { summary, detail } = buildOrderExportSheets([order("o1", "합성 홍곱창 1호", 5), order("o2", "합성 홍곱창 2호", 5)]);
    expect(summary[0]).toEqual([...SUMMARY_HEADER]);
    expect(detail[0]).toEqual([...DETAIL_HEADER]);
    expect(summary).toHaveLength(3);
    expect(detail).toHaveLength(11);
    expect(summary[1][5]).toBe(5);
  });
  it("매입가 열이 없고, 시가 줄은 금액 대신 '시가', 작성자는 줄 작성자 → 없으면 주문자", () => {
    expect([...SUMMARY_HEADER, ...DETAIL_HEADER].some((name) => /매입|원가/.test(name))).toBe(false);
    const base = order("o1", "합성", 2);
    base.lines[0] = { ...base.lines[0], unitPrice: null, supply: null, tax: null, total: null, marketPrice: true, memo: "상태 확인 부탁", addedBy: "합성 직원 · 직원" };
    const { detail } = buildOrderExportSheets([base]);
    expect(detail[1].slice(8, 12)).toEqual(["시가", "시가", "시가", "시가"]);
    expect(detail[1][12]).toBe("상태 확인 부탁");
    expect(detail[1][13]).toBe("합성 직원 · 직원");
    expect(detail[2][13]).toBe("합성 점주 · 점주");
  });
  it("배송일이 없으면 확인 대기, 주문이 없으면 머리글만", () => {
    const pending = { ...order("o1", "합성", 1), deliveryDate: null };
    expect(buildOrderExportSheets([pending]).summary[1][3]).toBe("배송일 확인 대기");
    expect(buildOrderExportSheets([]).detail).toHaveLength(1);
  });
  it("품목 배지와 자유 글을 기존 요청사항 열에 함께 적는다", () => {
    const item = order("o1", "합성", 1);
    item.lines[0] = { ...item.lines[0], memoTags: ["급함", "대체 불가"], memo: "상태 확인 부탁" };
    expect(buildOrderExportSheets([item]).detail[1][12]).toBe("[급함] [대체 불가] 상태 확인 부탁");
  });
});
