import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({
  db: vi.fn(),
  gate: vi.fn(),
  feature: vi.fn(() => false),
}));

vi.mock("../lib/store", () => ({ supabaseRequest: mocks.db }));
vi.mock("../lib/pricing/promotion-audience-gate", () => ({ promotionAudienceGate: mocks.gate }));
vi.mock("../lib/feature-flags", () => ({ isFeatureEnabled: mocks.feature }));

import { GET } from "../app/api/promotion-audience/route";

const companyId = "10000000-0000-4000-8000-000000000001";

describe("promotion audience customer picker", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.gate.mockResolvedValue({ companyId });
    mocks.db.mockImplementation(async (path: string) => {
      if (path.startsWith("pricing_promotions?")) return [];
      if (path.startsWith("pricing_promotion_targets?")) return [];
      if (path.includes("select=id,customer_name,delivery_manager,delivery_vehicle")) return [{ id: "20000000-0000-4000-8000-000000000001", customer_name: "합성 식당", delivery_manager: "김담당", delivery_vehicle: "1호차" }];
      if (path.includes("select=delivery_manager,delivery_vehicle")) return [
        { delivery_manager: "김담당", delivery_vehicle: "1호차" },
        { delivery_manager: "박담당", delivery_vehicle: "2호차" },
        { delivery_manager: "김담당", delivery_vehicle: "1호차" },
      ];
      return [];
    });
  });

  it("keeps manager and vehicle as company-scoped picker filters", async () => {
    const request = new NextRequest(`https://fixture.test/api/promotion-audience?companyId=${companyId}&filters=1&manager=${encodeURIComponent("김담당")}&vehicle=${encodeURIComponent("1호차")}`);
    const response = await GET(request);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      customers: [{ id: "20000000-0000-4000-8000-000000000001", name: "합성 식당", manager: "김담당", vehicle: "1호차" }],
      filters: { managers: ["김담당", "박담당"], vehicles: ["1호차", "2호차"] },
    });
    const paths = mocks.db.mock.calls.map(([path]) => String(path));
    expect(paths.filter((path) => path.startsWith("normalized_customers?"))).toHaveLength(2);
    expect(paths.every((path) => !path.startsWith("normalized_customers?") || path.includes(`company_id=eq.${companyId}`))).toBe(true);
    expect(paths.some((path) => path.includes(`delivery_manager=eq.${encodeURIComponent("김담당")}`) && path.includes(`delivery_vehicle=eq.${encodeURIComponent("1호차")}`))).toBe(true);
  });

  it("does not read customers when the existing permission gate rejects access", async () => {
    mocks.gate.mockResolvedValue({ error: NextResponse.json({ message: "대표·관리자 권한이 필요합니다." }, { status: 403 }) });
    expect((await GET(new NextRequest(`https://fixture.test/api/promotion-audience?companyId=${companyId}&filters=1`))).status).toBe(403);
    expect(mocks.db).not.toHaveBeenCalled();
  });
});
