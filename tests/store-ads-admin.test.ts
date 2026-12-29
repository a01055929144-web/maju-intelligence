import { expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ session: vi.fn(), db: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../lib/auth", () => ({ requireAdminSession: mocks.session }));
vi.mock("../lib/store", () => ({ supabaseRequest: mocks.db }));
import { changeStoreAds, storeAdsReport } from "../lib/store-ads";

it("익명과 고객의 관리 요청은 조회 전에 거절한다", async () => {
  mocks.session.mockResolvedValue(null);
  expect(await changeStoreAds({})).toBe(403);
  expect(await storeAdsReport("", "")).toBe(403);
  expect(mocks.db).not.toHaveBeenCalled();
});

it("등록 시 직접 켜기를 무시하고 승인 대기 상태에서만 활성화한다", async () => {
  const id = crypto.randomUUID();
  mocks.session.mockResolvedValue({ role: "super_admin", userId: id });
  mocks.db.mockResolvedValue([]);
  expect(await changeStoreAds({ action: "register", benefit: { region_group_id: id, title: "합성", partner_label: "제휴",
    starts_at: "2030-01-01T00:00:00Z", ends_at: "2030-02-01T00:00:00Z", enabled: true, unit_fee_krw: 10 } })).toBe(201);
  expect(JSON.parse(mocks.db.mock.calls[0][1].body).enabled).toBe(false);
  expect(await changeStoreAds({ action: "approve", id })).toBe(409);
  expect(mocks.db.mock.calls[1][0]).toContain("approved_at=is.null&enabled=eq.false");
});
