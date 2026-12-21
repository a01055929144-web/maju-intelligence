import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { storePaymentDueBanner } from "@/domains/order/store-payment-due-banner";
import { storeHistoryDateRange } from "@/domains/order/store-history-period";
import { StorePaymentDueStrip } from "@/components/store-payment-due-strip";
import { storePaymentDueFallback } from "@/domains/order/store-payment-due-fallback";

const summary = (date: string, unpaidTotal = 340095) => ({ unpaidTotal, amountIncomplete: false, paymentDueDate: date,
  orders: [{ orderId: "order", unpaid: unpaidTotal, paymentDueDate: date }] });

describe("매장 결제일 띠", () => {
  it("uses KST calendar days for neutral, warning, and overdue tones", () => {
    expect(storePaymentDueBanner(summary("2026-12-31"), "2026-12-21")).toMatchObject({ dayOffset: 10, label: "D-10", tone: "neutral" });
    expect(storePaymentDueBanner(summary("2026-12-31"), "2026-12-28")).toMatchObject({ dayOffset: 3, label: "D-3", tone: "warning" });
    expect(storePaymentDueBanner(summary("2026-12-31"), "2027-01-02")).toMatchObject({ dayOffset: -2, label: "결제일 지남 · D+2", tone: "overdue", overdueOrderIds: ["order"] });
  });

  it("hides zero balances and keeps a private account out of the strip", () => {
    expect(storePaymentDueBanner(summary("2026-12-31", 0), "2026-12-21")).toBeNull();
    const banner = storePaymentDueBanner(summary("2026-12-31"), "2026-12-21")!;
    const privateHtml = renderToStaticMarkup(<StorePaymentDueStrip banner={banner} />);
    expect(privateHtml).toContain("미결제"); expect(privateHtml).not.toContain("계좌 복사");
    const publicHtml = renderToStaticMarkup(<StorePaymentDueStrip banner={banner} account={{ bank: "합성은행", number: "000-000", holder: "합성" }} />);
    expect(publicHtml).toContain("합성은행 000-000"); expect(publicHtml).toContain("계좌 복사");
  });

  it("keeps the server-selected due date when filtered rows contain an earlier estimate", () => {
    const result = storePaymentDueBanner({ ...summary("2026-12-31"), orders: [
      { orderId: "estimated", unpaid: 1000, paymentDueDate: "2026-12-22" },
    ] }, "2026-12-21");
    expect(result).toMatchObject({ date: "2026-12-31", label: "D-10" });
  });

  it("calculates the delivery-date periods without crossing KST month boundaries", () => {
    expect(storeHistoryDateRange("month", "2026-12-21")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(storeHistoryDateRange("previous", "2026-12-21")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(storeHistoryDateRange("three", "2026-12-21")).toEqual({ from: "2026-10-01", to: "2026-12-21" });
    expect(storeHistoryDateRange("custom", "2026-12-21", "2026-12-05", "2026-12-04")).toBeNull();
  });

  it("uses only unpaid orders for fallback dates and converts submissions to KST", () => {
    const result = storePaymentDueFallback([
      { orderId: "paid", unpaid: 0, paymentDueDate: null },
      { orderId: "unpaid", unpaid: 1000, paymentDueDate: null },
    ], [
      { id: "paid", submitted_at: "2026-12-01T14:59:00.000Z" },
      { id: "unpaid", submitted_at: "2026-12-01T15:01:00.000Z" },
    ], "7일");
    expect(result.paymentDueDate).toBe("2026-12-09");
    expect(result.rows.map(row => row.paymentDueDate)).toEqual(["2026-12-08", "2026-12-09"]);
  });
});
