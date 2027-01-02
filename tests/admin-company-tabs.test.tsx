import { beforeEach, expect, it, vi } from "vitest";
import { getCompanySalesSummary } from "@/application/admin/company-sales-summary";

const fake = vi.hoisted(() => ({
  admin: vi.fn(), enabled: vi.fn(), read: vi.fn(), configured: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ getAdminSession: fake.admin }));
vi.mock("@/lib/ci-layout-fixtures", () => ({ isCiLayoutFixturesEnabled: () => false }));
vi.mock("@/lib/feature-modules", () => ({ isAdminMapOverviewEnabled: fake.enabled }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: (_: string, id: string) => id !== "b" }));
vi.mock("@/lib/store/00-core", () => ({ supabaseRequest: fake.read, isProductionStoreConfigured: fake.configured }));

const now = new Date("2026-12-31T03:00:00.000Z");
const companies = ["a", "b", "c"].map((id, i) => ({
  id, name: "합성 " + id, leads: [{ count: 2 * i }], contacts: [{ count: i }], stores: [{ count: i }], activeStores: [{ count: i + 2 }],
  members: i ? [{ app_users: { last_login_at: "2026-12-30T16:00:00Z" } }] : [],
}));

beforeEach(() => {
  vi.resetAllMocks();
  fake.admin.mockResolvedValue({ role: "admin" });
  fake.enabled.mockReturnValue(true);
  fake.configured.mockReturnValue(true);
  fake.read.mockImplementation((path: string) => {
    const query = new URLSearchParams(path.split("?")[1]);
    if (path.includes("total:store_orders")) return Promise.resolve(companies.map(c => ({id:c.id, total:[{count:c.id==="c" ? 7 : 0}]})));
    if (path.startsWith("companies?")) return Promise.resolve(companies.filter(c => !query.has("id") || query.get("id") === "eq." + c.id));
    if (path.startsWith("normalized_customers?")) {
      return Promise.resolve(query.get("company_id") === "in.(a,c)" || query.get("company_id") === "in.(c)" ? [{ company_id: "c" }] : []);
    }
    throw Error("예상 밖 조회");
  });
});

import { renderToStaticMarkup } from "react-dom/server";
import Page from "../app/admin/companies/[id]/page";
import { getRegionBoard } from "../application/admin/region-board";
import { afterEach } from "vitest";

vi.mock("@/lib/store", () => ({
  getManagedCompanyAccounts: async () => ({ source:"supabase", companies }),
  supabaseRequest: async (url:string) => url.startsWith("companies?") ? companies : url.startsWith("company_lead_search_regions?") ?
    [{company_id:"c",label:"서울 중구"},{company_id:"b",label:"서울 중구"},{company_id:"b",label:"부산 중구"}] : [],
}));
vi.mock("@/app/admin/admin-page-header",()=>({AdminPageHeader:()=>null}));
beforeEach(()=>{
  vi.useFakeTimers();
  vi.setSystemTime(now);
});
afterEach(() => { vi.useRealTimers(); });
const render = async (tab:string,id="c") => renderToStaticMarkup(await Page({params:Promise.resolve({id}),searchParams:Promise.resolve({tab})}));

it("같은 시각의 전체 영업 행과 상세 5개 지표가 일치한다",async()=>{
  const all=await getCompanySalesSummary(undefined,now);
  const row=all!.rows.find(x=>x.companyId==="c")!;
  const single=await getCompanySalesSummary("c",now);
  expect(single!.rows).toEqual([row]);
  expect(single!.asOf).toBe(all!.asOf);
  const html=await render("sales");
  expect(row).toMatchObject({ leadCount: 4, contactCount: 2, newStoreCount: 2, firstOrderCount: 1, lastUsedOn: "2026-12-31" });
  for(const value of [`누적 리드 ${row.leadCount}건`,`이번 주 연락 ${row.contactCount}건`,`이번 주 신규 연결 ${row.newStoreCount}건`,`이번 주 첫 주문 ${row.firstOrderCount}건`,`최근 사용일 ${row.lastUsedOn}`]) expect(html).toContain(value);
  expect(html).not.toContain("합성 b");
});

it("영업 0건, 주문 OFF, 조회 실패, 기능 OFF를 구분한다",async()=>{
  expect(await render("sales","a")).toContain("첫 주문 0건");
  expect(await render("sales","b")).toContain("주문 기능 꺼짐");
  fake.enabled.mockReturnValue(false);
  expect(await render("sales")).toContain("꺼져");
  fake.enabled.mockReturnValue(true);
  fake.read.mockRejectedValueOnce(Error("fixture"));
  expect(await render("sales")).toContain("실패");
});

it.each(["sales","regions"])("두 번째 권한 확인이 실패하면 고객사를 노출하지 않는다 %s",async tab=>{
  fake.admin.mockResolvedValueOnce({role:"admin"}).mockResolvedValueOnce(null);
  await expect(render(tab)).rejects.toThrow("NEXT_REDIRECT");
});

it("전체에서 계산한 지역 중복 수와 회사 상세가 같고 다른 지역은 제외한다",async()=>{
  const all=await getRegionBoard();
  const single=await getRegionBoard("c");
  expect(single!.companies).toEqual(all!.companies.filter(row=>row.companyId==="c"));
  expect(single!.asOf).toBe(all!.asOf);
  const row=single!.companies[0];
  expect(row.area).toBe("서울특별시 중구");
  expect(row.count).toBe(2);
  const html=await render("regions");
  expect(html).toContain(row.area);
  expect(html).toContain("같은 지역 고객사 2곳");
  expect(html).not.toContain("부산");
});

vi.mock("@/lib/store/12-subscriptions",()=>({}));
vi.mock("@/lib/admin-store-directory",()=>({}));
vi.mock("@/lib/store-inquiries",()=>({}));

vi.mock("@/lib/pricing/document-share-feature",()=>({}));
vi.mock("@/lib/pricing/company-links",()=>({}));


it("합성 회사의 매장·주문·문의·상담은 비교표와 영업 상세에서 일치한다", async () => {
  fake.admin.mockResolvedValue({ role: "super_admin", userId: "fixture" });
  vi.stubEnv("FEATURE_STORE_INQUIRY_COMPANY_IDS", "a,c");
  const read = fake.read.getMockImplementation()!;
  try {
    fake.read.mockImplementation((path: string) => {
      if (path.includes("total:store_inquiries")) return Promise.resolve([
        { id:"a", total:[{ count:2 }], handled:[{ count:0 }] },
        { id:"c", total:[{ count:3 }], handled:[{ count:2 }] },
      ]);
      if (path.startsWith("partner_memberships?")) return Promise.resolve([{ company_id: "c" }]);
      if (path.startsWith("partner_referrals?")) return Promise.resolve([
        ...["sent","accepted","contacted","first_trade"].map(status => ({ target_company_id:"c", source_company_id:"a", status })),
        { target_company_id:"c", source_company_id:"b", status:"quoted" },
        { target_company_id:"b", source_company_id:"a", status:"closed" },
      ]);
      return read(path);
    });
    const all = await getCompanySalesSummary(undefined, now);
    const single = await getCompanySalesSummary("c", now);
    const row = all!.rows.find(r => r.companyId === "c")!;
    expect(single!.rows).toEqual([row]);
    expect(all!.rows[0].inquiryRate).toBe("0% (0/2)");
    expect(row).toMatchObject({ activeStoreCount:4, orderCount:7, inquiryRate:"66.7% (2/3)", consultationRate:"50% (2/4)" });
    const html = await render("sales");
    for(const label of ["활성 매장 수 4곳","누적 주문 수 7건",row.inquiryRate,row.consultationRate]) expect(html).toContain(label);
    const paths = fake.read.mock.calls.map(([path]) => decodeURIComponent(path));
    expect(paths.some(path => path.includes("target_company_id=in.(c)") && path.includes("consent_at=lte."+now.toISOString()))).toBe(true);
    expect(paths.every(path => !/phone|address|memo|store_name/.test(path))).toBe(true);
  } finally {
    vi.unstubAllEnvs();
  }
});
