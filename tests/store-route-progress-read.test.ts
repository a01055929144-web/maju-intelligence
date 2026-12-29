import { beforeEach, expect, it, vi } from "vitest";

const request = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/store", () => ({ supabaseRequest: request }));
import { readStoreRouteProgress } from "../application/delivery/store-route-progress-read";

beforeEach(() => request.mockReset());

it("reads the actual vehicle and unfinished preceding stops in the verified company route", async () => {
  request
    .mockResolvedValueOnce([{ route_plan_confirmation_id: "plan", driver_member_id: "driver", vehicle_id: "vehicle", stop_order: 4 }])
    .mockResolvedValueOnce([{ name: "1호차" }])
    .mockResolvedValueOnce([{ id: "one" }, { id: "two" }]);
  await expect(readStoreRouteProgress("company", "customer", "2099-01-05")).resolves.toEqual({
    vehicleName: "1호차", stopsBefore: 2, etaMinutes: 16,
  });
  expect(request.mock.calls[0][0]).toContain("company_id=eq.company");
  expect(request.mock.calls[0][0]).toContain("customer_id=eq.customer");
  expect(request.mock.calls[2][0]).toContain("route_plan_confirmation_id=eq.plan");
  expect(request.mock.calls[2][0]).toContain("status=in.(planned,arrived)");
});

it("hides progress when the actual vehicle is missing or the route read fails", async () => {
  request.mockResolvedValueOnce([{ route_plan_confirmation_id: "plan", driver_member_id: "driver", vehicle_id: null, stop_order: 1 }]);
  await expect(readStoreRouteProgress("company", "customer", "2099-01-05")).resolves.toBeNull();
  request.mockRejectedValueOnce(new Error("missing draft table"));
  await expect(readStoreRouteProgress("company", "customer", "2099-01-05")).resolves.toBeNull();
});
