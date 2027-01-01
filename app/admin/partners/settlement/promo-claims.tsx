import { applyReview } from "@/lib/partner-settlement-review";
import { Button } from "@/components/ui/button";
import { isId } from "@/domains/pricing/document";
import { settlementScope } from "@/lib/partner-settlement";
import { supabaseRequest } from "@/lib/store";

type Claim = { occurred_at: string; referral: { store_name: string; category: string }; id: string; status: "approved" | "pending" | "paid"; cost_cap_won: number | null; cost_bearer: string | null };
const bearers = { maju: "마주", distributor: "유통사", split: "공동 부담" };

export function claimDecision(form: FormData) {
  const cap = form.get("cap");
  const bearer = form.get("bearer");
  if (typeof cap !== "string" || !/^\d+$/.test(cap) || !Number.isSafeInteger(Number(cap))
    || typeof bearer !== "string" || !Object.hasOwn(bearers, bearer)) return null;
  return { cost_cap_won: Number(cap), cost_bearer: bearer };
}

async function decide(id: string, company: string, current: Claim["status"], form: FormData) {
  "use server";
  if (!isId(id) || current === "paid") return;
  const inputs = claimDecision(form);
  if (!inputs) return;
  await applyReview(company, id, "claim", current, current === "approved" ? "paid" : "approved", form, inputs.cost_cap_won, inputs.cost_bearer);

}

export async function PromoClaims(company?: string, from?: string, to?: string, writable = false) {
  const scope = await settlementScope(company);
  if (!scope) return null;
  const claims = await supabaseRequest<Claim[]>("partner_promo_claims?select=id,status,occurred_at,cost_cap_won,cost_bearer,referral:partner_referrals!inner(store_name,category,target_company_id)&referral.target_company_id=eq." + scope.company + "&company_id=eq." + scope.company
    + "&status=in.(pending,approved,paid)&order=occurred_at.desc,id&limit=100").catch((error: unknown) =>
    error instanceof Error && /PGRST205|42P01|Supabase request failed: 404/.test(error.message) ? null : undefined);
  if (claims === null) return <p>홍보 지급 기능이 꺼져 있습니다.</p>;
  if (!claims) return <p role="alert">홍보 지급 내역을 불러오지 못했습니다.</p>;
  return <section className="space-y-3">
    <h2 className="maju-section-title">첫 거래 홍보 지급 · 최근 100건</h2>
    <p>건당 0원 · 지급 표시는 이체나 청구를 실행하지 않습니다.</p>
    {!claims.length && <p>홍보 지급 내역이 없습니다.</p>}
    {claims.map(item => <article className="space-y-2 break-all border-b py-2" key={item.id}>
      <p>{item.referral.store_name} · {item.referral.category} · {new Date(item.occurred_at).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" })} · {item.status === "pending" ? "지급 대기" : item.status === "approved" ? "승인" : "지급 완료"}</p>
      <form className="flex flex-wrap items-end gap-2" action={decide.bind(null, item.id, scope.company, item.status)}>
        <input type="hidden" name="from" value={from} />
        <input type="hidden" name="to" value={to} />
        {item.status !== "paid" && <label>처리 사유<input className="maju-input" name="reason" required maxLength={200} /></label>}
        <label>비용 상한(원)<input className="maju-input" type="number" min="0" required name="cap" readOnly={!writable || item.status !== "pending"} defaultValue={item.cost_cap_won ?? ""} /></label>
        <label>비용 부담<select className="maju-input" required name="bearer" disabled={!writable || item.status !== "pending"} defaultValue={item.cost_bearer ?? ""}>
          <option value="">확인 필요</option>
          {Object.entries(bearers).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select></label>
        {item.status === "approved" && <input type="hidden" name="bearer" value={item.cost_bearer ?? ""} />}
        {writable && item.status !== "paid" && <Button type="submit">{item.status === "pending" ? "지급 승인" : "지급 완료 표시"}</Button>}
      </form>
    </article>)}
  </section>;
}
