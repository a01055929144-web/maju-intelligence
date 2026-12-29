import type { readStorefront } from "./storefront";
import { publicSalesPriceDirection } from "../../domains/pricing/storefront-price-direction";

type Storefront = NonNullable<Awaited<ReturnType<typeof readStorefront>>>;

/** Explicit public field list: new staff or supplier fields never flow to a store link. */
export function toPublicStorefront(store: Storefront) {
  const delivery=store.deliveryEligibility;
  return {
    source: store.source,
    version: store.version,
    title: store.title,
    companyName: store.companyName,
    footer: store.footer,
    customerName: store.customerName,
    validUntil: store.validUntil,
    priceAvailable: store.priceAvailable,
    canOrder: store.canOrder,
    ...(delivery?{deliveryEligibility:{eligible:delivery.eligible,reason:delivery.reason,territoryName:delivery.territoryName,weekdays:delivery.weekdays}}:{}),
    ...(store.deliveryInfo?{deliveryInfo:store.deliveryInfo}:{}),
    nextDeliveryDate: store.nextDeliveryDate,
    selectedDeliveryDate: store.selectedDeliveryDate,
    deliveryDays: store.deliveryDays,
    deliveryGuide: store.deliveryGuide,
    companyPhone: store.companyPhone,
    notice: store.notice,
    marketPriceNotice: store.marketPriceNotice,
    policy: {
      weekdays: store.policy.weekdays,
      cutoffDaysBefore: store.policy.cutoffDaysBefore,
      cutoffTime: store.policy.cutoffTime,
      minimumAmount: store.policy.minimumAmount,
      minimumPolicy: store.policy.minimumPolicy,
      deliveryFee: store.policy.deliveryFee,
      holidays: store.policy.holidays,
    },
    lines: store.lines.map((line) => ({
      key: line.key,
      productId: line.productId,
      promotionId: line.promotionId,
      name: line.name,
      category: line.category,
      brand: line.brand,
      spec: line.spec,
      ...(publicSalesPriceDirection(line.salesPriceDirection) ? { salesPriceDirection: publicSalesPriceDirection(line.salesPriceDirection) } : {}),
      ...(publicSalesPriceDirection(line.salesPriceDirection) && typeof line.previousUnitPrice === "number" && Number.isSafeInteger(line.previousUnitPrice) && line.previousUnitPrice >= 0
        ? { previousUnitPrice: line.previousUnitPrice } : {}),
      ...(typeof line.priceEffectiveDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(line.priceEffectiveDate)
        ? { priceEffectiveDate: line.priceEffectiveDate } : {}),
      unit: line.unit,
      badge: line.badge,
      ...(store.documentKind ? { documentKind: store.documentKind } : {}),
      startsOn: line.startsOn,
      endsOn: line.endsOn,
      remaining: line.remaining,
      taxType: line.taxType,
      unitPrice: line.unitPrice,
      priceIncludesTax: line.priceIncludesTax,
      isMarketPrice: line.isMarketPrice,
      maximumQuantity: line.maximumQuantity,
      recentDispatchPrice: line.recentDispatchPrice,
      recentDispatchDate: line.recentDispatchDate,
      ...(line.productCutoff ? { productCutoff: line.productCutoff } : {}),
    })),
  };
}
