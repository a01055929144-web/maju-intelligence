import { expect, it } from "vitest";
import { manualSettlement, type TradeEvidence } from "../domains/partner/manual-settlement";

const referral = { id: "r", target_company_id: "a", store_key: "synthetic", relationship_ended_at: null };
const receipt: TradeEvidence = { referral_id: "r", company_id: "a", store_key: "synthetic", evidence_kind: "receipt", evidence_id: "1",
  occurred_at: "2026-11-30T23:00:00+09:00", supply_amount: 10000, collected_amount: 8000, refund_amount: 0, status: "approved" };
it("부분 수금 공급가에서 반품을 차감하고 타사·제외·미승인 금액을 뺀다", () => {
  const result = manualSettlement(referral, [receipt, { ...receipt, evidence_id: "2", evidence_kind: "return", collected_amount: 0, refund_amount: 1000 },
    { ...receipt, company_id: "b" }, { ...receipt, evidence_id: "3", status: "excluded" }, { ...receipt, evidence_id: "4", status: "pending" }], "2026-11", "2027-02-28");
  expect(result).toMatchObject({ approvedSupply: 7000, feeWon: 140, needsReview: true });
  expect(result.candidates).toHaveLength(3);
});
it("종료 시각과 중복을 검사하고 3개월 경과로 종료하지 않는다", () => {
  expect(manualSettlement({ ...referral, relationship_ended_at: receipt.occurred_at }, [receipt], "2026-11", "2027-03-01").candidates).toHaveLength(0);
  expect(() => manualSettlement(referral, [receipt, receipt], "2026-11", "2026-12-01")).toThrow(/중복/);
  expect(manualSettlement(referral, [receipt], "2026-11", "2027-02-27").needsReview).toBe(false);
});
