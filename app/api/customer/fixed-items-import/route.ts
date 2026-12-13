import { NextRequest, NextResponse } from "next/server";
import { saveCustomerFixedItems } from "@/application/storefront/save-customer-fixed-items";
import { canManagePriceSheets } from "@/domains/pricing/access";
import { validateFixedItemImport, type FixedItemImportRow } from "@/domains/store/fixed-items-import";
import { getRequestAuthScope } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { supabaseRequest } from "@/lib/store";

const headers = { "Cache-Control": "no-store" };

async function authorize(request: NextRequest) {
  const auth = await getRequestAuthScope(request);
  if (!auth.ok || !auth.companyId || !auth.customerSession) return NextResponse.json({ message: "고객사 로그인이 필요합니다." }, { status: 401, headers });
  if (!isFeatureEnabled("CUSTOMER_FIXED_ITEMS", auth.companyId)) return NextResponse.json({ message: "Not found" }, { status: 404, headers });
  if (!canManagePriceSheets(auth.customerSession)) return NextResponse.json({ message: "고정 품목을 바꿀 권한이 없습니다." }, { status: 403, headers });
  return auth;
}

export async function PUT(request: NextRequest) {
  const auth = await authorize(request);
  if (auth instanceof NextResponse) return auth;
  const body = await request.json().catch(() => null) as { rows?: FixedItemImportRow[] } | null;
  if (!Array.isArray(body?.rows) || body.rows.length === 0 || body.rows.length > 5000) return NextResponse.json({ message: "업로드 행을 확인해 주세요." }, { status: 400, headers });
  try {
    const company = encodeURIComponent(auth.companyId!);
    const [customers, products] = await Promise.all([
      supabaseRequest<Array<{ id: string; customer_name: string }>>(`normalized_customers?company_id=eq.${company}&duplicate_of=is.null&select=id,customer_name&limit=5000`),
      supabaseRequest<Array<{ id: string; product_code: string | null }>>(`product_catalog?company_id=eq.${company}&is_active=eq.true&select=id,product_code&limit=5000`),
    ]);
    const checked = validateFixedItemImport(body.rows, {
      companyName: auth.customerSession.companyName || "",
      customers: customers.map(item => ({ id: item.id, name: item.customer_name })),
      products: products.map(item => ({ id: item.id, code: item.product_code || "" })),
    });
    if (checked.issues.length) return NextResponse.json({ issues: checked.issues, message: "고칠 행이 있습니다." }, { status: 400, headers });
    for (const group of checked.groups) await saveCustomerFixedItems({ companyId: auth.companyId!, customerId: group.customerId, items: group.items });
    return NextResponse.json({ savedStores: checked.groups.length, savedItems: checked.groups.reduce((sum, group) => sum + group.items.length, 0) }, { headers });
  } catch {
    return NextResponse.json({ message: "고정 품목을 저장하지 못했습니다. 저장 결과를 확인한 뒤 다시 시도해 주세요." }, { status: 500, headers });
  }
}
