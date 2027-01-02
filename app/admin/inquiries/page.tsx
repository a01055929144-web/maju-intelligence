import { adminInquiryPreview } from "@/application/admin/inquiry-preview";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth";
import { listAdminReferrals, listAdminStoreInquiries, referralOperationsHref } from "@/application/admin/inquiry-pipeline";
import { EmptyState, ErrorState } from "@/components/ui/state";
import { AdminPageHeader } from "../admin-page-header";
import { ReferralTable, InquiryTable } from "./inquiry-table";

export default async function InquiriesPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const session = await getAdminSession();
  if (!session) redirect("/admin/login");
  if (session.role !== "super_admin" || !session.userId) redirect("/admin");
  const href = referralOperationsHref();
  const referrals = (await searchParams).tab === "referrals";
  const rows = await (referrals ? listAdminReferrals() : listAdminStoreInquiries()).catch(() => undefined);
  return <div className="min-w-0 space-y-4">
    <AdminPageHeader active="inquiries" session={session} title="상담문의" subtitle="모든 유통사가 받은 매장 문의를 최근 100건까지 보여줍니다." />
    <nav aria-label="상담문의" className="flex flex-wrap gap-4 text-sm">
      <Link href="/admin/inquiries" aria-current={referrals ? undefined : "page"}>매장 문의</Link>
      {href ? <Link className="underline" aria-current={referrals ? "page" : undefined} href="/admin/inquiries?tab=referrals">상담 전달</Link> : <span>상담 전달 꺼짐</span>}

    </nav>
    {rows === undefined ? <ErrorState message="목록을 불러오지 못했습니다." />
      : rows === null ? <EmptyState message="조회 기능이 꺼져 있습니다." />
      : rows.length === 0 ? <EmptyState message="조회된 내역이 없습니다." />
      : "target" in rows[0] ? <ReferralTable rows={rows as NonNullable<Awaited<ReturnType<typeof listAdminReferrals>>>} />
      : <InquiryTable rows={(rows as NonNullable<Awaited<ReturnType<typeof listAdminStoreInquiries>>>).map(adminInquiryPreview)} />}
  </div>;
}
