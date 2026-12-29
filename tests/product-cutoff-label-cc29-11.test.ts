import { describe, expect, it } from "vitest";
import { nextOrderableDate, productCutoffText } from "../domains/order/product-cutoff-label";

describe("productCutoffText", () => {
  it("keeps the old wording for same-day cutoffs and shows the pre-order badge for 1+ days", () => {
    expect(productCutoffText({ daysBefore: 0, time: "12:00" })).toBe("이 상품 0일 전 12:00 마감");
    expect(productCutoffText({ daysBefore: 1, time: "14:00" })).toBe("선주문 · 배송 전날 14:00 마감");
    expect(productCutoffText({ daysBefore: 3, time: "09:30" })).toBe("선주문 · 배송 3일 전 09:30 마감");
  });
});

describe("nextOrderableDate", () => {
  const days = [
    { date: "2026-12-02", ok: true },
    { date: "2026-12-03", ok: true },
    { date: "2026-12-04", ok: true },
    { date: "2026-12-05", ok: false },
    { date: "2026-12-06", ok: true },
  ];
  const kst = (value: string) => Date.parse(`${value}+09:00`);
  it("skips dates whose cutoff already passed (1 day before 14:00)", () => {
    // 12/2 14:30 → 12/3 배송 마감(12/2 14:00)은 지남 → 12/4 가능
    expect(nextOrderableDate({ daysBefore: 1, time: "14:00" }, days, kst("2026-12-02T14:30:00"))).toBe("2026-12-04");
    expect(nextOrderableDate({ daysBefore: 1, time: "14:00" }, days, kst("2026-12-02T10:00:00"))).toBe("2026-12-03");
  });
  it("ignores days that are not deliverable and returns null when nothing is left", () => {
    expect(nextOrderableDate({ daysBefore: 1, time: "14:00" }, days, kst("2026-12-04T15:00:00"))).toBe("2026-12-06");
    expect(nextOrderableDate({ daysBefore: 1, time: "14:00" }, days, kst("2026-12-06T00:00:00"))).toBeNull();
  });
});
