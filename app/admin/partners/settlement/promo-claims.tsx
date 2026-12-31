import { revalidatePath } from "next/cache";
import { Button } from "@/components/ui/button";
import { isId } from "@/domains/pricing/document";
import { settlementScope } from "@/lib/partner-settlement";
import { supabaseRequest } from "@/lib/store";

type Claim = { id: string; status: "approved" | "pending" | "paid"; cost_cap_won: number | null; cost_bearer: string | null };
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
  const scope = await settlementScope();
  if (!scope || scope.company !== company || !isId(id) || current === "paid") return;
  const inputs = claimDecision(form);
  if (!inputs) return;
  const guard = current === "approved" ? "&cost_cap_won=eq." + inputs.cost_cap_won + "&cost_bearer=eq." + inputs.cost_bearer : "";
  await supabaseRequest("partner_promo_claims?company_id=eq." + scope.company + "&id=eq." + id + "&status=eq." + current + guard, {
    method: "PATCH", headers: { Prefer: "return=minimal" },
    body: JSON.stringify(current === "approved" ? { status: "paid" } : { ...inputs, status: "approved" }),
  });
  revalidatePath("/admin/partners");
}

export async function PromoClaims() {
  const scope = await settlementScope();
  if (!scope) return null;
  const claims = await supabaseRequest<Claim[]>("partner_promo_claims?select=id,status,cost_cap_won,cost_bearer&company_id=eq." + scope.company
    + "&status=in.(pending,approved,paid)&order=occurred_at.desc,id&limit=100").catch((error: unknown) =>
    error instanceof Error && /PGRST205|42P01|Supabase request failed: 404/.test(error.message) ? null : undefined);
  if (claims === null) return <p>홍보 지급 기능이 꺼져 있습니다.</p>;
  if (!claims) return <p role="alert">홍보 지급 내역을 불러오지 못했습니다.</p>;
  return <section className="space-y-3">
    <h2 className="maju-section-title">첫 거래 홍보 지급 · 최근 100건</h2>
    <p>건당 0원 · 지급 표시는 이체나 청구를 실행하지 않습니다.</p>
    {!claims.length && <p>홍보 지급 내역이 없습니다.</p>}
    {claims.map(item => <article className="space-y-2 break-all border-b py-2" key={item.id}>
      <p>{item.id} · {item.status === "pending" ? "지급 대기" : item.status === "approved" ? "승인" : "지급 완료"}</p>
      <form className="flex flex-wrap items-end gap-2" action={decide.bind(null, item.id, scope.company, item.status)}>
        <label>비용 상한(원)<input className="maju-input" type="number" min="0" required name="cap" readOnly={item.status !== "pending"} defaultValue={item.cost_cap_won ?? ""} /></label>
        <label>비용 부담<select className="maju-input" required name="bearer" disabled={item.status !== "pending"} defaultValue={item.cost_bearer ?? ""}>
          <option value="">확인 필요</option>
          {Object.entries(bearers).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select></label>
        {item.status === "approved" && <input type="hidden" name="bearer" value={item.cost_bearer ?? ""} />}
        {item.status !== "paid" && <Button type="submit">{item.status === "pending" ? "지급 승인" : "지급 완료 표시"}</Button>}
      </form>
    </article>)}
  </section>;
}
