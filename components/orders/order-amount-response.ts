import type { ExportLine, ExportOrder } from "@/domains/order/order-export";

type LineMoney = "unitPrice" | "supply" | "tax" | "total" | "marketPrice";
type OrderMoney = "knownTotal" | "hasMarketPrice" | "supplyAmount" | "taxAmount";
type AmountResponse = Omit<ExportOrder, OrderMoney | "lines"> & Partial<Pick<ExportOrder, OrderMoney>> & {
  lines: Array<Omit<ExportLine, LineMoney> & Partial<Pick<ExportLine, LineMoney>>>;
};

/** Omission means no monetary projection, never zero or market price. */
export function hasOrderAmounts<T extends AmountResponse>(order: T): order is T & ExportOrder {
  const nullableMoney = (value: unknown) => value === null || (typeof value === "number" && Number.isFinite(value));
  return typeof order.knownTotal === "number" && Number.isFinite(order.knownTotal)
    && typeof order.supplyAmount === "number" && Number.isFinite(order.supplyAmount)
    && typeof order.taxAmount === "number" && Number.isFinite(order.taxAmount)
    && typeof order.hasMarketPrice === "boolean"
    && order.lines.every(line => typeof line.marketPrice === "boolean"
      && nullableMoney(line.unitPrice) && nullableMoney(line.supply) && nullableMoney(line.tax) && nullableMoney(line.total));
}
