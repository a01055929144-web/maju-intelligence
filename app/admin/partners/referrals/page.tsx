import { getAdminSession } from "@/lib/auth";
import { companyFeatures, hasFeatureRollout, isFeatureEnabled } from "@/lib/feature-flags";
import { supabaseRequest } from "@/lib/store";
import { ReferralOperations } from "./referral-operations";
import { AdminPageHeader } from "../../admin-page-header";

export default async function OperationsPage({ searchParams }: { searchParams: Promise<{ companyId?: string }> }) {
  const session = await getAdminSession();
  if (!session?.userId || session.role !== "super_admin") return null;
  const feature = companyFeatures.find((key: string) => key === "PARTNER_NETWORK");
  if (!feature || !hasFeatureRollout(feature)) return null;
  // D1에 등록된 회사 중 기능이 허용된 대상만 선택지로 보낸다.
  const memberships = await supabaseRequest<{ company_id: string }[]>(
    "partner_memberships?select=company_id&order=company_id"
  ).catch(() => []);
  const ids = Array.from(new Set(memberships.map(row => row.company_id)
    .filter(id => /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(id) && isFeatureEnabled(feature, id))));
  if (!ids.length) return null;
  const requested = (await searchParams).companyId;
  if (requested !== undefined && !ids.includes(requested)) return null;
  const companies = await supabaseRequest<{ id: string; name: string }[]>(
    `companies?select=id,name&id=in.(${ids.join(",")})&order=name`
  ).catch(() => []);
  const labels = new Map(companies.map(company => [company.id, company.name]));
  const companyId = requested ?? companies[0]?.id;
  if (!companyId || !labels.has(companyId)) return null;
  return <main className="min-h-screen maju-app-bg">
    <AdminPageHeader active="partners" session={session} title="상담 운영함" subtitle="QR에서 들어온 제휴 상담의 전달·처리 상태와 기한을 봅니다" />
    <div className="mx-auto max-w-5xl px-4 py-4"><ReferralOperations companyId={companyId} companyLabels={labels} /></div>
  </main>;
}
