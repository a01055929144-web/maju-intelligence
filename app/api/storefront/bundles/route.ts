import { NextRequest, NextResponse } from "next/server";
import { isId } from "@/domains/pricing/document";
import { parseStoreBundlesInput, type StoreOrderBundle } from "@/domains/order/store-order-bundles";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { readStorefront } from "@/lib/pricing/storefront";
import { getStoreOrderMemberContextForCompany } from "@/lib/store/07-store-member-context";
import { supabaseRequest } from "@/lib/store";

// 12/21 매장 "내 묶음" 읽기(POST)·저장(PUT). 이 매장 구성원으로 로그인해야 하고, STORE_ORDER_BUNDLES 회사만.
export const dynamic = "force-dynamic";

type BundleRow = { id: string; name: string; sort_order: number; store_order_bundle_items: Array<{ product_id: string; sort_order: number }> };
const noStore = { "Cache-Control": "no-store" };

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try { return new URL(origin).host.toLowerCase() === (request.headers.get("host") || request.nextUrl.host).toLowerCase(); }
  catch { return false; }
}

async function scope(token: unknown) {
  if (typeof token !== "string" || token.length > 200) return null;
  const store = await readStorefront(token);
  if (!store || !isFeatureEnabled("STORE_ORDER_BUNDLES", store.companyId)) return null;
  const member = await getStoreOrderMemberContextForCompany(store.companyId);
  if (!member || member.status !== "active" || member.companyId !== store.companyId || member.customerId !== store.customerId ||
    !isId(member.storeAccountId) || !["owner", "manager", "staff"].includes(member.role)) return null;
  return store;
}

async function readBundles(companyId: string, customerId: string): Promise<StoreOrderBundle[]> {
  const rows = await supabaseRequest<BundleRow[]>(
    `store_order_bundles?company_id=eq.${encodeURIComponent(companyId)}&customer_id=eq.${encodeURIComponent(customerId)}` +
    "&select=id,name,sort_order,store_order_bundle_items(product_id,sort_order)&order=sort_order.asc&limit=20");
  return rows.map(row => ({ id: row.id, name: row.name,
    productIds: [...row.store_order_bundle_items].sort((a, b) => a.sort_order - b.sort_order).map(item => item.product_id) }));
}

const forbidden = () => NextResponse.json({ message: "이 매장의 구성원으로 로그인한 뒤 이용해 주세요." }, { status: 403, headers: noStore });

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return NextResponse.json({ message: "같은 화면에서 다시 시도해 주세요." }, { status: 403 });
  try {
    const body = await request.json() as { token?: unknown };
    const store = await scope(body.token);
    if (!store) return forbidden();
    return NextResponse.json({ bundles: await readBundles(store.companyId, store.customerId) }, { headers: noStore });
  } catch { return NextResponse.json({ message: "내 묶음을 불러오지 못했습니다." }, { status: 500, headers: noStore }); }
}

export async function PUT(request: NextRequest) {
  if (!sameOrigin(request)) return NextResponse.json({ message: "같은 화면에서 다시 시도해 주세요." }, { status: 403 });
  try {
    const body = await request.json() as { token?: unknown; bundles?: unknown };
    const bundles = parseStoreBundlesInput(body.bundles);
    if (!bundles) return NextResponse.json({ message: "묶음 이름과 품목을 확인해 주세요." }, { status: 400, headers: noStore });
    const store = await scope(body.token);
    if (!store) return forbidden();
    await supabaseRequest("rpc/save_store_order_bundles_v1", { method: "POST", body: JSON.stringify({
      p_company: store.companyId, p_customer: store.customerId, p_bundles: bundles.map(({ name, productIds }) => ({ name, productIds })) }) });
    return NextResponse.json({ bundles: await readBundles(store.companyId, store.customerId) }, { headers: noStore });
  } catch (error) {
    const message = error instanceof Error && /store_order_bundles_product_not_found/.test(error.message)
      ? "지금 주문할 수 없는 품목이 들어 있습니다. 화면을 새로 고친 뒤 다시 저장해 주세요." : "내 묶음을 저장하지 못했습니다.";
    return NextResponse.json({ message }, { status: 409, headers: noStore });
  }
}
