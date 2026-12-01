import { describe, expect, it } from "vitest";
import { routeLinkCheck } from "../domains/delivery/route-link-check";

const units = [
  { name: "1호차", isActive: true, currentVehicleId: "v1", defaultDriverStaffMemberId: "d1" },
  { name: "2호차", isActive: true, currentVehicleId: null, defaultDriverStaffMemberId: null },
  { name: "3호차", isActive: false, currentVehicleId: null, defaultDriverStaffMemberId: null },
];

describe("route link check", () => {
  it("counts blank and unknown-vehicle customers separately and lists them", () => {
    const result = routeLinkCheck([
      { id: "a", name: "A", deliveryVehicle: "1호차" },
      { id: "b", name: "B", deliveryVehicle: "  " },
      { id: "c", name: "C", deliveryVehicle: null },
      { id: "d", name: "D", deliveryVehicle: "1톤" },
      { id: "e", name: "E", deliveryVehicle: "3호차" },
    ], units);
    expect(result.unlinkedCustomers.map((customer) => customer.id)).toEqual(["b", "c", "d", "e"]);
    expect([result.blankCustomerCount, result.unknownVehicleCustomerCount]).toEqual([2, 2]);
  });
  it("only active units count as missing a driver or a vehicle", () => {
    const result = routeLinkCheck([], units);
    expect(result.unitsWithoutDriver).toEqual(["2호차"]);
    expect(result.unitsWithoutVehicle).toEqual(["2호차"]);
  });
  it("matches names ignoring surrounding spaces", () => {
    expect(routeLinkCheck([{ id: "a", name: "A", deliveryVehicle: " 1호차 " }], units).unlinkedCustomers).toEqual([]);
  });
});
