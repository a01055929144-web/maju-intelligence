export function isSameDayPurchase(category?: string | null) {
  return /당일\s*사입/.test(category || "");
}

export type StockLevel = "available" | "low" | "sold_out";

export function stockLevel(onHand: number, safetyStock: number, trackingEnabled: boolean, category?: string | null): StockLevel | null {
  if (!trackingEnabled || isSameDayPurchase(category) || !Number.isFinite(onHand)) return null;
  if (onHand <= 0) return "sold_out";
  return onHand <= safetyStock ? "low" : "available";
}

export const stockLabels = { available: "주문 가능", low: "적음", sold_out: "품절" };
