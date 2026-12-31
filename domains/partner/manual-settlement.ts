import { isIsoDate } from "@/domains/shared/kst-date";

type Referral = { id: string; target_company_id: string; store_key: string; relationship_ended_at: string | null };
export type TradeEvidence = {
  referral_id: string; company_id: string; store_key: string;
  evidence_kind: "receipt" | "return"; evidence_id: string;
  occurred_at: string; supply_amount: number; collected_amount: number; refund_amount: number;
  status: "pending" | "approved" | "excluded";
};

export function manualSettlement(referral: Referral, evidence: TradeEvidence[], month: string, today: string) {
  if (!isIsoDate(month + "-01") || !isIsoDate(today)) throw new Error("정산 기간 확인 필요");
  const end = referral.relationship_ended_at ? Date.parse(referral.relationship_ended_at) : Infinity;
  if (Number.isNaN(end)) throw new Error("종료 시각 확인 필요");
  const seen = new Set<string>();
  let approved = 0;
  let last = "";
  const candidates = [];
  for (const row of evidence) {
    if (row.company_id !== referral.target_company_id || row.referral_id !== referral.id || row.store_key !== referral.store_key) continue;
    const time = Date.parse(row.occurred_at);
    if (!Number.isFinite(time)) throw new Error("거래 시각 확인 필요");
    const day = new Date(time + 9 * 3600000).toISOString().slice(0, 10);
    if (time >= end || day > today || row.status === "excluded") continue;
    const key = row.evidence_kind + ":" + row.evidence_id;
    if (seen.has(key)) throw new Error("중복 증빙 확인 필요");
    seen.add(key);
    const { supply_amount: supply, collected_amount: paid, refund_amount: refund } = row;
    if (![supply, paid, refund].every(n => Number.isSafeInteger(n) && n >= 0) || paid > supply
      || !(row.evidence_kind === "receipt" ? paid > 0 && !refund : row.evidence_kind === "return" && refund > 0 && !paid)) {
      throw new Error("수금·반품 금액 확인 필요");
    }
    if (day > last) last = day;
    if (!day.startsWith(month + "-")) continue;
    candidates.push(row);
    if (row.status === "approved") approved += paid - refund;
  }
  if (!Number.isSafeInteger(approved)) throw new Error("합계 확인 필요");
  const anniversary = new Date(last + "T00:00:00Z");
  if (last) {
    const target = anniversary.getUTCMonth() + 3;
    anniversary.setUTCMonth(target, 1);
    anniversary.setUTCDate(Math.min(Number(last.slice(-2)), new Date(Date.UTC(anniversary.getUTCFullYear(), target % 12 + 1, 0)).getUTCDate()));
  }
  const needsReview = end === Infinity && !!last && anniversary.toISOString().slice(0, 10) <= today;
  return { candidates, approvedSupply: approved, feeWon: Math.round(approved / 50), needsReview };
}
