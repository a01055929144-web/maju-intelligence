import { describe, expect, it } from "vitest";
import { deliveryImportRowKey, matchDeliveryImportRow, toImportedDeliveryRow } from "../domains/route/delivery-import";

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

  it("reuses a human choice and creates a stable row idempotency key", () => {
    expect(matchDeliveryImportRow({ phone: "01033334444" }, customers, "kim2").method).toBe("memory");
    const row = { customerCode: "A-01", deliveryDate: "2026-11-30", productName: "양파", quantity: "2" };
    expect(deliveryImportRowKey(row, 1)).toBe(deliveryImportRowKey({ ...row }, 1));
    expect(deliveryImportRowKey(row, 1)).not.toBe(deliveryImportRowKey(row, 2));
  });

  it("hands the matched row to the 03 room route contract without guessing quantity mode", () => {
    expect(toImportedDeliveryRow({ productKey: "onion", productName: "양파", quantity: "2", unit: "망" }, "hong", "2026-11-30", 1)).toMatchObject({
      customerId: "hong",
      deliveryDate: "2026-11-30",
      items: [{ productKey: "onion", productName: "양파", quantity: 2, unit: "망" }],
      quantityMode: undefined
    });
  });
});
