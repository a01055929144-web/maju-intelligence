import { describe, expect, it } from "vitest";
import { summarizeStorePayments } from "./store-payment-status";

const order = (id: string, total: number, status = "delivered", market = false) =>
  ({ id, known_total: total, status, has_market_price: market, submitted_at: "2026-11-30T00:00:00Z" });

describe("store postpayment status", () => {
  it("uses confirmed document amounts and only document-linked payments", () => {
    const orders = [order("pending", 10000), order("paid", 20000), order("cancelled", 5000, "cancelled")];
    const result = summarizeStorePayments(orders, orders,
      [{ id: "d1", source_key: "order:pending", document_number: "A", total_amount: 11000 },
        { id: "d2", source_key: "order:paid", document_number: "B", total_amount: 22000 }],
      [{ document_id: "d1", allocated_amount: 4000 }, { document_id: "d2", allocated_amount: 22000 }]);
    expect(result).toMatchObject({ orderTotal: 33000, unpaidTotal: 7000,
      orders: [{ orderId: "pending", status: "pending", unpaid: 7000 }, { orderId: "paid", status: "confirmed", unpaid: 0 }] });
  });

  it("marks an unpriced order as incomplete without calling receipt confirmation a payment", () => {
    const result = summarizeStorePayments([order("market", 12000, "submitted", true)], [order("market", 12000, "submitted", true)], [], []);
    expect(result).toMatchObject({ orderTotal: 12000, unpaidTotal: 12000, amountIncomplete: true,
      orders: [{ status: "pending", amountIncomplete: true, documentNumber: null }] });
  });
});
