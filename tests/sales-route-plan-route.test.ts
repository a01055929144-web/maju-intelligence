import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ scope: vi.fn(), db: vi.fn(), flag: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getRequestAuthScope: mocks.scope, scopeHasCapability: () => true }));
vi.mock("@/lib/store", () => ({ supabaseRequest: mocks.db }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: mocks.flag }));
import { GET, POST } from "../app/api/leads/sales-route-plan/route";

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

  it("logs only numeric progress for each GET branch before the request finishes", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    mocks.db.mockResolvedValue([]);

    expect((await GET(new NextRequest("http://localhost/api/leads/sales-route-plan"))).status).toBe(200);

    const diagnostics = info.mock.calls.map(([, payload]) => JSON.parse(String(payload)) as Record<string, unknown>);
    expect(diagnostics.some((entry) => entry.segment === "lead_wave_start")).toBe(true);
    expect(diagnostics.filter((entry) => entry.segment === "slow_lead_page")).toHaveLength(0);
    expect(diagnostics.map((entry) => entry.segment)).toEqual(expect.arrayContaining(["members", "monthly_sales", "monthly_delivery", "lead_wave"]));
    expect(diagnostics.find((entry) => entry.segment === "lead_wave")).toMatchObject({ rows: 0, pages: 6, offset: 0 });
    expect(JSON.stringify(diagnostics)).not.toContain(company);
    expect(mocks.db.mock.calls.find(([path]) => String(path).startsWith("business_permit_leads"))?.[0])
      .toContain("select=administrative_area,administrative_subarea");
    info.mockRestore();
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

  it("puts PC-starred leads first, then fills nearby within the daily cap", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const lead = (n: number, lat: number, lng: number) => ({ id: `70000000-0000-4000-8000-00000000010${n}`, business_name: `합성 매장 ${n}`, address: "합성 주소", administrative_area: "강남구", administrative_subarea: "신사동", latitude: lat, longitude: lng, industry_primary: "한식" });
    const rows = [lead(1, 37.5200, 127.0200), lead(2, 37.5201, 127.0201), lead(3, 37.5300, 127.0300), lead(4, 37.5301, 127.0301)];
    mocks.db.mockImplementation(async (path: string) => {
      if (path.startsWith("business_permit_leads")) return rows;
      if (path.startsWith("company_lead_favorites")) return [{ lead_id: rows[3].id }];
      return [];
    });
    const response = await post({ action: "preview", area: "강남구", dongs: ["신사동"], limit: 2 });
    const json = await response.json();
    expect(json.visits.map((v: { leadId: string }) => v.leadId)).toEqual([rows[3].id, rows[2].id]);
    expect(json.visits[0]).toMatchObject({ order: 1, priority: true });
    expect(json.visits[1]).toMatchObject({ order: 2, priority: false });
    expect(mocks.db.mock.calls.every(([path]) => String(path).includes(`company_id=eq.${company}`))).toBe(true);
    expect(info).not.toHaveBeenCalledWith("[sales-route-plan]", expect.anything());
    info.mockRestore();
  });

  it("교차 회사 ID는 세션 회사 조회에서 제외하고 동명이역·행정동 미확인·미선택은 담지 않는다", async () => {
    const ids = Array.from({ length: 5 }, (_, index) => leads[0].slice(0, -1) + (index + 1));
    mocks.db.mockImplementation(async (path: string) => {
      if (!path.startsWith("business_permit_leads")) return [];
      expect(path).toContain(`company_id=eq.${company}`);
      expect(path).toContain("administrative_dong=eq.");
      return ids.slice(0, 4).map((id, index) => ({
        id, latitude: 37.5, longitude: 127, business_name: "합성",
        address: index === 1 ? "다른구" : "새빛구", administrative_subarea: "새빛구",
        administrative_dong: index === 2 ? null : "가람동"
      }));
    });
    const response = await post({ action: "preview", area: "새빛구", dongs: ["가람동"], mapLeadIds: [ids[0], ids[1], ids[2], ids[4]] });
    if (!response) throw new Error("동선 미리보기 응답 누락");
    expect(response.status).toBe(200);
    expect((await response.json()).visits).toEqual([expect.objectContaining({ leadId: ids[0], dong: "가람동" })]);
    expect((await post({ action: "preview", area: "새빛구", dongs: ["가람동"], mapLeadIds: [] }))?.status).toBe(400);
  });
});
