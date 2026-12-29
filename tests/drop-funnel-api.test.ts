import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), capability: vi.fn(), enabled: vi.fn(), read: vi.fn(), readRegion: vi.fn(), configured: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getRequestAuthScope: mocks.auth, scopeHasCapability: mocks.capability }));
vi.mock("@/application/analytics/drop-funnel-read", () => ({ dropFunnelEnabled: mocks.enabled, readLeadDropFunnel: mocks.read, readRegionalLeadDropFunnel: mocks.readRegion }));
vi.mock("@/lib/store", () => ({ isProductionStoreConfigured: mocks.configured }));
import { GET } from "../app/api/analytics/drop-funnel/route";

const company = "00000000-0000-4000-8000-000000000001";
const request = (query = "from=2026-01-01&to=2026-04-02") => new NextRequest(`http://localhost/api/analytics/drop-funnel?${query}`);

describe("GET /api/analytics/drop-funnel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ ok: true, companyId: company });
    mocks.capability.mockReturnValue(true);
    mocks.enabled.mockReturnValue(true);
    mocks.configured.mockReturnValue(true);
    mocks.read.mockResolvedValue({ totals: { dropped: 1, inquiries: 1, signups: 1, firstOrders: 1 }, directSignups: 0, byStaffDate: [] });
    mocks.readRegion.mockResolvedValue({ totals: { totals: { dropped: 1, inquiries: 1, signups: 1, firstOrders: 1 }, directSignups: 0, byStaffDate: [] }, regions: [] });
  });

  it("rejects anonymous and non-sales readers before a data read", async () => {
    mocks.auth.mockResolvedValueOnce({ ok: false });
    expect((await GET(request())).status).toBe(401);
    mocks.capability.mockReturnValue(false);
    expect((await GET(request())).status).toBe(403);
    expect(mocks.read).not.toHaveBeenCalled();
    expect(mocks.readRegion).not.toHaveBeenCalled();
  });

  it("is off by default and does not read the database", async () => {
    mocks.enabled.mockReturnValue(false);
    expect((await GET(request())).status).toBe(404);
    expect(mocks.read).not.toHaveBeenCalled();
    expect(mocks.readRegion).not.toHaveBeenCalled();
  });

  it("accepts exactly 92 inclusive days and uses only the authenticated company", async () => {
    const response = await GET(request(`from=2026-01-01&to=2026-04-02&companyId=forged`));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(mocks.read).toHaveBeenCalledWith(company, { from: "2026-01-01", to: "2026-04-02" });
    expect((await response.json()).totals.dropped).toBe(1);
    expect(mocks.readRegion).not.toHaveBeenCalled();
  });

  it("returns the regional result only for groupBy=region with the same scope and period", async () => {
    const response = await GET(request("from=2026-01-01&to=2026-04-02&groupBy=region&companyId=forged"));
    expect(response.status).toBe(200);
    expect(mocks.readRegion).toHaveBeenCalledWith(company, { from: "2026-01-01", to: "2026-04-02" });
    expect(mocks.read).not.toHaveBeenCalled();
    expect((await response.json()).regions).toEqual([]);
  });

  it("rejects unsupported or repeated grouping before any database read", async () => {
    for (const query of ["from=2026-01-01&to=2026-01-02&groupBy=staff", "from=2026-01-01&to=2026-01-02&groupBy=region&groupBy=region"]) {
      expect((await GET(request(query))).status).toBe(400);
    }
    expect(mocks.read).not.toHaveBeenCalled();
    expect(mocks.readRegion).not.toHaveBeenCalled();
  });

  it("rejects 93 days, duplicate dates and invalid dates without a read", async () => {
    for (const query of ["from=2026-01-01&to=2026-04-03", "from=2026-01-01&from=2026-01-02&to=2026-01-03", "from=2026-02-30&to=2026-03-01", "from=2026-04-02&to=2026-01-01"]) {
      expect((await GET(request(query))).status).toBe(400);
    }
    expect(mocks.read).not.toHaveBeenCalled();
  });

  it("returns a fixed error when the read fails", async () => {
    mocks.read.mockRejectedValue(new Error("internal database details"));
    const response = await GET(request());
    expect(response.status).toBe(503);
    expect(JSON.stringify(await response.json())).not.toContain("internal database details");
  });
});
