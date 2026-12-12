import { NextResponse } from "next/server";
import { gateByPermission } from "@/domains/organization/permission-gate";
import { getCustomerSession } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { supabaseRequest } from "@/lib/store";

type Row = { id: string; notification_type: "delivery_partial" | "delivery_problem" | "delivery_quantity_difference"; customer_id: string | null; order_id: string | null; after_values: { reason_code?: string }; created_at: string };

export async function GET() {
  const session = await getCustomerSession();
  if (!session || !gateByPermission(session, "orders_fulfillment", ["owner", "manager", "sales"].includes(session.workspaceRole || ""), process.env.ROLE_PERMISSIONS_ENABLED === "true"))
    return NextResponse.json({ message: "주문을 볼 권한이 없습니다." }, { status: 403 });
  if (!isFeatureEnabled("COMPANY_MOBILE_V1", session.companyId)) return NextResponse.json({ message: "Not found" }, { status: 404 });
  const rows = await supabaseRequest<Row[]>(`company_notifications?select=id,notification_type,customer_id,order_id,after_values,created_at` +
    `&company_id=eq.${encodeURIComponent(session.companyId)}&notification_type=in.(delivery_partial,delivery_problem,delivery_quantity_difference)&processed_at=is.null&order=created_at.desc&limit=20`);
  const customerIds = Array.from(new Set(rows.map((row) => row.customer_id).filter((id): id is string => Boolean(id))));
  const orderIds = Array.from(new Set(rows.filter((row) => row.notification_type === "delivery_quantity_difference").map((row) => row.order_id).filter((id): id is string => Boolean(id))));
  const customers = customerIds.length ? await supabaseRequest<Array<{ id: string; customer_name: string }>>(
    `normalized_customers?company_id=eq.${encodeURIComponent(session.companyId)}&id=in.(${customerIds.join(",")})&select=id,customer_name`
  ) : [];
  const orders = orderIds.length ? await supabaseRequest<Array<{ id: string }>>(
    `store_orders?company_id=eq.${encodeURIComponent(session.companyId)}&id=in.(${orderIds.join(",")})&select=id`
  ) : [];
  const names = new Map(customers.map((customer) => [customer.id, customer.customer_name]));
  const allowedOrderIds = new Set(orders.map((order) => order.id));
  return NextResponse.json({ items: rows.map((row) => ({ id: row.id, type: row.notification_type,
    customerId: row.customer_id, customerName: row.customer_id ? names.get(row.customer_id) || "거래처 확인 필요" : "거래처 확인 필요",
    orderId: row.notification_type === "delivery_quantity_difference" && row.order_id && allowedOrderIds.has(row.order_id) ? row.order_id : null,
    reasonCode: row.after_values.reason_code || null, createdAt: row.created_at })) }, { headers: { "Cache-Control": "no-store" } });
}
