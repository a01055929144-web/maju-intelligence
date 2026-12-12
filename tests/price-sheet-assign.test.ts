import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const auth = vi.hoisted(() => ({ scope: vi.fn(), capability: vi.fn(), manage: vi.fn(), flag: vi.fn() }));
const db = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth", () => ({ getRequestAuthScope: auth.scope, scopeHasCapability: auth.capability, getCustomerOperationalName: () => "담당" }));
vi.mock("@/domains/pricing/access", () => ({ canManagePriceSheets: auth.manage }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: auth.flag }));
vi.mock("../lib/store", () => ({ supabaseRequest: db }));

import { POST } from "../app/api/customers/price-sheet/route";
import { listAssignableSheets } from "../lib/pricing/assign-price-sheet";

const id = "11111111-1111-4111-8111-111111111111";
const post = (body: unknown = { companyId: "other", customerId: id, documentId: id }, origin = "http://x") =>
  POST(new NextRequest("http://x/api/customers/price-sheet", { method: "POST", headers: { origin }, body: JSON.stringify(body) }));

beforeEach(() => {
  vi.clearAllMocks();
  auth.scope.mockResolvedValue({ ok: true, companyId: "mine", customerSession: { userId: "not-a-uuid" } });
  auth.capability.mockReturnValue(true);
  auth.manage.mockReturnValue(true);
  auth.flag.mockReturnValue(true);
  db.mockResolvedValue({ changed: true });
});

describe("단가표 지정 API", () => {
  it("대표·관리자가 아니거나 다른 곳에서 온 요청은 DB를 부르지 않는다", async () => {
    auth.manage.mockReturnValueOnce(false);
    expect((await post()).status).toBe(403);
    auth.capability.mockReturnValueOnce(false);
    expect((await post()).status).toBe(403);
    auth.flag.mockReturnValueOnce(false);
    expect((await post()).status).toBe(404);
    expect((await post(undefined, "http://evil")).status).toBe(403);
    expect(db).not.toHaveBeenCalled();
  });
  it("로그인한 회사로 DB 함수를 부르고 오류 코드는 쉬운 말로 바꾼다", async () => {
    expect((await post()).status).toBe(200);
    expect(db.mock.calls[0][0]).toBe("rpc/assign_customer_price_sheet_v1");
    expect(JSON.parse(db.mock.calls[0][1].body)).toMatchObject({ p_company_id: "mine", p_actor_user_id: null });
    for (const [code, text] of [["price_sheet_expired", "기간이 지난 단가표예요"], ["price_sheet_hides_price", "가격을 숨긴 단가표라 지정할 수 없어요"], ["price_sheet_not_available", "보낼 수 있는 단가표가 아니에요"]]) {
      db.mockRejectedValueOnce(new Error(code));
      expect((await (await post()).json()).message).toBe(text);
    }
  });
  it("목록은 가장 최근 발행본이 기간 안이고 가격이 보이는 단가표만", async () => {
    const version = (document_id: string, validUntil: string, showPrice = true) => ({ document_id, content: { title: document_id, validUntil, showPrice } });
    db.mockResolvedValueOnce([{ id: "ok" }, { id: "expired" }, { id: "hidden" }, { id: "unpublished" }]);
    // 'expired'는 예전 발행본이 유효해도 최근 발행본 기준으로 뺀다.
    db.mockResolvedValueOnce([version("ok", "2026-12-08"), version("expired", "2026-12-07"), version("expired", "2999-01-01"), version("hidden", "2999-01-01", false)]);
    expect(await listAssignableSheets("mine", new Date("2026-12-08T00:00:00+09:00"))).toEqual([{ id: "ok", title: "ok" }]);
  });
});
