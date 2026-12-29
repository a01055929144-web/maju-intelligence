import { supabaseRequest } from "../store";

// R35 결정 4: 담당자가 매장에 적용 단가표를 직접 지정. 규칙은 DB 함수 assign_customer_price_sheet_v1이 정한다.
export class PriceSheetAssignError extends Error { constructor(message: string, readonly status = 409) { super(message); } }
export type AssignableSheet = { id: string; title: string };

type Version = { document_id: string; content: { title?: unknown; validUntil?: unknown; showPrice?: unknown } | null };

const MESSAGES: Array<[string, string, number]> = [
  ["price_sheet_expired", "기간이 지난 단가표예요", 409],
  ["price_sheet_hides_price", "가격을 숨긴 단가표라 지정할 수 없어요", 409],
  ["price_sheet_not_available", "보낼 수 있는 단가표가 아니에요", 409],
  ["price_sheet_customer_not_found", "거래처를 찾을 수 없어요", 404],
];

const q = encodeURIComponent;

/** 발행됐고, 기간 안이고, 가격이 보이는 단가표만. DB 함수처럼 문서마다 '가장 최근 발행본'으로 판단한다. */
export async function listAssignableSheets(companyId: string, now = new Date()): Promise<AssignableSheet[]> {
  const documents = await supabaseRequest<Array<{ id: string }>>(`pricing_documents?company_id=eq.${q(companyId)}&kind=eq.sheet&archived_at=is.null&select=id&order=updated_at.desc&limit=50`);
  if (!documents.length) return [];
  const versions = await supabaseRequest<Version[]>(
    `pricing_document_versions?company_id=eq.${q(companyId)}&document_id=in.(${documents.map((item) => item.id).join(",")})&published_at=not.is.null&select=document_id,content&order=published_at.desc,id.desc&limit=1000`);
  const today = now.toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" });
  return documents.flatMap(({ id }) => {
    const content = versions.find((version) => version.document_id === id)?.content;
    if (!content || content.showPrice !== true || typeof content.validUntil !== "string" || content.validUntil < today) return [];
    return [{ id, title: typeof content.title === "string" && content.title.trim() ? content.title.trim().slice(0, 80) : "단가표" }];
  });
}

export async function assignPriceSheet(companyId: string, customerId: string, documentId: string, actor: { userId: string | null; name: string }) {
  try {
    return await supabaseRequest<{ changed: boolean }>("rpc/assign_customer_price_sheet_v1", { method: "POST", body: JSON.stringify({
      p_company_id: companyId, p_customer_id: customerId, p_document_id: documentId, p_actor_user_id: actor.userId, p_actor_name: actor.name }) });
  } catch (error) {
    const text = error instanceof Error ? error.message : "";
    const hit = MESSAGES.find(([code]) => text.includes(code));
    if (hit) throw new PriceSheetAssignError(hit[1], hit[2]);
    throw error;
  }
}
