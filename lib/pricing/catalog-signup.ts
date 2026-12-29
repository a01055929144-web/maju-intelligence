import { supabaseRequest } from "../store";
import { isId } from "../../domains/pricing/document";

const q = (value: string) => encodeURIComponent(value);

/**
 * 2026-12-14 링크 정리: 단가표·카탈로그 링크로 카카오 가입한 새 매장에는 그 단가표를 만든 카탈로그를 정해 준다.
 * 이미 카탈로그가 정해진 거래처(번호로 연결된 기존 거래처 등)는 건드리지 않는다. 실패해도 가입은 그대로(best-effort).
 */
export async function assignSignupCatalog(input: { companyId: string; storeAccountId: string }) {
  try {
    const [requests, accounts] = await Promise.all([
      supabaseRequest<Array<{ document_id: string | null; document_version_id: string | null }>>(
        `store_owner_activation_requests?select=document_id,document_version_id&company_id=eq.${q(input.companyId)}&store_account_id=eq.${q(input.storeAccountId)}&document_id=not.is.null&limit=1`),
      supabaseRequest<Array<{ customer_id: string | null }>>(
        `store_accounts?select=customer_id&company_id=eq.${q(input.companyId)}&id=eq.${q(input.storeAccountId)}&limit=1`)
    ]);
    const request = requests[0];
    const customerId = accounts[0]?.customer_id;
    if (!request?.document_id || !request.document_version_id || !customerId) return null;
    const versions = await supabaseRequest<Array<{ content: { marginTemplateId?: unknown } | null }>>(
      `pricing_document_versions?select=content&company_id=eq.${q(input.companyId)}&document_id=eq.${q(request.document_id)}&id=eq.${q(request.document_version_id)}&limit=1`);
    const templateId = versions[0]?.content?.marginTemplateId;
    if (!isId(templateId)) return null;
    const templates = await supabaseRequest<Array<{ id: string }>>(
      `margin_templates?select=id&company_id=eq.${q(input.companyId)}&id=eq.${q(templateId)}&archived_at=is.null&limit=1`);
    if (!templates[0]) return null;
    const updated = await supabaseRequest<Array<{ id: string }>>(
      `normalized_customers?select=id&company_id=eq.${q(input.companyId)}&id=eq.${q(customerId)}&margin_template_id=is.null`,
      { method: "PATCH", body: JSON.stringify({ margin_template_id: templateId }) });
    return updated[0] ? templateId : null;
  } catch {
    console.error("store_signup_catalog_assign_failed");
    return null;
  }
}
