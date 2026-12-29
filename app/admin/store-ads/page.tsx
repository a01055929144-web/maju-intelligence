import Link from "next/link";
import { redirect } from "next/navigation";
import { buttonClass } from "@/components/ui/button";
import { requireAdminSession } from "@/lib/auth";
import { supabaseRequest } from "@/lib/store";
import { extractLeadAdministrativeAreas } from "@/domains/lead/lead-policy";
import type { Region } from "@/lib/store-ads";
import { AdminPageHeader } from "../admin-page-header";
import { AdGroups } from "./groups";

export default async function StoreAdsPage() {
  const session = await requireAdminSession();
  if (!session || session.role !== "super_admin" || !session.userId) redirect("/admin/login");
  const ids = (process.env.STORE_ADS_COMPANY_IDS ?? "").split(",").map(id => id.trim())
    .filter(id => /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id));
  const groups = await supabaseRequest<Region[]>("ad_region_groups?select=id,name,districts,all_dongs,dong_pairs,company_ids&order=created_at.desc,id");
  const companies = ids.length ? await supabaseRequest<{ id: string; name: string }[]>(
    "companies?select=id,name&id=in.(" + ids.join(",") + ")&order=name"
  ) : [];
  const areas = new Map<string, Set<string>>();
  for (const group of groups) {
    for (const district of group.districts) if (!areas.has(district)) areas.set(district, new Set());
    for (const pair of group.dong_pairs) {
      const [district, dong] = pair.split("/");
      areas.get(district)?.add(dong);
    }
  }
  if (companies.length) {
    for (let offset = 0; ; offset += 500) {
      const rows = await supabaseRequest<{ store_profiles: { base_address: string | null; administrative_dong: string | null } }[]>(
        "store_accounts?select=store_profiles!inner(base_address,administrative_dong)&status=eq.active&store_profiles.status=eq.active" +
        "&company_id=in.(" + companies.map(c => c.id).join(",") + ")&order=id&limit=500&offset=" + offset);
      if (!rows.length) break;
      for (const { store_profiles: profile } of rows) {
        if (!profile?.base_address) continue;
        const parts = extractLeadAdministrativeAreas(profile.base_address);
        const district = parts.administrativeSubarea || parts.administrativeArea;
        if (!district) continue;
        if (!areas.has(district)) areas.set(district, new Set());
        if (profile.administrative_dong) areas.get(district)?.add(profile.administrative_dong);
      }
    }
  }
  const choices = Object.fromEntries(Array.from(areas, ([key, values]) => [key, Array.from(values).sort()]));
  return <main className="min-h-screen maju-app-bg">
    <AdminPageHeader active="stores" badge="관리자" session={session} title="제휴 혜택" subtitle="허용된 회사의 매장에만 표시됩니다." />
    <div className="mx-auto max-w-7xl space-y-5 p-4 text-[15px]">
      {!companies.length && <p role="status">매장 표시가 꺼져 있습니다. 허용된 회사가 없습니다.</p>}
      <div className="flex flex-wrap gap-2">
        <Link className={buttonClass({ variant: "outline", size: "touch" })} href="/admin/store-ads/register">혜택 등록</Link>
        <Link className={buttonClass({ variant: "outline", size: "touch" })} href="/admin/store-ads/approvals">승인 관리</Link>
        <Link className={buttonClass({ variant: "outline", size: "touch" })} href="/admin/store-ads/settlement">기간 정산</Link>
      </div>
      <AdGroups groups={groups} companies={companies} areas={choices} />
    </div>
  </main>;
}
