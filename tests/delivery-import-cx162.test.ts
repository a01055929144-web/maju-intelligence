import { describe, expect, it } from "vitest";
import { deliveryImportPresetName, mapDeliveryImportRecord, matchDeliveryImportRow, missingDeliveryImportFields, suggestDeliveryImportMapping, toImportedDeliveryRow, deliveryImportRowKey } from "../domains/route/delivery-import";

const customers = [
  { id: "hong", name: "홍곱창", businessNumber: "123-45-67890", customerCode: "A-01", phone: "010-1111-2222", address: "서울 강남구 1" },
  { id: "kim", name: "김식당", customerCode: "B-02", phone: "010-3333-4444", address: "서울 강남구 2" },
  { id: "kim2", name: "김식당", phone: "010-3333-4444", address: "서울 강남구 3" }
];

describe("CX-162 delivery import matching", () => {
  it("matches in the required priority order", () => {
    expect(matchDeliveryImportRow({ businessNumber: "1234567890", customerCode: "wrong" }, customers).customer?.id).toBe("hong");
    expect(matchDeliveryImportRow({ customerCode: "b02" }, customers).customer?.id).toBe("kim");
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
