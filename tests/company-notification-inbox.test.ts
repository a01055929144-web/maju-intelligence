import { beforeEach, expect, it, vi } from "vitest";

const request = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/store", () => ({ supabaseRequest: request }));
import { listCompanyStoreNotifications, markNewOrderNotificationProcessed, processCompanyStoreNotification } from "../lib/store/07-company-notifications";

const company = "00000000-0000-4000-8000-000000000001";

beforeEach(() => request.mockReset());

it("한 회사의 알림만 읽고 문의 번호 원문은 목록 모델에서 제거한다", async () => {
  request.mockResolvedValue([{ id: "n1", notification_type: "store_inquiry", store_account_id: null, customer_id: null,
    before_values: {}, after_values: { inquiry_id: "inquiry-1", phone: "synthetic-phone-secret" }, read_at: null, processed_at: null, created_at: "2026-11-17T00:00:00Z" }]);
  expect((await listCompanyStoreNotifications(company))[0]).toEqual({ id: "n1", notificationType: "store_inquiry", subject: "문의 접수",
    beforeValues: {}, afterValues: {}, readAt: null, processedAt: null, createdAt: "2026-11-17T00:00:00Z" });
  expect(request.mock.calls[0][0]).toContain(`company_id=eq.${company}`);
  expect(request.mock.calls[0][0]).toContain("notification_type=in.(new_order,new_store,store_review_required,store_profile_changed,delivery_quantity_difference,store_inquiry)");
  expect(JSON.stringify(await listCompanyStoreNotifications(company))).not.toContain("synthetic-phone-secret");
});

it("주문 확인 뒤 그 주문의 새 주문 알림만 처리 표시한다", async () => {
  request.mockResolvedValue(undefined);
  await markNewOrderNotificationProcessed(company, "00000000-0000-4000-8000-000000000002");
  expect(request.mock.calls[0][0]).toContain(`company_id=eq.${company}&order_id=eq.00000000-0000-4000-8000-000000000002&notification_type=eq.new_order&processed_at=is.null`);
  expect(JSON.parse(request.mock.calls[0][1].body)).toHaveProperty("processed_at");
});

it("배송 수량 차이 알림은 매출처 처리 RPC로 보내지 않는다", async () => {
  request.mockResolvedValue([{ store_account_id: "00000000-0000-4000-8000-000000000003" }]);
  await expect(processCompanyStoreNotification({ actorId: "actor", actorName: "합성 담당", companyId: company,
    notificationId: "00000000-0000-4000-8000-000000000004", type: "delivery_quantity_difference" })).rejects.toThrow("notification_not_processable");
  expect(request).toHaveBeenCalledTimes(1);
});
