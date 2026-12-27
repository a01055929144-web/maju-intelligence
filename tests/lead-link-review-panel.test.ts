import { describe, expect, it } from "vitest";
import { resolvableReviews } from "../components/lead-link-review-panel";

describe("리드 연결 확인 목록", () => {
  it("거래처가 하나로 정해지고 후보가 있는 것만 고를 수 있다", () => {
    const candidate = { id: "l1", name: "합성", address: "", status: "" };
    const base = { reviewType: "customer_link_review" as const, customerName: "합성", storeAccountId: null };
    expect(resolvableReviews([
      { ...base, customerId: "c1", blockedReason: null, candidates: [candidate] },
      { ...base, customerId: null, blockedReason: "ambiguous_customer", candidates: [candidate] },
      { ...base, customerId: "c3", blockedReason: null, candidates: [] }
    ]).map((review) => review.customerId)).toEqual(["c1"]);
  });
});
