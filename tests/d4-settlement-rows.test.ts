import { it, expect, vi } from "vitest";
import { settlementRows, settlementPeriod, type SettlementEntry } from "../domains/partner/settlement-rows";
import { isFeatureEnabled } from "../lib/feature-flags";

const row: SettlementEntry = { id:"a", company_id:"a", referral_id:"r", store_key:"s", occurred_at:"2026-11-30T15:00:00Z", occurred_on:"2026-12-01",
  evidence_kind:"receipt", evidence_id:"x", supply_amount:100, collected_amount:80, refund_amount:0,status:"pending",
  referral:{ id:"r", target_company_id:"a", store_key:"s", relationship_ended_at:null } };
it("날짜만 있는 증빙과 회사 불일치를 거부하고 종료 시각을 지킨다",()=>{
  const period=settlementPeriod("2026-12-01","2026-12-31")!;
  expect(settlementPeriod("2026-11-30","2026-12-01")).toBeNull();
  expect(settlementRows([row],"a",period,"2026-12-01")).toEqual([{id:"a",day:"2026-12-01",amount:80,status:"pending"}]);
  expect(()=>settlementRows([row],"b",period)).toThrow();
  expect(()=>settlementRows([{...row,occurred_at:"2026-12-01"}],"a",period)).toThrow();
  expect(settlementRows([{...row,referral:{...row.referral,relationship_ended_at:row.occurred_at}}],"a",period,"2026-12-01")).toEqual([]);
});
it("전역 플래그만으로 정산을 열지 않는다",()=>{
  vi.stubEnv("FEATURE_PARTNER_SETTLEMENT","true");
  vi.stubEnv("FEATURE_PARTNER_SETTLEMENT_COMPANY_IDS","");
  try { expect(isFeatureEnabled("PARTNER_SETTLEMENT","a")).toBe(false); } finally { vi.unstubAllEnvs(); }
});
