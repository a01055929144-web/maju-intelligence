import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";
import { POST } from "@/app/api/routes/delivery-import/route";

vi.mock("@/lib/auth", () => ({
  getRequestAuthScope: async () => ({ ok: true, companyId: "fixture-company" }),
  scopeHasCapability: () => true
}));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: () => true }));
vi.mock("@/lib/store", () => ({
  getCompanyStaffMemberOptions: async () => [],
  getExcelMappingPreset: async () => ({ preset: null }),
  supabaseRequest: async (path: string) => {
    expect(path).toContain("company_id=eq.fixture-company");
    if (path.startsWith("normalized_customers?")) return [
      { id: "east", customer_name: "합성상회(동문)" },
      { id: "west", customer_name: "합성상회(서문)" }
    ];
    if (path.startsWith("delivery_route_import_match_memory?")) return [
      { match_key: "ecount-account:합성상회", customer_id: "west" },
      { match_key: "code:fixture", customer_id: "east" }
    ];
    throw new Error("unexpected lookup");
  }
}));

it("일반 행 미리보기에서도 회사 기억을 공유하고 개별 선택을 우선한다", async () => {
  const rows = ["부식", "홀", "행사"].map((account, index) => ({
    customerName: `합성상회(${account})`, customerCode: index === 1 ? "fixture" : "",
    productName: "합성품목", quantity: "1", deliveryDate: "2026-12-27"
  }));
  const response = await POST(new NextRequest("http://localhost/api/routes/delivery-import", {
    method: "POST", body: JSON.stringify({ rows })
  }));
  expect(response.status).toBe(200);
  const { items } = await response.json();
  expect(items.map((item: { routeRow: { customerId: string } }) => item.routeRow.customerId))
    .toEqual(["west", "east", "west"]);
});
