import { expect, test, vi } from "vitest";
import { ErpSummary } from "../app/operations/documents/erp-summary";
import { renderToStaticMarkup } from "react-dom/server";

const read = vi.hoisted(() => vi.fn());
vi.mock("../lib/store", () => ({ supabaseRequest: read }));

test("ERP 홈은 거래처별 선수금을 상계하지 않고 실패한 재고 조회를 구분한다", async () => {
  read.mockImplementation(async (path: string) => {
    expect(path).toContain("company_id=eq.sample");
    if (path.startsWith("inventory_balances")) throw new Error("조회 실패");
    if (path.startsWith("business_documents")) {
      expect(path).toContain("status=eq.confirmed");
      return [{ document_type: "purchase", total_amount: 500 }, { document_type: "sale", total_amount: 900 }];
    }
    if (path.includes("&or=")) return [];
    return ["a", "a", "b"].map((partner, i) => ({
      id: String(i), partner, created_at: "2026-01-01", entry_date: "2026-01-01",
      amount: [800, -200, -300][i],
    }));
  });
  const home = await ErpSummary({ companyId: "sample", preview: true });
  const html = renderToStaticMarkup(home);
  expect(html).toMatch(/500원.*900원.*600원.*600원.*조회 불가/);
  for (const view of ["purchase", "sale", "customer", "supplier"]) {
    expect(html).toContain("/operations/documents?companyId=sample&amp;view=" + view);
  }
  expect(html).toContain("/operations/inventory?companyId=sample");
});
