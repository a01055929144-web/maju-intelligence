import { supabaseRequest } from "../../lib/store";
import type { FirstOrderSummary } from "../../domains/order/new-store-review";

type Row = { id: string; store_account_id: string | null; customer_id: string | null; status: string; known_total: number | null; submitted_at: string;
  lines?: Array<{ product_name: string; specification: string | null; quantity: number }> };

/** R32 FO-5: 확인 대기 매장마다 가장 먼저 들어온 주문 요약(읽기 전용, 이 회사 것만). 매장마다 limit=1로 읽어 주문이 쌓여도 누락되지 않는다. */
export async function readNewStoreFirstOrders(companyId: string, stores: ReadonlyArray<{ storeAccountId: string; customerId: string }>) {
  const result: Record<string, FirstOrderSummary> = {};
  const q = encodeURIComponent;
  const select = "id,store_account_id,customer_id,status,known_total,submitted_at,lines:store_order_lines!store_order_lines_order_fk(product_name,specification,quantity)";
  await Promise.all(stores.map(async (store) => {
    // 빈 ID는 조회에서 뺀다(빈 값이 섞인 in/eq 조건은 PostgREST 오류).
    const keys = [store.storeAccountId && `store_account_id.eq.${q(store.storeAccountId)}`, store.customerId && `customer_id.eq.${q(store.customerId)}`].filter(Boolean);
    if (!keys.length) return;
    const [order] = await supabaseRequest<Row[]>(`store_orders?company_id=eq.${q(companyId)}&or=(${keys.join(",")})&status=neq.cancelled&select=${select}&order=submitted_at.asc&limit=1`).catch(() => []);
    if (order) result[store.storeAccountId] = { orderId: order.id, submittedAt: order.submitted_at, status: order.status, total: order.known_total,
      itemCount: order.lines?.length ?? 0, lines: (order.lines ?? []).map((line) => ({ name: line.product_name, spec: line.specification ?? "", quantity: line.quantity })) };
  }));
  return result;
}
