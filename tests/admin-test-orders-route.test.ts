import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ session: vi.fn(), rest: vi.fn() }));
vi.mock("../lib/auth", () => ({ requireAdminSession: mocks.session }));
vi.mock("../lib/store", () => ({ supabaseRequest: mocks.rest }));

import { POST } from "../app/api/admin/test-orders/route";

const C = "00000000-0000-4000-8000-000000000001";
const O1 = "10000000-0000-4000-8000-000000000001";
const O2 = "10000000-0000-4000-8000-000000000002";
const post = (body: unknown) => POST(new Request("http://localhost/api/admin/test-orders", { method: "POST", body: JSON.stringify(body) }));
const input = { companyId: C, orderIds: [O1, O2], reason: "11/27 테스트 주문" };

describe("POST /api/admin/test-orders", () => {
  beforeEach(() => {
    mocks.session.mockReset(); mocks.rest.mockReset();
    delete process.env.FEATURE_ADMIN_TEST_ORDER_DELETE_COMPANY_IDS;
  });

  it("rejects signed-out and non-super-admin sessions before any write", async () => {
    mocks.session.mockResolvedValueOnce(null);
    expect((await post(input)).status).toBe(401);
    mocks.session.mockResolvedValueOnce({ role: "operator", name: "운영자" });
    expect((await post(input)).status).toBe(403);
    expect(mocks.rest).not.toHaveBeenCalled();
  });

  it("stays off unless the company is allowlisted", async () => {
    mocks.session.mockResolvedValue({ role: "super_admin", name: "대표", userId: "u1" });
    expect((await post(input)).status).toBe(404);
    expect(mocks.rest).not.toHaveBeenCalled();
  });

  it("validates input, then deletes per order and reports each result", async () => {
    mocks.session.mockResolvedValue({ role: "super_admin", name: "대표", userId: "u1" });
    process.env.FEATURE_ADMIN_TEST_ORDER_DELETE_COMPANY_IDS = C;
    expect((await post({ ...input, reason: "a" })).status).toBe(400);
    expect((await post({ ...input, orderIds: [O1, O1] })).status).toBe(400);
    expect(mocks.rest).not.toHaveBeenCalled();
    mocks.rest.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error("order_delete_blocked_document"));
    const response = await post(input);
    expect(response.status).toBe(207);
    const { results } = await response.json();
    expect(results[0]).toEqual({ orderId: O1, ok: true });
    expect(results[1]).toMatchObject({ orderId: O2, ok: false, message: expect.stringContaining("전표") });
    expect(JSON.parse(mocks.rest.mock.calls[0][1].body)).toMatchObject({ p_company: C, p_order: O1, p_admin_user: "u1", p_reason: "11/27 테스트 주문" });
  });

  it("answers 503 when the DB function is not applied yet", async () => {
    mocks.session.mockResolvedValue({ role: "super_admin", name: "대표", userId: "u1" });
    process.env.FEATURE_ADMIN_TEST_ORDER_DELETE_COMPANY_IDS = C;
    mocks.rest.mockRejectedValueOnce(new Error("PGRST202 Could not find the function public.admin_delete_test_store_order_v1"));
    expect((await post(input)).status).toBe(503);
  });
});
