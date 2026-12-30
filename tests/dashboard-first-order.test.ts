import type { NextRequest } from "next/server";
import { afterEach, expect, it, vi } from "vitest";
import { firstOrderProgress, orderSteps } from "../domains/dashboard/first-order";
import { GET } from "../app/api/dashboard/first-order/route";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), db: vi.fn(), feature: vi.fn(), sales: vi.fn(), signup: vi.fn() }));
vi.mock("@/lib/pricing/company-sales-link", () => ({ companySalesLinkEnabled: mocks.sales }));
vi.mock("@/lib/pricing/public-document-order-feature", () => ({ publicDocumentSignupEnabled: mocks.signup }));
vi.mock("@/lib/auth", () => ({
  getRequestAuthScope: mocks.auth,
  shouldScopeCustomerData: (s: { scoped?: boolean }) => Boolean(s.scoped),
  customerHasCapability: () => true,
}));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: mocks.feature }));
vi.mock("../lib/store/00-core", () => ({ supabaseRequest: mocks.db, getSupabaseConfig: () => ({ url: "https://fixture.invalid", serviceRoleKey: "fixture" }) }));

const owner = { companyId: "fixture-a", workspaceRole: "owner" };
const matchingLink = {
  company_id: owner.companyId, customer_id: "fixture-store-a",
  pricing_document_versions: { company_id: owner.companyId, recipient: "fixture-store-a" },
};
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
  mocks.db.mockImplementation((path: string) => {
    if (path.startsWith("delivery_territories?") || path.startsWith("store_orders?")) return [];
    if (path.startsWith("storefront_links?")) return [matchingLink];
    return [{ company_id: owner.companyId }];
  });
  const response = await read();
  expect(response.headers.get("Cache-Control")).toContain("no-store");
  expect(firstOrderProgress(await response.json())).toMatchObject({ completed: 4, next: { key: "territory" } });
  expect(mocks.db).toHaveBeenCalledTimes(6);
  for (const [path, init] of mocks.db.mock.calls) {
    expect(path).toContain("?company_id=eq.fixture-a&");
    expect(path).toContain(path.startsWith("storefront_links?") ? "&limit=50" : "&limit=1");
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

it("별도 단가표와 다른 거래처 링크만 있으면 링크 발급을 안내하고 뒤쪽 일치도 찾는다", async () => {
  mocks.auth.mockResolvedValue({ ok: true, customerSession: owner, companyId: owner.companyId });
  mocks.feature.mockReturnValue(true);
  const other = { ...matchingLink, customer_id: "fixture-store-b" };
  const links: Array<{ company_id: string; customer_id: string; pricing_document_versions: { company_id: string; recipient: string | null } }> = [other];
  mocks.db.mockImplementation((path: string) => {
    if (path.startsWith("store_orders?")) return [];
    if (!path.startsWith("storefront_links?")) return [{ company_id: owner.companyId }];
    expect(path).toContain("pricing_document_versions!inner");
    expect(path).toContain("pricing_document_versions.pricing_documents.company_id=eq.fixture-a");
    expect(path).toContain("pricing_document_versions.published_at=not.is.null");
    expect(path).toContain("can_order=eq.true&revoked_at=is.null&expires_at=gt.");
    return links.slice(Number(new URLSearchParams(path.split("?")[1]).get("offset")));
  });
  expect(firstOrderProgress(await (await read()).json()).next?.key).toBe("link");
  links[0] = { ...other, pricing_document_versions: { company_id: owner.companyId, recipient: null } };
  expect(firstOrderProgress(await (await read()).json()).next?.key).toBe("order");
  links.splice(0, 1, ...Array(50).fill(other), matchingLink);
  expect(firstOrderProgress(await (await read()).json()).next?.key).toBe("order");
});

it("취소 외 최초 주문을 세션 회사에서 선택하고 타사·잘못된 키는 열지 않는다", async () => {
  mocks.auth.mockResolvedValue({ ok: true, customerSession: owner, companyId: owner.companyId });
  mocks.feature.mockReturnValue(true);
  const id = "00000000-0000-4000-8000-000000000001";
  let company = owner.companyId;
  mocks.db.mockImplementation((path: string) => {
    if (!path.startsWith("store_orders?")) return [];
    expect(path).toContain("?company_id=eq.fixture-a&select=company_id,id&status=neq.cancelled&order=submitted_at.asc,id.asc&limit=1");
    return [{ company_id: company, id }];
  });
  expect(await (await read()).json()).toMatchObject({ order: true, firstOrderId: id });
  company = "fixture-b";
  const denied = await (await read()).json();
  expect(denied.order).toBeNull();
  expect(denied).not.toHaveProperty("firstOrderId");
});

it("회사 판매중 상품 중 매입가가 있고 판매가가 0원인 건수만 읽는다", async () => {
  vi.stubEnv("PRICE_SHEETS_ENABLED", "true");
  const request = vi.fn().mockResolvedValue(new Response(null, { headers: { "content-range": "*/1201" } }));
  vi.stubGlobal("fetch", request);
  try {
    mocks.auth.mockResolvedValue({ ok: true, customerSession: owner, companyId: owner.companyId });
    mocks.feature.mockReturnValue(true);
    mocks.db.mockImplementation((path: string) => path.startsWith("product_catalog?") ? [{ company_id: owner.companyId }] : []);
    expect((await (await read()).json()).unpricedCount).toBe(1201);
    expect(request).toHaveBeenCalledWith(
      "https://fixture.invalid/rest/v1/pricing_p0_effective?company_id=eq.fixture-a&select=product_id&active=eq.true&cost=gt.0&price=eq.0",
      expect.objectContaining({ method: "HEAD", headers: expect.objectContaining({ Prefer: "count=exact" }) }),
    );
    request.mockRejectedValueOnce(new Error("offline"));
    expect((await (await read()).json()).unpricedCount).toBeNull();
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});

it("회사 영업 링크는 게시 단가표와 가입 허용이 있어야 준비되고 주문 접수와는 구분한다", async () => {
  mocks.auth.mockResolvedValue({ ok: true, customerSession: owner, companyId: owner.companyId });
  mocks.feature.mockReturnValue(true);
  mocks.sales.mockReturnValue(true);
  mocks.signup.mockReturnValue(true);
  let published = false;
  mocks.db.mockImplementation((path: string) => {
    if (path.startsWith("store_orders?") || path.startsWith("storefront_links?")) return [];
    if (!published && path.startsWith("pricing_document_versions?")) return [];
    return [{ company_id: owner.companyId }];
  });
  expect((await (await read()).json()).link).toBe(false);
  published = true;
  mocks.signup.mockReturnValue(false);
  expect(await (await read()).json()).toMatchObject({ link: false, companySalesLink: "blocked" });
  mocks.signup.mockReturnValue(true);
  const ready = await (await read()).json();
  expect(ready).toMatchObject({ link: true, companySalesLink: "ready", order: false });
  expect(firstOrderProgress(ready).completed).toBe(5);
  expect(mocks.sales).toHaveBeenCalledWith(owner.companyId);
  expect(mocks.signup).toHaveBeenCalledWith(owner.companyId);
  expect(mocks.db.mock.calls.every(([, init]) => init.method === "GET")).toBe(true);
});
