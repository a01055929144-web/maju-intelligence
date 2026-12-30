import { expect, it } from "vitest";
import { summarizeTaxDocuments, taxMonthRange } from "../domains/erp/tax-summary";

it("연말과 윤달을 포함해 월 경계를 확인한다", () => {
  expect(taxMonthRange("2028-02").to).toBe("2028-02-29");
  expect(taxMonthRange("2026-12")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  expect(() => taxMonthRange("2026-13")).toThrow();
});

it("동명 거래처와 잠긴 매출을 분리하고 혼합 매출의 확정 금액을 더한다", () => {
  const sale = { id: "1", customer_id: "a", partner_name_snapshot: "합성상회", document_number: "S1",
    taxable_supply_amount: 100, tax_amount: 10, exempt_supply_amount: 55, tax_invoice_locked_at: null };
  const rows = summarizeTaxDocuments([sale, { ...sale, id: "2", document_number: "S2" },
    { ...sale, id: "3", customer_id: "b" }, { ...sale, id: "4", tax_invoice_locked_at: "2026-12-20" }]);
  expect(rows).toHaveLength(3);
  expect(rows.find(row => row.locked)?.taxable).toBe(100);
  expect(rows.find(row => row.numbers.length === 2)).toMatchObject({ taxable: 200, tax: 20, exempt: 110, locked: false });
  expect(() => summarizeTaxDocuments([sale, sale])).toThrow(/중복/);
});
