import { it, expect } from "vitest";
import { purchaseTaxTotals } from "../domains/erp/purchase-tax";

it("동명 매입처를 구분하고 반품과 면세를 분리한다", () => {
  const sale = { id: "1", supplier_id: "a", document_type: "purchase" as const, partner_name_snapshot: "합성상회",
    taxable_supply_amount: 100, tax_amount: 10, exempt_supply_amount: 30 };
  expect(purchaseTaxTotals([sale, { ...sale, id: "2", document_type: "purchase_return", taxable_supply_amount: 40, tax_amount: 4 },
    { ...sale, id: "3", supplier_id: "b" }])).toMatchObject([
    { id: "a", supply: 60, tax: 6, exempt: 0, count: 2 }, { id: "b", supply: 100, tax: 10, exempt: 30 },
  ]);
  expect(() => purchaseTaxTotals([sale, sale])).toThrow(/중복/);
});
