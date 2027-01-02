import { beforeEach, expect, it, vi } from "vitest";
import { getCompanySalesSummary, getCompanyTrends } from "@/application/admin/company-sales-summary";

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

it("관리자 세션이 없거나 영업 기능이 꺼지면 조회하지 않는다", async () => {
  fake.admin.mockResolvedValueOnce(null);
  expect(await getCompanySalesSummary("a", now)).toBeNull();
  fake.enabled.mockReturnValue(false);
  expect(await getCompanySalesSummary(undefined, now)).toMatchObject({ status: "off" });
  expect(fake.read).not.toHaveBeenCalled();
});

it("세 회사의 0건, 주문 꺼짐, 첫 주문과 최근 로그인 날짜를 구별하고 상세와 일치한다", async () => {
  const all = await getCompanySalesSummary(undefined, now);
  expect(all?.status).toBe("ok");
  expect(all?.rows).toHaveLength(3);
  expect(all?.rows[0]).toMatchObject({ leadCount: 0, contactCount: 0, newStoreCount: 0, firstOrderCount: 0, lastUsedOn: null });
  expect(all?.rows[1].firstOrderCount).toBeNull();
  expect(all?.rows[2]).toMatchObject({ companyId: "c", companyName: "합성 c", leadCount: 4, contactCount: 2, newStoreCount: 2, firstOrderCount: 1, lastUsedOn: "2026-12-31" });
  fake.read.mockClear();
  const detail = await getCompanySalesSummary("c", now);
  expect(detail?.rows).toEqual([all?.rows[2]]);
  expect(detail?.asOf).toBe(all?.asOf);
  const [company, orders] = fake.read.mock.calls.map(([path]) => decodeURIComponent(path));
  expect(company).toContain("&id=eq.c&");
  expect(company).toContain("company_kind=neq.internal");
  expect(company).toContain("leads.merged_into_lead_id=is.null");
  expect(company).toContain("members.status=eq.active");
  expect(company).not.toMatch(/phone|address|memo|actor_name/);
  expect(company).toContain("contacts.voided_at=is.null");
  expect(company).toContain("contacts.created_at=gte.2026-12-27T15:00:00.000Z");
  expect(company).toContain("stores.created_at=lte.2026-12-31T03:00:00.000Z");
  expect(orders).toContain("company_id=in.(c)");
  expect(orders).toContain("prior=is.null");
  expect(orders).toContain("prior.submitted_at=lt.2026-12-27T15:00:00.000Z");
  expect(orders).toContain("recent=not.is.null");
  expect(orders).not.toContain("cancelled");
});

it("조회 실패를 0건으로 바꾸지 않고 주문 미사용 회사에서는 주문을 조회하지 않는다", async () => {
  expect((await getCompanySalesSummary("b", now))?.rows[0].firstOrderCount).toBeNull();
  expect(fake.read).toHaveBeenCalledTimes(1);
  expect(await getCompanySalesSummary("missing", now)).toMatchObject({ status: "ok", rows: [] });
  fake.read.mockRejectedValueOnce(new Error("synthetic"));
  expect(await getCompanySalesSummary(undefined, now)).toMatchObject({ status: "error", rows: [] });
});
it("한국 월요일 자정에 이번 주를 바꾸고 회사 식별자의 추가 필터를 막는다", async () => {
  await getCompanySalesSummary("b", new Date("2026-12-27T14:59:59.999Z"));
  await getCompanySalesSummary("b", new Date("2026-12-27T15:00:00.000Z"));
  expect(decodeURIComponent(fake.read.mock.calls[0][0])).toContain("contacts.created_at=gte.2026-12-20T15:00:00.000Z");
  expect(decodeURIComponent(fake.read.mock.calls[1][0])).toContain("contacts.created_at=gte.2026-12-27T15:00:00.000Z");
  expect((await getCompanySalesSummary("b&id=eq.a", now))?.rows).toEqual([]);
});

it("주문 조회만 중단된 경우에도 성공한 0건으로 표시하지 않는다", async () => {
  fake.read.mockResolvedValueOnce(companies).mockRejectedValueOnce(new Error("synthetic orders"));
  expect(await getCompanySalesSummary(undefined, now)).toMatchObject({ status: "error", rows: [] });
});


it("운영자에게 문의·상담 통계를 노출하지 않는다", async () => {
  const result = await getCompanySalesSummary("c", now);
  expect(result?.rows[0]).toMatchObject({ inquiryRate: "권한 없음", consultationRate: "권한 없음" });
  expect(fake.read.mock.calls.some(([path]) => /store_inquiries|partner_referrals/.test(path))).toBe(false);
});

it("문의만 실패하면 매장과 주문은 유지하고 빈 상담은 대상 없음으로 구분한다", async () => {
  fake.admin.mockResolvedValue({ role: "super_admin", userId: "fixture" });
  vi.stubEnv("FEATURE_STORE_INQUIRY_COMPANY_IDS", "c");
  const read = fake.read.getMockImplementation()!;
  try {
    fake.read.mockImplementation((path: string) => {
      if (path.includes("store_inquiries")) return Promise.reject(new Error("synthetic"));
      if (path.startsWith("partner_memberships?")) return Promise.resolve([{ company_id: "c" }]);
      if (path.startsWith("partner_referrals?")) return Promise.resolve([]);
      return read(path);
    });
    expect((await getCompanySalesSummary("c", now))?.rows[0]).toMatchObject({
      activeStoreCount: 4, orderCount: 7, inquiryRate: "조회 실패", consultationRate: "대상 없음",
    });
    expect((await getCompanySalesSummary("b", now))?.rows[0]).toMatchObject({
      orderCount: "off", inquiryRate: "꺼짐", consultationRate: "꺼짐",
    });
  } finally {
    vi.unstubAllEnvs();
  }
});

it("checks company isolation, KST rollover, idle cutoff and zero versus failure", async () => {
  const now = new Date("2027-01-31T15:00:00Z");
  fake.admin.mockResolvedValueOnce(null);
  expect(await getCompanyTrends("a", now)).toBeNull();
  const original = fake.read.getMockImplementation()!;
  fake.read.mockImplementation((path: string) => {
    if (!path.includes("added:")) return original(path);
    if (!path.includes("&id=eq.a&")) return Promise.reject(new Error("failed"));
    const zero = [{ count: 0 }];
    return Promise.resolve([{ id: "a", added: zero, recent: [], prev: zero, cur: zero }]);
  });
  const result = await getCompanyTrends(undefined, now);
  expect(result?.rows[0]).toMatchObject({ companyId: "a", added: 0, monthlyOrders: [0, 0], dormant: true });
  expect(result?.rows[1]).toMatchObject({ companyId: "b", error: true });
  const path = decodeURIComponent(fake.read.mock.calls.find(([p]) => p.includes("added:"))![0]);
  expect(path).toContain("cur.submitted_at=gte.2027-02-01T00:00:00+09:00");
  expect(path).toContain("recent.app_users.last_login_at=gt.2027-01-17T15:00:00.000Z");
});
