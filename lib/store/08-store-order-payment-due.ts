import "server-only";

import { paymentDueRule, type PaymentDueRule } from "@/domains/order/payment-due";
import { isIsoDate } from "@/domains/shared/kst-date";
import { supabaseRequest } from "@/lib/store";
import { getStoreMemberContext } from "./07-store-member-context";

type Scope = { companyId: string; storeAccountId: string };
export type StoreOrderPaymentDue = { date: string; rule: PaymentDueRule };

/** Reads the first confirmed due-date snapshot for an order visible to the verified store member. */
export async function readStoreOrderPaymentDue(scope: Scope, orderId: string): Promise<StoreOrderPaymentDue | null> {
  const member = await getStoreMemberContext(scope);
  if (!member || member.companyId !== scope.companyId || member.storeAccountId !== scope.storeAccountId) return null;
  const company = encodeURIComponent(member.companyId), account = encodeURIComponent(member.storeAccountId);
  const stores = await supabaseRequest<Array<{ customer_id: string }>>(
    `store_accounts?select=customer_id&company_id=eq.${company}&id=eq.${account}&status=eq.active&business_status=in.(active,registration_pending)&limit=1`,
  );
  const customerId = stores[0]?.customer_id;
  if (!customerId) return null;
  const customer = encodeURIComponent(customerId), order = encodeURIComponent(orderId);
  const orders = await supabaseRequest<Array<{ id: string }>>(
    `store_orders?select=id&company_id=eq.${company}&customer_id=eq.${customer}&id=eq.${order}` +
    `&or=(store_account_id.eq.${account},store_account_id.is.null)&limit=1`,
  );
  if (!orders.length) return null;
  const documents = await supabaseRequest<Array<{ payment_due_date: string | null; payment_due_rule_snapshot: string | null }>>(
    `business_documents?select=payment_due_rule_snapshot,payment_due_date&company_id=eq.${company}&customer_id=eq.${customer}` +
    `&document_type=eq.sale&status=eq.confirmed&source_type=eq.order&source_key=eq.${encodeURIComponent(`order:${orderId}`)}` +
    "&order=confirmed_at.asc,id.asc&limit=1",
  );
  const row = documents[0];
  if (!row?.payment_due_rule_snapshot && !row?.payment_due_date) return null;
  const rule = paymentDueRule(row.payment_due_rule_snapshot);
  if (!rule || !row.payment_due_date || !isIsoDate(row.payment_due_date)) throw new Error("확정 전표의 결제 기한을 확인해 주세요.");
  return { date: row.payment_due_date, rule };
}
