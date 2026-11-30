import { describe, expect, it } from "vitest";
import { parseEcountDeliverySheet } from "@/components/delivery-route-import-parser";

describe("R24-2a Ecount delivery sheet parser", () => {
  it("parses detail rows, nested specifications and numeric strings while ignoring totals", () => {
    const parsed = parseEcountDeliverySheet([
      ["가짜회사 : 판매현황 / 기간"],
      ["일자-No.", "품목명(규격)", "수량", "단가", "공급가액", "부가세", "합계", "거래처명"],
      ["2026/12/01 -1", "가짜 양파 [900g(42/중첩)]", "0.5", "1,200", "600", "", "600", "가짜 매장 (홀)"],
      ["2026/12/01 -1", "가짜 포장 [[pak]]", "2", "300", "600", "60", "660", "가짜 매장 (홀)"],
      ["2026/12 계"], ["총합계"], ["2026/12/01 (화) 오전 1:23:45"]
    ]);
    expect(parsed.format).toBe("detail");
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]).toMatchObject({ deliveryDate: "2026-12-01", productName: "가짜 양파", quantity: "0.5", specification: "900g(42/중첩)", unitPrice: "1,200", vat: "0" });
    expect(parsed.rows[1]).toMatchObject({ productName: "가짜 포장", specification: "[pak]" });
  });

  it("keeps only real summary vouchers for the selected-date UI to filter", () => {
    const parsed = parseEcountDeliverySheet([
      ["가짜회사 : 판매조회"],
      ["일자-No.", "거래처명", "품목명(요약)", "금액합계", "거래유형명"],
      ["2026/12/01 -1", "가짜매장A", "가짜품목 [1KG] 외 2건", "10,000", "매출"],
      ["2026/12/02 -1", "가짜매장B", "가짜품목 [EA]", "", "매출"],
      ["총합계", "", "", "10,000"]
    ]);
    expect(parsed.format).toBe("summary");
    expect(parsed.rows.map((row) => row.deliveryDate)).toEqual(["2026-12-01", "2026-12-02"]);
    expect(parsed.rows[0].productName).toBeUndefined();
    expect(parsed.rows[0].memo).toContain("엑셀 품목 없음");
  });

  it("falls back to manual column matching for an unknown form", () => {
    expect(parseEcountDeliverySheet([["제목"], ["상호", "상품"]])).toEqual({ headers: [], rows: [] });
  });
});
