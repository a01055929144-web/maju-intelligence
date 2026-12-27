import { describe, expect, it } from "vitest";
import { routeImportConfirmations, routeImportRememberedChoices } from "../components/delivery-route-import-panel";

const item = (overrides: Record<string, unknown> = {}) => ({
  candidates: [], index: 1, key: "name:가짜매장", method: "name",
  routeRow: { customerId: "customer-1", deliveryDate: "2026-12-27", rowKey: "row-1" },
  row: { customerName: "가짜매장" }, status: "matched" as const, ...overrides
});

describe("CX-N4 delivery route import panel", () => {
  it("splits stores with a complete default vehicle and driver and keeps the rest on the selected driver", () => {
    expect(routeImportConfirmations([
      item({ defaultAssignment: { driverName: "합성 기사 A", vehicleId: "vehicle-a", vehicleName: "합성 1호차" } }),
      item({ index: 2, key: "name:가짜매장2", routeRow: { customerId: "customer-2", deliveryDate: "2026-12-27", rowKey: "row-2" } })
    ], "합성 선택 기사")).toEqual([
      { customerIds: ["customer-1"], driverName: "합성 기사 A" },
      { customerIds: ["customer-2"], driverName: "합성 선택 기사" }
    ]);
    expect(() => routeImportConfirmations([item()], "")).toThrow("배송차를 선택");
  });

  it("stores one choice per remembered key and rejects conflicting choices before PATCH", () => {
    const rows = [item({ status: "needs_review" }), item({ index: 2, status: "needs_review" })];
    expect(routeImportRememberedChoices(rows, { 1: "customer-1", 2: "customer-1" })).toEqual([
      { customerId: "customer-1", matchKey: "name:가짜매장" }
    ]);
    expect(() => routeImportRememberedChoices(rows, { 1: "customer-1", 2: "customer-2" })).toThrow("하나로 맞춰 주세요");
  });
});
