import { expect, it } from "vitest";
import { collectionList } from "../domains/erp/partner-ledger-collections";

it("부분 입금 후 기한 경과만 독촉하고 당일·미정·완납을 구분한다", () => {
  const sale = { id: "a", document_number: "합성1", partner_name_snapshot: "합성상회", total_amount: 100, payment_due_date: "2026-12-29" };
  const rows = collectionList([sale, { ...sale, id: "b", payment_due_date: "2026-12-30" },
    { ...sale, id: "c", payment_due_date: null }, { ...sale, id: "d" }],
    [{ document_id: "a", allocated_amount: 30 }, { document_id: "a", allocated_amount: 20 }, { document_id: "d", allocated_amount: 100 }], "2026-12-30");
  expect(rows.map(row => [row.id, row.balance, row.overdue])).toEqual([["a", 50, true], ["b", 100, false], ["c", 100, false]]);
});
