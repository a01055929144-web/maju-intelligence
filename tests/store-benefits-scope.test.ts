import { afterEach, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ member: vi.fn(), db: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../lib/store/07-store-member-context", () => ({ getStoreMemberContext: mock.member }));
vi.mock("../lib/store", () => ({ supabaseRequest: mock.db }));
import { readStoreBenefits, recordStoreBenefitEvent } from "../lib/store/07-store-benefits";

const company = "a".repeat(8) + "-aaaa-4aaa-8aaa-" + "a".repeat(12);
const account = "b".repeat(8) + "-bbbb-4bbb-8bbb-" + "b".repeat(12);
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });

it("기본 꺼짐과 다른 회사는 회원·광고 조회 전 종료한다", async () => {
  vi.stubEnv("STORE_ADS_COMPANY_IDS", "");
  expect(await readStoreBenefits(company, account)).toEqual([]);
  vi.stubEnv("STORE_ADS_COMPANY_IDS", account);
  expect(await readStoreBenefits(company, account)).toEqual([]);
  expect(mock.member).not.toHaveBeenCalled();
  expect(mock.db).not.toHaveBeenCalled();
});

it("다른 지점 회원은 조회할 수 없다", async () => {
  vi.stubEnv("STORE_ADS_COMPANY_IDS", company);
  mock.member.mockResolvedValue({ companyId: company, storeAccountId: company });
  expect(await readStoreBenefits(company, account)).toEqual([]);
  expect(mock.db).not.toHaveBeenCalled();
});

it("승인 기간과 지역·회사로 제한하고 화면에 단가와 대상 목록을 보내지 않는다", async () => {
  vi.stubEnv("STORE_ADS_COMPANY_IDS", company);
  mock.member.mockResolvedValue({ companyId: company, storeAccountId: account });
  const district = "합성도 가상시";
  const row = (ids: string[], area: string, dong: string) => ({
    id: "sample", title: "혜택", partner_label: "합성", unit_fee_krw: 1,
    ad_region_groups: { districts: [area], all_dongs: false, dong_pairs: [area + "/" + dong], company_ids: ids },
  });
  mock.db.mockResolvedValueOnce([{ store_profile_id: account, store_profiles: { base_address: district, administrative_dong: "가상동" } }])
    .mockResolvedValueOnce([row([account], district, "가상동"), row([], "다른도 가상시", "가상동"),
      row([], district, "다른동"), row([company], district, "가상동")]);
  expect(await readStoreBenefits(company, account)).toEqual([{ id: "sample", title: "혜택", partnerLabel: "합성" }]);
  const [[scope], [query]] = mock.db.mock.calls;
  expect(scope).toContain(`company_id=eq.${company}&id=eq.${account}&status=eq.active`);
  expect(query).toContain("enabled=eq.true&approved_at=not.is.null&approved_by=not.is.null&starts_at=lte.");
  expect(query).toContain("&ends_at=gt.");
  expect(query).not.toContain("unit_fee_krw");
});

it("같은 혜택 상담은 다른 재시도 키여도 기존 접수만 반환한다", async () => {
  vi.stubEnv("STORE_ADS_COMPANY_IDS", company);
  mock.member.mockResolvedValue({ companyId: company, storeAccountId: account });
  const id = crypto.randomUUID();
  const profile = crypto.randomUUID();
  mock.db.mockResolvedValueOnce([{ store_profile_id: profile, store_profiles: { base_address: "합성도 가상시", administrative_dong: "가상동" } }])
    .mockResolvedValueOnce([{ id, title: "합성", partner_label: "제휴", ad_region_groups: {
      districts: ["합성도 가상시"], company_ids: [], all_dongs: true, dong_pairs: [],
    } }]).mockRejectedValueOnce(new Error("Supabase request failed: 409 23505")).mockResolvedValueOnce([{ benefit_id: id }]);
  expect(await recordStoreBenefitEvent(company, account, id, "consultation", crypto.randomUUID())).toEqual({ ok: true, already: true });
  expect(mock.db.mock.calls[3][0]).toContain("&store_profile_id=eq." + profile + "&kind=eq.consultation&limit=1");
  expect(mock.db.mock.calls[3][0]).not.toContain("event_key");
});
