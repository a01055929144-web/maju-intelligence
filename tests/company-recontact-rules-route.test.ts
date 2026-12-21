import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), allowed: vi.fn(), enabled: vi.fn(), db: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getRequestAuthScope: mocks.auth, scopeHasCapability: mocks.allowed }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: mocks.enabled }));
vi.mock("@/lib/store", () => ({ supabaseRequest: mocks.db }));
import { DELETE, GET, PUT } from "../app/api/company-recontact-rules/route";

const companyId = "00000000-0000-4000-8000-000000000001";
const request = (method: string, body?: unknown) => new NextRequest("http://localhost/api/company-recontact-rules", {
  method, ...(body ? { body: JSON.stringify(body) } : {})
});

describe("CX-S2 company-scoped settings", () => {
  beforeEach(() => {
    vi.clearAllMocks(); mocks.auth.mockResolvedValue({ ok: true, companyId });
    mocks.allowed.mockReturnValue(true); mocks.enabled.mockReturnValue(true); mocks.db.mockResolvedValue([]);
  });
  it("reads only its authenticated company and keeps missing rules absent", async () => {
    expect((await GET(request("GET"))).status).toBe(200);
    expect(mocks.db.mock.calls[0][0]).toContain(`company_id=eq.${companyId}`);
    expect(await (await GET(request("GET"))).json()).toEqual({ rules: {} });
  });
  it("blocks OFF and unauthorized writes before DB access", async () => {
    mocks.enabled.mockReturnValue(false);
    expect((await PUT(request("PUT", { rules: { "단가표 전달": 7 } }))).status).toBe(404);
    mocks.enabled.mockReturnValue(true); mocks.allowed.mockReturnValue(false);
    expect((await PUT(request("PUT", { rules: { "단가표 전달": 7 } }))).status).toBe(403);
    expect(mocks.db).not.toHaveBeenCalled();
  });
  it("lets a company settings manager read without the sales permission", async () => {
    mocks.allowed.mockImplementation((_scope, capability: string) => capability === "manage_company");
    expect((await GET(request("GET"))).status).toBe(200);
    expect(mocks.db).toHaveBeenCalledOnce();
  });
  it("rejects unknown and out-of-range days", async () => {
    expect((await PUT(request("PUT", { rules: { "단가표 전달": 366 } }))).status).toBe(400);
    expect((await PUT(request("PUT", { rules: { "알 수 없음": 2 } }))).status).toBe(400);
    expect(mocks.db).not.toHaveBeenCalled();
  });
  it("saves one result within the same company", async () => {
    expect((await PUT(request("PUT", { rules: { "단가표 전달": 7 } }))).status).toBe(200);
    expect(mocks.db.mock.calls[0][0]).toBe("company_recontact_rules?on_conflict=company_id,result_key");
    expect(JSON.parse(mocks.db.mock.calls[0][1].body)).toMatchObject({ company_id: companyId, result_key: "단가표 전달", days: 7 });
  });
  it("removes only the selected result for this company", async () => {
    const response = await DELETE(new NextRequest("http://localhost/api/company-recontact-rules?resultKey=%EB%B6%80%EC%9E%AC", { method: "DELETE" }));
    expect(response.status).toBe(200);
    expect(mocks.db.mock.calls[0][0]).toContain(`company_id=eq.${companyId}&result_key=eq.`);
  });
});
