import { expect, it, vi } from "vitest";
import { readStoreMenu } from "@/lib/partner/store-menu";

const db = vi.hoisted(() => vi.fn());
const member = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/store", () => ({ supabaseRequest: db }));
vi.mock("@/lib/store/07-store-member-context", () => ({ getStoreMemberContext: member }));
vi.mock("@/lib/feature-flags", () => ({ companyFeatures: ["PARTNER_NETWORK"], isFeatureEnabled: () => true }));

it("매장 소속 확인 후 주소와 일치하는 다른 분야와 전국 광고만 표시", async () => {
  const companyId = "00000000-0000-4000-8000-000000000001";
  const storeAccountId = "00000000-0000-4000-8000-000000000002";
  member.mockResolvedValueOnce(null).mockResolvedValueOnce({ companyId, storeAccountId });
  expect(await readStoreMenu(companyId, storeAccountId)).toBeNull();
  expect(db).not.toHaveBeenCalled();
  const row = { category: "general", region: "서울특별시 중구", status: "active", starts_on: "2020-01-01", ends_on: null };
  db.mockResolvedValueOnce([{ store_profiles: { base_address: "서울특별시 중구 합성동" } }])
    .mockResolvedValueOnce([{ ...row, company_id: companyId }, { ...row, company_id: companyId, region: "부산광역시 중구" }])
    .mockResolvedValueOnce(["general", "meat", "ads", "oil"].map((category, i) => ({
      ...row, category, id: String(i), company_id: "fixture" + i,
      region: i === 2 ? "*" : i === 3 ? "부산광역시 중구" : row.region
    })));
  const result = await readStoreMenu(companyId, storeAccountId);
  expect(result?.entry.categories).toEqual(["meat", "ads"]);
  expect(JSON.stringify(result)).not.toContain("합성동");
});
