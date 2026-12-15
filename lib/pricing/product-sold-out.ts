import { supabaseRequest } from "@/lib/store";

// 12/15 대표: 상품 품절 표시. sold_out_at 이 있으면 품절. 기능은 회사 allowlist(기본 꺼짐),
// 칸이 아직 없는 DB(승인 전)에서는 조용히 "품절 없음"으로 동작해 기존 화면·주문을 바꾸지 않는다.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const enc = encodeURIComponent;

export function productSoldOutEnabled(companyId: string) {
  return Boolean(companyId) && (process.env.FEATURE_PRODUCT_SOLD_OUT_COMPANY_IDS || "").split(",").some((id) => id.trim() === companyId);
}

function missingColumn(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return /sold_out_at/.test(message) && /42703|does not exist|PGRST204|schema cache/i.test(message);
}

/** 품절인 상품 id. 꺼진 회사·칸 없음·빈 목록이면 빈 Set. */
export async function readSoldOutProductIds(companyId: string, productIds: readonly string[]): Promise<Set<string>> {
  const ids = Array.from(new Set(productIds.filter((id) => UUID.test(id))));
  if (!productSoldOutEnabled(companyId) || !ids.length) return new Set();
  try {
    const rows: Array<{ id: string }> = [];
    for (let i = 0; i < ids.length; i += 200) {
      rows.push(...await supabaseRequest<Array<{ id: string }>>(
        `product_catalog?company_id=eq.${enc(companyId)}&id=in.(${ids.slice(i, i + 200).join(",")})&sold_out_at=not.is.null&select=id&limit=200`));
    }
    return new Set(rows.map((row) => row.id));
  } catch (error) {
    if (missingColumn(error)) return new Set();
    throw error;
  }
}

/** 상품 관리 목록용: 회사의 품절 상품 id 전체(최대 2000). 기능이 꺼졌거나 칸이 없으면 null(화면에서 칸을 숨김). */
export async function listSoldOutProductIdsForAdmin(companyId: string): Promise<Set<string> | null> {
  if (!productSoldOutEnabled(companyId)) return null;
  try {
    const rows = await supabaseRequest<Array<{ id: string }>>(`product_catalog?company_id=eq.${enc(companyId)}&sold_out_at=not.is.null&select=id&limit=2000`);
    return new Set(rows.map((row) => row.id));
  } catch (error) {
    if (missingColumn(error)) return null;
    throw error;
  }
}

/** 품절 켜기·끄기(한 번에 1~50개). 저장된 상품 id 를 돌려준다. */
export async function setProductsSoldOut(companyId: string, ids: readonly string[], soldOut: boolean) {
  if (!ids.length || ids.length > 50 || !ids.every((id) => UUID.test(id))) throw new Error("상품을 1~50개 골라 주세요.");
  const rows = await supabaseRequest<Array<{ id: string }>>(
    `product_catalog?company_id=eq.${enc(companyId)}&id=in.(${ids.join(",")})&select=id`,
    { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ sold_out_at: soldOut ? new Date().toISOString() : null }) },
  );
  return rows.map((row) => row.id);
}

/**
 * 주문 접수 직전 확인: 품절 상품의 수량을 새로 담거나 늘린 줄. 주문 수정이면 원래 주문 수량까지는 그대로 둔다.
 * (품절 전에 받은 주문을 고치다가 막히지 않게.)
 */
export function soldOutViolations(lines: ReadonlyArray<{ productId: string; quantity: number }>, soldOut: ReadonlySet<string>, existing: ReadonlyMap<string, number> = new Map()) {
  const requested = new Map<string, number>();
  for (const line of lines) requested.set(line.productId, (requested.get(line.productId) ?? 0) + line.quantity);
  return Array.from(requested.entries()).filter(([id, quantity]) => soldOut.has(id) && quantity > (existing.get(id) ?? 0)).map(([id]) => id);
}
