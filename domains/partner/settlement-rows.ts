import { isIsoDate, kstToday } from "@/domains/shared/kst-date";
import { manualSettlement, type TradeEvidence } from "@/domains/partner/manual-settlement";

export type SettlementEntry = TradeEvidence & {
  id: string; occurred_on: string;
  referral: { store_name?: string; category?: string; id: string; target_company_id: string; store_key: string; relationship_ended_at: string | null };
};

export function settlementPeriod(from?: string, to?: string, today = kstToday()) {
  const start = from ?? (to ?? today).slice(0, 7) + "-01";
  const month = start.slice(0, 7);
  const last = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
  const end = to ?? month + "-" + last;
  if (!isIsoDate(start) || !isIsoDate(end) || start > end || !end.startsWith(month + "-")) return null;
  return { start, end, month };
}

export function settlementRows(entries: SettlementEntry[], company: string, period: NonNullable<ReturnType<typeof settlementPeriod>>, today = kstToday()) {
  const groups = new Map<string, SettlementEntry[]>();
  // DB의 회사별 증빙 유일 범위는 의뢰 그룹을 가로지른다.
  const seen = new Set<string>();
  for (const item of entries) {
    if (item.company_id !== company || item.referral.target_company_id !== company || item.referral_id !== item.referral.id
      || item.store_key !== item.referral.store_key || !item.occurred_at || !/[T].*(Z|[+-]\d\d:\d\d)$/.test(item.occurred_at)
      || new Date(Date.parse(item.occurred_at) + 32400000).toISOString().slice(0, 10) !== item.occurred_on) throw new Error("귀속 확인 필요");
    if (item.occurred_on < period.start || item.occurred_on > period.end || item.occurred_on > today) continue;
    const key = item.evidence_kind + ":" + item.evidence_id;
    if (seen.has(key)) throw new Error("중복 증빙 확인 필요");
    seen.add(key);
    const group = groups.get(item.referral_id) ?? [];
    group.push(item);
    groups.set(item.referral_id, group);
  }
  return Array.from(groups.values()).flatMap(group => {
    const { candidates } = manualSettlement(group[0].referral, group, period.month, today);
    return group.filter(row => candidates.includes(row) || row.status === "excluded")
      .map(row => ({ id: row.id, store: row.referral.store_name, category: row.referral.category, day: row.occurred_on, status: row.status, amount: Number(row.collected_amount) - Number(row.refund_amount) }));
  });
}
