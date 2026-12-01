import { describe, expect, it } from "vitest";
import { assignImportedRowsToRoutes } from "../domains/delivery/imported-route-assignment";

const customers = [
  { customerId: "hong", territoryId: "east" },
  { customerId: "kim", territoryId: "west" },
  { customerId: "unassigned" },
];
const routeUnits = [
  { id: "route-east", territoryId: "east", name: "동부 1호차", driverName: "기사 A", vehicleName: "1호차", isActive: true },
  { id: "route-west-a", territoryId: "west", name: "서부 1호차", driverName: "기사 B", vehicleName: "2호차", isActive: true },
  { id: "route-west-b", territoryId: "west", name: "서부 2호차", driverName: "기사 C", vehicleName: "3호차", isActive: true },
];

describe("CX-162 imported delivery route assignment", () => {
  it("merges the same customer and date into one stop and totals item quantities", () => {
    const result = assignImportedRowsToRoutes([
      { rowKey: "file:1", customerId: "hong", deliveryDate: "2026-11-30", memo: "문 앞", items: [{ productKey: "onion", productName: "양파", quantity: 2, unit: "망" }] },
      { rowKey: "file:2", customerId: "hong", deliveryDate: "2026-11-30", memo: "문 앞", items: [{ productKey: "onion", productName: "양파", quantity: 3, unit: "망" }] },
    ], customers, routeUnits);

    expect(result).toEqual([expect.objectContaining({
      customerId: "hong", routeUnitId: "route-east", driverName: "기사 A", status: "ready",
      rowKeys: ["file:1", "file:2"], memos: ["문 앞"],
      items: [{ productKey: "onion", productName: "양파", quantity: 5, unit: "망" }],
    })]);
  });

  it("requires a person when the territory is missing or has multiple active routes", () => {
    const result = assignImportedRowsToRoutes([
      { rowKey: "file:1", customerId: "kim", deliveryDate: "2026-11-30" },
      { rowKey: "file:2", customerId: "unassigned", deliveryDate: "2026-11-30" },
    ], customers, routeUnits);

    expect(result.map((stop) => ({ customerId: stop.customerId, status: stop.status, routeUnitId: stop.routeUnitId }))).toEqual([
      { customerId: "kim", status: "assignment_required", routeUnitId: undefined },
      { customerId: "unassigned", status: "assignment_required", routeUnitId: undefined },
    ]);
  });

  it("keeps different delivery dates as separate stops", () => {
    const result = assignImportedRowsToRoutes([
      { rowKey: "file:1", customerId: "hong", deliveryDate: "2026-11-30" },
      { rowKey: "file:2", customerId: "hong", deliveryDate: "2026-12-01" },
    ], customers, routeUnits);
    expect(result).toHaveLength(2);
  });

  it("adds imported quantities and memo to one existing app-order stop", () => {
    const result = assignImportedRowsToRoutes([
      { rowKey: "file:1", customerId: "hong", deliveryDate: "2026-11-30", memo: "카톡 주문", quantityMode: "additional", items: [{ productKey: "onion", productName: "양파", quantity: 2, unit: "망" }] },
    ], customers, routeUnits, [
      { orderId: "app-order-1", customerId: "hong", deliveryDate: "2026-11-30", items: [{ productKey: "onion", productName: "양파", quantity: 3, unit: "망" }] },
    ]);

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ appOrderIds: ["app-order-1"], rowKeys: ["file:1"], memos: ["카톡 주문"] });
    expect(result[0].items).toEqual([{ productKey: "onion", productName: "양파", quantity: 5, unit: "망" }]);
  });

  it("does not guess that an imported quantity is additional to an existing app order", () => {
    const result = assignImportedRowsToRoutes([
      { rowKey: "file:1", customerId: "hong", deliveryDate: "2026-11-30", memo: "원본 확인 필요", items: [{ productKey: "onion", productName: "양파", quantity: 2, unit: "망" }] },
    ], customers, routeUnits, [
      { orderId: "app-order-1", customerId: "hong", deliveryDate: "2026-11-30", items: [{ productKey: "onion", productName: "양파", quantity: 3, unit: "망" }] },
    ]);

    expect(result[0].items).toEqual([{ productKey: "onion", productName: "양파", quantity: 3, unit: "망" }]);
    expect(result[0].memos).toEqual(["원본 확인 필요"]);
  });

  it("keeps one stop while grouping fake item-detail rows by ECOUNT document", () => {
    const [stop] = assignImportedRowsToRoutes([
      { rowKey: "a:1", customerId: "hong", deliveryDate: "2026-12-01", documentKey: "2026/12/01 -1", items: [{ productKey: "onion", productName: "가짜 양파", quantity: 1 }] },
      { rowKey: "b:1", customerId: "hong", deliveryDate: "2026-12-01", documentKey: "2026/12/01 -2", items: [{ productKey: "potato", productName: "가짜 감자", quantity: 2 }] },
    ], customers, routeUnits);
    expect(stop.documents).toEqual([
      { documentKey: "2026/12/01 -1", items: [{ productKey: "onion", productName: "가짜 양파", quantity: 1 }], summaryOnly: false },
      { documentKey: "2026/12/01 -2", items: [{ productKey: "potato", productName: "가짜 감자", quantity: 2 }], summaryOnly: false },
    ]);
  });
});
