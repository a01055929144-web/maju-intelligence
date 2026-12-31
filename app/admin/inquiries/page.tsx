import Link from "next/link";
import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth";
import { listAdminStoreInquiries, referralOperationsHref } from "@/application/admin/inquiry-pipeline";
import { EmptyState, ErrorState } from "@/components/ui/state";
import { AdminPageHeader } from "../admin-page-header";
import { InquiryTable } from "./inquiry-table";

export default async function InquiriesPage() {
  const session = await getAdminSession();
  if (!session) redirect("/admin/login");
  if (session.role !== "super_admin" || !session.userId) redirect("/admin");
  const href = referralOperationsHref();
  const rows = await listAdminStoreInquiries().catch(() => undefined);
  return <div className="min-w-0 space-y-4">
    <AdminPageHeader active="inquiries" session={session} title="상담문의" subtitle="모든 유통사가 받은 매장 문의를 최근 100건까지 보여줍니다." />
    <nav aria-label="상담문의" className="flex flex-wrap gap-4 text-sm">
      <span aria-current="page" className="font-bold">매장 문의</span>
      {href ? <Link className="underline" href={href}>상담 전달</Link> : <span>상담 전달 꺼짐</span>}
      <span>귀속 정산 꺼짐</span>
    </nav>
    {rows === undefined ? <ErrorState message="매장 문의를 불러오지 못했습니다." />
      : rows === null ? <EmptyState message="매장 문의 기능이 꺼져 있습니다." />
      : rows.length === 0 ? <EmptyState message="접수된 매장 문의가 없습니다." />
      : <InquiryTable rows={rows} />}
  </div>;
}
