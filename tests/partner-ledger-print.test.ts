import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import LedgerPrintPage from "../app/operations/documents/ledger/print/page";

const mocks = vi.hoisted(() => ({ ledger: vi.fn(), partner: vi.fn(), manage: vi.fn() }));
vi.mock("@/lib/auth", () => ({
  getCustomerSession: async () => ({ companyId: "fixture" }), getAdminSession: async () => null,
  resolvePageCompanyId: () => "fixture", customerHasCapability: mocks.manage,
}));
vi.mock("@/lib/store", () => ({ getCompanySettings: async () => ({ name: "합성회사" }), supabaseRequest: mocks.partner }));
vi.mock("@/lib/business-documents", () => ({ getPartnerLedger: mocks.ledger }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("404"); } }));

const query = { companyId: "other", partnerType: "customer", partnerId: "one", dateFrom: "2026-12-01", dateTo: "2026-12-30" };
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("ERP_LEDGER_PRINT_ENABLED", "true");
  vi.stubEnv("FEATURE_PROFILE_REFERENCE_COMPANY_ID", "fixture");
  mocks.manage.mockReturnValue(true);
  mocks.partner.mockResolvedValue([{ name: "합성상회" }]);
});
afterEach(() => vi.unstubAllEnvs());

it("회사, 권한, 기간을 확인하기 전에는 원장과 거래처를 읽지 않는다", async () => {
  vi.stubEnv("FEATURE_PROFILE_REFERENCE_COMPANY_ID", "other");
  await expect(LedgerPrintPage({ searchParams: Promise.resolve(query) })).rejects.toThrow("404");
  vi.stubEnv("FEATURE_PROFILE_REFERENCE_COMPANY_ID", "fixture");
  mocks.manage.mockReturnValue(false);
  await expect(LedgerPrintPage({ searchParams: Promise.resolve(query) })).rejects.toThrow("404");
  mocks.manage.mockReturnValue(true);
  await expect(LedgerPrintPage({ searchParams: Promise.resolve({ ...query, dateTo: "2026-02-30" }) })).rejects.toThrow("404");
  expect(mocks.partner).not.toHaveBeenCalled();
  expect(mocks.ledger).not.toHaveBeenCalled();
});

it.each([["customer", "receipt", "입금"], ["supplier", "payment", "지급"]])("회사 범위와 이월 잔액을 유지한다 %s", async (partnerType, entry_type, label) => {
  mocks.ledger.mockResolvedValue({ openingBalance: 8000, closingBalance: 5000,
    entries: [{ id: "a", entry_date: "2026-12-10", entry_type, amount: -3000, runningBalance: 5000, memo: "내부 전용" }] });
  const html = renderToStaticMarkup(await LedgerPrintPage({ searchParams: Promise.resolve({ ...query, partnerType }) }));
  expect(mocks.partner).toHaveBeenCalledWith(expect.stringContaining("company_id=eq.fixture&id=eq.one"));
  expect(mocks.ledger).toHaveBeenCalledWith("fixture", { partnerType, partnerId: "one", dateFrom: query.dateFrom, dateTo: query.dateTo });
  for (const text of [label, "8,000원", "3,000원", "5,000원"]) expect(html).toContain(text);
  expect(html).not.toContain("내부 전용");
});
