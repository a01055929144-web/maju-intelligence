import { supabaseRequest } from "@/lib/store";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { publicOwnerTestAccessAllowed } from "../store/public-owner-test-mode";
import { verifyStoreLinkToken } from "./store-link-token";
import { readPublishedPriceDirections } from "./storefront-price-direction";
import { publishedPriceKey } from "../../domains/pricing/storefront-price-direction";
import { getStoreDeliveryEligibility,storeAddressVerificationEnabled } from "./store-delivery-eligibility";
import {
  canOrderForDelivery,
  ORDER_HORIZON_DAYS,
  deliveryDayState,
  deliveryGuide,
  kstDateTime,
  nextDeliveryDate,
  type DeliveryPolicy,
  type HolidayRule,
} from "@/domains/order/order-rules";
import { FIXED_PROMOTION_PRICE_CONTRACT, documentDisplayPrice, parseDisplay, type DocumentContent } from "../../domains/pricing/document";
import { effectiveCutoff, type CutoffRule } from "@/domains/order/effective-cutoff";
import { readStoreProductCutoffs } from "./store-product-cutoff";
import { readSoldOutProductIds } from "./product-sold-out";
import { readCustomerDeliveryInfo } from "./store-delivery-info-read";

type Link = {
  id: string;
  company_id: string;
  customer_id: string;
  document_version_id: string | null; // null = 전체 상품 링크(CC-36c)
  expires_at: string;
  revoked_at: string | null;
  can_order: boolean;
};
type Version = {
  id: string;
  document_id: string;
  content: DocumentContent;
  version: number;
  published_at: string;
};
type Customer = {
  id: string;
  customer_name: string;
  address: string | null;
  delivery_territory_id: string | null;
};
type Agreement = {
  effective_from: string;
  product_catalog_id: string;
  sales_unit: string;
  unit_price: number;
  tax_type: "taxable" | "exempt";
  price_includes_tax: boolean;
};
type ProductMode = {
  id: string;
  is_active: boolean;
  order_pricing_mode: "fixed" | "market";
  category: string | null;
};
type Promotion = {
  id: string;
  starts_on: string;
  ends_on: string;
  stock: number | null;
  per_store_limit: number | null;
};
type RecentPrice = {
  product_id: string;
  unit_price: number;
  document_date: string;
};
type Settings = {
  show_storefront_price_direction?: boolean;
  cutoff_days_before: 0 | 1 | 2;
  cutoff_time: string;
  minimum_amount: number;
  minimum_policy: DeliveryPolicy["minimumPolicy"];
  delivery_fee: number;
  market_price_notice: string;
  notice: string;
};
type Override = {
  delivery_weekdays?: number[] | null;
  cutoff_days_before?: 0 | 1 | 2 | null;
  cutoff_time?: string | null;
  minimum_amount?: number | null;
  minimum_policy?: DeliveryPolicy["minimumPolicy"] | null;
  delivery_fee?: number | null;
};
type Holiday = {
  kind: HolidayRule["kind"];
  weekday: number | null;
  month: number | null;
  day: number | null;
  holiday_date: string | null;
};

function path(table: string, companyId: string, suffix = "") {
  return `${table}?company_id=eq.${encodeURIComponent(companyId)}${suffix}`;
}

/** 전체 상품 링크는 문서가 없다 — 화면 틀(제목·유효기간·가격 표시)만 같은 모양으로 채운다. 품목은 /api/storefront/catalog 가 준다. */
async function readCatalogVersion(company: string, expiresAt: string): Promise<Version[]> {
  const rows = await supabaseRequest<Array<{ name: string | null }>>(`companies?select=name&id=eq.${encodeURIComponent(company)}&limit=1`);
  const content = {
    kind: "price_sheet", title: "전체 상품", companyName: rows[0]?.name ?? "", contact: "", recipient: "", footer: "",
    validUntil: kstDateTime(new Date(expiresAt)).date, theme: "blue", layout: "auto", showPrice: true, showBrand: true, showSpec: true, lines: [],
  } as unknown as DocumentContent;
  return [{ id: "", document_id: "", content, version: 0, published_at: expiresAt }];
}

export async function readStorefront(
  token: string,
  requestedDeliveryDate?: string,
) {
  const decoded = verifyStoreLinkToken(token);
  if (!decoded) return null;
  const links = await supabaseRequest<Link[]>(
    `storefront_links?id=eq.${encodeURIComponent(decoded.id)}&token_hash=eq.${decoded.hash}&select=id,company_id,customer_id,document_version_id,expires_at,revoked_at,can_order&limit=1`,
  );
  const link = links[0];
  if (
    !link ||
    !publicOwnerTestAccessAllowed(link.company_id) ||
    !isFeatureEnabled("PRICING", link.company_id) ||
    !isFeatureEnabled("STORE_ORDERING", link.company_id) ||
    // 전체 상품 링크(문서 없음)는 스위치가 켜진 회사만 연다.
    (link.document_version_id === null && !isFeatureEnabled("STORE_CATALOG_LINK", link.company_id)) ||
    link.revoked_at ||
    new Date(link.expires_at).getTime() <= Date.now()
  )
    return null;
  const company = link.company_id;
  const isCatalog = link.document_version_id === null;
  const [versions, customers, settingsRows] = await Promise.all([
    isCatalog
      ? readCatalogVersion(company, link.expires_at)
      : supabaseRequest<Version[]>(
          path(
            "pricing_document_versions",
            company,
            `&id=eq.${link.document_version_id}&select=id,document_id,content,version,published_at&limit=1`,
          ),
        ),
    supabaseRequest<Customer[]>(
      path(
        "normalized_customers",
        company,
        `&id=eq.${link.customer_id}&select=id,customer_name,address,delivery_territory_id&limit=1`,
      ),
    ),
    supabaseRequest<Settings[]>(
      path("store_order_settings", company, "&select=*&limit=1"),
    ),
  ]);
  const version = versions[0];
  const customer = customers[0];
  if (!version || !customer) return null;
  const verificationEnabled=storeAddressVerificationEnabled(company);
  const deliveryEligibility=verificationEnabled?await getStoreDeliveryEligibility(company,customer.id):undefined;
  // CX-152: 점주가 넣어야 배송되는 배송 정보 중 빠진 항목(값은 담지 않는다; 주소 확인 켠 회사만). 읽기 실패는 안내만 못 띄울 뿐 주문 판정에는 영향 없음.
  const deliveryInfo=verificationEnabled?await readCustomerDeliveryInfo(company,customer.id).then(info=>({missing:info.missing}),()=>undefined):undefined; // 주소 확인이 꺼진 회사는 원래 조회 그대로
  const deliveryTerritoryId=verificationEnabled?deliveryEligibility?.territoryId:customer.delivery_territory_id;
  const settings: Settings = settingsRows[0] ?? {
    cutoff_days_before: 1,
    cutoff_time: "22:00:00",
    minimum_amount: 0,
    minimum_policy: "notice",
    delivery_fee: 0,
    market_price_notice: "싯가·경매가에 따라 달라질 수 있습니다.",
    notice: "",
  };
  const today = kstDateTime(new Date()).date;
  const priceAvailable =
    version.content.showPrice && version.content.validUntil >= today;
  const canOrder = priceAvailable && link.can_order;
  const productIds = Array.from(
    new Set(
      version.content.lines
        .filter((line) => line.visible)
        .map((line) => line.productId),
    ),
  );
  const promotionIds = Array.from(
    new Set(
      version.content.lines
        .map((line) => line.promotionId)
        .filter((id): id is string => Boolean(id)),
    ),
  );
  const [
    productModes,
    promotions,
    recentPrices,
    territoryRules,
    customerRules,
    holidays,
    productCutoffs,
    companyProfiles,
    soldOutIds,
  ] = await Promise.all([
    productIds.length
      ? supabaseRequest<ProductMode[]>(
          path(
            "product_catalog",
            company,
            `&id=in.(${productIds.join(",")})&select=id,is_active,order_pricing_mode,category&limit=300`,
          ),
        )
      : Promise.resolve([]),
    promotionIds.length
      ? supabaseRequest<Promotion[]>(
          path(
            "pricing_promotions",
            company,
            `&id=in.(${promotionIds.join(",")})&select=id,starts_on,ends_on,stock,per_store_limit&limit=100`,
          ),
        )
      : Promise.resolve([]),
    priceAvailable && productIds.length
      ? supabaseRequest<RecentPrice[]>("rpc/store_recent_dispatch_prices", {
          method: "POST",
          body: JSON.stringify({
            p_company: company,
            p_customer: customer.id,
            p_products: productIds,
          }),
        })
      : Promise.resolve([]),
    deliveryTerritoryId
      ? supabaseRequest<Override[]>(
          path(
            "store_order_territory_rules",
            company,
            `&territory_id=eq.${deliveryTerritoryId}&select=*&limit=1`,
          ),
        )
      : Promise.resolve([]),
    supabaseRequest<Override[]>(
      path(
        "store_order_customer_rules",
        company,
        `&customer_id=eq.${link.customer_id}&select=*&limit=1`,
      ),
    ),
    supabaseRequest<Holiday[]>(
      path(
        "store_order_holidays",
        company,
        `&or=(territory_id.is.null,territory_id.eq.${deliveryTerritoryId ?? "00000000-0000-0000-0000-000000000000"})&select=kind,weekday,month,day,holiday_date&limit=200`,
      ),
    ),
    readStoreProductCutoffs(company, productIds),
    // CX-145 P1-1: 거래처·권역에 배송 요일 규칙이 없으면 회사 기본 배송 요일(회사 정보)을 쓴다. 없으면 이전처럼 빈 배열.
    supabaseRequest<Array<{ delivery_weekdays: number[] | null; main_phone?: string | null }>>(path("company_profiles", company, "&select=delivery_weekdays,main_phone&limit=1")).catch(() => []),
    // 12/15: 품절 상품(기능이 꺼졌거나 칸이 없으면 빈 Set).
    readSoldOutProductIds(company, productIds).catch(() => new Set<string>()),
  ]);
  const marketIds = new Set(
    productModes
      .filter((item) => item.order_pricing_mode === "market")
      .map((item) => item.id),
  );
  const activeProductIds = new Set(
    productModes.filter((item) => item.is_active).map((item) => item.id),
  );
  const categoryByProduct = new Map(
    productModes.map((item) => [item.id, item.category?.trim() || "미분류"]),
  );
  const livePromotions = new Map(
    promotions
      .filter(
        (item) =>
          item.starts_on <= today && item.ends_on >= today && item.stock !== 0,
      )
      .map((item) => [item.id, item]),
  );
  const promotionAudience = new Map(await Promise.all(
    Array.from(livePromotions.keys()).map(async id => [id, await supabaseRequest<boolean>("rpc/promotion_applies_to", {
      method: "POST", body: JSON.stringify({ p_company: company, p_promotion: id, p_customer: link.customer_id }),
    })] as const),
  ));
  const recentByProduct = new Map(
    recentPrices.map((item) => [item.product_id, item]),
  );
  const territory = territoryRules[0] ?? {};
  const store = customerRules[0] ?? {};
  const policy: DeliveryPolicy = {
    weekdays: deliveryEligibility ? deliveryEligibility.eligible ? deliveryEligibility.weekdays : [] : store.delivery_weekdays ?? territory.delivery_weekdays ?? companyProfiles[0]?.delivery_weekdays ?? [],
    cutoffDaysBefore:
      store.cutoff_days_before ??
      territory.cutoff_days_before ??
      settings.cutoff_days_before,
    cutoffTime: (
      store.cutoff_time ??
      territory.cutoff_time ??
      settings.cutoff_time
    ).slice(0, 5),
    minimumAmount:
      store.minimum_amount ??
      territory.minimum_amount ??
      settings.minimum_amount,
    minimumPolicy:
      store.minimum_policy ??
      territory.minimum_policy ??
      settings.minimum_policy,
    deliveryFee:
      store.delivery_fee ?? territory.delivery_fee ?? settings.delivery_fee,
    holidays: holidays.map(
      (item): HolidayRule =>
        item.kind === "weekly"
          ? { kind: "weekly", weekday: item.weekday! }
          : item.kind === "fixed"
            ? { kind: "fixed", month: item.month!, day: item.day! }
            : { kind: "date", date: item.holiday_date! },
    ),
  };
  const cutoffRule = (rule: Override): CutoffRule | null => rule.cutoff_days_before === null || rule.cutoff_days_before === undefined || !rule.cutoff_time
    ? null : { cutoffDaysBefore: rule.cutoff_days_before, cutoffTime: rule.cutoff_time.slice(0, 5) };
  const deliveryDate = policy.weekdays.length ? nextDeliveryDate(policy) : null;
  const priceDate = requestedDeliveryDate ?? deliveryDate ?? today;
  const deliveryAllowed =
    (!verificationEnabled||deliveryEligibility?.eligible===true) && policy.weekdays.length > 0 && canOrderForDelivery(priceDate, policy);
  const agreements = productIds.length
    ? await supabaseRequest<Agreement[]>(
        path(
          "customer_price_agreements",
          company,
          `&customer_id=eq.${link.customer_id}&product_catalog_id=in.(${productIds.join(",")})&status=eq.active&effective_from=lte.${priceDate}&or=(effective_until.is.null,effective_until.gte.${priceDate})&select=product_catalog_id,sales_unit,unit_price,tax_type,price_includes_tax,effective_from&order=effective_from.desc,id.desc`,
        ),
      )
    : [];
  const agreementByProduct = new Map<string, Agreement>();
  for (const item of agreements) {
    const key = `${item.product_catalog_id}:${item.sales_unit}`;
    if (!agreementByProduct.has(key)) agreementByProduct.set(key, item);
  }
  const visibleLines = version.content.lines.filter(line => line.visible && activeProductIds.has(line.productId) && (!line.promotionId || (livePromotions.has(line.promotionId) && promotionAudience.get(line.promotionId) === true)));
  const comparable = priceAvailable && settings.show_storefront_price_direction === true && visibleLines.some(line => !marketIds.has(line.productId) && !agreementByProduct.has(`${line.productId}:${line.unit}`));
  const priceDirections = await readPublishedPriceDirections(company, comparable, version);
  const priceIncludesTax = parseDisplay(version.content.display).priceIncludesTax;
  return {
    linkId: link.id,
    source: isCatalog ? ("catalog" as const) : ("document" as const),
    documentKind: !isCatalog && (version.content.kind === "sheet" || version.content.kind === "quote") ? version.content.kind : null,
    companyId: company,
    customerId: customer.id,
    documentVersionId: version.id,
    version: version.version,
    publishedAt: version.published_at,
    ...(priceDirections.previousPublishedAt ? { previousPricePublishedAt: priceDirections.previousPublishedAt } : {}),
    title: version.content.title,
    companyName: version.content.companyName,
    footer: version.content.footer,
    customerName: customer.customer_name,
    deliveryAddress: deliveryEligibility?.eligible ? `${deliveryEligibility.baseAddress} ${deliveryEligibility.addressDetail}` : customer.address,
    validUntil: version.content.validUntil,
    priceAvailable,
    canOrder: canOrder && deliveryAllowed,
    ...(deliveryEligibility?{deliveryEligibility}:{}),
    ...(deliveryInfo?{deliveryInfo}:{}),
    nextDeliveryDate: deliveryDate,
    // CX-145 P1-1: 달력이 고를 수 있는 마지막 날(서버 시계 기준). 화면은 자기 시계로 범위를 정하지 않는다.
    deliveryDays: policy.weekdays.length
      ? Array.from({ length: ORDER_HORIZON_DAYS + 1 }, (_, offset) => {
          const date = new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86400000).toISOString().slice(0, 10);
          const state = deliveryDayState(date, policy);
          return state.ok ? { date, ok: true as const } : { date, ok: false as const, reason: state.reason };
        })
      : [],
    deliveryGuide: deliveryGuide(policy).text,
    companyPhone: companyProfiles[0]?.main_phone?.replace(/[^0-9+]/g, "").slice(0, 20) || null,
    selectedDeliveryDate: priceDate,
    notice: settings.notice,
    marketPriceNotice: settings.market_price_notice,
    policy,
    lines: visibleLines.map((line) => {
        const agreement = agreementByProduct.get(
          `${line.productId}:${line.unit}`,
        );
        const matchingContract =
          agreement?.sales_unit === line.unit && !(version.content.priceContract === FIXED_PROMOTION_PRICE_CONTRACT && line.promotionId) ? agreement : null;
        const market = marketIds.has(line.productId);
        const productRule = productCutoffs.get(line.productId) ?? null;
        const productCutoff = productRule && effectiveCutoff(
          { cutoffDaysBefore: settings.cutoff_days_before, cutoffTime: settings.cutoff_time.slice(0, 5), weekdays: policy.weekdays, holidays: policy.holidays },
          cutoffRule(territory), cutoffRule(store), productRule, priceDate,
        );
        return {
          key: `${line.productId}:${line.promotionId ?? ""}`,
          productId: line.productId,
          promotionId: line.promotionId,
          name: line.displayName,
          category: categoryByProduct.get(line.productId) ?? "미분류",
          brand: line.brand,
          spec: line.spec,
          salesPriceDirection: !matchingContract && !market ? priceDirections.get(publishedPriceKey(line)) ?? null : null,
          previousUnitPrice: !matchingContract && !market ? priceDirections.previousPrices?.get(publishedPriceKey(line)) ?? null : null,
          ...(matchingContract ? { priceEffectiveDate: matchingContract.effective_from } : {}),
          unit: line.unit,
          badge: line.badge,
          ...(soldOutIds.has(line.productId) ? { soldOut: true as const } : {}),
          startsOn: line.startsOn,
          endsOn: line.endsOn,
          remaining: line.promotionId
            ? (livePromotions.get(line.promotionId)?.stock ?? null)
            : null,
          taxType: matchingContract?.tax_type ?? line.taxType,
          unitPrice:
            priceAvailable && !market
              ? (matchingContract?.unit_price ?? documentDisplayPrice(line.price, line.taxType, priceIncludesTax, version.content.priceContract === FIXED_PROMOTION_PRICE_CONTRACT && line.priceIncludesTax === true))
              : null,
          priceIncludesTax: matchingContract?.price_includes_tax ?? (priceIncludesTax || (version.content.priceContract === FIXED_PROMOTION_PRICE_CONTRACT && line.priceIncludesTax === true)),
          isMarketPrice: market,
          maximumQuantity: line.promotionId
            ? (livePromotions.get(line.promotionId)?.per_store_limit ?? null)
            : null,
          recentDispatchPrice:
            recentByProduct.get(line.productId)?.unit_price ?? null,
          recentDispatchDate:
            recentByProduct.get(line.productId)?.document_date ?? null,
          ...(productCutoff?.source === "product" ? { productCutoff: {
            cutoffAtKst: productCutoff.cutoffAtKst,
            daysBefore: productRule!.cutoffDaysBefore,
            time: productRule!.cutoffTime,
          } } : {}),
        };
      }),
  };
}
