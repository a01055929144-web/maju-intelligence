import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { importRouteFile } from "../application/route/import-route-file";
import { deliveryImportPresetName, mapDeliveryImportRecord, matchDeliveryImportRow, missingDeliveryImportFields, parseEcountDeliverySheet, suggestDeliveryImportMapping, toImportedDeliveryRow, deliveryImportRowKey } from "../domains/route/delivery-import";

const customers = [
  { id: "hong", name: "홍곱창", businessNumber: "123-45-67890", customerCode: "A-01", phone: "010-1111-2222", address: "서울 강남구 1" },
  { id: "kim", name: "김식당", customerCode: "B-02", phone: "010-3333-4444", address: "서울 강남구 2" },
  { id: "kim2", name: "김식당", phone: "010-3333-4444", address: "서울 강남구 3" }
];

describe("CX-162 delivery import matching", () => {
  it("refreshes the course only after a new route is confirmed", () => {
    const panel = readFileSync("components/delivery-route-import-panel.tsx", "utf8");
    const course = readFileSync("components/today-course-view.tsx", "utf8");
    expect(panel).toContain("if (saved.confirmed) onConfirmed?.()");
    expect(course).toContain("onConfirmed={() => router.refresh()}");
  });

  it("exposes a server use case for manual and bot sales-file previews", () => {
    const result = importRouteFile({
      companyId: "company", deliveryDate: "2026-12-01", runId: "run-1", source: "bot",
      sheet: [["가짜 판매"], ["일자-No.", "품목명(규격)", "수량", "단가", "공급가액", "부가세", "합계", "거래처명"], ["2026/12/01 -1", "가짜 양파 [1KG]", 1, 100, 100, 10, 110, "주식회사 홍곱창(홀)"]]
    }, { customers, memory: new Map() });
    expect(result).toMatchObject({ format: "item-detail", matched: 1, needsReview: 0, runId: "run-1", source: "bot" });
    expect(result.items[0].routeRow).toMatchObject({ customerId: "hong", documentKey: "2026/12/01 -1" });
  });

  it("matches in the required priority order", () => {
    expect(matchDeliveryImportRow({ businessNumber: "1234567890", customerCode: "wrong" }, customers).customer?.id).toBe("hong");
    expect(matchDeliveryImportRow({ customerCode: "b02" }, customers).customer?.id).toBe("kim");
  });

  it("reads an ECOUNT customer code as the store business number, and other codes as plain codes", () => {
    const store = [...customers, { id: "real", name: "다른 상호", businessNumber: "2208162517" }];
    expect(matchDeliveryImportRow({ customerCode: "220-81-62517" }, store)).toMatchObject({ customer: { id: "real" }, key: "business:2208162517", method: "business_number" });
    expect(matchDeliveryImportRow({ customerCode: "1234567890" }, store).status).toBe("needs_review");
    const sheet = [["가짜 판매"], ["일자-No.", "품목명(규격)", "수량", "거래처명", "거래처코드"], ["2026/12/01 -1", "가짜 양파", 1, "이름이 다른 매장", "2208162517"]];
    expect(matchDeliveryImportRow(parseEcountDeliverySheet(sheet, "2026-12-01").rows[0], store).customer?.id).toBe("real");
  });

  it("keeps multiple and missing candidates in review", () => {
    expect(matchDeliveryImportRow({ phone: "01033334444" }, customers).status).toBe("needs_review");
    expect(matchDeliveryImportRow({ customerName: "홍곱창 비슷", address: "서울 강남구 1" }, customers).status).toBe("needs_review");
  });

  it("selects a stable header preset and suggests required ECOUNT columns", () => {
    const headers = ["상품명", "수량", "상호", "단가", "부가세"];
    const mapping = suggestDeliveryImportMapping(headers);
    expect(deliveryImportPresetName(headers)).toBe(deliveryImportPresetName([...headers].reverse()));
    expect(missingDeliveryImportFields(mapping)).toEqual([]);
    expect(mapDeliveryImportRecord({ 상호: " ㈜홍곱창 ", 상품명: "양파", 수량: 2, 단가: 3000, 부가세: 300 }, mapping)).toMatchObject({ customerName: "㈜홍곱창", productName: "양파", quantity: "2", unitPrice: "3000", vat: "300" });
  });

  it("matches a normalized store name alone and remembers ambiguous choices", () => {
    expect(matchDeliveryImportRow({ customerName: " (주) 홍곱창 " }, customers).customer?.id).toBe("hong");
    expect(matchDeliveryImportRow({ customerName: "김식당" }, customers).status).toBe("needs_review");
    expect(matchDeliveryImportRow({ customerName: "김식당" }, customers, "kim2").method).toBe("memory");
  });

  it("parses fake ECOUNT item-detail rows and ignores title, totals, and print time", () => {
    const result = parseEcountDeliverySheet([
      ["회사명 : 가짜유통 / 기간"],
      ["일자-No.", "품목명(규격)", "수량", "단가", "공급가액", "부가세", "합계", "거래처명"],
      ["2026/12/01 -1", "가짜 양파 [900g(42/가짜)]", "0.5", "1,234", "617", "", "617", "(주) 가짜상점(홀)"],
      ["2026/12/01 -1", "가짜 포장 [[pak]]", "2", "300", "600", "60", "660", "(주) 가짜상점(홀)"],
      ["2026/12 계"], ["총합계"], ["2026/12/01 (화) 오전 1:02:03"]
    ], "2026-12-01");
    expect(result).toMatchObject({ format: "item-detail", excludedOtherDates: 0, ignoredRows: 3 });
    expect(result.rows).toEqual([
      expect.objectContaining({ documentKey: "2026/12/01 -1", productName: "가짜 양파", specification: "900g(42/가짜)", quantity: "0.5", unitPrice: "1234", vat: "0" }),
      expect.objectContaining({ documentKey: "2026/12/01 -1", productName: "가짜 포장", specification: "[pak]", quantity: "2", vat: "60" })
    ]);
  });

  it("parses fake multi-day ECOUNT summaries for the selected delivery date without guessing items", () => {
    const result = parseEcountDeliverySheet([
      ["가짜 판매조회"],
      ["일자-No.", "거래처명", "품목명(요약)", "금액합계", "거래유형명", "창고명", "회계반영여부", "인쇄", "불러온전표"],
      ["2026/12/01 -1", "가짜상점", "가짜 양파 [1KG] 외 2건", "9,900", "판매", "가짜창고", "미반영", "인쇄", "불러오기"],
      ["2026/12/02 -1", "다른상점", "가짜 감자 외 1건", "", "판매", "가짜창고", "미반영", "인쇄", "불러오기"]
    ], "2026-12-01");
    expect(result).toMatchObject({ format: "document-summary", excludedOtherDates: 1, ignoredRows: 0 });
    expect(result.rows).toEqual([expect.objectContaining({ customerName: "가짜상점", documentKey: "2026/12/01 -1", documentSummaryOnly: true, totalAmount: "9900" })]);
    expect(result.rows[0].productName).toBeUndefined();
    expect(result.rows[0].quantity).toBeUndefined();
  });

  it("retries a fake store name after removing a trailing branch or company suffix", () => {
    expect(matchDeliveryImportRow({ customerName: "주식회사 가짜상점(홀)" }, [{ id: "store", name: "가짜상점" }]).customer?.id).toBe("store");
    expect(matchDeliveryImportRow({ customerName: "가짜식당(부식)" }, [{ id: "a", name: "가짜식당" }, { id: "b", name: "가짜식당" }]).status).toBe("needs_review");
  });

  it("reuses a human choice and creates a stable row idempotency key", () => {
    expect(matchDeliveryImportRow({ phone: "01033334444" }, customers, "kim2").method).toBe("memory");
    const row = { customerCode: "A-01", deliveryDate: "2026-11-30", productName: "양파", quantity: "2" };
    expect(deliveryImportRowKey(row, 1)).toBe(deliveryImportRowKey({ ...row }, 1));
    expect(deliveryImportRowKey(row, 1)).not.toBe(deliveryImportRowKey(row, 2));
  });

  it("hands the matched row to the 03 room route contract without guessing quantity mode", () => {
    expect(toImportedDeliveryRow({ productKey: "onion", productName: "양파", quantity: "2", specification: "15kg", unit: "망", unitPrice: "3000", vat: "300" }, "hong", "2026-11-30", 1)).toMatchObject({
      customerId: "hong",
      deliveryDate: "2026-11-30",
      items: [{ productKey: "onion", productName: "양파", quantity: 2, specification: "15kg", unit: "망", unitPrice: "3000", vat: "300" }],
      quantityMode: undefined
    });
  });
});
