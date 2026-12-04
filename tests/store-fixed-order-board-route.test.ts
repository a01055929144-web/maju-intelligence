vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({ read: vi.fn(), scoped: vi.fn(), member: vi.fn(), enabled: vi.fn(), save: vi.fn() }));
vi.mock("@/lib/pricing/storefront", () => ({ readStorefront: mocks.read }));
vi.mock("@/lib/store/07-store-member-context", () => ({ getStoreOrderMemberContext: mocks.scoped, getStoreMemberContext: mocks.member }));
vi.mock("@/lib/store/07-store-fixed-board-feature", () => ({ storeFixedOrderBoardEnabled: mocks.enabled }));
vi.mock("@/application/storefront/save-fixed-order-board", async importOriginal => {
  const actual = await importOriginal<typeof import("../application/storefront/save-fixed-order-board")>();
  return { ...actual, saveFixedOrderBoard: mocks.save };
});

import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "../app/api/storefront/fixed-board/route";

const company = "00000000-0000-4000-8000-000000000001";
const customer = "00000000-0000-4000-8000-000000000002";
const account = "00000000-0000-4000-8000-000000000003";
const product = "00000000-0000-4000-8000-000000000004";
const request = (body: Record<string, unknown>) => new NextRequest("https://store.test/api/storefront/fixed-board", {
  method: "POST", headers: { origin: "https://store.test", host: "store.test" }, body: JSON.stringify({ token: "signed", ...body }),
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.read.mockResolvedValue({ companyId: company, customerId: customer });
  mocks.enabled.mockReturnValue(true);
  mocks.scoped.mockResolvedValue({ companyId: company, customerId: customer, storeAccountId: account, status: "active" });
  mocks.member.mockResolvedValue({ companyId: company, storeAccountId: account, status: "active" });
});

it("saves only the server-resolved company and store customer scope", async () => {
  const response = await POST(request({ companyId: "forged", customerId: "forged", productIds: [product] }));
  expect(response.status).toBe(200);
  expect(mocks.save).toHaveBeenCalledWith({ companyId: company, customerId: customer, productIds: [product] });
});

it("does not write while disabled or without the same active store membership", async () => {
  mocks.enabled.mockReturnValueOnce(false);
  expect((await POST(request({ productIds: [product] }))).status).toBe(404);
  mocks.scoped.mockResolvedValueOnce(null);
  expect((await POST(request({ productIds: [product] }))).status).toBe(403);
  expect(mocks.save).not.toHaveBeenCalled();
});
