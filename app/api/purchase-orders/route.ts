import { NextRequest, NextResponse } from "next/server";
import { getRequestAuthScope } from "@/lib/auth";
import { canManagePriceSheets } from "@/domains/pricing/access";
import { orderFulfillmentEnabled } from "@/lib/order-fulfillment-feature";
import { purchaseOrdersEnabled } from "@/lib/purchase-orders-feature";
import { listProductSupplierDirectory } from "@/lib/product-suppliers";
import { supabaseRequest } from "@/lib/store";

const off = () => NextResponse.json({ enabled: false }, { status: 404 });
export async function POST(request: NextRequest) {
  const auth = await getRequestAuthScope(request);
  if (!auth.ok || !auth.customerSession || !canManagePriceSheets(auth.customerSession)) return off();
  const companyId = auth.customerSession.companyId;
  if (!purchaseOrdersEnabled(companyId) || !orderFulfillmentEnabled(companyId)) return off();
  const input = await request.json().catch(() => null);
  if (!input || !/^\d{4}-\d{2}-\d{2}$/.test(input.date) || typeof input.supplier !== "string") return off();
  try {
    const { suppliers, products } = await listProductSupplierDirectory(companyId);
    const matches = suppliers.filter(s => s.name === input.supplier);
    if (matches.length !== 1) return NextResponse.json({ message: "매입처 이름과 중복 등록을 확인하세요." }, { status: 409 });
    const supplierId = matches[0].id;
    const scope = "company_id=eq." + encodeURIComponent(companyId) + "&supplier_id=eq." + encodeURIComponent(supplierId);
    const sourceKey = "fulfillment:" + input.date;
    if (input.action === "load") {
      type Order = { id: string; status: string; revision: number; order_date: string };
      const [order] = await supabaseRequest<Order[]>(`purchase_orders?select=id,status,revision,order_date&${scope}&source_type=eq.supplier_order&source_key=eq.${sourceKey}&limit=1`);
      const lines = order ? await supabaseRequest(`purchase_order_lines?select=supplier_product_id,quantity,unit_price,unit&${scope}&purchase_order_id=eq.${order.id}&order=line_no`) : [];
      const choices = products.filter(p => p.supplierId === supplierId).map(p => ({
        id: p.id, catalog: p.matchedCatalogId, name: p.rawName, unit: p.rawUnit, price: p.costConfirmed ? p.latestCost : null,
      }));
      return NextResponse.json({ order, lines, choices });
    }
    if (!["save", "confirm"].includes(input.action) || !Array.isArray(input.lines) || !input.lines.length) return off();
    const result = await supabaseRequest("rpc/save_purchase_order", { method: "POST", body: JSON.stringify({
      p_company_id: companyId, p_actor_name: auth.customerSession.name, p_order_id: input.id,
      p_expected_revision: input.revision, p_action: input.action,
      p_header: { supplierId, orderDate: input.orderDate, expectedReceiptDate: input.date, sourceType: "supplier_order", sourceKey, memo: "" },
      p_lines: input.lines,
    }) });
    return NextResponse.json(result);
  } catch (error) {
    if (/PGRST202|PGRST205|42P01|42883|does not exist|schema cache/i.test(String(error))) return off();
    return NextResponse.json({ message: "발주서를 확인하지 못했습니다. 새로고침 후 최신 수량과 단가를 확인하세요." }, { status: 409 });
  }
}
