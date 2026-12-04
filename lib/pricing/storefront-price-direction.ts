import { supabaseRequest } from "@/lib/store";
import type { DocumentContent } from "../../domains/pricing/document";
import { publishedPriceDirections, type PublishedPriceDirectionMap, type SalesPriceDirection } from "../../domains/pricing/storefront-price-direction";

export function priceDirectionEnabled() {
  return process.env.STOREFRONT_PRICE_DIRECTION_ENABLED === "true";
}
export async function readPublishedPriceDirections(companyId: string, optedIn: boolean, current: {
  document_id?: string; version: number; content: DocumentContent;
}) {
  const empty = new Map<string, SalesPriceDirection>() as PublishedPriceDirectionMap;
  if (!priceDirectionEnabled() || !optedIn || !current.document_id || !Number.isSafeInteger(current.version) || current.version <= 1) return empty;
  // Direction is optional: history availability must never block the current order link.
  const rows = await supabaseRequest<Array<{ version: number; published_at: string; content: DocumentContent }>>(
    `pricing_document_versions?company_id=eq.${encodeURIComponent(companyId)}&document_id=eq.${encodeURIComponent(current.document_id)}&version=lt.${current.version}&published_at=not.is.null&select=version,published_at,content&order=version.desc&limit=1`,
  ).catch(() => []);
  const previous = rows[0];
  if (!previous || !Number.isSafeInteger(previous.version) || previous.version < 1 || previous.version >= current.version || !Number.isFinite(Date.parse(previous.published_at))) return empty;
  const directions = publishedPriceDirections(current.content, previous.content) as PublishedPriceDirectionMap;
  if (directions.size) Object.assign(directions, { previousPublishedAt: previous.published_at });
  return directions;
}
