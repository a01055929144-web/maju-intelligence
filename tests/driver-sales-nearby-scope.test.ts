import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// 12/28: [가는 길] 근처 후보도 고른 지역·업종 안에서만. 합성 값만 쓴다.
const mocks = vi.hoisted(() => ({ auth: vi.fn(), request: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getRequestAuthScope: mocks.auth }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: () => true }));
vi.mock("@/lib/store", () => ({ recordPermitLeadAction: vi.fn(), supabaseRequest: mocks.request }));
vi.mock("@/app/api/mobile/temporary-access", () => ({ koreaToday: () => "2099-01-05", temporaryTodayFilter: async () => null }));

import { GET } from "../app/api/mobile/driver-sales-stops/route";

const company = "00000000-0000-4000-8000-000000000001";
beforeEach(() => {
  mocks.auth.mockResolvedValue({ ok: true, companyId: company, customerSession: { companyMemberId: "m1", userId: "u1" } });
  mocks.request.mockReset();
  mocks.request.mockResolvedValue([]);
});
const leadQuery = () => mocks.request.mock.calls.map((call) => String(call[0])).find((url) => url.startsWith("business_permit_leads?")) ?? "";

describe("nearby scope", () => {
  it("업종·지역을 고르면 근처 후보 조회에 같은 조건을 붙인다", async () => {
    await GET(new NextRequest(`http://localhost/api/mobile/driver-sales-stops?nearby=1&lat=37.7&lng=127.04&radiusM=1000&limit=60&industry=${encodeURIComponent("양식")}&region=${encodeURIComponent("경기 의정부시")}`));
    const url = decodeURIComponent(leadQuery());
    expect(url).toContain('industry_primary=in.("양식")');
    expect(url).toContain('or=(administrative_area.like."경기*의정부시")');
    expect(url).toContain(`company_id=eq.${company}`);
  });
  it("고르지 않으면 예전 그대로, 잘못된 지역 값은 버린다", async () => {
    await GET(new NextRequest("http://localhost/api/mobile/driver-sales-stops?nearby=1&lat=37.7&lng=127.04&radiusM=1000&region=bad)"));
    const url = decodeURIComponent(leadQuery());
    expect(url).not.toContain("industry_primary=in.");
    expect(url).not.toContain("administrative_area");
  });
});
