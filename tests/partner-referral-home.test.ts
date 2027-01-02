import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/customer/workspaces/route";

const ctx = vi.hoisted(() => ({
  session: vi.fn(), allowed: vi.fn(), enabled: vi.fn(), links: vi.fn(), workspaces: vi.fn(), read: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ getCustomerSession: ctx.session, customerHasCapability: ctx.allowed }));
vi.mock("@/lib/store", () => ({ getCustomerWorkspaces: ctx.workspaces, supabaseRequest: ctx.read }));
vi.mock("@/components/partner/referral-enabled", () => ({ referralsEnabled: ctx.enabled }));
vi.mock("@/lib/pricing/company-sales-link", () => ({ companySalesLinkEnabled: ctx.links }));
vi.mock("@/lib/workspace", () => ({
  normalizeWorkspaceRole: () => "owner", workspaceRoleLabels: { owner: "대표" }, workspaceTypeLabels: { company: "회사" },
}));

const company = { companyId: "synthetic", workspaceType: "company", role: "owner" };
const ad = { company_id: company.companyId, category: "ads", region: "*" };
const load = (query = "?entry=login") => GET(new NextRequest("https://fixture.invalid/api/customer/workspaces" + query));

beforeEach(() => {
  vi.resetAllMocks();
  ctx.session.mockResolvedValue(company);
  ctx.allowed.mockReturnValue(true);
  ctx.enabled.mockReturnValue(true);
  ctx.links.mockReturnValue(false);
  ctx.workspaces.mockResolvedValue([company]);
  ctx.read.mockResolvedValue([ad]);
});

it("로그인한 한 회사의 유효한 전국 광고만 요약으로 안내한다", async () => {
  const data = await (await load("?entry=login&companyId=other")).json();
  expect(data.showReceivedReferrals).toBe(true);
  expect(ctx.allowed).toHaveBeenCalledWith(company, "manage_sales");
  expect(ctx.read).toHaveBeenCalledTimes(1);
  const [path] = ctx.read.mock.calls[0];
  expect(path).toContain("company_id=eq.synthetic");
  expect(path).toContain("status=eq.active");
  expect(path).toMatch(/starts_on=lte\.([\d-]+)&or=\(ends_on.is.null,ends_on.gte\.\1\)/);
  expect(JSON.stringify(data)).not.toContain("category");
});

it("비로그인과 권한 없음·기능 OFF·영업 링크 이용·일반 조회는 참여 정보를 조회하지 않는다", async () => {
  ctx.session.mockResolvedValueOnce(null);
  expect((await load()).status).toBe(401);
  ctx.allowed.mockReturnValueOnce(false);
  ctx.enabled.mockReturnValueOnce(false);
  ctx.links.mockReturnValueOnce(true);
  for (const query of ["?entry=login", "?entry=login", "?entry=login", ""]) {
    expect((await (await load(query)).json()).showReceivedReferrals).toBeUndefined();
  }
  expect(ctx.read).not.toHaveBeenCalled();
});

it("다회사 선택 우선·세션과 다른 회사는 판정 생략", async () => {
  const other = { ...company, companyId: "other" };
  for (const workspaces of [[], [other], [company, other]]) {
    ctx.workspaces.mockResolvedValueOnce(workspaces);
    const data = await (await load()).json();
    expect(data.workspaces).toHaveLength(workspaces.length);
    expect(data.showReceivedReferrals).toBeUndefined();
  }
  expect(ctx.read).not.toHaveBeenCalled();
});

it("비참여·다른 회사·혼합 분야·잘못된 지역·조회 오류는 기존 홈을 보존한다", async () => {
  for (const rows of [[], [{ ...ad, company_id: "other" }], [ad, { ...ad, category: "general" }], [{ ...ad, region: "district" }]]) {
    ctx.read.mockResolvedValueOnce(rows);
    expect((await (await load()).json()).showReceivedReferrals).toBeUndefined();
  }
  ctx.read.mockRejectedValueOnce(new Error("offline"));
  expect((await (await load()).json()).showReceivedReferrals).toBeUndefined();
});
