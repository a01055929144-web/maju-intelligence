import { describe, expect, it } from "vitest";
import { routeUnitVehicleOptions } from "../domains/delivery/route-unit";

describe("routeUnitVehicleOptions", () => {
  it("lists only active route units, keeps the unit name as value and adds the plate to the label", () => {
    const options = routeUnitVehicleOptions([
      { currentVehiclePlateNumber: "00가0000", isActive: true, name: "1호차" },
      { isActive: true, name: "2호차" },
      { currentVehiclePlateNumber: "11나1111", isActive: false, name: "3호차" }
    ]);

    expect(options.names).toEqual(["1호차", "2호차"]);
    expect(options.labels).toEqual({ "1호차": "1호차 · 00가0000", "2호차": "2호차" });
  });
});
