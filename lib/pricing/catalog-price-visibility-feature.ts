import { supabaseRequest } from "../store";

export function catalogPriceVisibilityEnabled(companyId: string) {
  return process.env.CATALOG_PRICE_VISIBILITY_ENABLED === "true" &&
    (process.env.FEATURE_CATALOG_PRICE_VISIBILITY_COMPANY_IDS || "").split(",").some(id => id.trim() === companyId);
}

/** Logged-in store views fail closed; public links and OFF companies keep their existing response. */
export async function readMemberCatalogPriceVisible(companyId: string, customerId: string, authenticated: boolean) {
  if (!authenticated || !catalogPriceVisibilityEnabled(companyId)) return true;
  return supabaseRequest<boolean>("rpc/catalog_price_visible_v1", {
    method: "POST",
    body: JSON.stringify({ p_company: companyId, p_customer: customerId }),
  }).catch(() => false);
}

/**
 * 단가 숨김 카탈로그로 만든 단가표는 공개 링크(영업 링크 포함)에 단가를 내려보내지 않는다.
 * 보관한 카탈로그도 그대로 숨기고, 설정을 읽지 못하면 숨긴다.
 */
export async function withCatalogPriceVisibility<T extends { lines: Array<{ price: number | null; salesPriceDirection?: unknown }> }>(
  companyId: string, templateId: string | undefined, output: T): Promise<T> {
  if (!templateId || !catalogPriceVisibilityEnabled(companyId)) return output;
  const rows = await supabaseRequest<Array<{ hide_prices: boolean }>>(
    `margin_templates?select=hide_prices&company_id=eq.${encodeURIComponent(companyId)}&id=eq.${encodeURIComponent(templateId)}&limit=1`).catch(() => null);
  if (rows && rows[0]?.hide_prices !== true) return output;
  return { ...output, lines: output.lines.map(line => ({ ...line, price: null, salesPriceDirection: undefined })) };
}
