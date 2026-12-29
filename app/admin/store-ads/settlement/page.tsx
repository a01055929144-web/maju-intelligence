import { redirect } from "next/navigation";
import { requireAdminSession } from "@/lib/auth";
import { AdminPageHeader } from "../../admin-page-header";
import { Settlement } from "../settlement";

export default async function StoreAdsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const { from, to } = await searchParams;
  const session = await requireAdminSession();
  if (!session || session.role !== "super_admin" || !session.userId) redirect("/admin/login");
  return <main className="min-h-screen maju-app-bg">
    <AdminPageHeader active="stores" badge="관리자" session={session} title="기간 정산" subtitle="기간별 상담 수와 정산액을 확인하세요." />
    <div className="mx-auto max-w-7xl space-y-5 p-4 text-[15px]">
      <Settlement from={from} to={to} />
    </div>
  </main>;
}
