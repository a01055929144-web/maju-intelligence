import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
import { GET, PATCH } from "../app/api/product-suppliers/[id]/matches/route";

const mock = vi.hoisted(() => ({ auth: vi.fn(), capability: vi.fn(), price: vi.fn(), change: vi.fn(), search: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getRequestAuthScope: mock.auth, scopeHasCapability: mock.capability }));
vi.mock("@/domains/pricing/access", () => ({ canManagePriceSheets: mock.price }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: () => true }));
vi.mock("@/lib/pricing/feature", () => ({ priceSheetsEnabled: () => true }));
vi.mock("@/lib/purchasing/supplier-match", () => ({ reviewSupplierMatch: mock.change, searchSupplierMasters: mock.search, MatchConflict: class extends Error {} }));

const id = "11111111-1111-4111-8111-111111111111";
const context = { params: Promise.resolve({ id }) };
const payload = { action: "confirm", productId: "22222222-2222-4222-8222-222222222222", expectedMatchId: null, expectedUpdatedAt: null };
const request = (body: object) => new NextRequest("http://localhost/api/product-suppliers/" + id + "/matches?companyId=other", {
  method: "PATCH", body: JSON.stringify(body), headers: { "Content-Type": "application/json" },
});
beforeEach(() => {
  vi.clearAllMocks();
  mock.auth.mockResolvedValue({ ok: true, companyId: "scope-company", customerSession: { name: "합성" } });
  mock.capability.mockReturnValue(true);
  mock.price.mockReturnValue(true);
});

it("로그인과 매출·단가 권한을 변경 및 검색 앞에서 확인한다", async () => {
  mock.auth.mockResolvedValueOnce({ ok: false });
  expect((await PATCH(request(payload), context)).status).toBe(401);
  mock.capability.mockReturnValueOnce(false);
  expect((await PATCH(request(payload), context)).status).toBe(403);
  mock.price.mockReturnValue(false);
  expect((await GET(request(payload))).status).toBe(403);
  expect(mock.search).not.toHaveBeenCalled();
  expect(mock.change).not.toHaveBeenCalled();
});

it("잘못된 ID·작업·기존 행 없는 해제는 저장하지 않는다", async () => {
  for (const change of [{ action: "disconnect" }, { action: "delete" }, { productId: "a&company_id=eq.other" }, { expectedMatchId: id }]) {
    expect((await PATCH(request({ ...payload, ...change }), context)).status).toBe(400);
  }
  expect(mock.change).not.toHaveBeenCalled();
});

it("회사 범위는 세션에서 가져온다", async () => {
  expect((await PATCH(request(payload), context)).status).toBe(200);
  expect(mock.change).toHaveBeenCalledWith("scope-company", id, payload);
});
