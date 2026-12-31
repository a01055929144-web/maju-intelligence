import "server-only";
import { companyFeatures, hasFeatureRollout } from "@/lib/feature-flags";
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
