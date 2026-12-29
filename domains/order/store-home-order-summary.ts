export type StoreHomeOrder = {
  delivery_date: string | null;
  status: string;
  known_total: number | null;
  has_market_price: boolean;
  lines?: readonly unknown[];
};

export function storeHomeOrderSummary(orders: readonly StoreHomeOrder[], tomorrow: string) {
  const active = orders.filter(order => order.delivery_date === tomorrow && !["cancelled", "delivered"].includes(order.status));
  if (!active.length) return null;
  return {
    itemCount: active.reduce((sum, order) => sum + (order.lines?.length ?? 0), 0),
    knownTotal: active.every(order => order.known_total !== null)
      ? active.reduce((sum, order) => sum + (order.known_total ?? 0), 0)
      : null,
    hasMarketPrice: active.some(order => order.has_market_price),
  };
}
