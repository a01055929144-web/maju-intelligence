import { NextRequest, NextResponse } from "next/server";
import { getRequestAuthScope, scopeHasCapability } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { PaymentTermError, addPaymentTerm, listPaymentTerms, setCustomerPaymentTerm, updatePaymentTerm } from "@/lib/partners/payment-terms";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const json = (body: unknown, status = 200) => NextResponse.json(body, { headers: { "Cache-Control": "no-store" }, status });

async function authorize(request: NextRequest, companyId?: string) {
  const scope = await getRequestAuthScope(request, companyId);
  if (!scope.ok) return { error: json({ message: "로그인이 필요합니다." }, 401) };
  if (!isFeatureEnabled("NEW_STORE_REVIEW_V2", scope.companyId)) return { error: json({ message: "사용할 수 없는 기능입니다." }, 404) };
  if (!scopeHasCapability(scope, "manage_customers")) return { error: json({ message: "결제 조건을 관리할 권한이 없습니다." }, 403) };
  return { companyId: scope.companyId };
}

export async function GET(request: NextRequest) {
  const auth = await authorize(request, request.nextUrl.searchParams.get("companyId") || undefined);
  if ("error" in auth) return auth.error;
  try { return json({ terms: await listPaymentTerms(auth.companyId) }); }
  catch (error) { console.error("payment terms read failed", error); return json({ message: "결제 조건을 불러오지 못했습니다." }, 500); }
}

/** add { label } · update { id, label?, hidden? } · assign { customerId, id } */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null) as { companyId?: string; action?: string; id?: string; label?: unknown; hidden?: unknown; customerId?: string } | null;
  const auth = await authorize(request, body?.companyId);
  if ("error" in auth) return auth.error;
  if (request.headers.get("origin") !== new URL(request.url).origin) return json({ message: "같은 화면에서 다시 시도해 주세요." }, 403);
  const label = typeof body?.label === "string" ? body.label.trim() : undefined;
  if (label !== undefined && (label.length < 1 || label.length > 40)) return json({ message: "이름은 1~40자로 입력해 주세요." }, 400);
  const id = uuid.test(body?.id || "") ? body!.id! : "";
  const hidden = typeof body?.hidden === "boolean" ? body.hidden : undefined;
  try {
    if (body?.action === "add" && label) await addPaymentTerm(auth.companyId, label);
    else if (body?.action === "update" && id && (label || hidden !== undefined)) await updatePaymentTerm(auth.companyId, id, { label, hidden });
    else if (body?.action === "assign" && id && uuid.test(body.customerId || "")) { await setCustomerPaymentTerm(auth.companyId, body.customerId!, id); return json({ ok: true }); }
    else return json({ message: "입력 내용을 확인해 주세요." }, 400);
    return json({ terms: await listPaymentTerms(auth.companyId) });
  } catch (error) {
    if (!(error instanceof PaymentTermError)) console.error("payment terms write failed", error);
    return json({ message: error instanceof PaymentTermError ? error.message : "결제 조건을 저장하지 못했습니다." }, error instanceof PaymentTermError ? error.status : 500);
  }
}
