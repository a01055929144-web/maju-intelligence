import { describe, expect, it } from "vitest";
import { paymentDueDate, paymentDueRule, PAYMENT_DUE_RULE_OPTIONS } from "../domains/order/payment-due";

describe("payment due terms", () => {
  it("reuses the three approved company profile choices", () => {
    expect(PAYMENT_DUE_RULE_OPTIONS).toEqual(["7일", "15일", "월말"]);
    expect(paymentDueRule(null)).toBeNull();
    expect(() => paymentDueRule("10일")).toThrow("결제 조건");
  });

  it("uses calendar days and the actual month end without holiday adjustment", () => {
    expect(paymentDueDate("2026-12-20", "7일")).toBe("2026-12-27");
    expect(paymentDueDate("2026-12-20", "15일")).toBe("2027-01-04");
    expect(paymentDueDate("2028-02-10", "월말")).toBe("2028-02-29");
  });
});
