import { NextResponse } from "next/server";
import { gateByPermission } from "@/domains/organization/permission-gate";
import { getCustomerSession } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { supabaseRequest } from "@/lib/store";

type Row = { id: string; notification_type: "delivery_partial" | "delivery_problem" | "delivery_quantity_difference"; customer_id: string | null; after_values: { reason_code?: string }; created_at: string };

export async function GET() {
  const session = await getCustomerSession();
  if (!session || !gateByPermission(session, "orders_fulfillment", ["owner", "manager", "sales"].includes(session.workspaceRole || ""), process.env.ROLE_PERMISSIONS_ENABLED === "true"))
    return NextResponse.json({ message: "주문을 볼 권한이 없습니다." }, { status: 403 });
  if (!isFeatureEnabled("COMPANY_MOBILE_V1", session.companyId)) return NextResponse.json({ message: "Not found" }, { status: 404 });
  const rows = await supabaseRequest<Row[]>(`company_notifications?select=id,notification_type,customer_id,after_values,created_at` +
    `&company_id=eq.${encodeURIComponent(session.companyId)}&notification_type=in.(delivery_partial,delivery_problem,delivery_quantity_difference)&processed_at=is.null&order=created_at.desc&limit=20`);
  const customerIds = Array.from(new Set(rows.map((row) => row.customer_id).filter((id): id is string => Boolean(id))));
  const customers = customerIds.length ? await supabaseRequest<Array<{ id: string; customer_name: string }>>(
    `normalized_customers?company_id=eq.${encodeURIComponent(session.companyId)}&id=in.(${customerIds.join(",")})&select=id,customer_name`
  ) : [];
  const names = new Map(customers.map((customer) => [customer.id, customer.customer_name]));
  return NextResponse.json({ items: rows.map((row) => ({ id: row.id, type: row.notification_type,
    customerId: row.customer_id, customerName: row.customer_id ? names.get(row.customer_id) || "거래처 확인 필요" : "거래처 확인 필요",
    reasonCode: row.after_values.reason_code || null, createdAt: row.created_at })) }, { headers: { "Cache-Control": "no-store" } });
}
