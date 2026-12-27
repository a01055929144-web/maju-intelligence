import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  enabled: vi.fn(),
  request: vi.fn()
}));

vi.mock("@/lib/auth", () => ({
  getRequestAuthScope: vi.fn().mockResolvedValue({ ok: true, companyId: "company-1" }),
  scopeHasCapability: vi.fn().mockReturnValue(true)
}));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: mocks.enabled }));
vi.mock("@/lib/store", () => ({
  getCompanyStaffMemberOptions: vi.fn().mockResolvedValue([{ id: "staff-1", name: "합성 기사", role: "driver" }]),
  getExcelMappingPreset: vi.fn().mockResolvedValue({ preset: null }),
  supabaseRequest: mocks.request
}));

import { POST } from "../app/api/routes/delivery-import/route";

const previewRequest = () => new NextRequest("http://localhost/api/routes/delivery-import", {
  method: "POST",
  body: JSON.stringify({ rows: [
    { customerName: "합성 기본 매장", deliveryDate: "2026-12-27", productName: "합성 품목", quantity: "1" },
    { customerName: "합성 선택 매장", deliveryDate: "2026-12-27", productName: "합성 품목", quantity: "1" }
  ] })
});

describe("CX-N4 delivery route import API defaults", () => {
  beforeEach(() => {
    mocks.enabled.mockReturnValue(true);
    mocks.request.mockReset().mockImplementation((path: string) => {
      if (path.startsWith("normalized_customers?")) return Promise.resolve([
        { id: "customer-1", customer_name: "합성 기본 매장", business_registration_number: null, phone: null, address: "합성 주소 1", assigned_staff_member_id: "staff-1", delivery_vehicle_id: "vehicle-1" },
        { id: "customer-2", customer_name: "합성 선택 매장", business_registration_number: null, phone: null, address: "합성 주소 2", assigned_staff_member_id: "staff-1", delivery_vehicle_id: null }
      ]);
      if (path.startsWith("delivery_route_import_match_memory?")) return Promise.resolve([]);
      if (path.startsWith("delivery_vehicle_master?")) return Promise.resolve([{ id: "vehicle-1", name: "합성 1호차" }]);
      throw new Error(`unexpected request: ${path}`);
    });
  });

  it("returns a default assignment only when the active staff and vehicle both exist", async () => {
    const response = await POST(previewRequest());
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.items[0].defaultAssignment).toEqual({ driverName: "합성 기사", vehicleId: "vehicle-1", vehicleName: "합성 1호차" });
    expect(body.items[1].defaultAssignment).toBeUndefined();
    expect(mocks.request.mock.calls.find(([path]) => String(path).startsWith("delivery_vehicle_master?"))?.[0]).toContain("company_id=eq.company-1&operational_status=eq.active");
  });

  it("does not read assignments while the company feature is off", async () => {
    mocks.enabled.mockReturnValue(false);
    expect((await POST(previewRequest())).status).toBe(404);
    expect(mocks.request).not.toHaveBeenCalled();
  });
});
