import { describe, expect, it } from "vitest";
import { parseLineRequests } from "../application/storefront/save-line-requests";

const product = "60000000-0000-4000-8000-000000000001";
const promotion = "70000000-0000-4000-8000-000000000001";

describe("parseLineRequests", () => {
  it("no list means nothing to save; empty memos are dropped and memos are trimmed", () => {
    expect(parseLineRequests(undefined)).toEqual([]);
    expect(parseLineRequests([{ productId: product, promotionId: null, memo: "   " }])).toEqual([]);
    expect(parseLineRequests([{ productId: product, promotionId: promotion, memo: "  작은 것으로  " }])).toEqual([{ productId: product, promotionId: promotion, memo: "작은 것으로" }]);
  });
  it("rejects bad shapes: not an array, bad ids, memo over 50 chars, non-string memo, too many lines", () => {
    expect(parseLineRequests("x")).toBeNull();
    expect(parseLineRequests([{ productId: "nope", promotionId: null, memo: "a" }])).toBeNull();
    expect(parseLineRequests([{ productId: product, promotionId: "nope", memo: "a" }])).toBeNull();
    expect(parseLineRequests([{ productId: product, promotionId: null, memo: "가".repeat(51) }])).toBeNull();
    expect(parseLineRequests([{ productId: product, promotionId: null, memo: 3 }])).toBeNull();
    expect(parseLineRequests(Array.from({ length: 101 }, () => ({ productId: product, promotionId: null, memo: "a" })))).toBeNull();
  });
  it("accepts exactly 50 characters", () => {
    expect(parseLineRequests([{ productId: product, promotionId: null, memo: "가".repeat(50) }])).toHaveLength(1);
  });
});
