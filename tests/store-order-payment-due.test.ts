import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ db: vi.fn(), member: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/store", () => ({ supabaseRequest: mocks.db }));
vi.mock("@/lib/store/07-store-member-context", () => ({ getStoreMemberContext: mocks.member }));

import { readStoreOrderPaymentDue } from "@/lib/store/08-store-order-payment-due";

const scope = { companyId: "00000000-0000-4000-8000-000000000001", storeAccountId: "10000000-0000-4000-8000-000000000001" };
const customerId = "20000000-0000-4000-8000-000000000001";
const orderId = "30000000-0000-4000-8000-000000000001";

describe("store order payment due boundary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.member.mockResolvedValue({ ...scope, authUserId: "user", memberId: "member", role: "owner", status: "active" });
    mocks.db.mockResolvedValueOnce([{ customer_id: customerId }]).mockResolvedValueOnce([{ id: orderId }]);
  });

  it("returns the stored first-confirmation snapshot for the verified company, store and order", async () => {
    mocks.db.mockResolvedValueOnce([{ payment_due_rule_snapshot: "15일", payment_due_date: "2026-12-28" }]);
    await expect(readStoreOrderPaymentDue(scope, orderId)).resolves.toEqual({ rule: "15일", date: "2026-12-28" });
    expect(mocks.db.mock.calls[0][0]).toContain(`company_id=eq.${scope.companyId}&id=eq.${scope.storeAccountId}`);
    expect(mocks.db.mock.calls[1][0]).toContain(`company_id=eq.${scope.companyId}&customer_id=eq.${customerId}&id=eq.${orderId}`);
    expect(mocks.db.mock.calls[1][0]).toContain(`or=(store_account_id.eq.${scope.storeAccountId},store_account_id.is.null)`);
    expect(mocks.db.mock.calls[2][0]).toContain(`company_id=eq.${scope.companyId}&customer_id=eq.${customerId}`);
    expect(mocks.db.mock.calls[2][0]).toContain(`source_key=eq.order%3A${orderId}`);
    expect(mocks.db.mock.calls[2][0]).toContain("order=confirmed_at.asc,id.asc&limit=1");
  });

  it("does not read another scope or an order outside the verified store", async () => {
    mocks.member.mockResolvedValueOnce(null);
    await expect(readStoreOrderPaymentDue(scope, orderId)).resolves.toBeNull();
    expect(mocks.db).not.toHaveBeenCalled();

    mocks.db.mockReset().mockResolvedValueOnce([{ customer_id: customerId }]).mockResolvedValueOnce([]);
    await expect(readStoreOrderPaymentDue(scope, orderId)).resolves.toBeNull();
    expect(mocks.db).toHaveBeenCalledTimes(2);
  });

  it("does not invent a due date and rejects a partial or invalid stored snapshot", async () => {
    mocks.db.mockResolvedValueOnce([{ payment_due_rule_snapshot: null, payment_due_date: null }]);
    await expect(readStoreOrderPaymentDue(scope, orderId)).resolves.toBeNull();

    mocks.db.mockReset().mockResolvedValueOnce([{ customer_id: customerId }]).mockResolvedValueOnce([{ id: orderId }])
      .mockResolvedValueOnce([{ payment_due_rule_snapshot: "7일", payment_due_date: null }]);
    await expect(readStoreOrderPaymentDue(scope, orderId)).rejects.toThrow("확정 전표의 결제 기한을 확인해 주세요.");
  });
});
