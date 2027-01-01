import "server-only";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { isId } from "@/domains/pricing/document";
import { settlementScope } from "@/lib/partner-settlement";
import { supabaseRequest } from "@/lib/store";

export async function applyReview(company: string, id: string, kind: "trade" | "claim", status: "pending" | "approved",
  next: "approved" | "excluded" | "paid", form: FormData, cap?: number, bearer?: string) {
  const scope = await settlementScope(company);
  const reason = String(form.get("reason") ?? "").trim();
  if (!scope || !isId(id) || !reason || reason.length > 200) return;
  const condition = status === "approved" ? "&cost_cap_won=eq." + cap + "&cost_bearer=eq." + bearer : "";
  const query = `partner_settlement_review?company_id=eq.${company}&kind=eq.${kind}&id=eq.${id}&status=eq.${status}${condition}&select=id`;
  // This view is writable only through the atomic review trigger. Never fall back to a table PATCH.
  const result = await supabaseRequest<{id:string}[]>(query, {
    method: "PATCH", headers: { Prefer: "return=representation" },
    body: JSON.stringify({ status: next, reason, actor: scope.actor, cost_cap_won: cap, cost_bearer: bearer }),
  }).catch(() => null);
  revalidatePath("/admin/partners");
  const params = new URLSearchParams({tab:"settlement",companyId:company, outcome: !result ? "error" : result.length ? "done" : "stale"});
  for (const key of ["from","to"]) {
    const date = form.get(key);
    if (typeof date === "string" && /^\d{4}-\d\d-\d\d$/.test(date)) params.set(key,date);
  }
  redirect("/admin/partners?" + params);
}
