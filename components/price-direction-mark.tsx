import { publicSalesPriceDirection, type SalesPriceDirection } from "@/domains/pricing/storefront-price-direction";

export function PriceDirectionMark({ direction }: { direction?: SalesPriceDirection }) {
  const safe = publicSalesPriceDirection(direction);
  if (safe !== "up" && safe !== "down") return null;
  const label = safe === "up" ? "상승" : "하락";
  return <span aria-label={`전일 대비 ${label}`} className={safe === "up" ? "ml-1 text-rose-700" : "ml-1 text-teal-700"} data-price-direction={safe}>{safe === "up" ? "▲" : "▼"}</span>;
}
