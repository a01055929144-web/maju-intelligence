import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({ member: vi.fn(), enabled: vi.fn(), search: vi.fn() }));
vi.mock("@/lib/store/07-store-member-context", () => ({ getStoreMemberContext: mocks.member }));
vi.mock("@/lib/store/07-store-address-management", () => ({
  getStoreAddress: vi.fn(), isStoreAddressCompanyEnabled: mocks.enabled, searchStoreAddresses: mocks.search,
  updateStoreAddress: vi.fn(), verifyStoreAddressSelection: vi.fn()
}));

import { GET as addressGET } from "../app/api/store/address/route";
import { GET as deliveryGET } from "../app/api/store/delivery-info/route";

const companyId = "00000000-0000-4000-8000-000000000001";
const storeAccountId = "20000000-0000-4000-8000-000000000001";
const request = (path: string) => new NextRequest(`https://test/api/store/${path}?companyId=${companyId}&storeAccountId=${storeAccountId}&query=서울`);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.enabled.mockReturnValue(true);
  mocks.member.mockResolvedValue({ companyId, storeAccountId, role: "owner" });
});

describe("store address search route contracts", () => {
  it("returns the same signed choices through both existing endpoints", async () => {
    const found = { status: 200, results: [{ address: "서울 중구 합성로 1", selectionProof: "signed-choice" }] };
    mocks.search.mockResolvedValue(found);
    for (const [path, get] of [["address", addressGET], ["delivery-info", deliveryGET]] as const) {
      const response = await get(request(path));
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ results: found.results });
    }
    expect(mocks.search).toHaveBeenNthCalledWith(1, "서울", expect.objectContaining({ companyId, storeAccountId }));
    expect(mocks.search).toHaveBeenNthCalledWith(2, "서울", expect.objectContaining({ companyId, storeAccountId }));
  });

  it("keeps each route's error and permission response", async () => {
    mocks.search.mockResolvedValue({ status: 400, message: "주소 검색어를 2글자 이상 입력하세요.", results: [] });
    for (const [path, get] of [["address", addressGET], ["delivery-info", deliveryGET]] as const) {
      const response = await get(request(path));
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ message: "주소 검색어를 2글자 이상 입력하세요.", results: [] });
    }
    mocks.member.mockResolvedValue({ companyId, storeAccountId, role: "staff" });
    expect((await addressGET(request("address"))).status).toBe(404);
    expect((await deliveryGET(request("delivery-info"))).status).toBe(403);
    expect(mocks.search).toHaveBeenCalledTimes(2);
  });
});
