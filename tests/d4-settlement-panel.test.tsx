import { expect, it, vi, afterEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SettlementPanel } from "../app/admin/partners/settlement/settlement-panel";
import { settlementReport } from "../lib/partner-settlement";

const mock = vi.hoisted(() => ({ read: vi.fn(), admin: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/store", () => ({ supabaseRequest: mock.read }));
vi.mock("@/lib/auth", () => ({ getAdminSession: mock.admin }));
const company = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const period = { from: "2026-12-01", to: "2026-12-31" };
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });
it("비활성·권한 없음·표 없음·오류·빈 달을 구분하고 기간 폼은 제휴 탭으로만 보낸다", async () => {
  vi.stubEnv("FEATURE_PROFILE_REFERENCE_COMPANY_ID", company);
  vi.stubEnv("FEATURE_PARTNER_NETWORK_COMPANY_IDS", company);
  vi.stubEnv("FEATURE_PARTNER_SETTLEMENT_COMPANY_IDS", "");
  mock.admin.mockResolvedValue({role:"super_admin",userId:company});
  expect((await settlementReport()).state).toBe("off");
  vi.stubEnv("FEATURE_PARTNER_SETTLEMENT_COMPANY_IDS", company);
  mock.admin.mockResolvedValueOnce({role:"admin",userId:company});
  expect((await settlementReport()).state).toBe("off");
  expect(mock.read).not.toHaveBeenCalled();
  mock.read.mockRejectedValueOnce(new Error("PGRST205")).mockRejectedValueOnce(new Error("timeout")).mockResolvedValue([]);
  expect((await settlementReport()).state).toBe("off");
  expect((await settlementReport()).state).toBe("error");
  const html = renderToStaticMarkup(await SettlementPanel(period));
  expect(html).toContain("정산 후보가 없습니다");
  expect(html).toContain('action="/admin/partners"');
  expect(html).toContain('name="tab" value="settlement"');
  expect(html).toContain(period.from);
  expect(html).toContain(period.to);
  expect(html).not.toContain("/admin/store-ads");
});

it("검증된 수금과 반품만 조회해 승인 순액을 계산하고 후보를 새로 쓰지 않는다", async () => {
  for (const key of ["FEATURE_PROFILE_REFERENCE_COMPANY_ID", "FEATURE_PARTNER_NETWORK_COMPANY_IDS", "FEATURE_PARTNER_SETTLEMENT_COMPANY_IDS"]) {
    vi.stubEnv(key, company);
  }
  mock.admin.mockResolvedValue({ role: "super_admin", userId: company });
  const receipt = {
    id: "one", company_id: company, referral_id: "r", store_key: "synthetic",
    referral: { id: "r", target_company_id: company, store_key: "synthetic", relationship_ended_at: null },
    occurred_on: "2025-12-01", occurred_at: "2025-11-30T15:00:00Z", evidence_kind: "receipt",
    evidence_id: "allocation", supply_amount: 10000, collected_amount: 8000, refund_amount: 0, status: "approved",
  };
  mock.read.mockResolvedValue([receipt,
    { ...receipt, id: "two", evidence_id: "return", evidence_kind: "return", collected_amount: 0, refund_amount: 1000 },
    { ...receipt, id: "three", evidence_id: "pending", status: "pending" },
  ]);
  const report = await settlementReport("2025-12-01", "2025-12-31");
  expect(report).toMatchObject({ state: "ok", total: 7000, fee: 140 });
  expect(mock.read).toHaveBeenCalledTimes(1);
  expect(mock.read).toHaveBeenCalledWith(expect.stringContaining("company_id=eq." + company + "&referral.target_company_id=eq." + company + "&period_month=eq.2025-12-01"));
  mock.read.mockResolvedValueOnce([{ ...receipt, occurred_at: receipt.occurred_on }]);
  expect((await settlementReport("2025-12-01", "2025-12-31")).state).toBe("error");
});

it("지급 대기는 비용 상한과 부담이 모두 있어야 승인할 수 있고 지급 표시는 청구하지 않는다", async () => {
  const { claimDecision, PromoClaims } = await import("../app/admin/partners/settlement/promo-claims");
  const form = new FormData();
  expect(claimDecision(form)).toBeNull();
  form.set("cap", "0");
  expect(claimDecision(form)).toBeNull();
  form.set("bearer", "split");
  expect(claimDecision(form)).toEqual({ cost_cap_won: 0, cost_bearer: "split" });
  form.set("cap", "-1");
  expect(claimDecision(form)).toBeNull();
  vi.stubEnv("FEATURE_PROFILE_REFERENCE_COMPANY_ID", company);
  vi.stubEnv("FEATURE_PARTNER_NETWORK_COMPANY_IDS", company);
  vi.stubEnv("FEATURE_PARTNER_SETTLEMENT_COMPANY_IDS", company);
  mock.admin.mockResolvedValue({ role: "super_admin", userId: company });
  mock.read.mockResolvedValueOnce([{ id: company, status: "pending", cost_cap_won: null, cost_bearer: null }]);
  const html = renderToStaticMarkup(await PromoClaims());
  expect(html).toContain("지급 대기");
  expect(html).toContain("지급 승인");
  expect(html).not.toContain("지급 완료 표시");
  expect(mock.read).toHaveBeenCalledWith(expect.stringContaining("company_id=eq." + company));
});
