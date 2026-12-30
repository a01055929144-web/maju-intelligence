import { effectiveCutoff } from "@/domains/order/effective-cutoff";
import { kstDateTime } from "@/domains/order/order-rules";
import { readRouteOrderConfirmationMap } from "@/domains/route/read";
import { buildFulfillmentLines, resolveFulfillmentOverview } from "@/domains/order/fulfillment";
import { orderLineRequestText } from "@/domains/order/order-line-request";
import { listProductCatalogForAdmin } from "@/lib/product-catalog-admin";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { supabaseRequest } from "@/lib/store";

type OrderRow = { id: string; customer_id: string; delivery_date: string; request_memo: string; store_order_lines: Array<{ product_id: string; product_name: string; specification: string; sales_unit: string; quantity: number; is_market_price: boolean; line_memo: string | null; memo_tags: string[] | null }> };
type CustomerRow = { id: string; customer_name: string; delivery_territory_id: string | null; delivery_manager: string | null; delivery_vehicle: string | null };
type ImportedRow = { id: string; batch_id: string; customer_id: string; product_key: string | null; product_name: string; specification: string | null; quantity: number; unit: string | null; memo: string | null };

// This is the company close for the selected dispatch, not an individual product deadline.
// A missing setting must not prevent dispatch or create an artificial closing time.
async function todayClose(company: string, date: string, now: Date) {
  const [rule] = await supabaseRequest<Array<{ cutoff_days_before: number; cutoff_time: string }>>(
    `store_order_settings?company_id=eq.${company}&select=cutoff_days_before,cutoff_time&limit=1`);
  if (!rule?.cutoff_time) return null;
  const { date: today, time } = kstDateTime(now);
  const clock = rule.cutoff_time.slice(0, 5);
  if (time < clock || ![0, 1, 2].includes(rule.cutoff_days_before)) return null;
  const target = new Date(today + "T00:00:00Z");
  target.setUTCDate(target.getUTCDate() + rule.cutoff_days_before);
  if (date !== target.toISOString().slice(0, 10)) return null;
  // An order already exists for this day. Use the common time even for an exception delivery.
  const cutoff = effectiveCutoff({
    cutoffDaysBefore: rule.cutoff_days_before, cutoffTime: clock, weekdays: [target.getUTCDay()],
  }, null, null, null, date);
  return cutoff?.cutoffAtKst;
}

export async function readOrderFulfillmentOverview(companyId: string, selectedDate?: string, now = new Date()) {
  const today = kstDateTime(now).date;
  const rows = await supabaseRequest<Array<{ delivery_date: string; status: "submitted" | "received"; submitted_at: string; needs_reconfirm?: boolean }>>(
    `store_orders?company_id=eq.${encodeURIComponent(companyId)}&delivery_date=gte.${today}&status=in.(submitted,received)&select=delivery_date,status,needs_reconfirm,submitted_at&order=delivery_date.asc&limit=5000`
  );
  const overview = resolveFulfillmentOverview(rows.map((row) => ({ deliveryDate: row.delivery_date, status: row.status, needsReconfirm: row.needs_reconfirm })), today, selectedDate);
  if (!overview.confirmedCount && !overview.needsConfirmationCount) return overview;
  const cutoff = await todayClose(encodeURIComponent(companyId), overview.deliveryDate, now).catch(() => null);
  if (!cutoff) return overview;
  const start = Date.parse(cutoff);
  const late = rows.filter(row => {
    if (row.delivery_date !== overview.deliveryDate) return false;
    const submitted = Date.parse(row.submitted_at);
    return submitted >= start && submitted <= now.getTime();
  });
  return late.length ? { ...overview, afterCutoffCount: late.length } : overview;
}

export async function readOrderFulfillment(companyId: string, deliveryDate: string) {
  const company = encodeURIComponent(companyId);
  const [orders, catalog, imported] = await Promise.all([
    supabaseRequest<OrderRow[]>(`store_orders?company_id=eq.${company}&delivery_date=eq.${deliveryDate}&status=eq.received&select=id,customer_id,delivery_date,request_memo,store_order_lines(product_id,product_name,specification,sales_unit,quantity,is_market_price,line_memo,memo_tags)&order=submitted_at.asc,id.asc&limit=1000`),
    listProductCatalogForAdmin(companyId),
    readConfirmedImportedLines(companyId, deliveryDate),
  ]);
  const customerIds = Array.from(new Set([...orders.map((order) => order.customer_id), ...imported.map((line) => line.customer_id)]));
  const customers = customerIds.length ? await supabaseRequest<CustomerRow[]>(`normalized_customers?company_id=eq.${company}&id=in.(${customerIds.join(",")})&select=id,customer_name,delivery_territory_id,delivery_manager,delivery_vehicle&limit=1000`) : [];
  const confirmations = customers.some((row) => row.delivery_manager?.trim())
    ? await readRouteOrderConfirmationMap(supabaseRequest, companyId, deliveryDate)
    : new Map<string, string[]>();
  function visitOrder(customerId: string, customer?: CustomerRow) {
    const driver = customer?.delivery_manager?.trim();
    const position = driver ? confirmations.get(driver)?.indexOf(customerId) : undefined;
    return { customerId, routePosition: position !== undefined && position >= 0 ? position + 1 : undefined };
  }
  const territoryIds = Array.from(new Set(customers.map((row) => row.delivery_territory_id).filter((id): id is string => Boolean(id))));
  const territories = territoryIds.length ? await supabaseRequest<Array<{ id: string; name: string }>>(`delivery_territories?company_id=eq.${company}&id=in.(${territoryIds.join(",")})&select=id,name&limit=500`) : [];
  const customerById = new Map(customers.map((row) => [row.id, row]));
  const territoryById = new Map(territories.map((row) => [row.id, row.name]));
  const productById = new Map(catalog.map((row) => [row.id, row]));
  const appLines = orders.flatMap((order) => {
    const customer = customerById.get(order.customer_id);
    return order.store_order_lines.map((line) => {
      const product = productById.get(line.product_id);
      return {
        ...visitOrder(order.customer_id, customer), orderId: order.id, customerName: customer?.customer_name || "이름 없는 매장", deliveryDate: order.delivery_date,
        territory: (customer?.delivery_territory_id && territoryById.get(customer.delivery_territory_id)) || "권역 미배정",
        vehicle: customer?.delivery_vehicle || "호차 미배정", requestMemo: [order.request_memo, orderLineRequestText({ memo: line.line_memo ?? "", memoTags: line.memo_tags ?? [] })].filter(Boolean).join(" · "),
        productId: line.product_id, productName: line.product_name, specification: line.specification, unit: line.sales_unit,
        quantity: Number(line.quantity), marketPrice: line.is_market_price, trackingEnabled: product?.trackingEnabled,
        supplierNames: product?.supplierNames || [], storageLocation: undefined,
      };
    });
  });
  const excelLines = imported.map((line) => {
    const customer = customerById.get(line.customer_id);
    return {
      ...visitOrder(line.customer_id, customer), orderId: `excel:${line.batch_id}:${line.id}`, customerName: customer?.customer_name || "이름 없는 매장", deliveryDate,
      territory: (customer?.delivery_territory_id && territoryById.get(customer.delivery_territory_id)) || "권역 미배정",
      vehicle: customer?.delivery_vehicle || "호차 미배정", requestMemo: line.memo || "", source: "excel" as const,
      productId: line.product_key || `excel:${line.product_name}:${line.specification || ""}:${line.unit || ""}`,
      productName: line.product_name, specification: line.specification || "", unit: line.unit || "", quantity: Number(line.quantity),
      marketPrice: false, trackingEnabled: false, supplierNames: [], storageLocation: undefined,
    };
  });
  return buildFulfillmentLines([...appLines, ...excelLines]);
}

async function readConfirmedImportedLines(companyId: string, deliveryDate: string) {
  if (!isFeatureEnabled("DELIVERY_ROUTE_IMPORT", companyId)) return [];
  const company = encodeURIComponent(companyId);
  const batches = await supabaseRequest<Array<{ id: string }>>(`delivery_route_import_batches?company_id=eq.${company}&delivery_date=eq.${deliveryDate}&status=eq.confirmed&route_applied=eq.true&select=id&limit=100`);
  if (!batches.length) return [];
  return supabaseRequest<ImportedRow[]>(`delivery_route_import_rows?company_id=eq.${company}&batch_id=in.(${batches.map((batch) => batch.id).join(",")})&delivery_date=eq.${deliveryDate}&match_status=eq.matched&document_summary_only=eq.false&customer_id=not.is.null&product_name=not.is.null&quantity=gt.0&select=id,batch_id,customer_id,product_key,product_name,specification,quantity,unit,memo&order=batch_id.asc,row_number.asc&limit=5000`);
}
