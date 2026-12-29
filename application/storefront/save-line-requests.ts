import { supabaseRequest } from "@/lib/store";

// CC29-05 ②: 주문을 낸 직후 품목별 요청사항을 저장한다(운영 DB 의 set_store_order_line_requests_v1, 12/2 적용됨).
// 메모는 최대 50자(DB 제약). 실패해도 주문 자체는 이미 저장된 상태라 호출한 쪽이 "요청사항만 다시 저장"을 보여 준다.
export type LineRequestInput = { productId: string; promotionId: string | null; memo: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseLineRequests(value: unknown): LineRequestInput[] | null {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > 100) return null;
  const parsed: LineRequestInput[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") return null;
    const { productId, promotionId, memo } = item as Record<string, unknown>;
    if (typeof productId !== "string" || !UUID.test(productId)) return null;
    if (promotionId != null && (typeof promotionId !== "string" || !UUID.test(promotionId))) return null;
    if (typeof memo !== "string") return null;
    const text = memo.trim();
    if (text.length > 50) return null;
    if (text) parsed.push({ productId, promotionId: (promotionId as string | null | undefined) ?? null, memo: text });
  }
  return parsed;
}

export async function saveStoreLineRequests(input: {
  companyId: string; storeAccountId: string; orderId: string; expectedRevision: number; requests: LineRequestInput[];
}): Promise<"saved" | "failed" | "none"> {
  if (!input.requests.length) return "none";
  try {
    await supabaseRequest("rpc/set_store_order_line_requests_v1", {
      method: "POST",
      body: JSON.stringify({
        p_company: input.companyId, p_store_account_id: input.storeAccountId, p_order_id: input.orderId,
        p_expected_revision: input.expectedRevision, p_requests: input.requests,
      }),
    });
    return "saved";
  } catch {
    return "failed";
  }
}
