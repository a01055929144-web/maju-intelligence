import "server-only";

import { summarizeStorePayments, type StorePaymentAllocation, type StorePaymentDocument, type StorePaymentOrder } from "@/domains/order/store-payment-status";
import { paymentDueRule } from "@/domains/order/payment-due";
import { storePaymentDueFallback } from "@/domains/order/store-payment-due-fallback";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { supabaseRequest } from "@/lib/store";
import { getStoreMemberContext } from "./07-store-member-context";

type Scope = { companyId: string; storeAccountId: string };
const pageSize = 500;
const chunks = <T,>(items: T[], size: number) => Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));

export function isStorePaymentStatusEnabled(companyId: string) {
  return isFeatureEnabled("STORE_PAYMENT_STATUS", companyId) &&
    (process.env.FEATURE_STORE_PAYMENT_STATUS_COMPANY_IDS || "").split(",").some(id => id.trim() === companyId);
}

export async function readStorePaymentStatus(scope: Scope, recentOrders: StorePaymentOrder[], now = new Date(), includeDueFallback = false) {
  if (!isStorePaymentStatusEnabled(scope.companyId) || !isFeatureEnabled("ERP_ORDER_DOCUMENTS", scope.companyId)) return null;
  const member = await getStoreMemberContext(scope);
  if (!member) return null;
  const company = encodeURIComponent(member.companyId), account = encodeURIComponent(member.storeAccountId);
  const stores = await supabaseRequest<Array<{ customer_id: string }>>(
    `store_accounts?select=customer_id&company_id=eq.${company}&id=eq.${account}&status=eq.active&limit=1`);
  const customerId = stores[0]?.customer_id;
  if (!customerId) return null;
  const customer = encodeURIComponent(customerId);
  const month = now.toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit" }).slice(0, 7);
  const [year, monthNumber] = month.split("-").map(Number);
  const start = new Date(Date.UTC(year, monthNumber - 1, 1) - 9 * 60 * 60_000).toISOString();
  const end = new Date(Date.UTC(year, monthNumber, 1) - 9 * 60 * 60_000).toISOString();
  const monthOrders: StorePaymentOrder[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const page = await supabaseRequest<StorePaymentOrder[]>(
      `store_orders?select=id,submitted_at,status,known_total,has_market_price&company_id=eq.${company}&customer_id=eq.${customer}` +
      `&or=(store_account_id.eq.${account},store_account_id.is.null)&submitted_at=gte.${encodeURIComponent(start)}` +
      `&submitted_at=lt.${encodeURIComponent(end)}&order=submitted_at.asc,id.asc&limit=${pageSize}&offset=${offset}`);
    monthOrders.push(...page);
    if (page.length < pageSize) break;
  }
  const allIds = Array.from(new Set([...monthOrders, ...recentOrders].map(order => order.id)));
  const documents = (await Promise.all(chunks(allIds, 80).map(ids => supabaseRequest<StorePaymentDocument[]>(
      `business_documents?select=id,source_key,document_number,total_amount,payment_due_date&company_id=eq.${company}&customer_id=eq.${customer}` +
    `&document_type=eq.sale&status=eq.confirmed&source_type=eq.order&source_key=in.(${ids.map(id => encodeURIComponent(`order:${id}`)).join(",")})`)))).flat();
  const allocations = (await Promise.all(chunks(documents, 80).map(group => supabaseRequest<StorePaymentAllocation[]>(
    `business_document_payment_allocations?select=document_id,allocated_amount&company_id=eq.${company}` +
    `&document_id=in.(${group.map(document => encodeURIComponent(document.id)).join(",")})`)))).flat();
  const summary = summarizeStorePayments(monthOrders, recentOrders, documents, allocations);
  if (!includeDueFallback) return { month, ...summary };
  const listedDatesKnown = summary.orders.every(order => order.unpaid <= 0 || order.paymentDueDate);
  if (listedDatesKnown && (summary.unpaidTotal <= 0 || summary.paymentDueDate)) return { month, ...summary };
  const [customerRules, settings] = await Promise.all([
    supabaseRequest<Array<{ payment_due_rule: string | null }>>(
      `store_order_customer_rules?select=payment_due_rule&company_id=eq.${company}&customer_id=eq.${customer}&limit=1`),
    supabaseRequest<Array<{ payment_due_rule: string | null }>>(
      `store_order_settings?select=payment_due_rule&company_id=eq.${company}&limit=1`),
  ]);
  const rule = paymentDueRule(customerRules[0]?.payment_due_rule ?? settings[0]?.payment_due_rule);
  if (!rule) return { month, ...summary };
  const fallback = storePaymentDueFallback(summary.orders, [...monthOrders, ...recentOrders], rule);
  const payableMonthRows = summarizeStorePayments(monthOrders, monthOrders, documents, allocations).orders;
  const dueDate = summary.paymentDueDate ?? storePaymentDueFallback(payableMonthRows, monthOrders, rule).paymentDueDate;
  return { month, ...summary, orders: fallback.rows, paymentDueDate: dueDate };
}
