import { redirect } from "next/navigation";
import { requireAdminSession } from "@/lib/auth";
import { supabaseRequest } from "@/lib/store";
import type { Region } from "@/lib/store-ads";
import { AdminPageHeader } from "../../admin-page-header";
import { RegisterBenefit } from "../register";

export default async function RegisterBenefitPage() {
  const session = await requireAdminSession();
  if (!session || session.role !== "super_admin" || !session.userId) redirect("/admin/login");
  const groups = await supabaseRequest<Region[]>("ad_region_groups?select=id,name,districts,all_dongs,dong_pairs,company_ids&order=created_at.desc,id");
  return <main className="min-h-screen maju-app-bg">
    <AdminPageHeader active="stores" badge="관리자" session={session} title="혜택 등록" subtitle="등록 후 승인을 기다립니다." />
    <div className="mx-auto max-w-7xl space-y-5 p-4 text-[15px]">
      <RegisterBenefit groups={groups} />
    </div>
  </main>;
}
