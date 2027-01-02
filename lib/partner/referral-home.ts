import "server-only";
import { referralsEnabled } from "@/components/partner/referral-enabled";
import { kstDateKey } from "@/domains/shared/kst-date";
import { companySalesLinkEnabled } from "@/lib/pricing/company-sales-link";
import { supabaseRequest } from "@/lib/store";

// 영업 링크가 없는 전국 광고 단독 참여사만 기본 진입을 바꾼다. 홈 직접 방문은 보존한다.
export async function opensReferralHome(companyId: string) {
  if (!companyId || !referralsEnabled(companyId) || companySalesLinkEnabled(companyId)) return false;
  const today = kstDateKey(new Date());
  const rows = await supabaseRequest<{ company_id: string; category: string; region: string }[]>(
    "partner_memberships?select=company_id,category,region&company_id=eq." + encodeURIComponent(companyId) +
    `&status=eq.active&starts_on=lte.${today}&or=(ends_on.is.null,ends_on.gte.${today})&limit=2`
  ).catch(() => []);
  return rows.length === 1 && rows[0].company_id === companyId && rows[0].category === "ads" && rows[0].region === "*";
}
