import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  ledger: vi.fn(),
  allocations: vi.fn(),
  allowed: vi.fn(),
  feature: vi.fn(),
}));
vi.mock("../lib/auth", () => ({
  getRequestAuthScope: async () => ({ ok: true, companyId: "company-1" }),
  scopeHasCapability: mocks.allowed,
}));
vi.mock("../lib/business-documents", () => ({
  getPartnerLedger: mocks.ledger,
  recordPartnerPayment: vi.fn(),
  reversePartnerPayment: vi.fn(),
}));
vi.mock("../lib/partner-payment-allocations", () => ({ listAllocatableDocuments: mocks.allocations }));
vi.mock("../lib/feature-flags", () => ({ isFeatureEnabled: mocks.feature }));

import { GET } from "../app/api/partner-ledger/route";

const request = (dates = "") => new NextRequest(
  `http://localhost/api/partner-ledger?partnerType=customer&partnerId=partner-1${dates}`,
);

describe("partner ledger date range", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.allowed.mockReturnValue(true);
    mocks.feature.mockReturnValue(true);
    mocks.ledger.mockResolvedValue({ openingBalance: 100, entries: [], closingBalance: 100 });
    mocks.allocations.mockResolvedValue([]);
  });

  it.each([
    ["company-1", "true", "false", true, false],
    ["company-1", "false", "true", false, true],
    ["company-2", "true", "true", false, false],
    ["company-1", undefined, undefined, false, false],
  ] as const)("입금과 지급 전표 선택 범위 %s %s %s", async (reference, receipt, payment, customerEnabled, supplierEnabled) => {
    vi.stubEnv("FEATURE_PROFILE_REFERENCE_COMPANY_ID", reference);
    vi.stubEnv("ERP_RECEIPT_ENABLED", receipt);
    vi.stubEnv("ERP_SUPPLIER_PAYMENT_ENABLED", payment);
    try {
      const customer = await GET(request());
      expect((await customer.json()).documentPaymentEnabled).toBe(customerEnabled);
      const supplier = await GET(new NextRequest(request().url.replace("partnerType=customer", "partnerType=supplier")));
      expect((await supplier.json()).documentPaymentEnabled).toBe(supplierEnabled);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it.each([
    "&dateFrom=2026-12-04&dateTo=2026-12-03",
    "&dateFrom=2026-02-30&dateTo=2026-03-01",
    "&dateFrom=0000-01-01",
  ])("rejects an invalid period before querying data (%s)", async (dates) => {
    const response = await GET(request(dates));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ message: expect.stringContaining("원장 조회 기간") });
    expect(mocks.ledger).not.toHaveBeenCalled();
    expect(mocks.allocations).not.toHaveBeenCalled();
  });

  it.each([
    ["", "2000-01-01", "2099-12-31"],
    ["&dateFrom=2026-12-03&dateTo=2026-12-03", "2026-12-03", "2026-12-03"],
  ])("keeps company-scoped defaults and valid same-day queries (%s)", async (dates, dateFrom, dateTo) => {
    expect((await GET(request(dates))).status).toBe(200);
    expect(mocks.ledger).toHaveBeenCalledWith("company-1", {
      partnerType: "customer", partnerId: "partner-1", dateFrom, dateTo,
    }, true);
    expect(mocks.allocations).toHaveBeenCalledWith("company-1", "customer", "partner-1");
  });

  it("does not read allocation relations when the existing allocation flag is off", async () => {
    mocks.feature.mockImplementation((feature) => feature === "PARTNER_PAYMENTS");
    expect((await GET(request())).status).toBe(200);
    expect(mocks.ledger).toHaveBeenCalledWith("company-1", expect.any(Object), false);
    expect(mocks.allocations).not.toHaveBeenCalled();
  });
});
