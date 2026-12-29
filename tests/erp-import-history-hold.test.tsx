import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import BusinessDocumentsPage from "../app/operations/documents/page";
import { middleware } from "../middleware";

const mocks = vi.hoisted(() => ({
  session: vi.fn(), capability: vi.fn(), pricing: vi.fn(), store: vi.fn(), document: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("not found"); },
  redirect: (path: string) => { throw new Error(path); },
}));
vi.mock("../components/customer-app-shell", () => ({ CustomerAppShell: ({ children }: { children: ReactNode }) => children }));
vi.mock("../components/business-document-workspace", () => ({ BusinessDocumentWorkspace: () => <div>document editor</div> }));
vi.mock("../lib/auth", () => ({
  getCustomerSession: mocks.session, getAdminSession: async () => null, customerHasCapability: mocks.capability,
}));
vi.mock("../lib/business-documents", () => ({ getBusinessDocument: mocks.document }));
vi.mock("../domains/pricing/access", () => ({ canManagePriceSheets: mocks.pricing }));
vi.mock("../lib/store", () => ({ supabaseRequest: mocks.store }));

const companyId = "00000000-0000-4000-8000-000000000001";
const page = (params: { erpHistory?: string; companyId?: string } = { erpHistory: "1" }) =>
  BusinessDocumentsPage({ searchParams: Promise.resolve(params) });
const request = (path: string, method = "GET") => new NextRequest(`https://maju.example${path}`, { method });

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("HOLD_MODULES_ENABLED_COMPANY_IDS", "");
  vi.stubEnv("ERP_FILE_INGEST_COMPANY_IDS", companyId);
  vi.stubEnv("FEATURE_DELIVERY_ROUTE_IMPORT_COMPANY_IDS", companyId);
  vi.stubEnv("PRICE_SHEETS_ENABLED", "false");
  mocks.session.mockResolvedValue({ companyId, name: "합성 담당자" });
  mocks.capability.mockReturnValue(true);
  mocks.pricing.mockReturnValue(false);
  mocks.store.mockResolvedValue([]);
});
afterEach(() => vi.unstubAllEnvs());

it("allows the exact read-only view and reads only the signed company and permitted kind", async () => {
  expect(middleware(request("/operations/documents?erpHistory=1")).headers.get("x-middleware-next")).toBe("1");
  const markup = renderToStaticMarkup(await page());
  expect(markup).toContain("ERP 파일 실행 이력");
  expect(markup).not.toContain("document editor");
  expect(mocks.store).toHaveBeenCalledWith(expect.stringContaining(`company_id=eq.${companyId}&file_kind=in.(sales)`));
  expect(mocks.document).not.toHaveBeenCalled();
});

it.each([
  "/operations/documents", "/operations/documents?erpHistory=0",
  "/operations/documents?erpHistory=1&companyId=other", "/operations/documents?erpHistory=1&erpHistory=1",
  "/operations/inventory?erpHistory=1", "/reports?erpHistory=1",
])("keeps the hold gate for %s", path => {
  expect(middleware(request(path)).status).toBe(307);
});

it("does not exempt a write method", () => {
  expect(middleware(request("/operations/documents?erpHistory=1", "POST")).status).toBe(307);
});

it("rejects unsigned or missing session, another company, missing rights and malformed mode before reading", async () => {
  mocks.session.mockResolvedValueOnce(null);
  await expect(page()).rejects.toThrow("/dashboard/login");
  mocks.session.mockResolvedValueOnce({ companyId: "other" });
  await expect(page()).rejects.toThrow("not found");
  mocks.capability.mockReturnValueOnce(false);
  await expect(page()).rejects.toThrow("not found");
  mocks.capability.mockImplementation((_session, capability) => capability === "manage_sales");
  await expect(page()).rejects.toThrow("not found");
  await expect(page({ erpHistory: "1", companyId })).rejects.toThrow("not found");
  expect(mocks.store).not.toHaveBeenCalled();
  expect(mocks.document).not.toHaveBeenCalled();
});
