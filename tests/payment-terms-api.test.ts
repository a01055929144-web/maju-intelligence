import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const auth = vi.hoisted(() => ({ scope: vi.fn(), capability: vi.fn(), flag: vi.fn() }));
const db = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth", () => ({ getRequestAuthScope: auth.scope, scopeHasCapability: auth.capability }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: auth.flag }));
vi.mock("../lib/store", () => ({ supabaseRequest: db }));

import { POST } from "../app/api/payment-terms/route";

const id = "11111111-1111-4111-8111-111111111111";
const post = (body: unknown, origin = "http://x") => POST(new NextRequest("http://x/api/payment-terms", { method: "POST", headers: { origin }, body: JSON.stringify(body) }));

beforeEach(() => {
  vi.clearAllMocks();
  auth.scope.mockResolvedValue({ ok: true, companyId: "mine" });
  auth.capability.mockReturnValue(true);
  auth.flag.mockReturnValue(true);
  db.mockResolvedValue([{ id }]);
});

describe("결제 조건 API", () => {
  it("스위치가 꺼졌거나 권한이 없거나 다른 곳에서 온 요청은 저장하지 않는다", async () => {
    auth.flag.mockReturnValueOnce(false);
    expect((await post({ action: "add", label: "a" })).status).toBe(404);
    auth.capability.mockReturnValueOnce(false);
    expect((await post({ action: "add", label: "a" })).status).toBe(403);
    expect((await post({ action: "add", label: "a" }, "http://evil")).status).toBe(403);
    expect((await post({ action: "add", label: " ".repeat(3) })).status).toBe(400);
    expect(db).not.toHaveBeenCalled();
  });
  it("거래처 저장은 로그인한 회사 안에서만 한다", async () => {
    expect((await post({ companyId: "other", action: "assign", customerId: id, id })).status).toBe(200);
    expect(db.mock.calls[0][0]).toContain("company_payment_terms?company_id=eq.mine");
    expect(db.mock.calls[1][0]).toContain("normalized_customers?company_id=eq.mine");
    db.mockResolvedValueOnce([]);
    expect((await post({ action: "assign", customerId: id, id })).status).toBe(409);
    expect(db).toHaveBeenCalledTimes(3);
    db.mockResolvedValueOnce([{ id }]).mockResolvedValueOnce([]);
    expect((await post({ action: "assign", customerId: id, id })).status).toBe(404);
  });
});
