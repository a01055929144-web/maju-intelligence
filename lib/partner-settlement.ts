import "server-only";
import { getAdminSession } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { supabaseRequest } from "@/lib/store";
import { allRows } from "@/lib/all-rows";
import { isId } from "@/domains/pricing/document";
import { settlementPeriod, settlementRows, type SettlementEntry } from "@/domains/partner/settlement-rows";

export async function settlementScope(requested?: string) {
  const session = await getAdminSession();
  if (session?.role !== "super_admin" || !session.userId) return null;
  const allowed = Array.from(new Set(process.env.FEATURE_PARTNER_SETTLEMENT_COMPANY_IDS?.split(",").map(id => id.trim())
    .filter(id => isId(id) && isFeatureEnabled("PARTNER_NETWORK", id) && isFeatureEnabled("PARTNER_SETTLEMENT", id))));
  if (!allowed.length || (requested !== undefined && !allowed.includes(requested))) return null;
  const members = await allRows<{company_id:string}>(path => supabaseRequest<{company_id:string}[]>(path),
    "partner_memberships?select=company_id&status=eq.active&company_id=in.(" + allowed.join(",") + ")&order=company_id,id");
  const ids = Array.from(new Set(members.map(row => row.company_id).filter(id => allowed.includes(id))));
  if (!ids.length || (requested !== undefined && !ids.includes(requested))) return null;
  const companies = await allRows<{id:string;name:string}>(path => supabaseRequest<{id:string;name:string}[]>(path),
    "companies?select=id,name&id=in.(" + ids.join(",") + ")&order=name,id");
  const selected = companies.find(item => item.id === (requested ?? companies[0]?.id));
  if (!selected || !ids.includes(selected.id)) return null;
  return { company: selected.id, name: selected.name, actor: session.userId, companies };
}

export async function settlementReport(from?: string, to?: string, companyId?: string) {
  try {
    const scope = await settlementScope(companyId);
    if (!scope) return { state: "off" } as const;
    const period = settlementPeriod(from, to);
    if (!period) return { state: "invalid" } as const;
    const entries = await allRows<SettlementEntry>(path => supabaseRequest<SettlementEntry[]>(path),
      "attributed_trades?select=id,referral_id,company_id,store_key,evidence_kind,evidence_id,occurred_at,occurred_on,supply_amount,collected_amount,refund_amount,status,referral:partner_referrals!inner(store_name,category,id,target_company_id,store_key,relationship_ended_at)"
      + `&company_id=eq.${scope.company}&referral.target_company_id=eq.${scope.company}&period_month=eq.${period.month}-01&order=occurred_at,id`);
    const rows = settlementRows(entries, scope.company, period);
    const total = rows.reduce((sum, row) => row.status === "approved" ? sum + row.amount : sum, 0);
    if (!Number.isSafeInteger(total)) throw new Error("금액 범위 확인 필요");
    return { state: "ok", company: scope.company, companyName: scope.name, companies: scope.companies, rows, period, total, fee: Math.round(total / 50) } as const;
  } catch (error) {
    return error instanceof Error && /PGRST205|42P01|Supabase request failed: 404/.test(error.message) ? { state: "off" } as const : { state: "error" } as const;
  }
}
