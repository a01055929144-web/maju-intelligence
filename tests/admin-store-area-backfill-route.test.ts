import { beforeEach, describe, expect, it, vi } from "vitest";

const getAdminSession = vi.fn();
const checkSyncDailyCap = vi.fn();
const recordSyncCall = vi.fn();
const supabaseRequest = vi.fn();

vi.mock("@/lib/auth", () => ({ getAdminSession }));
vi.mock("@/lib/sync-daily-cap", () => ({ checkSyncDailyCap, recordSyncCall }));
vi.mock("@/lib/store/00-core", () => ({ supabaseRequest }));

const companyId = "00000000-0000-4000-8000-000000000001";
const leadId = "30000000-0000-4000-8000-000000000001";
const request = (body: object) => new Request("http://localhost/api/admin/leads/store-area-backfill", {
  method: "POST", body: JSON.stringify(body)
});

describe("admin store area backfill", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    getAdminSession.mockResolvedValue({ ok: true });
    checkSyncDailyCap.mockReturnValue({ allowed: true, callsToday: 0 });
  });

  it("is admin-only and dry-run by default", async () => {
    const { POST } = await import("../app/api/admin/leads/store-area-backfill/route");
    getAdminSession.mockResolvedValueOnce(null);
    expect((await POST(request({ companyId }))).status).toBe(401);

    supabaseRequest
      .mockResolvedValueOnce([{ id: leadId }])
      .mockResolvedValueOnce([{ lead_id: leadId, raw_payload: { storeAreaSqm: "31.5" } }]);
    const response = await POST(request({ companyId }));
    expect(await response.json()).toEqual({ dryRun: true, read: 1, filled: 1, noSource: 0, nextCursor: null });
    expect(supabaseRequest).toHaveBeenCalledTimes(2);
    expect(recordSyncCall).toHaveBeenCalledWith(companyId, "gov");
  });

  it("applies only the area to a still-empty company lead", async () => {
    const { POST } = await import("../app/api/admin/leads/store-area-backfill/route");
    supabaseRequest
      .mockResolvedValueOnce([{ id: leadId }])
      .mockResolvedValueOnce([{ lead_id: leadId, raw_payload: { storeAreaSqm: 42 } }])
      .mockResolvedValueOnce([{ id: leadId }]);
    const response = await POST(request({ companyId, apply: true }));
    expect((await response.json()).dryRun).toBe(false);
    expect(supabaseRequest).toHaveBeenLastCalledWith(
      expect.stringContaining(`company_id=eq.${companyId}&id=eq.${leadId}&store_area_sqm=is.null`),
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ store_area_sqm: 42 }) })
    );
  });

  it("returns the reusable daily cap without reading or writing", async () => {
    const { POST } = await import("../app/api/admin/leads/store-area-backfill/route");
    checkSyncDailyCap.mockReturnValueOnce({ allowed: false, callsToday: 60 });
    const response = await POST(request({ companyId, apply: true }));
    expect(response.status).toBe(429);
    expect(supabaseRequest).not.toHaveBeenCalled();
    expect(recordSyncCall).not.toHaveBeenCalled();
  });
});
