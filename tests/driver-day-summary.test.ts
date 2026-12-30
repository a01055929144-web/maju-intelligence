import { describe, expect, it } from "vitest";
import { countFailedStopsByReason, summarizeDriverDay } from "../domains/delivery/driver-day-summary";

describe("driver day summary", () => {
  it("deduplicates legacy and stop completions and counts actual failed, sales, and photos", () => {
    const summary = summarizeDriverDay([
      { customer_id: "customer-a", id: "delivery-a", status: "completed", stop_type: "delivery" },
      { customer_id: "customer-b", id: "delivery-b", status: "problem", stop_type: "delivery" },
      { customer_id: "customer-c", id: "delivery-c", status: "not_delivered", stop_type: "delivery" },
      { customer_id: null, id: "sales-a", status: "completed", stop_type: "sales" },
      { customer_id: null, id: "sales-b", status: "not_delivered", stop_type: "sales" }
    ], new Set(["customer-a"]), 4);
    expect(summary).toEqual({ completed: 2, failed: 2, photos: 4, sales: 1 });
  });
  it("keeps pending orders out of the summary even when the stop is closed", () => {
    const summary = summarizeDriverDay([
      { customer_id: "pending", id: "stop-a", status: "completed", stop_type: "delivery" },
      { customer_id: "done", id: "stop-b", status: "completed", stop_type: "delivery" }
    ], new Set(["done"]), 2, new Set(["pending"]));
    expect(summary).toEqual({ completed: 1, failed: 0, photos: 2, sales: 0 });
  });
});

it("groups only failed visits and never prints unknown codes", () => {
  const stops = ["closed", "no_time", "closed", null, "unknown"].map((reason_code, index) => ({
    id: String(index), customer_id: null, status: "not_delivered", stop_type: "sales" as const, reason_code,
  }));
  expect(countFailedStopsByReason([])).toEqual([]);
  const rows = countFailedStopsByReason([...stops, { ...stops[0], status: "completed" }, { ...stops[0], status: "planned" }]);
  expect(rows).toEqual([{ label: "문이 닫혀 있음", count: 2 }, { label: "기타·사유 없음", count: 2 }, { label: "시간이 없어 못 들름", count: 1 }]);
  expect(rows.reduce((total, row) => total + row.count, 0)).toBe(summarizeDriverDay(stops, new Set(), 0).failed);
});
