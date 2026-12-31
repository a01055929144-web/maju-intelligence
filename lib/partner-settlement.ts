import "server-only";
import { getAdminSession } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { supabaseRequest } from "@/lib/store";
import { allRows } from "@/lib/all-rows";
import { isId } from "@/domains/pricing/document";
import { settlementPeriod, settlementRows, type SettlementEntry } from "@/domains/partner/settlement-rows";

export async function settlementScope() {
  const session = await getAdminSession();
  const company = process.env.FEATURE_PROFILE_REFERENCE_COMPANY_ID;
  if (session?.role !== "super_admin" || !session.userId || !isId(company)
    || !isFeatureEnabled("PARTNER_NETWORK", company) || !isFeatureEnabled("PARTNER_SETTLEMENT", company)
    || !process.env.FEATURE_PARTNER_SETTLEMENT_COMPANY_IDS?.split(",").some(id => id.trim() === company)) return null;
  return { company, actor: session.userId };
}

export async function settlementReport(from?: string, to?: string) {
  const scope = await settlementScope();
  if (!scope) return { state: "off" } as const;
  const period = settlementPeriod(from, to);
  if (!period) return { state: "invalid" } as const;
  try {
    const entries = await allRows<SettlementEntry>(path => supabaseRequest<SettlementEntry[]>(path),
      "attributed_trades?select=id,referral_id,company_id,store_key,evidence_kind,evidence_id,occurred_at,occurred_on,supply_amount,collected_amount,refund_amount,status,referral:partner_referrals!inner(id,target_company_id,store_key,relationship_ended_at)"
      + `&company_id=eq.${scope.company}&referral.target_company_id=eq.${scope.company}&period_month=eq.${period.month}-01&order=occurred_at,id`);
    const rows = settlementRows(entries, scope.company, period);
    const total = rows.reduce((sum, row) => row.status === "approved" ? sum + row.amount : sum, 0);
    if (!Number.isSafeInteger(total)) throw new Error("금액 범위 확인 필요");
    return { state: "ok", rows, period, total, fee: Math.round(total / 50) } as const;
  } catch (error) {
    return error instanceof Error && /PGRST205|42P01|Supabase request failed: 404/.test(error.message) ? { state: "off" } as const : { state: "error" } as const;
  }
}
