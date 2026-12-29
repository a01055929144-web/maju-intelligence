import { redirect } from "next/navigation";
import { requireAdminSession } from "@/lib/auth";
import { supabaseRequest } from "@/lib/store";
import type { Region } from "@/lib/store-ads";
import { AdminPageHeader } from "../../admin-page-header";
import type { Offer } from "@/lib/store-ads";
import { Approvals } from "../approvals";

export default async function ApprovalsPage() {
  const session = await requireAdminSession();
  if (!session || session.role !== "super_admin" || !session.userId) redirect("/admin/login");
  const groups = await supabaseRequest<Region[]>("ad_region_groups?select=id,name,districts,all_dongs,dong_pairs,company_ids&order=created_at.desc,id");
  const offers = await supabaseRequest<Offer[]>("ad_store_benefits?select=id,region_group_id,title,partner_label,unit_fee_krw,starts_at,ends_at,enabled,approved_at&order=created_at.desc,id");
  return <main className="min-h-screen maju-app-bg">
    <AdminPageHeader active="stores" badge="관리자" session={session} title="승인 관리" subtitle="기간과 금액을 확인한 뒤 승인하세요." />
    <div className="mx-auto max-w-7xl space-y-5 p-4 text-[15px]">
      <Approvals offers={offers} groups={groups} />
    </div>
  </main>;
}
