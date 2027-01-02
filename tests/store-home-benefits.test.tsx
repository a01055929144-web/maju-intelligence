import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { StoreHomeBenefits } from "@/components/store/store-home-benefits";

const fake = vi.hoisted(() => ({ enabled: vi.fn(), member: vi.fn(), db: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/feature-flags", () => ({ companyFeatures: ["PARTNER_NETWORK"], isFeatureEnabled: fake.enabled }));
vi.mock("@/lib/store/07-store-member-context", () => ({ getStoreMemberContext: fake.member }));
vi.mock("@/lib/store", () => ({ supabaseRequest: fake.db }));

const account = { companyId: "00000000-0000-4000-8000-000000000001", storeAccountId: "00000000-0000-4000-8000-000000000002" };
const issuer = { company_id: account.companyId, region: "서울특별시 중구", category: "general", status: "active", starts_on: "2020-01-01", ends_on: null };
const home = async () => renderToStaticMarkup(await StoreHomeBenefits({ account }));

beforeEach(() => {
  vi.resetAllMocks();
  fake.enabled.mockImplementation((_: string, id: string) => id !== "hidden");
  fake.member.mockResolvedValue(account);
});

it("선택 매장이 없거나 기능이 꺼지면 자리와 조회가 모두 없다", async () => {
  expect(await StoreHomeBenefits({})).toBeNull();
  fake.enabled.mockReturnValue(false);
  expect(await home()).toBe("");
  expect(fake.member).not.toHaveBeenCalled();
  expect(fake.db).not.toHaveBeenCalled();
});

it("다른 회사나 다른 매장 세션으로는 주소와 제휴사를 읽지 않는다", async () => {
  for (const member of [null, { ...account, companyId: "other" }, { ...account, storeAccountId: "other" }]) {
    fake.member.mockResolvedValueOnce(member);
    expect(await home()).not.toContain("상담 요청");
  }
  expect(fake.db).not.toHaveBeenCalled();
});

function row(id: string, membership: string) {
  return { id, partner_membership_id: membership, title: "합성 혜택 " + id, condition_text: "첫 이용 시",
    starts_at: "2027-01-01T15:00:00Z", ends_at: "2027-01-05T09:00:00Z" };
}

function menu() {
  const option = (id: string, category: string, region = issuer.region) =>
    ({ ...issuer, id, category, region, company_id: id, companies: { name: "합성 " + id } });
  fake.db.mockResolvedValueOnce([{ store_profiles: { base_address: issuer.region + " 합성동" } }])
    .mockResolvedValueOnce([issuer])
    .mockResolvedValueOnce([option("food", "meat"), option("national", "ads", "*"), option("other", "oil", "부산광역시 중구"),
      option("same", "general"), option("hidden", "seafood"), { ...option("ended", "oil"), status: "paused" }]);
}

it("주소를 못 읽거나 혜택이 없으면 지역·참여사·제목·빈 안내 모두 숨긴다", async () => {
  fake.db.mockResolvedValueOnce([]);
  expect(await home()).toBe("");
  expect(fake.db).toHaveBeenCalledTimes(1);
  menu();
  fake.db.mockResolvedValueOnce([]);
  expect(await home()).toBe("");
  menu();
  fake.db.mockResolvedValueOnce([row("제외", "other"), { ...row("빈 제목", "food"), title: " " }]);
  expect(await home()).toBe("");
});

it("S15c 미설치는 꺼짐이고 일반 오류는 경고로 구분한다", async () => {
  menu();
  fake.db.mockRejectedValueOnce(new Error("PGRST202 list_partner_benefits_v1"));
  expect(await home()).toBe("");
  menu();
  fake.db.mockRejectedValueOnce(new Error("synthetic"));
  const html = await home();
  expect(html).toContain('role="alert"');
  expect(html).not.toContain("synthetic");
});

it("서버 회사와 주소 시군구만 전달하고 다른 분야와 전국 광고의 허용 혜택만 남긴다", async () => {
  menu();
  fake.db.mockResolvedValueOnce(["food", "national", "other", "same", "hidden", "ended"].map(id => row(id, id)));
  const html = await home();
  expect(fake.db).toHaveBeenLastCalledWith("rpc/list_partner_benefits_v1", {
    method: "POST", body: JSON.stringify({ p_company: account.companyId, p_region: issuer.region }),
  });
  expect(fake.member).toHaveBeenCalledWith(account);
  expect(html).toContain("축산 · 합성 food");
  expect(html).toContain("전국 광고 · 합성 national");
  expect(html).toContain("합성 혜택 food");
  expect(html).toContain("첫 이용 시");
  expect(html).toContain("01/02(토) 00:00");
  expect(html).toContain("01/05(화) 18:00");
  expect(html.match(/상담 신청/g)).toHaveLength(2);
  expect(html).not.toMatch(/합성 (other|same|hidden|ended)|혜택 (other|same|hidden|ended)|합성동|<select|storeAccountId|customer_id/);
});

it("같은 참여사의 여러 혜택을 유지하되 0건인 전국 광고와 불필요한 조건은 숨긴다", async () => {
  menu();
  fake.db.mockResolvedValueOnce([{ ...row("단독", "food"), condition_text: null }]);
  const one = await home();
  expect(one.match(/상담 신청/g)).toHaveLength(1);
  expect(one).not.toMatch(/합성 national|다음 혜택|첫 이용 시/);
  menu();
  fake.db.mockResolvedValueOnce(["가", "나", "다"].map(id => row(id, "food")));
  const three = await home();
  expect(three.match(/상담 신청/g)).toHaveLength(3);
  expect(three).toContain("다음 혜택");
  expect(three).not.toContain("합성 national");
});
