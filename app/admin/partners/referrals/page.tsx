import { getAdminSession } from "@/lib/auth";
import { referralsEnabled } from "@/components/partner/referral-enabled";
import { supabaseRequest } from "@/lib/store";
import { ReferralOperations } from "./referral-operations";

export default async function OperationsPage({ searchParams }: { searchParams: Promise<{ companyId?: string }> }) {
  const session = await getAdminSession();
  if (!session?.userId || session.role !== "super_admin") return null;
  const ids = [...new Set((process.env.FEATURE_PARTNER_NETWORK_COMPANY_IDS || "").split(",")
    .map(id => id.trim()).filter(id => /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(id) && referralsEnabled(id)))];
  if (!ids.length) return null;
  const requested = (await searchParams).companyId;
  if (requested !== undefined && !ids.includes(requested)) return null;
  const companies = await supabaseRequest<{ id: string; name: string }[]>(
    `companies?select=id,name&id=in.(${ids.join(",")})&order=name`
  ).catch(() => []);
  const labels = new Map(companies.map(company => [company.id, company.name]));
  const companyId = requested ?? companies[0]?.id;
  if (!companyId || !labels.has(companyId)) return null;
  return <main className="mx-auto max-w-5xl px-4 py-4">
    <ReferralOperations companyId={companyId} companyLabels={labels} />
  </main>;
}
