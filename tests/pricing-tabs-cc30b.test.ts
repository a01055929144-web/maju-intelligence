import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

let rows: Array<{ id: string }> | Error = [];
vi.mock("../lib/store", () => ({ supabaseRequest: async () => { if (rows instanceof Error) throw rows; return rows; } }));

describe("pricing tabs (CC-30b)", () => {
  it("groups the three price-management destinations and keeps optional store prices", () => {
    const src = readFileSync("components/pricing-tabs.tsx", "utf8");
    for (const label of ["판매가·카탈로그", "견적서·단가표", "행사·임박", "매장 가격"]) expect(src).toContain(label);
    expect(src).toContain('t.key !== "catalog" || showCatalog');
    expect(src).toContain('t.key !== "store-prices" || showStorePrices || active === "store-prices"');
    expect(src).toContain('aria-current={t.key === active ? "page" : undefined}');
    expect(src).toContain("previewCompanyId");
  });
  it("usage check: true only with an active non-quote store price, false on error", async () => {
    const { companyUsesStorePrices } = await import("../lib/pricing/store-price-usage");
    rows = [{ id: "a" }]; expect(await companyUsesStorePrices("co")).toBe(true);
    rows = []; expect(await companyUsesStorePrices("co")).toBe(false);
    rows = new Error("db down"); expect(await companyUsesStorePrices("co")).toBe(false);
  });
  it("the four pricing pages render the tabs", () => {
    for (const [page, tab] of [["catalog", "catalog"], ["documents", "documents"], ["promotions", "promotions"], ["store-prices", "store-prices"]])
      expect(readFileSync(`app/revenue/pricing/${page}/page.tsx`, "utf8")).toContain(`<PricingTabs active="${tab}"`);
  });
});
