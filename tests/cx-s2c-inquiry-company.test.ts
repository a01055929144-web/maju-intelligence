import { afterEach, expect, it, vi } from "vitest";
import { companySalesLinkCode } from "../domains/pricing/company-sales-link";
import { resolveStoreInquiryCompany } from "../lib/store-inquiries";

const slugLookup = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("../lib/pricing/company-sales-link", () => ({ companyIdBySalesSlug: slugLookup }));
vi.mock("../lib/store", () => ({ supabaseRequest: vi.fn(() => { throw new Error("unexpected storage access"); }) }));
vi.mock("../lib/store/07-staff-access", () => ({ getStaffAccessState: vi.fn() }));

const a = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const b = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
afterEach(() => { vi.unstubAllEnvs(); slugLookup.mockReset(); });

it("현재 계약: 문의 허용 회사만 선택하며 별도 영업 링크 설정 의존 여부는 정책 결정 전이다", async () => {
  vi.stubEnv("FEATURE_STORE_INQUIRY_COMPANY_IDS", a);
  const input = { companyCode: companySalesLinkCode(a), companyId: b };
  await expect(resolveStoreInquiryCompany(input)).resolves.toBe(a);
  await expect(resolveStoreInquiryCompany({ companyCode: companySalesLinkCode(b) })).rejects.toMatchObject({ status: 404 });
  expect(slugLookup).not.toHaveBeenCalled();
});

it("코드와 이름 중 하나만 허용하고 이름이 가리키는 회사도 같은 허용 범위를 적용한다", async () => {
  vi.stubEnv("FEATURE_STORE_INQUIRY_COMPANY_IDS", a);
  await expect(resolveStoreInquiryCompany({})).rejects.toMatchObject({ status: 400 });
  await expect(resolveStoreInquiryCompany({ slug: "sample", companyCode: companySalesLinkCode(a) })).rejects.toMatchObject({ status: 400 });
  expect(slugLookup).not.toHaveBeenCalled();
  slugLookup.mockResolvedValueOnce(b).mockResolvedValueOnce(a);
  await expect(resolveStoreInquiryCompany({ slug: "sample" })).rejects.toMatchObject({ status: 404 });
  await expect(resolveStoreInquiryCompany({ slug: "sample" })).resolves.toBe(a);
});
