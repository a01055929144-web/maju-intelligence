import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(), capability: vi.fn(), ledger: vi.fn(), allocations: vi.fn(), record: vi.fn(), reverse: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ getRequestAuthScope: mocks.auth, scopeHasCapability: mocks.capability }));
vi.mock("@/lib/business-documents", () => ({
  getPartnerLedger: mocks.ledger, recordPartnerPayment: mocks.record, reversePartnerPayment: mocks.reverse,
}));
vi.mock("@/lib/partner-payment-allocations", () => ({ listAllocatableDocuments: mocks.allocations }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: () => true }));
import { GET, POST } from "../app/api/partner-ledger/route";

const getRequest = () => new NextRequest("https://synthetic.test/api/partner-ledger?partnerType=customer&partnerId=customer-1");
const postRequest = () => new NextRequest("https://synthetic.test/api/partner-ledger", { method: "POST", body: JSON.stringify({
  action: "record", partnerType: "customer", partnerId: "customer-1", entryDate: "2026-12-04", amount: 1000,
  paymentMethod: "bank", idempotencyKey: "synthetic-attempt-1",
}) });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue({ ok: true, companyId: "company-1", customerSession: {
    rolePermissionGroup: "accounting", rolePermissions: ["vouchers_money"], workspaceRole: "staff",
  } });
  mocks.capability.mockReturnValue(false);
  mocks.ledger.mockResolvedValue({ openingBalance: 0, entries: [], closingBalance: 0 });
  mocks.allocations.mockResolvedValue([]);
  mocks.record.mockResolvedValue({ id: "entry-1" });
});
afterEach(() => vi.unstubAllEnvs());

it("allows ledger reads and writes with the voucher permission", async () => {
  vi.stubEnv("ROLE_PERMISSIONS_ENABLED", "true");
  expect((await GET(getRequest())).status).toBe(200);
  expect((await POST(postRequest())).status).toBe(200);
  expect(mocks.ledger).toHaveBeenCalledOnce();
  expect(mocks.record).toHaveBeenCalledOnce();
});

it("rejects ledger reads before data access without the voucher permission", async () => {
  vi.stubEnv("ROLE_PERMISSIONS_ENABLED", "true");
  mocks.auth.mockResolvedValue({ ok: true, companyId: "company-1", customerSession: {
    rolePermissionGroup: "sales", rolePermissions: ["sales_leads_map", "cost_prices"], workspaceRole: "sales",
  } });
  expect((await GET(getRequest())).status).toBe(403);
  expect(mocks.ledger).not.toHaveBeenCalled();
  expect(mocks.allocations).not.toHaveBeenCalled();
});

it("rejects ledger writes before persistence without the voucher permission", async () => {
  vi.stubEnv("ROLE_PERMISSIONS_ENABLED", "true");
  mocks.auth.mockResolvedValue({ ok: true, companyId: "company-1", customerSession: {
    rolePermissionGroup: "sales", rolePermissions: ["sales_leads_map", "cost_prices"], workspaceRole: "sales",
  } });
  expect((await POST(postRequest())).status).toBe(403);
  expect(mocks.record).not.toHaveBeenCalled();
  expect(mocks.reverse).not.toHaveBeenCalled();
});

it("keeps the legacy sales boundary while role permissions are off", async () => {
  vi.stubEnv("ROLE_PERMISSIONS_ENABLED", "false");
  mocks.capability.mockReturnValue(true);
  mocks.auth.mockResolvedValue({ ok: true, companyId: "company-1", customerSession: { workspaceRole: "sales" } });
  expect((await GET(getRequest())).status).toBe(200);
  expect((await POST(postRequest())).status).toBe(200);
});
