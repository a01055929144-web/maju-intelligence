import { beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import DocumentPrintPage from "@/app/operations/documents/[id]/print/page";

const mocks = vi.hoisted(() => ({
  customer: vi.fn(), admin: vi.fn(), allowed: vi.fn(), document: vi.fn(), company: vi.fn(),
}));
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(path); } }));
vi.mock("@/lib/auth", () => ({
  getCustomerSession: mocks.customer, getAdminSession: mocks.admin, customerHasCapability: mocks.allowed,
  resolvePageCompanyId: (customer: { companyId: string } | null, admin: unknown, requested?: string) =>
    customer?.companyId ?? (admin ? requested : undefined),
}));
vi.mock("@/lib/business-documents", () => ({ getBusinessDocument: mocks.document }));
vi.mock("@/lib/store", () => ({ getCompanySettings: mocks.company }));
vi.mock("@/components/print-page-button", () => ({ PrintPageButton: () => null }));

const contact = "010-0000-1234";
const document = {
  status: "confirmed", documentType: "sale", documentNumber: "S-TEST-1", documentDate: "2026-12-20",
  partnerName: "합성 매출처", partnerContact: contact, taxableSupplyAmount: 0, exemptSupplyAmount: 1200,
  taxAmount: 0, totalAmount: 1200, memo: "합성 비고",
  lines: [{ id: "line-1", productName: "합성 품목", specification: "합성 규격", quantity: 2, unit: "봉",
    unitPrice: 600, supplyAmount: 1200, taxAmount: 0, totalAmount: 1200 }],
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.customer.mockResolvedValue({ companyId: "session-company" });
  mocks.admin.mockResolvedValue(null);
  mocks.allowed.mockReturnValue(true);
  mocks.document.mockResolvedValue(document);
  mocks.company.mockResolvedValue({ name: "합성 공급자" });
});

async function render(query = {}) {
  return renderToStaticMarkup(await DocumentPrintPage({
    params: Promise.resolve({ id: "doc-1" }), searchParams: Promise.resolve(query),
  }));
}

it("shows the snapshot contact online only in print-hidden markup and defaults both print options to checked", async () => {
  const markup = await render({ companyId: "other-company" });
  expect(markup).toContain('<p class="print-hidden">거래처 연락처 ' + contact + "</p>");
  expect(markup).toMatch(/@media print[^<]*\.print-hidden\s*\{\s*display:none/);
  expect(markup).toContain('name="specification" checked=""');
  expect(markup).toContain('name="memo" checked=""');
  expect(mocks.document).toHaveBeenCalledWith("session-company", "doc-1");
});

it("omits the contact entirely from print HTML, even with both optional fields enabled", async () => {
  const markup = await render({ mode: "print" });
  expect(markup).not.toContain(contact);
  expect(markup).not.toContain("거래처 연락처");
  expect(markup).toContain("합성 규격");
  expect(markup).toContain("합성 비고");
});

it.each([
  [{ specification: "1" }, true, false],
  [{ memo: "1" }, false, true],
  [{}, false, false],
] as const)("keeps mandatory fields and omits unchecked fields in print mode %j", async (options, specification, memo) => {
  const markup = await render({ mode: "print", options: "custom", ...options });
  for (const required of ["S-TEST-1", "2026-12-20", "합성 공급자", "합성 매출처", "합성 품목", "수량", "단가", "부가세", "총액", "1,200"]) {
    expect(markup).toContain(required);
  }
  expect(markup.includes("합성 규격")).toBe(specification);
  expect(markup.includes("합성 비고")).toBe(memo);
  expect(markup).not.toContain(contact);
});

it("does not load documents for unauthorized users and does not render unconfirmed documents", async () => {
  mocks.allowed.mockReturnValueOnce(false);
  await expect(render({ mode: "print" })).rejects.toThrow("/dashboard");
  expect(mocks.document).not.toHaveBeenCalled();
  mocks.document.mockResolvedValueOnce({ ...document, status: "draft" });
  await expect(render({ mode: "print" })).rejects.toThrow("/operations/documents");
});

