import { NextRequest, NextResponse } from "next/server";
import { saveCustomerFixedItems } from "@/application/storefront/save-customer-fixed-items";
import { canManagePriceSheets } from "@/domains/pricing/access";
import { validateFixedItemImport, type FixedItemImportRow } from "@/domains/store/fixed-items-import";
import { getRequestAuthScope } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { supabaseRequest } from "@/lib/store";

const headers = { "Cache-Control": "no-store" };
const REFERENCE_PAGE_SIZE = 1000;
const REFERENCE_LIMIT = 20000;

class ReferenceLimitError extends Error {}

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
  const body = await request.json().catch(() => null) as { rows?: FixedItemImportRow[]; completedCustomerIds?: string[] } | null;
  if (!Array.isArray(body?.rows) || body.rows.length === 0 || body.rows.length > 5000) return NextResponse.json({ message: "업로드 행을 확인해 주세요." }, { status: 400, headers });
  try {
    const company = encodeURIComponent(auth.companyId!);
    const [customers, products] = await Promise.all([
      loadAll<{ id: string; customer_name: string }>(`normalized_customers?company_id=eq.${company}&duplicate_of=is.null&select=id,customer_name&order=id`),
      loadAll<{ id: string; product_code: string | null }>(`product_catalog?company_id=eq.${company}&is_active=eq.true&select=id,product_code&order=id`),
    ]);
    const checked = validateFixedItemImport(body.rows, {
      companyName: auth.customerSession.companyName || "",
      customers: customers.map(item => ({ id: item.id, name: item.customer_name })),
      products: products.map(item => ({ id: item.id, code: item.product_code || "" })),
    });
    if (checked.issues.length) return NextResponse.json({ issues: checked.issues, message: "고칠 행이 있습니다." }, { status: 400, headers });
    const completedIds = new Set(Array.isArray(body.completedCustomerIds) ? body.completedCustomerIds : []);
    if (Array.from(completedIds).some(id => !checked.groups.some(group => group.customerId === id))) return NextResponse.json({ message: "이전 저장 범위를 확인할 수 없습니다. 파일을 다시 검수해 주세요." }, { status: 400, headers });
    const remaining = checked.groups.filter(group => !completedIds.has(group.customerId));
    const completed = [];
    for (let index = 0; index < remaining.length; index += 1) {
      const group = remaining[index];
      try {
        await saveCustomerFixedItems({ companyId: auth.companyId!, customerId: group.customerId, items: group.items });
        completed.push(group);
        completedIds.add(group.customerId);
      } catch {
        return NextResponse.json({
          completedCustomerIds: Array.from(completedIds),
          completedStores: checked.groups.filter(item => completedIds.has(item.customerId)).map(item => ({ id: item.customerId, name: item.customerName, itemCount: item.items.length })),
          failedStore: { id: group.customerId, name: group.customerName, itemCount: group.items.length },
          pendingStores: remaining.slice(index + 1).map(item => ({ id: item.customerId, name: item.customerName, itemCount: item.items.length })),
          message: `${group.customerName} 저장에서 멈췄습니다. 완료된 매장은 유지하고 실패·미시도 매장만 다시 저장할 수 있습니다.`,
        }, { status: 500, headers });
      }
    }
    return NextResponse.json({ completedCustomerIds: Array.from(completedIds), savedStores: completed.length, skippedStores: checked.groups.length - remaining.length, savedItems: completed.reduce((sum, group) => sum + group.items.length, 0) }, { headers });
  } catch (error) {
    if (error instanceof ReferenceLimitError) return NextResponse.json({ message: "매장 또는 상품이 20,000개를 넘어 유일성을 안전하게 확인할 수 없습니다." }, { status: 409, headers });
    return NextResponse.json({ message: "고정 품목을 저장하지 못했습니다. 저장 결과를 확인한 뒤 다시 시도해 주세요." }, { status: 500, headers });
  }
}

async function loadAll<T>(path: string) {
  const result: T[] = [];
  for (let offset = 0; ; offset += REFERENCE_PAGE_SIZE) {
    const page = await supabaseRequest<T[]>(`${path}&limit=${REFERENCE_PAGE_SIZE}&offset=${offset}`);
    if (result.length + page.length > REFERENCE_LIMIT) throw new ReferenceLimitError();
    result.push(...page);
    if (page.length < REFERENCE_PAGE_SIZE) return result;
    if (result.length === REFERENCE_LIMIT) {
      const overflow = await supabaseRequest<T[]>(`${path}&limit=1&offset=${REFERENCE_LIMIT}`);
      if (overflow.length) throw new ReferenceLimitError();
      return result;
    }
  }
}
