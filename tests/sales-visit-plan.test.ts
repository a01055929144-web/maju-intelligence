import { describe, expect, it } from "vitest";
import { orderSalesVisitPlan, SALES_VISIT_PLAN_MAX } from "../domains/route/sales-visit-plan";

describe("12/27 고른 매장으로 동선", () => {
  it("내 위치에서 가까운 곳부터, 좌표 없는 곳은 맨 뒤", () => {
    const ids = orderSalesVisitPlan([
      { id: "far", lat: 37.503, lng: 127.0 }, { id: "nocoord", lat: Number.NaN, lng: Number.NaN },
      { id: "near", lat: 37.501, lng: 127.0 }, { id: "mid", lat: 37.502, lng: 127.0 }
    ], { lat: 37.5, lng: 127.0 });
    expect(ids).toEqual(["near", "mid", "far", "nocoord"]);
  });
  it("중복을 빼고 최대 개수까지만", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ id: `l${i}`, lat: 37.5 + i * 0.0001, lng: 127.0 }));
    expect(orderSalesVisitPlan([...many, many[0]])).toHaveLength(SALES_VISIT_PLAN_MAX);
  });
});
