import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  admin: vi.fn(), customer: vi.fn(), manage: vi.fn(),
  notFound: vi.fn(() => { throw new Error("not-found"); }),
}));
vi.mock("next/navigation", () => ({ notFound: mocks.notFound, redirect: vi.fn() }));
vi.mock("../lib/auth", () => ({
  getAdminSession: mocks.admin, getCustomerSession: mocks.customer,
  resolvePageCompanyId: () => "00000000-0000-4000-8000-000000000001",
}));
vi.mock("../domains/pricing/access", () => ({ canManagePriceSheets: mocks.manage }));
vi.mock("../lib/feature-flags", () => ({ isFeatureEnabled: () => true }));
vi.mock("../lib/pricing/feature", () => ({ priceSheetsEnabled: () => true }));
vi.mock("../lib/pricing/store-order-feature", () => ({ storeOrderingEnabled: () => false }));
vi.mock("../application/pricing/document-entry", () => ({ resolveDocumentEntry: () => ({}) }));
vi.mock("../lib/pricing/document-entry", () => ({ findDocumentEntryLead: vi.fn() }));
vi.mock("../lib/pricing/document-share-feature", () => ({ documentSharingEnabled: () => false }));
vi.mock("../lib/pricing/public-document-order-feature", () => ({ publicDocumentOrderEntryEnabled: () => false }));
vi.mock("../lib/pricing/document-extension-feature", () => ({ documentExtensionEnabled: () => false }));
vi.mock("../lib/pricing/document-vat-feature", () => ({ documentVatEnabled: () => false }));
vi.mock("../lib/pricing/document-footer-format", () => ({ documentFooterFormattingEnabled: () => false }));
vi.mock("../lib/pricing/document-offline-flyer-feature", () => ({ documentOfflineFlyerEnabled: () => false }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "example.test" }) }));
vi.mock("../lib/pricing/company-sales-link", () => ({ companySalesLinkUrl: async () => undefined }));
vi.mock("../lib/store/07-store-owner-provisioning", () => ({ getStorePublicBaseUrl: () => null }));
import DocumentsPage from "../app/revenue/pricing/documents/page";

const session = (rolePermissions: string[]) => ({
  companyName: "합성 회사", name: "합성 영업", rolePermissionGroup: "sales",
  rolePermissions, workspaceRole: "sales",
});
beforeEach(() => {
  vi.stubEnv("ROLE_PERMISSIONS_ENABLED", "true");
  mocks.admin.mockResolvedValue(null);
  mocks.manage.mockReturnValue(false);
});
afterEach(() => vi.unstubAllEnvs());

it("blocks the documents page when quote permission is removed", async () => {
  mocks.customer.mockResolvedValue(session([]));
  await expect(DocumentsPage({})).rejects.toThrow("not-found");
});

it("opens the documents page when quote permission is present", async () => {
  mocks.customer.mockResolvedValue(session(["quotes_prices"]));
  await expect(DocumentsPage({})).resolves.toBeTruthy();
});
