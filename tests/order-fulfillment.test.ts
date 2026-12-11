import { describe, expect, it } from "vitest";
import { aggregateFulfillment, aggregateSupplierOrder, buildFulfillmentLines, numberFulfillmentStops, resolveFulfillmentOverview } from "../domains/order/fulfillment";

describe("CX-66 fulfillment read model", () => {
  it("groups accepted quantities by delivery date, territory, vehicle and product", () => {
    const rows = aggregateFulfillment(buildFulfillmentLines([
      { orderId: "o1", customerName: "가게 A", deliveryDate: "2026-11-18", territory: "동부", vehicle: "1호차", requestMemo: "", productId: "p1", productName: "양파", specification: "15kg", unit: "망", quantity: 2, marketPrice: false, trackingEnabled: true, supplierNames: [] },
      { orderId: "o2", customerName: "가게 B", deliveryDate: "2026-11-18", territory: "동부", vehicle: "1호차", requestMemo: "", productId: "p1", productName: "양파", specification: "15kg", unit: "망", quantity: 3, marketPrice: false, trackingEnabled: true, supplierNames: [] },
    ]));
    expect(rows).toMatchObject([{ quantity: 5, storeCount: 2, mode: "inventory" }]);
  });

  it("keeps each store request on the matching product summary row", () => {
    const rows = aggregateFulfillment(buildFulfillmentLines([
      { orderId: "o1", customerName: "가게 A", deliveryDate: "2026-11-18", territory: "동부", vehicle: "1호차", requestMemo: "[급함] 작은 양파", productId: "p1", productName: "양파", specification: "15kg", unit: "망", quantity: 2, marketPrice: false, trackingEnabled: true, supplierNames: [] },
      { orderId: "o1", customerName: "가게 A", deliveryDate: "2026-11-18", territory: "동부", vehicle: "1호차", requestMemo: "껍질 없는 것", productId: "p1", productName: "양파", specification: "1kg", unit: "봉", quantity: 1, marketPrice: false, trackingEnabled: true, supplierNames: [] },
    ]));

    expect(rows.map((row) => [row.specification, row.unit, row.requests])).toEqual([
      ["15kg", "망", ["가게 A: [급함] 작은 양파"]],
      ["1kg", "봉", ["가게 A: 껍질 없는 것"]],
    ]);
  });

  it("keeps market and purchase lines in order targets without inventing stock state", () => {
    const lines = buildFulfillmentLines([
      { orderId: "o1", customerName: "가게", deliveryDate: "2026-11-18", territory: "권역 미배정", vehicle: "호차 미배정", requestMemo: "", productId: "p1", productName: "꽃게", specification: "", unit: "kg", quantity: 1, marketPrice: true, trackingEnabled: true, supplierNames: ["수산시장"] },
      { orderId: "o1", customerName: "가게", deliveryDate: "2026-11-18", territory: "권역 미배정", vehicle: "호차 미배정", requestMemo: "", productId: "p2", productName: "떡", specification: "", unit: "팩", quantity: 4, marketPrice: false, trackingEnabled: false, supplierNames: [] },
    ]);
    expect(lines.map((line) => [line.mode, line.supplier])).toEqual([["market", "수산시장"], ["purchase", "매입처 미등록"]]);
  });

  it("keeps app and confirmed Excel quantities in separate totals", () => {
    const rows = aggregateFulfillment(buildFulfillmentLines([
      { orderId: "o1", customerName: "가게", deliveryDate: "2026-12-01", territory: "동부", vehicle: "1호차", requestMemo: "", productId: "p1", productName: "양파", specification: "15kg", unit: "망", quantity: 2, marketPrice: false, trackingEnabled: true, supplierNames: [], source: "app" },
      { orderId: "excel:b1:r1", customerName: "가게", deliveryDate: "2026-12-01", territory: "동부", vehicle: "1호차", requestMemo: "", productId: "p1", productName: "양파", specification: "15kg", unit: "망", quantity: 3, marketPrice: false, trackingEnabled: false, supplierNames: [], source: "excel" },
    ]));
    expect(rows.map((row) => [row.source, row.quantity])).toEqual([["app", 2], ["excel", 3]]);
  });

  it("does not add quantities with different specifications or units", () => {
    const rows = aggregateFulfillment(buildFulfillmentLines([
      { orderId: "o1", customerName: "가게 A", deliveryDate: "2026-12-01", territory: "동부", vehicle: "1호차", requestMemo: "", productId: "p1", productName: "양파", specification: "15kg", unit: "망", quantity: 2, marketPrice: false, trackingEnabled: true, supplierNames: [], source: "app" },
      { orderId: "o2", customerName: "가게 B", deliveryDate: "2026-12-01", territory: "동부", vehicle: "1호차", requestMemo: "", productId: "p1", productName: "양파", specification: "1kg", unit: "봉", quantity: 3, marketPrice: false, trackingEnabled: true, supplierNames: [], source: "app" },
    ]));
    expect(rows.map((row) => [row.specification, row.unit, row.quantity])).toEqual([["15kg", "망", 2], ["1kg", "봉", 3]]);
  });

  it("keeps one stop number for a store and restarts numbering for each vehicle", () => {
    const lines = buildFulfillmentLines([
      { orderId: "o1", customerName: "가게 A", deliveryDate: "2026-12-01", territory: "동부", vehicle: "1호차", requestMemo: "", productId: "p1", productName: "양파", specification: "15kg", unit: "망", quantity: 2, marketPrice: false, trackingEnabled: true, supplierNames: [] },
      { orderId: "o1", customerName: "가게 A", deliveryDate: "2026-12-01", territory: "동부", vehicle: "1호차", requestMemo: "", productId: "p2", productName: "감자", specification: "10kg", unit: "박스", quantity: 1, marketPrice: false, trackingEnabled: true, supplierNames: [] },
      { orderId: "o2", customerName: "가게 B", deliveryDate: "2026-12-01", territory: "동부", vehicle: "1호차", requestMemo: "", productId: "p3", productName: "대파", specification: "", unit: "단", quantity: 3, marketPrice: false, trackingEnabled: true, supplierNames: [] },
      { orderId: "o3", customerName: "가게 C", deliveryDate: "2026-12-01", territory: "서부", vehicle: "2호차", requestMemo: "", productId: "p4", productName: "무", specification: "", unit: "개", quantity: 4, marketPrice: false, trackingEnabled: true, supplierNames: [] },
    ]);

    expect(numberFulfillmentStops(lines).map((line) => [line.vehicle, line.customerName, line.stopNumber]))
      .toEqual([["1호차", "가게 A", 1], ["1호차", "가게 A", 1], ["1호차", "가게 B", 2], ["2호차", "가게 C", 1]]);
  });

  it("adds matching supplier-order quantities without mixing specifications or notes", () => {
    const lines = buildFulfillmentLines([
      { orderId: "o1", customerName: "가게 A", deliveryDate: "2026-12-01", territory: "동부", vehicle: "1호차", requestMemo: "", productId: "p1", productName: "양파", specification: "1kg", unit: "봉", quantity: 2, marketPrice: false, trackingEnabled: false, supplierNames: ["합성 매입처"], source: "app" },
      { orderId: "o2", customerName: "가게 B", deliveryDate: "2026-12-01", territory: "동부", vehicle: "1호차", requestMemo: "", productId: "p1", productName: "양파", specification: "1kg", unit: "봉", quantity: 3, marketPrice: false, trackingEnabled: false, supplierNames: ["합성 매입처"], source: "app" },
      { orderId: "o3", customerName: "가게 C", deliveryDate: "2026-12-01", territory: "동부", vehicle: "1호차", requestMemo: "소포장", productId: "p1", productName: "양파", specification: "1kg", unit: "봉", quantity: 1, marketPrice: false, trackingEnabled: false, supplierNames: ["합성 매입처"], source: "app" },
      { orderId: "o4", customerName: "가게 D", deliveryDate: "2026-12-01", territory: "동부", vehicle: "1호차", requestMemo: "", productId: "p1", productName: "양파", specification: "15kg", unit: "망", quantity: 4, marketPrice: false, trackingEnabled: false, supplierNames: ["합성 매입처"], source: "app" },
    ]);

    expect(aggregateSupplierOrder(lines, "합성 매입처").map((line) => [line.specification, line.requestMemo, line.quantity]))
      .toEqual([["15kg", "", 4], ["1kg", "", 5], ["1kg", "소포장", 1]]);
  });
});

describe("R22 X1/X2 fulfillment overview", () => {
  const rows = [
    { deliveryDate: "2026-12-01", status: "received" as const },
    { deliveryDate: "2026-12-01", status: "received" as const, needsReconfirm: true },
    { deliveryDate: "2026-12-01", status: "submitted" as const },
    { deliveryDate: "2026-12-02", status: "received" as const },
  ];

  it("defaults to the earliest upcoming order date and separates confirmed from confirmation-needed", () => {
    expect(resolveFulfillmentOverview(rows, "2026-11-30")).toEqual({ deliveryDate: "2026-12-01", confirmedCount: 1, needsConfirmationCount: 2 });
  });

  it("uses the selected date and falls back to tomorrow when no upcoming order exists", () => {
    expect(resolveFulfillmentOverview(rows, "2026-11-30", "2026-12-02")).toEqual({ deliveryDate: "2026-12-02", confirmedCount: 1, needsConfirmationCount: 0 });
    expect(resolveFulfillmentOverview([], "2026-11-30").deliveryDate).toBe("2026-12-01");
  });
});
