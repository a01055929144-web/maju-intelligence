import { describe, expect, it } from "vitest";
import { deliveryLocationNeedsReview, evaluateGeofence, geofenceAllowsSave, geofenceNeedsReview } from "../domains/field/geofence";
import { mobileMenuByPermission } from "../domains/organization/menu-by-permission";

const store = { lat: 37.5, lng: 127.0 };
describe("geofence (500m default)", () => {
  it("inside / outside by radius (~330m north is inside 500, outside 300)", () => {
    const near = { lat: 37.503, lng: 127.0, accuracyMeters: 20 };
    expect(evaluateGeofence({ position: near, store }).status).toBe("inside");
    expect(evaluateGeofence({ position: near, store, radiusMeters: 300 }).status).toBe("outside");
    expect(evaluateGeofence({ position: { lat: 37.52, lng: 127.0, accuracyMeters: 20 }, store }).status).toBe("outside");
  });
  it("never blocks when position is unknown, inaccurate (>200m) or the store has no coordinate", () => {
    for (const result of [
      evaluateGeofence({ position: null, store }),
      evaluateGeofence({ position: { lat: 37.9, lng: 127.9, accuracyMeters: 250 }, store }),
      evaluateGeofence({ position: { lat: 37.5, lng: 127.0 }, store: {} }),
    ]) { expect(result.status).toBe("unknown"); expect(geofenceAllowsSave(result)).toBe(true); expect(geofenceNeedsReview(result)).toBe(true); }
    expect(geofenceAllowsSave(evaluateGeofence({ position: { lat: 37.52, lng: 127.0, accuracyMeters: 10 }, store }))).toBe(false);
  });
  it("an unsupported radius falls back to 500", () => {
    expect(evaluateGeofence({ position: { lat: 37.503, lng: 127.0 }, store, radiusMeters: 50 }).status).toBe("inside");
  });
  it("marks only the explicit saved review line for the customer screen", () => {
    expect(deliveryLocationNeedsReview("정상 배송\n 위치 확인 필요 \n알림 방식: 없음")).toBe(true);
    expect(deliveryLocationNeedsReview("위치 확인: 배송 완료 시점에 확인됨")).toBe(false);
  });
});

describe("mobile menu by permission", () => {
  it("shows only allowed menus in priority order", () => {
    expect(mobileMenuByPermission(["sales_leads_map", "delivery_app"])).toEqual({ tabs: ["delivery", "sales"], more: [] });
    expect(mobileMenuByPermission(["pc_access"])).toEqual({ tabs: [], more: [] });
  });
  it("more than four collapses the tail into 더보기", () => {
    expect(mobileMenuByPermission(["delivery_app", "sales_leads_map", "orders_fulfillment", "vouchers_money"])).toEqual({ tabs: ["delivery", "sales", "orders", "money"], more: [] });
  });
});
