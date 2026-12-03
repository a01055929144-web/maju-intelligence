import { calculatePrice } from "./price-rules";
import type { CatalogChoice, PrintLine } from "./document";

export type PriceProposal = {
  productId: string;
  name: string;
  cost: number;
  currentPrice: number;
  proposedPrice: number;
  difference: number;
};

export function buildPriceProposals(
  lines: readonly PrintLine[],
  catalog: readonly CatalogChoice[],
  margin: number,
): PriceProposal[] {
  if (!Number.isFinite(margin) || margin < 0 || margin > 1000)
    throw new Error("목표 마진은 0~1000%로 입력해 주세요.");

  const byId = new Map(catalog.map((item) => [item.id, item]));
  return lines.flatMap((line) => {
    if (line.promotionId) return [];
    const item = byId.get(line.productId);
    if (item?.cost === undefined) return [];
    const proposedPrice = calculatePrice(item.cost, margin, 10);
    return [{
      productId: line.productId,
      name: line.displayName,
      cost: item.cost,
      currentPrice: line.price,
      proposedPrice,
      difference: proposedPrice - line.price,
    }];
  });
}

export function applyPriceProposals(
  lines: readonly PrintLine[],
  proposals: readonly PriceProposal[],
): PrintLine[] {
  const prices = new Map(proposals.map((proposal) => [proposal.productId, proposal.proposedPrice]));
  return lines.map((line) => line.promotionId || !prices.has(line.productId)
    ? line
    : { ...line, price: prices.get(line.productId)! });
}
