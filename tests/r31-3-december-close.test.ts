import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "../app/admin/partners/settlement/statement/route";

const mock = vi.hoisted(() => ({ read: vi.fn(), admin: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/store", () => ({ supabaseRequest: mock.read }));
vi.mock("@/lib/auth", () => ({ getAdminSession: mock.admin }));

const company = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const start = "2026-12-01";
const end = "2026-12-31";
const sale = {
  id: "synthetic-entry", company_id: company, referral_id: "r", store_key: "fixture",
  referral: { id: "r", target_company_id: company, store_key: "fixture", relationship_ended_at: null },
  occurred_on: end, occurred_at: "2026-12-31T14:59:59Z", evidence_kind: "receipt",
  evidence_id: "fixture-payment", supply_amount: 10000, collected_amount: 7500, refund_amount: 0, status: "approved",
};
const statement = (id = company) => GET(new NextRequest("http://localhost/admin/partners/settlement/statement?" +
  new URLSearchParams({ companyId: id, from: start, to: end })));
function fixture(rows: unknown[]) {
  mock.read.mockImplementation(async (path: string) => {
    if (path.startsWith("partner_memberships?")) return [{ company_id: company }];
    if (path.startsWith("companies?")) return [{ id: company, name: "합성제휴사" }];
    expect(path).toContain("company_id=eq." + company + "&referral.target_company_id=eq." + company + "&period_month=eq.2026-12-01");
    return rows;
  });
}
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-01T00:01:00+09:00"));
  vi.stubEnv("FEATURE_PARTNER_NETWORK_COMPANY_IDS", company);
  vi.stubEnv("FEATURE_PARTNER_SETTLEMENT_COMPANY_IDS", company);
  mock.admin.mockResolvedValue({role:"super_admin",userId:company});
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.resetAllMocks(); });

it("12월 0건과 승인 1건을 구분하고 재조회해도 같은 명세를 반환한다", async () => {
  fixture([]);
  const empty = await (await statement()).text();
  expect(empty).toContain("합성제휴사");
  expect(empty).toContain(start + " ~ " + end);
  expect(empty).toContain("승인 순액,0");
  expect(empty).not.toContain(sale.id);
  fixture([sale]);
  const response = await statement();
  expect(response.status).toBe(200);
  expect(response.headers.get("Content-Disposition")).toContain("settlement-2026-12-01-2026-12-31.csv");
  const csv = await response.text();
  expect(csv.split(sale.id)).toHaveLength(2);
  expect(csv).toContain("2026-12-31,approved,7500");
  expect(csv).toContain("승인 순액,7500");
  expect(csv).toContain("수수료(2%),150");
  expect(await (await statement()).text()).toEqual(csv);
  expect(mock.read.mock.calls.every(args => args.length === 1)).toBe(true);
});

it("대기 1건은 승인 합계에서 제외하고 다른 회사로 명세를 내지 않는다", async () => {
  fixture([{...sale,status:"pending"}]);
  const csv = await (await statement()).text();
  expect(csv).toContain("pending,7500");
  expect(csv).toContain("승인 순액,0");
  expect((await statement("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb")).status).toBe(404);
  vi.stubEnv("FEATURE_PARTNER_SETTLEMENT_COMPANY_IDS", "");
  expect((await statement()).status).toBe(404);
});

it("소개가 달라도 동일 회사 수금 증빙이 중복되면 CSV를 차단한다", async () => {
  fixture([sale,{...sale,id:"second",referral_id:"other",referral:{...sale.referral,id:"other"}}]);
  expect((await statement()).status).toBe(503);
});
