import { NextRequest, NextResponse } from "next/server";
import { parseCustomerFixedItems, saveCustomerFixedItems } from "@/application/storefront/save-customer-fixed-items";
import { catalogDisplaySpec } from "@/domains/pricing/document";
import { customerErpCode } from "@/domains/product/customer-erp-code";
import { getRequestAuthScope, scopeHasCapability } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { supabaseRequest } from "@/lib/store";

// S4: 고객사가 매장별 고정 품목을 정한다(거래처 상세 탭). 기본 OFF + 회사 allowlist(CUSTOMER_FIXED_ITEMS).
export const dynamic = "force-dynamic";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const json = (body: unknown, status = 200) => NextResponse.json(body, { headers: { "Cache-Control": "private, no-store" }, status });

async function authorize(request: NextRequest, companyId?: string) {
  const scope = await getRequestAuthScope(request, companyId);
  if (!scope.ok || !scope.companyId) return { error: json({ message: "로그인이 필요합니다." }, 401) };
  if (!isFeatureEnabled("CUSTOMER_FIXED_ITEMS", scope.companyId)) return { error: json({ message: "사용할 수 없는 기능입니다." }, 404) };
  if (!scopeHasCapability(scope, "manage_customers")) return { error: json({ message: "고정 품목을 관리할 권한이 없습니다." }, 403) };
  return { companyId: scope.companyId };
}

type Pref = { product_id: string; default_quantity: number | null; is_hidden: boolean };
type Product = { id: string; product_code: string | null; canonical_name: string | null; purchase_product_name: string | null; sales_product_name: string | null;
  sales_spec: string | null; spec_value: number | null; spec_unit: string | null; sales_unit: string | null; is_active: boolean };

/** customerId 없이 부르면 "이 회사에 켜져 있는가"만 답한다(탭을 보일지 정할 때). */
export async function GET(request: NextRequest) {
  const auth = await authorize(request, request.nextUrl.searchParams.get("companyId") || undefined);
  if ("error" in auth) return auth.error;
  const customerId = request.nextUrl.searchParams.get("customerId");
  if (!customerId) return json({ enabled: true });
  if (!uuid.test(customerId)) return json({ message: "거래처를 다시 골라 주세요." }, 400);
  const company = encodeURIComponent(auth.companyId);
  try {
    const prefs = await supabaseRequest<Pref[]>(
      `store_product_preferences?company_id=eq.${company}&customer_id=eq.${customerId}&sort_order=not.is.null&select=product_id,default_quantity,is_hidden&order=sort_order.asc&limit=200`);
    const products = prefs.length ? await supabaseRequest<Product[]>(
      `product_catalog?company_id=eq.${company}&id=in.(${prefs.map(row => row.product_id).join(",")})&select=id,product_code,canonical_name,purchase_product_name,sales_product_name,sales_spec,spec_value,spec_unit,sales_unit,is_active`) : [];
    const byId = new Map(products.map(product => [product.id, product]));
    return json({ items: prefs.map(pref => {
      const product = byId.get(pref.product_id);
      return {
        productId: pref.product_id, defaultQuantity: pref.default_quantity === null ? null : Number(pref.default_quantity), hiddenByStore: pref.is_hidden,
        name: (product?.sales_product_name || product?.canonical_name || product?.purchase_product_name || "이름 없는 상품").trim(),
        code: customerErpCode(product?.product_code ?? null), spec: product ? catalogDisplaySpec(product) : "", unit: product?.sales_unit || "",
        inactive: !product?.is_active
      };
    }) });
  } catch (error) {
    console.error("customer fixed items read failed", error);
    return json({ message: "고정 품목을 불러오지 못했습니다." }, 503);
  }
}

export async function PUT(request: NextRequest) {
  const body = await request.json().catch(() => null) as { companyId?: string; customerId?: string; items?: unknown } | null;
  const auth = await authorize(request, body?.companyId);
  if ("error" in auth) return auth.error;
  if (request.headers.get("origin") !== new URL(request.url).origin) return json({ message: "같은 화면에서 다시 시도해 주세요." }, 403);
  const items = parseCustomerFixedItems(body?.items);
  if (!uuid.test(body?.customerId || "") || !items) return json({ message: "품목과 기본 수량을 확인해 주세요(수량은 소수 3자리까지, 최대 100품목)." }, 400);
  try {
    await saveCustomerFixedItems({ companyId: auth.companyId, customerId: body!.customerId!, items });
    return json({ saved: true });
  } catch (error) {
    const text = error instanceof Error ? error.message : "";
    if (text.includes("customer_fixed_items_store_not_found")) return json({ message: "거래처를 찾을 수 없습니다." }, 404);
    if (text.includes("customer_fixed_items_product_not_found")) return json({ message: "판매 중지된 상품이 있습니다. 빼고 다시 저장해 주세요." }, 409);
    console.error("customer fixed items save failed", error);
    return json({ message: "고정 품목을 저장하지 못했습니다." }, 503);
  }
}
