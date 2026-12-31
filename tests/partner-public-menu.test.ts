import { beforeEach, expect, it, vi } from "vitest";
import { publicPartnerMenu } from "../lib/partner/public-menu";
import type { PublicMembership } from "../domains/partner/public-menu";

const db = vi.hoisted(() => vi.fn());
const enabled = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("../lib/store", () => ({ supabaseRequest: db }));
vi.mock("../lib/feature-flags", () => ({ companyFeatures: ["PARTNER_NETWORK"], isFeatureEnabled: enabled }));
vi.mock("../lib/pricing/company-links", () => ({ defaultSalesSheetId: async () => "sheet" }));

const day = "2026-12-31";
const issuer: PublicMembership = {
  company_id: "source", category: "general", region: "서울특별시 중구", status: "active", starts_on: day, ends_on: null,
};
const other = { ...issuer, company_id: "other", category: "meat" };
beforeEach(() => {
  db.mockReset();
  enabled.mockReset().mockImplementation((_key, company) => company !== "off");
});

it("기본 꺼짐과 다른 문서는 참여 정보를 조회하지 않는다", async () => {
  expect(await publicPartnerMenu("off", "sheet", day)).toBeNull();
  expect(await publicPartnerMenu("source", "quote", day)).toBeNull();
  expect(db).not.toHaveBeenCalled();
});

it("표가 없거나 발급사가 참여하지 않으면 숨긴다", async () => {
  db.mockRejectedValueOnce(new Error("missing")).mockResolvedValueOnce([]);
  expect(await publicPartnerMenu("source", "sheet", day)).toBeNull();
  expect(await publicPartnerMenu("source", "sheet", day)).toBeNull();
  expect(db).toHaveBeenCalledTimes(2);
});

it("선택 지역 타 분야와 전국 광고만 공개하고 회사 키와 비용은 제외한다", async () => {
  db.mockResolvedValueOnce([issuer, { ...issuer, region: "경기도 가상군", category: "meat" }]).mockResolvedValueOnce([
    { ...other, ends_on: day, note: "internal", plan_amount_won: 123 },
    { ...other, category: "general" }, { ...other, category: "ads", region: "*" },
    { ...other, category: "oil", company_id: "off" }, { ...other, category: "liquor", status: "paused" },
    { ...other, category: "seafood", starts_on: "2027-01-01" },
    { ...other, category: "oil", ends_on: "2026-12-30" },
    { ...other, category: "liquor", region: "부산광역시 중구" }, { ...other, category: "oil", company_id: "source" },
  ]);
  const menu = await publicPartnerMenu("source", "sheet", day);
  expect(menu?.map(({ region, categories }) => ({ region, categories }))).toEqual([
    { region: "서울특별시 중구", categories: ["meat", "ads"] }, { region: "경기도 가상군", categories: ["ads"] },
  ]);
  expect(JSON.stringify(menu)).not.toMatch(/other|internal|123/);
  expect(db.mock.calls.map(call => call.length)).toEqual([1, 1]);
  expect(db.mock.calls[0][0]).toContain("company_id=eq.source");
  expect(db.mock.calls[1][0]).toContain("company_id=neq.source");
});
vi.mock("../lib/pricing/company-sales-link", () => ({
  companyIdBySalesSlug: async (slug: string) => slug === "synthetic-issuer" ? "source" : null,
  resolveCompanySalesLink: async (company: string) => company === "source" ? "/pricing-document#synthetic-sheet" : null,
}));

it("QR은 비로그인 발급사 문서로 먼저 이동하고 임의 회사 쿼리를 받지 않는다", async () => {
  const { GET } = await import("../app/c/[slug]/route");
  const response = await GET(new Request("https://example.invalid/c/synthetic-issuer?companyId=other"), {
    params: Promise.resolve({ slug: "synthetic-issuer" }),
  });
  expect(response.status).toBe(302);
  expect(response.headers.get("location")).toBe("https://example.invalid/pricing-document#synthetic-sheet");
  expect(db).not.toHaveBeenCalled();
});

it("시도 없는 발급 지역은 전국 광고도 조회하지 않고 같은 이름의 타 시도 구를 구분한다", async () => {
  db.mockResolvedValueOnce([{ ...issuer, region: "중구" }]);
  expect(await publicPartnerMenu("source", "sheet", day)).toBeNull();
  expect(db).toHaveBeenCalledTimes(1);
  db.mockResolvedValueOnce([issuer]).mockResolvedValueOnce([{ ...other, region: "부산광역시 중구" }]);
  expect(await publicPartnerMenu("source", "sheet", day)).toBeNull();
  expect(db.mock.calls[2][0]).toContain("region=in.(" + encodeURIComponent(issuer.region) + ",*)");
});

it("상담 요청용 참여 번호와 참여사 이름만 주고 회사 id는 주지 않는다", async () => {
  db.mockResolvedValueOnce([issuer]).mockResolvedValueOnce([
    { ...other, id: "m-meat", companies: { name: "합성 축산" } }, { ...other, id: "m-ads", category: "ads", region: "*", companies: null },
  ]);
  const [entry] = (await publicPartnerMenu("source", "sheet", day)) ?? [];
  expect(entry.options).toEqual([
    { category: "meat", membershipId: "m-meat", partner: "합성 축산" },
    { category: "ads", membershipId: "m-ads", partner: "광고 제휴사" },
  ]);
  expect(JSON.stringify(entry)).not.toContain("other");
});
