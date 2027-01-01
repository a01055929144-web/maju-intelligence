import { readSoldOutProductIds } from "./product-sold-out";
import { koreaDay } from "@/domains/pricing/document";
import { priceOrNull, todayBaseOnly, type CatalogLine } from "@/domains/pricing/storefront-catalog";
import { allRows } from "../all-rows";
import { supabaseRequest } from "@/lib/store";

const PAGE = 50;
type Product = { id: string; canonical_name: string | null; purchase_product_name: string | null; sales_product_name: string | null; category: string | null; brand_name: string | null; sales_spec: string | null; sales_unit: string | null; order_pricing_mode: string | null; purchase_price_date: string | null; tax_type: string | null };
type Recent = { product_id: string; unit_price: number; document_date: string };

/** 12/15 매장 휴대폰: 분류 하나("농산" 또는 "농산 > 채소류")와 그 아래만. "미분류"는 분류 없는 품목. PostgREST or 값은 큰따옴표로 감싼다. */
export function catalogCategoryFilter(category: string | undefined) {
  const path = category?.trim();
  if (!path || path === "전체") return "";
  // 검색(q)이 이미 or=를 쓰므로 분류는 and=(or(...))로 따로 건다.
  if (path === "미분류") return `&and=${encodeURIComponent("(or(category.is.null,category.eq.))")}`;
  const quoted = (value: string) => `"${value.replace(/["\\]/g, "")}"`;
  return `&and=${encodeURIComponent(`(or(category.eq.${quoted(path)},category.like.${quoted(`${path} >*`)}))`)}`;
}

export async function readStorefrontCatalogPage(store: { companyId: string; customerId: string; marketPriceNotice: string }, page: number, q: string, priceSearch = false, receivedOnly = false, deliveryDate?: string, productIds?: string[], category?: string) {
  // U1: 가격·행사·계약단가는 "선택한 배송일" 기준(주문 저장과 같은 날짜). 시세 품목의 오늘 기준가만 오늘 기준.
  const company = store.companyId, customer = store.customerId, today = koreaDay(), priceDay = deliveryDate ?? today;
  // CX-149: 매장 홈 "받은 단가표 품목" 목록 — 받은 단가표에 있는 상품만 조회 단계에서 남긴다(가격은 아래에서 self_order_price_v2로만).
  // shortcut: id in (...)는 URL 길이 때문에 250개까지, 그보다 많은 단가표는 서버 쪽 페이지 함수로 옮길 때.
  const received = receivedOnly ? await supabaseRequest<Array<{ product_id: string; badge: string; ends_on: string | null }>>("rpc/received_document_products_v1", {
    method: "POST", body: JSON.stringify({ p_company: company, p_customer: customer, p_date: today }) }) : [];   // 받은 단가표 품목 목록은 오늘 기준(배송일 기준으로 하면 단가표가 끝난 날 배송은 0건이 된다). 가격만 배송일 기준.
  if (receivedOnly && !received.length) return { lines: [] as CatalogLine[], page, hasMore: false, marketPriceNotice: store.marketPriceNotice };
  const receivedBy = new Map(received.slice(0, 250).map(row => [row.product_id, row]));
  const filter = `company_id=eq.${company}&is_active=is.true${receivedOnly ? `&id=in.(${Array.from(receivedBy.keys()).join(",")})` : ""}${productIds?.length ? `&id=in.(${productIds.join(",")})` : ""}${q ? `&or=(${["canonical_name", "sales_product_name", "purchase_product_name", "category", ...(priceSearch ? ["sales_spec"] : [])].map((column) => `${column}.ilike.*${encodeURIComponent(q)}*`).join(",")})` : ""}`;
  // 12/15: 첫 쪽(50개)만 보고 분류를 만들면 이름순 첫 분류(예: 공산품)만 보였다 → 첫 쪽에서 전체 분류 개수를 같이 준다.
  const categoryRows = page === 1 && !productIds?.length && !priceSearch
    ? await allRows<{ category: string | null }>((path) => supabaseRequest(path), `product_catalog?select=category&company_id=eq.${company}&is_active=is.true${receivedOnly ? `&id=in.(${Array.from(receivedBy.keys()).join(",")})` : ""}&order=id`).catch(() => null)
    : null;
  const categoryCounts = new Map<string, number>();
  for (const row of categoryRows ?? []) { const key = row.category?.trim() || "미분류"; categoryCounts.set(key, (categoryCounts.get(key) ?? 0) + 1); }
  const products = await supabaseRequest<Product[]>(`product_catalog?select=id,canonical_name,purchase_product_name,sales_product_name,category,brand_name,sales_spec,sales_unit,order_pricing_mode,purchase_price_date,tax_type&${filter}${catalogCategoryFilter(category)}&order=category,canonical_name,id&limit=${PAGE + 1}&offset=${(page - 1) * PAGE}`);
  const hasMore = products.length > PAGE;
  const shown = products.slice(0, PAGE);
  const prices = await catalogPrices(company, customer, priceDay, shown, priceSearch);
  const recentIds = shown.filter((p, index) => p.order_pricing_mode === "market" || (priceSearch && prices[index].price === null)).map(p => p.id);
  const recent = recentIds.length ? await supabaseRequest<Recent[]>("rpc/store_recent_dispatch_prices", { method: "POST", body: JSON.stringify({ p_company: company, p_customer: customer, p_products: recentIds }) }) : [];
  const recentBy = new Map(recent.map((r) => [r.product_id, r]));
  const soldOut = await readSoldOutProductIds(company, shown.map((p) => p.id)).catch(() => new Set<string>());
  const lines: CatalogLine[] = shown.map((p, index) => {
    const isMarket = p.order_pricing_mode === "market";
    const price = prices[index].price;
    const last = recentBy.get(p.id);
    return {
      productId: p.id, name: (p.sales_product_name || p.canonical_name || p.purchase_product_name || "").trim(), category: p.category?.trim() || "미분류", brand: p.brand_name ?? "", spec: p.sales_spec ?? "", unit: p.sales_unit ?? "", isMarket, taxType: (prices[index].taxType ?? p.tax_type) === "exempt" ? "exempt" as const : "taxable" as const,
      price: isMarket ? null : price,
      ...(soldOut.has(p.id) ? { soldOut: true } : {}),
      ...(receivedBy.get(p.id)?.badge ? { badge: receivedBy.get(p.id)!.badge, ...(receivedBy.get(p.id)!.ends_on ? { endsOn: receivedBy.get(p.id)!.ends_on! } : {}) } : {}),
      ...(!isMarket && prices[index].includesTax && (prices[index].taxType ?? p.tax_type) === "taxable" ? { priceIncludesTax: true } : {}),
      todayBasePrice: isMarket ? todayBaseOnly(p.purchase_price_date, today, price) : null,
      lastDispatch: last ? { price: last.unit_price, date: last.document_date } : null,
    };
  });
  return { lines, page, hasMore, marketPriceNotice: store.marketPriceNotice, ...(categoryRows ? { categories: Array.from(categoryCounts.entries()) } : {}) };
}


export async function catalogPrices(company: string, customer: string, priceDay: string, shown: Pick<Product, "id" | "sales_unit" | "order_pricing_mode">[], priceSearch: boolean) {
  const ids = shown.map(product => product.id).join(",");
  const agreements = priceSearch && ids ? await supabaseRequest<Array<{ product_catalog_id: string; sales_unit: string; unit_price: number; tax_type: string; price_includes_tax: boolean }>>(
    `customer_price_agreements?company_id=eq.${company}&customer_id=eq.${customer}&product_catalog_id=in.(${ids})&status=eq.active` +
    `&effective_from=lte.${priceDay}&or=(effective_until.is.null,effective_until.gte.${priceDay})` +
    "&select=product_catalog_id,sales_unit,unit_price,tax_type,price_includes_tax&order=effective_from.desc,id.desc",
  ) : [];
  return Promise.all(shown.map(async p => {
    const contract = p.order_pricing_mode !== "market" && agreements.find(row => row.product_catalog_id === p.id && row.sales_unit === p.sales_unit);
    if (contract) return {
      price: priceOrNull(contract.unit_price), includesTax: contract.price_includes_tax === true,
      source: "agreement", taxType: contract.tax_type,
    };
    try {
      // CX-148b: 주문 저장과 같은 가격 함수(받은 단가표 → 카탈로그 → 기본가). 화면 가격과 주문 가격이 갈라지지 않게 여기서 따로 계산하지 않는다.
      const priced = await supabaseRequest<Array<{ price: number | null; includes_tax: boolean | null; source?: string; tax_type?: string }>>("rpc/self_order_price_v2", {
        method: "POST", body: JSON.stringify({ p_company: company, p_customer: customer, p_product: p.id, p_date: priceDay, p_include_promise: true }),
      });
      const row = priced[0];
      return {
        price: priceOrNull(row?.price), includesTax: row?.includes_tax === true,
        source: row?.source, taxType: row?.tax_type,
      };
    } catch (error) {
      if (priceSearch) throw error;
      return { price: null, includesTax: false, source: undefined, taxType: undefined };
    }
  }));
}
