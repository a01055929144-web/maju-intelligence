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
  it("조회 실패와 주문 없음은 다르다. 조회 복구 뒤에만 메모 기준을 적용한다", () => {
    const notes = [{ customerId: "a" }, { customerId: "b" }];
    expect(markNeedsCheck(notes, null)).toEqual(notes.map(note => ({ ...note, orderPending: true })));
    expect(markNeedsCheck(notes, new Map())).toEqual(notes);
  });

  it("접수·출고 확정·배송 중인 주문은 완료 증빙과 섞여도 완료가 아니다", () => {
    const notes = [{ customerId: "a" }];
    for (const status of ["submitted", "received", "in_delivery"]) {
      const orders = new Map([["a", [{ status: "delivered" }, { status }]]]);
      expect(markNeedsCheck(notes, orders)).toEqual([{ customerId: "a", orderPending: true }]);
    }
    expect(markNeedsCheck(notes, new Map([["a", [{ status: "delivered" }, { status: "cancelled" }]]]))).toEqual(notes);
  });
});
