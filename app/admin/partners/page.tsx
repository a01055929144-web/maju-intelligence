import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { Settlement } from "../store-ads/settlement";
import { SettlementPanel } from "./settlement/settlement-panel";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getAdminSession } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { supabaseRequest } from "@/lib/store";
import { kstDateKey } from "@/domains/shared/kst-date";
import { categories, membershipRegion, type Category, type Membership } from "@/domains/partner/membership";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { AdminPageHeader } from "../admin-page-header";

const path = "/admin/partners";
const allowed = (id: string) => isFeatureEnabled("PARTNER_NETWORK", id);
const states = { active: "참여 중", paused: "중지", ended: "종료" };
const missing = (error: unknown) => /42P01|PGRST205|schema cache|does not exist/i.test(String(error));

async function change(form: FormData) {
  "use server";
  const session = await getAdminSession();
  const company = String(form.get("company"));
  if (session?.role !== "super_admin" || !session.userId || !allowed(company)) return;
  const action = form.get("action");
  const actor = session.userId;
  try {
    if (action === "add") {
      const category = String(form.get("category")) as Category;
      if (!Object.hasOwn(categories, category)) return;
      const region = membershipRegion(category, String(form.get("region") || ""));
      await supabaseRequest("partner_memberships", {
        method: "POST", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ company_id: company, region, category, created_by: actor, actor }),
      });
    } else if (action === "paused" || action === "ended" || action === "active") {
      const id = encodeURIComponent(String(form.get("id")));
      const from = action === "active" ? "eq.paused" : action === "paused" ? "eq.active" : "in.(active,paused)";
      const updated = await supabaseRequest<Membership[]>(`partner_memberships?id=eq.${id}&company_id=eq.${encodeURIComponent(company)}&status=${from}`, {
        method: "PATCH", headers: { Prefer: "return=representation" },
        body: JSON.stringify({ actor, status: action, ends_on: action === "ended" ? kstDateKey(new Date()) : null }),
      });
      if (!updated.length) throw new Error("stale");
    }
  } catch (error) {
    if (missing(error)) return;
    redirect(path + (/23505|duplicate key|partner_active/i.test(String(error)) ? "?result=conflict" : "?result=check"));
  }
  revalidatePath(path);
  redirect(path);
}

export default async function Partners({ searchParams }: { searchParams: Promise<{ result?: string; tab?: string; from?: string; to?: string }> }) {
  const session = await getAdminSession();
  if (!session) redirect("/admin/login");
  if (session.role !== "super_admin" || !session.userId) return null;
  const { tab, from, to } = await searchParams;
  const settlement = tab === "settlement";
  const tabs = <nav aria-label="제휴업체 메뉴" className="flex flex-wrap gap-2">
    <Link aria-current={!settlement ? "page" : undefined} className={buttonClass({ variant: settlement ? "outline" : "default", size: "touch" })} href={path}>참여사</Link>
    <Link aria-current={settlement ? "page" : undefined} className={buttonClass({ variant: settlement ? "default" : "outline", size: "touch" })} href={path + "?tab=settlement"}>정산</Link>
  </nav>;
  if (settlement) return <main className="min-h-screen maju-app-bg">
    <AdminPageHeader active="partners" session={session} title="제휴업체" subtitle="제휴 정산과 광고 상담 내역을 확인하세요." />
    <div className="mx-auto max-w-7xl space-y-5 p-4 text-[15px]">
      {tabs}
      <SettlementPanel from={from} to={to} />
      <Settlement from={from} to={to} />
    </div>
  </main>;
  const ids = Array.from(new Set((process.env.FEATURE_PARTNER_NETWORK_COMPANY_IDS || "").split(",").map(id => id.trim()).filter(id => /^[a-f0-9-]{36}$/i.test(id) && allowed(id))));
  if (!ids.length) return <main><AdminPageHeader active="partners" session={session} title="제휴업체" subtitle="참여사 관리" /><div className="mx-auto max-w-7xl space-y-4 p-4">{tabs}<p role="status">참여사 기능이 꺼져 있습니다.</p></div></main>;
  const scope = "company_id=in.(" + ids.join(",") + ")";
  type History = { membership_id: string; previous_status: Membership["status"] | null; status: Membership["status"]; changed_at: string };
  try {
    const rows = await supabaseRequest<Membership[]>(`partner_memberships?select=id,company_id,region,category,status&${scope}&order=region,category,id`);
    const history = await supabaseRequest<History[]>(`partner_membership_audit?select=membership_id,previous_status,status,changed_at,partner_memberships!inner(company_id)&partner_memberships.${scope}&order=changed_at.desc,id.desc&limit=50`);
    const companies = await supabaseRequest<{ id: string; name: string }[]>(`companies?select=id,name&id=in.(${ids.join(",")})&order=name`);
    const names = new Map(companies.map(c => [c.id, c.name]));
    const result = (await searchParams).result;
    return <main className="min-h-screen maju-app-bg">
      <AdminPageHeader active="partners" session={session} subtitle="시도 시군구 × 분야마다 참여사 1곳, 광고대행은 전국 1곳입니다" title="제휴업체" />
      <section className="mx-auto max-w-5xl space-y-4 p-4">
      <Link className="inline-flex min-h-11 items-center text-sm font-semibold text-teal-800 underline" href="/admin/partners/referrals">상담 운영함 보기</Link>
      {tabs}
      {result && <p role="alert">{result === "conflict" ? "이미 참여 중인 지역과 분야입니다. 기존 참여사를 먼저 중지하세요." : "시도·시군구와 현재 참여 상태를 확인하세요."}</p>}
      <form action={change} className="flex flex-wrap items-end gap-2">
        <label>참여사<select className="maju-input block" name="company" required>{companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label>시도 시군구<input className="maju-input block" name="region" placeholder="예: 서울특별시 강남구 · 광고대행은 전국" /></label>
        <label>분야<select className="maju-input block" name="category">{Object.entries(categories).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        <Button type="submit" name="action" value="add">참여 추가</Button>
      </form>
      {rows.map(row => <form key={row.id} action={change} className="flex flex-wrap items-center gap-2 border-b py-2">
        <input type="hidden" name="company" value={row.company_id}/><input type="hidden" name="id" value={row.id}/>
        <strong>{row.region === "*" ? "전국" : row.region} · {categories[row.category]}</strong>
        <span>{names.get(row.company_id)} · {states[row.status]}</span>
        {row.status !== "ended" && <>
          <Button type="submit" variant="outline" name="action" value={row.status === "active" ? "paused" : "active"}>{row.status === "active" ? "중지" : "재개"}</Button>
          <Button type="submit" variant="outline" name="action" value="ended">종료</Button>
        </>}
      </form>)}
      <h2 className="font-bold">최근 변경 이력</h2>
      {history.map((entry, index) => {
        const row = rows.find(item => item.id === entry.membership_id);
        return row && <p key={index}>{new Date(entry.changed_at).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })} · {names.get(row.company_id)} · {row.region} · {categories[row.category]} · {entry.previous_status ? states[entry.previous_status] : "신규"} → {states[entry.status]}</p>;
      })}
      </section>
    </main>;
  } catch (error) {
    if (missing(error)) return null;
    return <p>제휴 참여 목록을 불러오지 못했습니다.</p>;
  }
}
