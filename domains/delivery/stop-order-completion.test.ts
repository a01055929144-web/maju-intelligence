import { describe, expect, it } from "vitest";
import { markNeedsCheck, stopCompletionState } from "./stop-order-completion";

describe("stop order completion", () => {
  it("order delivered -> complete", () => {
    expect(stopCompletionState([{ status: "delivered" }])).toBe("complete");
  });
  it("order exists but not delivered -> needs_check (cancelled ignored)", () => {
    expect(stopCompletionState([{ status: "submitted" }])).toBe("needs_check");
    expect(stopCompletionState([{ status: "delivered" }, { status: "received" }])).toBe("needs_check");
    expect(stopCompletionState([{ status: "cancelled" }, { status: "delivered" }])).toBe("complete");
  });
  it("no order -> note alone completes", () => {
    expect(stopCompletionState(undefined)).toBe("complete");
    expect(stopCompletionState([{ status: "cancelled" }])).toBe("complete");
  });
  it("marks only events whose customer has an undelivered order", () => {
    const events = [{ customerId: "a" }, { customerId: "b" }, { customerId: "c" }];
    const orders = new Map([["a", [{ status: "delivered" }]], ["b", [{ status: "submitted" }]]]);
    expect(markNeedsCheck(events, orders)).toEqual([{ customerId: "a" }, { customerId: "b", orderPending: true }, { customerId: "c" }]);
  });
});
