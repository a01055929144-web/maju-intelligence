import { expect, it } from "vitest";
import { hasOrderAmounts } from "../components/orders/order-amount-response";
const order = {
  id: "synthetic", customerName: "합성 매장", deliveryAddress: null, orderedBy: "합성 점주", deliveryDate: null,
  status: "submitted", knownTotal: 0, hasMarketPrice: false, supplyAmount: 0, taxAmount: 0,
  requestMemo: "", submittedAt: "2026-12-02T00:00:00Z",
  lines: [{ name: "합성 품목", spec: "", unit: "봉", quantity: 1, unitPrice: 0, supply: 0, tax: 0, total: 0, marketPrice: false }],
};
it("retains legitimate zero and explicit market-price nulls in the existing export contract", () => {
  expect(hasOrderAmounts(order)).toBe(true);
  expect(hasOrderAmounts({ ...order, hasMarketPrice: true,
    lines: [{ ...order.lines[0], marketPrice: true, unitPrice: null, supply: null, tax: null, total: null }] })).toBe(true);
});
it("does not convert omitted permission fields into zero/market price or a downloadable order", () => {
  for (const key of ["knownTotal", "hasMarketPrice", "supplyAmount", "taxAmount"]) {
    const row = structuredClone(order); Reflect.deleteProperty(row, key); expect(hasOrderAmounts(row)).toBe(false);
  }
  for (const key of ["unitPrice", "supply", "tax", "total", "marketPrice"]) {
    const row = structuredClone(order); Reflect.deleteProperty(row.lines[0], key); expect(hasOrderAmounts(row)).toBe(false);
  }
  expect(hasOrderAmounts({ ...order, knownTotal: NaN })).toBe(false);
  expect(hasOrderAmounts({ ...order, taxAmount: Infinity })).toBe(false);
});
