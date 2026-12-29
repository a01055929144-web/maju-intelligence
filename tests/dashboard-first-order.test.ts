import type { NextRequest } from "next/server";
import { afterEach, expect, it, vi } from "vitest";
import { firstOrderProgress, orderSteps } from "../domains/dashboard/first-order";
import { GET } from "../app/api/dashboard/first-order/route";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), db: vi.fn(), feature: vi.fn() }));
vi.mock("@/lib/auth", () => ({
  getRequestAuthScope: mocks.auth,
  shouldScopeCustomerData: (s: { scoped?: boolean }) => Boolean(s.scoped),
  customerHasCapability: () => true,
}));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: mocks.feature }));
vi.mock("../lib/store/00-core", () => ({ supabaseRequest: mocks.db }));

const owner = { companyId: "fixture-a", workspaceRole: "owner" };
function read(companyId = owner.companyId) {
  return GET({ nextUrl: new URL(`https://fixture.invalid/api/dashboard/first-order?companyId=${companyId}`) } as unknown as NextRequest);
}

afterEach(() => { vi.resetAllMocks(); });

it("다른 회사 요청, 관리자 미리보기, 제한된 직원과 기능 OFF는 조회하지 않는다", async () => {
  mocks.feature.mockReturnValue(true);
  for (const customerSession of [null, { ...owner, workspaceRole: "staff" }, { ...owner, scoped: true }, owner]) {
    mocks.auth.mockResolvedValue({ ok: true, customerSession, companyId: owner.companyId });
    expect((await read(customerSession === owner ? "fixture-b" : owner.companyId)).status).toBe(403);
  }
  mocks.feature.mockReturnValue(false);
  expect((await read()).status).toBe(403);
  expect(mocks.db).not.toHaveBeenCalled();
});

it("여섯 단계는 세션 회사로만 읽고 완료한 항목을 건너뛴다", async () => {
  mocks.auth.mockResolvedValue({ ok: true, customerSession: owner, companyId: owner.companyId });
  mocks.feature.mockReturnValue(true);
  mocks.db.mockImplementation((path: string) => path.startsWith("delivery_territories?") || path.startsWith("store_orders?") ? [] : [{ company_id: owner.companyId }]);
  const response = await read();
  expect(response.headers.get("Cache-Control")).toContain("no-store");
  expect(firstOrderProgress(await response.json())).toMatchObject({ completed: 4, next: { key: "territory" } });
  expect(mocks.db).toHaveBeenCalledTimes(6);
  for (const [path, init] of mocks.db.mock.calls) {
    expect(path).toContain("?company_id=eq.fixture-a&");
    expect(path).toContain("&limit=1");
    expect(init.method).toBe("GET");
  }
});

it("다른 회사 행과 조회 실패는 미확인으로 두고 실제 빈 결과와 구별한다", async () => {
  mocks.auth.mockResolvedValue({ ok: true, customerSession: owner, companyId: owner.companyId });
  mocks.feature.mockReturnValue(true);
  mocks.db.mockResolvedValue([]).mockResolvedValueOnce([{ company_id: "fixture-b" }]).mockRejectedValueOnce(new Error("offline"));
  const status = await (await read()).json();
  expect(status).toEqual({ product: null, customer: null, territory: false, sheet: false, link: false, order: false });
  expect(firstOrderProgress(status).completed).toBe(0);
});

it("첫 주문까지 순서대로 다음 행동 하나를 고른다", () => {
  const status = { product: false, customer: false, territory: false, sheet: false, link: false, order: false };
  for (const step of orderSteps) {
    expect(firstOrderProgress(status).next?.key).toBe(step.key);
    status[step.key] = true;
  }
  expect(firstOrderProgress(status)).toEqual({ completed: 6, next: undefined });
});
