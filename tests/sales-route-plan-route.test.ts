import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ scope: vi.fn(), db: vi.fn(), flag: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getRequestAuthScope: mocks.scope, scopeHasCapability: () => true }));
vi.mock("@/lib/store", () => ({ supabaseRequest: mocks.db }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: mocks.flag }));
import { POST } from "../app/api/leads/sales-route-plan/route";

const company = "70000000-0000-4000-8000-0000000000c1";
const member = "70000000-0000-4000-8000-0000000000e1";
const leads = ["70000000-0000-4000-8000-000000000001", "70000000-0000-4000-8000-000000000002"];
const post = (body: Record<string, unknown>) => POST(new NextRequest("http://localhost/api/leads/sales-route-plan", { method: "POST", body: JSON.stringify(body) }));

describe("영업 동선 보내기", () => {
  beforeEach(() => { mocks.scope.mockResolvedValue({ ok: true, companyId: company }); mocks.db.mockReset(); mocks.flag.mockReturnValue(true); });

  it("is closed when the route-sales feature is off", async () => {
    mocks.flag.mockReturnValue(false);
    expect((await post({ action: "create", date: "today", memberId: member, leadIds: leads })).status).toBe(404);
    expect(mocks.db).not.toHaveBeenCalled();
  });

  it("appends only own, not-yet-added leads as sales stops after the member's last stop", async () => {
    mocks.db.mockImplementation(async (path: string) => {
      if (path.startsWith("company_members")) return [{ id: member, app_users: { name: "합성 기사" } }];
      if (path.startsWith("business_permit_leads")) return leads.map((id) => ({ id }));
      if (path.startsWith("delivery_route_stops?select")) return [{ lead_id: leads[0], stop_order: 7 }];
      return [];
    });
    const response = await post({ action: "create", date: "tomorrow", memberId: member, leadIds: leads });
    expect(await response.json()).toMatchObject({ added: 1, skipped: 1 });
    const insert = mocks.db.mock.calls.find(([path, init]) => path === "delivery_route_stops" && init?.method === "POST");
    const rows = JSON.parse(insert![1].body);
    expect(rows).toEqual([expect.objectContaining({ company_id: company, driver_member_id: member, stop_order: 8, stop_type: "sales", lead_id: leads[1], source: "manual" })]);
    expect(mocks.db.mock.calls.every(([path]) => path === "delivery_route_stops" || String(path).includes(`company_id=eq.${company}`))).toBe(true);
  });
});
