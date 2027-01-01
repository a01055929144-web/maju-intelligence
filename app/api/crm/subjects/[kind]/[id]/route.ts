import { createHmac } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getRequestAuthScope, scopeHasCapability } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { storeInquiryEnabled } from "@/lib/store-inquiry-feature";
import { supabaseRequest } from "@/lib/store";
import { isId } from "@/domains/pricing/document";

type Context = { params: Promise<{ kind: string; id: string }> };
const operations = { GET: "read", POST: "note", PUT: "link", DELETE: "unlink" } as const;
const reply = (data: object, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
const off = () => reply({ enabled: false }, 404);
const invalid = () => reply({ message: "입력값과 연결 동의를 확인해 주세요." }, 400);

async function handle(request: NextRequest, context: Context) {
  const scope = await getRequestAuthScope(request);
  if (!scope.ok || !scope.companyId) return reply({ message: "로그인이 필요합니다." }, 401);
  const company = scope.companyId;
  const actor = scope.customerSession?.userId;
  if (!isId(actor) || scope.role === "admin" || !scopeHasCapability(scope, "manage_sales")) return reply({ message: "영업 관리 권한이 필요합니다." }, 403);
  const { kind, id } = await context.params;
  if (!isId(id) || !["store-inquiry","partner-referral","lead-action"].includes(kind)
    || !process.env.FEATURE_CRM_SUBJECTS_COMPANY_IDS?.split(",").some(item => item.trim() === company)
    || (kind === "store-inquiry" && !storeInquiryEnabled(company))
    || (kind === "partner-referral" && !isFeatureEnabled("PARTNER_NETWORK", company))) return off();

  const op = operations[request.method as keyof typeof operations];
  const input = op === "read" ? {} : await request.json().catch(() => null);
  if (!input || typeof input !== "object" || Array.isArray(input)) return invalid();
  const fields = { read: [], note: ["body"], link: ["leadId","customerId","storeAccountId","method","consent"], unlink: ["linkId"] };
  if (Object.keys(input).some(key => !(fields[op] as string[]).includes(key))) return invalid();
  if (op === "note" && (typeof input.body !== "string" || !input.body.trim() || input.body.length > 2000)) return invalid();
  if (op === "unlink" && !isId(input.linkId)) return invalid();
  const ids = [input.leadId,input.customerId,input.storeAccountId].filter(value => value !== undefined);
  if (op === "link" && (input.consent !== true || !["manual","suggested_confirmed"].includes(input.method)
    || !ids.length || !ids.every(isId))) return invalid();

  try {
    let storeKey: string | undefined;
    if (kind === "partner-referral" && op !== "unlink") {
      const secret = process.env.PARTNER_STORE_KEY_SECRET || process.env.STORE_INQUIRY_RATE_LIMIT_SECRET;
      if (!secret || secret.length < 32) return off();
      const [row] = await supabaseRequest<{ contact_phone: string | null; source_company_id: string }[]>(
        "partner_referrals?select=contact_phone,source_company_id&target_company_id=eq." + encodeURIComponent(company)
        + "&id=eq." + encodeURIComponent(id) + "&status=in.(accepted,contacted,quoted,first_trade)&refused_at=is.null&relationship_ended_at=is.null&limit=1");
      const phone = row?.contact_phone?.replace(/\D/g, "");
      if (!phone || !isFeatureEnabled("PARTNER_NETWORK", row.source_company_id)) return off();
      storeKey = createHmac("sha256", secret).update("partner-store:" + phone).digest("hex");
    }
    const result = await supabaseRequest<object>("rpc/crm_subject_v1", {
      method: "POST", body: JSON.stringify({
        p_company: company, p_actor: actor, p_kind: kind, p_source: id, p_op: op, p_store_key: storeKey,
        p_body: input.body, p_lead: input.leadId, p_customer: input.customerId, p_store: input.storeAccountId,
        p_method: input.method, p_consent: input.consent, p_link: input.linkId,
      }),
    });
    return reply(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/PGRST202|PGRST205|42P01|crm_denied/.test(message)) return off();
    if (message.includes("crm_invalid")) return invalid();
    if (/crm_conflict|23505/.test(message)) return reply({ message: "연결 상태가 바뀌었습니다. 다시 조회해 주세요." }, 409);
    return reply({ message: "상담 정보를 처리하지 못했습니다." }, 503);
  }
}

export { handle as GET, handle as POST, handle as PUT, handle as DELETE };
