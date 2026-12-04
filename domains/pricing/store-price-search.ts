export type StorePriceKind = "sheet" | "quote" | "catalog";
export type StorePriceRow = {
  id: string;
  name: string;
  category?: string;
  spec: string;
  unit: string;
  price: number | null;
  recent: { price: number; date: string } | null;
  source: StorePriceKind;
};
export type StorePricePage = { rows: StorePriceRow[]; hasMore: boolean; supplierName: string; industry?: string; publishedAt?: string; source: StorePriceKind };

export function storePriceDocumentKey(href: string) {
  const [path, token] = href.split("#");
  return `${path === "/pricing-document" ? "shared" : "issued"}-${token?.split(".")[0] ?? ""}`;
}
