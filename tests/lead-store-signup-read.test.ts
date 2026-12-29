import { describe, expect, it, vi } from "vitest";

const requests: string[] = [];
vi.mock("../lib/store", () => ({
  supabaseRequest: vi.fn(async (path: string) => {
    requests.push(path);
    if (path.startsWith("business_permit_leads")) return [{ id: "l1", matched_customer_id: "c1", representative_name: null, owner_mobile_phone: null, business_number: null, address: "서울 합성로 1" }];
    if (path.startsWith("store_accounts")) return [{ created_at: "2026-11-10T00:00:00Z", store_profile_id: "p1", business_registration_number: null }];
    if (path.startsWith("store_profiles")) return [{ store_name: "합성분식", business_name: null, base_address: "서울 합성로 1", address_detail: "1층", representative_name: "홍합성", delivery_contact_phone: null, business_registration_number: null }];
    if (path.startsWith("normalized_customers")) return [{ customer_name: "합성분식", owner_mobile: "01000000000", representative_name: null, address: null }];
    if (path.startsWith("store_orders")) return [{ submitted_at: "2026-11-12T00:00:00Z" }];
    return [];
  })
}));

describe("리드 카카오 가입 매장 읽기", () => {
  it("첫 주문은 store_orders.submitted_at으로 본다(created_at 칸 없음 — 12/27 운영 503 원인)", async () => {
    const { readLeadStoreSignup } = await import("../lib/store/07-store-signup-profile");
    const signup = await readLeadStoreSignup("co", "l1");
    const orders = requests.find((path) => path.startsWith("store_orders"))!;
    expect(orders).toContain("select=submitted_at");
    expect(orders).toContain("submitted_at=not.is.null");
    expect(orders).not.toContain("created_at");
    expect(signup).toMatchObject({ ordering: true, firstOrderAt: "2026-11-12T00:00:00Z", storeName: "합성분식", addressDetail: "1층" });
  });
});
