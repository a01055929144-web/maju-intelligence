import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "../app/api/product-catalog/master/route";

const deps = vi.hoisted(() => ({
  scope: vi.fn(), can: vi.fn(), pricing: vi.fn(), enabled: vi.fn(), read: vi.fn(), restore: vi.fn(), apply: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ getRequestAuthScope: deps.scope, scopeHasCapability: deps.can }));
vi.mock("@/domains/pricing/access", () => ({ canManagePriceSheets: deps.pricing }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: deps.enabled }));
vi.mock("@/lib/product-master-history", () => ({ readMasterHistory: deps.read }));
vi.mock("@/lib/product-master-import", () => ({ restoreProductMaster: deps.restore, applyProductMaster: deps.apply,
  previewProductMaster: vi.fn(), ProductMasterError: class extends Error {} }));

const id = "22222222-2222-4222-8222-222222222222";
const request = (extra: object = {}) => POST(new NextRequest("http://localhost/api/product-catalog/master", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ companyId: "other", action: "history", ...extra }),
}));
beforeEach(() => {
  vi.resetAllMocks();
  deps.scope.mockResolvedValue({ ok: true, companyId: "tenant", customerSession: { name: "합성 담당자" } });
  deps.can.mockReturnValue(true);
  deps.enabled.mockReturnValue(true);
  deps.pricing.mockReturnValue(true);
});

it("변경 이력은 회사·기능·관리 권한을 먼저 검사한다", async () => {
  deps.scope.mockResolvedValueOnce({ ok: false });
  expect((await request()).status).toBe(401);
  deps.enabled.mockReturnValueOnce(false);
  expect((await request()).status).toBe(404);
  deps.can.mockReturnValueOnce(false);
  expect((await request()).status).toBe(403);
  deps.pricing.mockReturnValueOnce(false);
  expect((await request()).status).toBe(403);
  expect(deps.read).not.toHaveBeenCalled();
});

it("권한 범위 회사만 조회하고 상세 조회로는 복원하지 않는다", async () => {
  deps.read.mockResolvedValueOnce({ uploads: [], more: false }).mockResolvedValueOnce(null);
  const response = await request({ page: 2 });
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(deps.read).toHaveBeenCalledWith("tenant", undefined, 2);
  expect((await request({ importId: id })).status).toBe(404);
  expect(deps.restore).not.toHaveBeenCalled();
  expect(deps.apply).not.toHaveBeenCalled();
});

it("잘못된 조회 조건은 저장 경로로 넘어가지 않는다", async () => {
  for (const body of [{ page: -1 }, { page: 1.5 }, { importId: "invalid" }, { importId: [id] }]) {
    expect((await request(body)).status).toBe(400);
  }
  expect(deps.read).not.toHaveBeenCalled();
  expect(deps.apply).not.toHaveBeenCalled();
});

it("복원 직전 다른 반영이 생기면 기존 RPC의 충돌 응답을 유지한다", async () => {
  deps.restore.mockRejectedValueOnce(new Error("product_master_restore_not_latest"));
  const response = await request({ action: "restore", importId: id });
  expect(response.status).toBe(409);
  expect(deps.restore).toHaveBeenCalledWith("tenant", id);
  expect(deps.read).not.toHaveBeenCalled();
});
