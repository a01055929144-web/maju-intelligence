import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  candidates: vi.fn(),
  link: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getCustomerOperationalName: () => "합성 담당자",
  getRequestAuthScope: () => Promise.resolve({ ok: true, companyId: "company-a", customerSession: { userId: "user-a" } }),
  scopeHasCapability: () => true,
}));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: () => true }));
vi.mock("@/lib/business-partner-new-stores", () => ({ listPendingStoreCustomerReviews: vi.fn() }));
vi.mock("@/lib/store/signup-incomplete-review-feature", () => ({ signupIncompleteReviewEnabled: () => false }));
vi.mock("@/lib/pricing/store-customer-review", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/pricing/store-customer-review")>();
  return {
    ...actual,
    confirmNewCustomer: vi.fn(),
    linkExistingCustomer: mocks.link,
    reviewCandidates: mocks.candidates,
  };
});

import { POST } from "../app/api/business-partners/new-stores/route";
import { StoreReviewError } from "../lib/pricing/store-customer-review";

const storeAccountId = "10000000-0000-4000-8000-000000000001";
const request = () => new NextRequest("https://test/api/business-partners/new-stores", {
  method: "POST",
  headers: { "Content-Type": "application/json", origin: "https://test" },
  body: JSON.stringify({ action: "candidates", companyId: "company-b", storeAccountId }),
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.link.mockResolvedValue({ customerId: "customer-a", movedOrders: 0 });
});

describe("R21 CX-76 automatic existing-customer link", () => {
  it("links one exact match inside the authenticated company", async () => {
    mocks.candidates.mockResolvedValue([
      { customerId: "customer-a", name: "기존 매출처", address: null, reason: "business_number" },
      { customerId: "customer-weak", name: "이름 후보", address: null, reason: "name_address" },
    ]);

    const response = await POST(request());

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ autoLinked: true, customerId: "customer-a" });
    expect(mocks.link).toHaveBeenCalledWith("company-a", storeAccountId, "customer-a", { userId: "user-a", name: "합성 담당자" });
  });

  it("keeps ambiguous exact matches for manual confirmation", async () => {
    const candidates = [
      { customerId: "customer-a", name: "본점", address: null, reason: "business_number" },
      { customerId: "customer-b", name: "지점", address: null, reason: "business_number" },
    ];
    mocks.candidates.mockResolvedValue(candidates);

    const response = await POST(request());

    expect(await response.json()).toEqual({ candidates });
    expect(mocks.link).not.toHaveBeenCalled();
  });

  it("keeps missing exact matches for manual confirmation", async () => {
    const candidates = [{ customerId: "customer-weak", name: "이름 후보", address: null, reason: "name_address" }];
    mocks.candidates.mockResolvedValue(candidates);

    const response = await POST(request());

    expect(await response.json()).toEqual({ candidates });
    expect(mocks.link).not.toHaveBeenCalled();
  });

  it("returns the existing RPC conflict when another review wins the race", async () => {
    mocks.candidates.mockResolvedValue([
      { customerId: "customer-a", name: "기존 매출처", address: null, reason: "business_number" },
    ]);
    mocks.link.mockRejectedValueOnce(new StoreReviewError("이미 확인이 끝난 매장입니다. 새로고침해 주세요.", 409));

    const response = await POST(request());

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ message: "이미 확인이 끝난 매장입니다. 새로고침해 주세요." });
  });
});
