import { supabaseRequest } from "../../lib/store";
import type { FirstOrderSummary } from "../../domains/order/new-store-review";

type Row = { id: string; store_account_id: string | null; customer_id: string | null; status: string; known_total: number | null; submitted_at: string;
  lines?: Array<{ product_name: string; specification: string | null; quantity: number }> };

/** R32 FO-5: 확인 대기 매장마다 가장 먼저 들어온 주문 요약(읽기 전용, 이 회사 것만). */
export async function readNewStoreFirstOrders(companyId: string, stores: ReadonlyArray<{ storeAccountId: string; customerId: string }>) {
  const result: Record<string, FirstOrderSummary> = {};
  if (!stores.length) return result;
  const q = encodeURIComponent;
  const accounts = stores.map((store) => q(store.storeAccountId)).join(","), customers = stores.map((store) => q(store.customerId)).join(",");
  const rows = await supabaseRequest<Row[]>(
    `store_orders?company_id=eq.${q(companyId)}&or=(store_account_id.in.(${accounts}),customer_id.in.(${customers}))&status=neq.cancelled` +
    "&select=id,store_account_id,customer_id,status,known_total,submitted_at,lines:store_order_lines!store_order_lines_order_fk(product_name,specification,quantity)&order=submitted_at.asc&limit=200");
  for (const store of stores) {
    const order = rows.find((row) => row.store_account_id === store.storeAccountId || row.customer_id === store.customerId);
    if (order) result[store.storeAccountId] = { orderId: order.id, submittedAt: order.submitted_at, status: order.status, total: order.known_total,
      itemCount: order.lines?.length ?? 0, lines: (order.lines ?? []).map((line) => ({ name: line.product_name, spec: line.specification ?? "", quantity: line.quantity })) };
  }
  return result;
}
