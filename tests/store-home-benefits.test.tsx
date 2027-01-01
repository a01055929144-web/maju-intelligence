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

it("0건은 한 줄이고 조회 오류는 별도 경고다", async () => {
  fake.db.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error("synthetic"));
  const empty = await home();
  expect(empty.match(/<p\b/g)).toHaveLength(1);
  expect(empty).toContain("지금 우리 지역에 열린 제휴 혜택이 없습니다.");
  const error = await home();
  expect(error).toContain('role="alert"');
  expect(error).not.toContain("없습니다");
});

it("주소 시군구의 다른 분야와 전국 광고만 기존 고정 지역 카드로 표시한다", async () => {
  const option = (id: string, category: string, region = issuer.region) =>
    ({ ...issuer, id, category, region, company_id: id, companies: { name: "합성 " + id } });
  fake.db.mockResolvedValueOnce([{ store_profiles: { base_address: issuer.region + " 합성동" } }])
    .mockResolvedValueOnce([issuer])
    .mockResolvedValueOnce([option("food", "meat"), option("national", "ads", "*"), option("other", "oil", "부산광역시 중구"),
      option("same", "general"), option("hidden", "seafood"), { ...option("ended", "oil"), status: "paused" }]);
  const html = await home();
  expect(html).toContain("합성 food");
  expect(html).toContain("합성 national");
  expect(html.match(/상담 요청/g)).toHaveLength(2);
  expect(html).not.toMatch(/합성 (other|same|hidden|ended)|합성동|<select|storeAccountId|customer_id/);
  expect(fake.member).toHaveBeenCalledWith(account);
});
