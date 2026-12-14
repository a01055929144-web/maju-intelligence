import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({ gate: vi.fn(), db: vi.fn() }));
vi.mock("@/lib/pricing/margin-template-gate", () => ({ marginTemplateGate: mocks.gate }));
vi.mock("@/lib/store", () => ({ supabaseRequest: mocks.db }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: vi.fn(() => false) }));
import { POST } from "../app/api/margin-templates/customers/route";

describe("S3-01 catalog store assignment permission", () => {
  beforeEach(() => {
    mocks.gate.mockReset();
    mocks.db.mockReset();
  });

  it("does not reach store data when the company admin gate rejects the request", async () => {
    mocks.gate.mockResolvedValue({ error: NextResponse.json({ message: "권한이 없습니다." }, { status: 403 }) });
    const response = await POST(new NextRequest("http://localhost/api/margin-templates/customers", {
      method: "POST",
      body: JSON.stringify({ companyId: "other-company", customerIds: ["70000000-0000-4000-8000-000000000001"], templateId: null }),
    }));
    expect(response.status).toBe(403);
    expect(mocks.db).not.toHaveBeenCalled();
  });
});

describe("매장별 단가 노출/숨김 (2026-12-14)", () => {
  const company = "70000000-0000-4000-8000-0000000000c1";
  const store = "70000000-0000-4000-8000-000000000001";
  beforeEach(() => {
    mocks.gate.mockReset(); mocks.db.mockReset();
    mocks.gate.mockResolvedValue({ companyId: company });
    vi.stubEnv("CATALOG_PRICE_VISIBILITY_ENABLED", "true");
    vi.stubEnv("FEATURE_CATALOG_PRICE_VISIBILITY_COMPANY_IDS", company);
  });
  const post = (body: Record<string, unknown>) => POST(new NextRequest("http://localhost/api/margin-templates/customers", { method: "POST", body: JSON.stringify(body) }));

  it("changes only hide_prices in the caller's company", async () => {
    mocks.db.mockResolvedValue([{ id: store }]);
    const response = await post({ customerIds: [store], hidePrices: true });
    expect(response.status).toBe(200);
    const [path, init] = mocks.db.mock.calls[0];
    expect(path).toContain(`company_id=eq.${company}`);
    expect(JSON.parse(init.body)).toEqual({ hide_prices: true });
  });

  it("is unavailable when the price-visibility feature is off", async () => {
    vi.stubEnv("FEATURE_CATALOG_PRICE_VISIBILITY_COMPANY_IDS", "");
    const response = await post({ customerIds: [store], hidePrices: true });
    expect(response.status).toBe(404);
    expect(mocks.db).not.toHaveBeenCalled();
  });
});
