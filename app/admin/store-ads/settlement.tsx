import { requireAdminSession } from "@/lib/auth";
import { supabaseRequest } from "@/lib/store";
import { storeAdsReport } from "@/lib/store-ads";
import { Button } from "@/components/ui/button";
import { SettlementRows } from "./settlement-rows";

type Profile = { id: string; store_name: string };
type Owner = { store_profile_id: string; app_users: { phone: string | null } | null };

export async function Settlement({ from, to, companyId, outcome }: { from?: string; to?: string; companyId?: string; outcome?: string }) {
  const session = await requireAdminSession();
  if (session?.role !== "super_admin" || !session.userId) return null;
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  const start = from ?? today.slice(0, 8) + "01";
  const end = to ?? today;
  const begin = Date.parse(start + "T00:00:00+09:00");
  const until = Date.parse(end + "T00:00:00+09:00") + 86400000;
  const report = Number.isFinite(begin) && Number.isFinite(until)
    ? await storeAdsReport(new Date(begin).toISOString(), new Date(until).toISOString()) : 400;
  if (typeof report === "number" && report === 403) return null;
  const ids = typeof report === "number" ? [] : Array.from(new Set(report.requests.map(r => r.store_profile_id)));
  const stores = new Map<string, string>();
  const phones = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 50) {
    const filter = "in.(" + ids.slice(i, i + 50).join(",") + ")";
    const [profiles, owners] = await Promise.all([
      supabaseRequest<Profile[]>("store_profiles?select=id,store_name&status=eq.active&id=" + filter),
      supabaseRequest<Owner[]>("store_profile_members?select=store_profile_id,app_users(phone)&role=eq.owner&status=eq.active&store_profile_id=" + filter),
    ]);
    for (const profile of profiles) stores.set(profile.id, profile.store_name);
    for (const owner of owners) if (owner.app_users?.phone && stores.has(owner.store_profile_id)) phones.set(owner.store_profile_id, owner.app_users.phone);
  }
  return <section className="space-y-3">
    <h2 className="text-base font-semibold">기간 정산</h2>
    <form className="flex flex-wrap items-end gap-3" action="/admin/partners">
      <input type="hidden" name="tab" value="settlement" />
      <label>시작일<input className="block min-h-11 rounded-md border border-slate-300 px-3" type="date" name="from" defaultValue={start} required /></label>
      <label>종료일<input className="block min-h-11 rounded-md border border-slate-300 px-3" type="date" name="to" defaultValue={end} required /></label>
      {companyId !== undefined && <input type="hidden" name="companyId" value={companyId} />}
      {outcome !== undefined && <input type="hidden" name="outcome" value={outcome} />}
      <Button type="submit" variant="outline">기간 조회</Button>
    </form>
    {typeof report === "number" ? <p role="alert">시작일부터 93일 이내로 선택해 주세요.</p> :
      <SettlementRows rows={report.benefits} contacts={report.requests.map(r => ({
        time: r.occurred_at, benefit: report.benefits.find(b => b.id === r.benefit_id)?.title ?? "—",
        store: stores.get(r.store_profile_id) ?? "—", phone: phones.get(r.store_profile_id) ?? "—",
      }))} />}
  </section>;
}
