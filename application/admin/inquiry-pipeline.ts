import "server-only";
import { referralDisplay, type ReferralRow } from "@/domains/partner/referral-display";
import { companyFeatures, hasFeatureRollout, isFeatureEnabled } from "@/lib/feature-flags";
import { supabaseRequest } from "@/lib/store";
import { maskInquiryPhone } from "@/lib/store-inquiries";

export async function listAdminStoreInquiries() {
  const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
  const ids = (process.env.FEATURE_STORE_INQUIRY_COMPANY_IDS || "").split(",").map(id => id.trim()).filter(id => uuid.test(id));
  if (!ids.length) return null;
  const rows = await supabaseRequest<Array<{
    id: string; company_id: string; store_name: string; phone: string; interest: string | null;
    status: "new" | "contacted" | "closed"; created_at: string;
  }>>("store_inquiries?company_id=in.(" + ids.join(",") + ")&select=id,company_id,store_name,phone,interest,status,created_at&order=created_at.desc,id.desc&limit=100");
  if (!rows.length) return [];
  const companies = await supabaseRequest<Array<{ id: string; name: string }>>(
    "companies?select=id,name&id=in.(" + Array.from(new Set(rows.map(row => row.company_id))).join(",") + ")"
  );
  const names = new Map(companies.map(company => [company.id, company.name]));
  const redact = (value: string) => value.replace(/(?:\d[ .()-]*){8,}/g, "번호 가림");
  const today = Date.now();
  const day = (time: number) => Math.floor((time + 9 * 3600000) / 86400000);
  const labels = { new: "신규", contacted: "연락함", closed: "종료" };
  return rows.map(row => ({
    id: row.id,
    companyId: row.company_id,
    company: names.get(row.company_id) ?? "유통사 확인 필요",
    store: redact(row.store_name),
    phone: maskInquiryPhone(row.phone),
    interest: redact(row.interest || "—"),
    status: labels[row.status],
    elapsed: Math.max(0, day(today) - day(Date.parse(row.created_at)))
  }));
}

// D3 운영함에서 대상 회사별 권한을 다시 확인한다. 문의와 전달은 연결 ID가 없어 추정 매칭하지 않는다.
export function referralOperationsHref() {
  const feature = companyFeatures.find(key => key === "PARTNER_NETWORK");
  return feature && hasFeatureRollout(feature) ? "/admin/partners/referrals" : null;
}

export async function listAdminReferrals() {
  if (!referralOperationsHref()) return null;
  const memberships = await supabaseRequest<{ company_id: string }[]>("partner_memberships?select=company_id");
  const ids = Array.from(new Set(memberships.map(row => row.company_id)
    .filter(id => /^[a-f0-9-]{36}$/i.test(id) && isFeatureEnabled("PARTNER_NETWORK", id))));
  if (!ids.length) return null;
  const rows = await supabaseRequest<ReferralRow[]>(
    `partner_referrals?select=id,source_company_id,target_company_id,status,due_at,consent_at,refused_at,relationship_ended_at&target_company_id=in.(${ids.join(",")})&order=due_at.asc,id.asc&limit=100`
  );
  const trades = rows.filter(row => row.status === "first_trade" && ids.includes(row.target_company_id)
    && isFeatureEnabled("PARTNER_NETWORK", row.source_company_id));
  const evidence = trades.length ? await supabaseRequest<{ referral_id: string; company_id: string; status: string }[]>(
    `attributed_trades?select=referral_id,company_id,status&referral_id=in.(${trades.map(row => row.id).join(",")})&order=id&limit=1001`
  ).catch(() => null) : [];
  const now = Date.now();
  return rows.filter(row => ids.includes(row.target_company_id) && isFeatureEnabled("PARTNER_NETWORK", row.source_company_id)).map(row => {
    const display = referralDisplay(row, now);
    const statuses = evidence?.filter(item => item.referral_id === row.id && item.company_id === row.target_company_id)
      .map(item => ({ approved: "승인", pending: "대기", excluded: "제외" }[item.status] ?? "확인 필요"));
    return {
      id: row.id, target: row.target_company_id, status: display.statusLabel,
      deadline: display.dueLabel, overdue: display.overdue,
      trade: row.status === "first_trade" ? "첫 거래" : "확인 전",
      settlement: row.status !== "first_trade" ? "대상 전" : !evidence ? "조회 불가" : evidence.length > 1000 ? "범위 초과" : Array.from(new Set(statuses)).join(" · ") || "0건"
    };
  });
}
