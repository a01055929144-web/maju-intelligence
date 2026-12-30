import { isStocktakeQuantity, STOCKTAKE_QUANTITY_ERROR } from "./stocktake-quantity";

type Product = { id: string; code: string | null; name: string };
export type CountRow = { line: number; code: string; name: string; problem: string; productId?: string; quantity?: number };

export function previewStocktake(rows: unknown[][], products: Product[], manual: Record<string, string>) {
  const headers = rows[0]?.map(value => String(value ?? "").replace(/\s/g, "")) ?? [];
  const codeIndex = headers.findIndex(label => ["품목코드", "상품코드"].includes(label));
  const nameIndex = headers.findIndex(label => ["품목명", "상품명"].includes(label));
  const quantityIndex = headers.findIndex(label => ["실사수량", "실사량"].includes(label));
  if (codeIndex < 0 || quantityIndex < 0) throw new Error("첫 줄에 품목코드와 실사수량 열을 넣어 주세요.");

  if (headers.filter(label => ["품목코드", "상품코드"].includes(label)).length > 1 ||
      headers.filter(label => ["실사수량", "실사량"].includes(label)).length > 1) {
    throw new Error("품목코드와 실사수량 열은 각각 하나씩만 남겨 주세요.");
  }
  const catalog = new Map<string, Product | null>();
  for (const product of products) {
    const code = product.code?.trim();
    if (code) catalog.set(code, catalog.has(code) ? null : product);
  }
  const frequencies = new Map<string, number>();
  const entries = rows.slice(1).flatMap((row, index) => {
    if (!row.some(cell => String(cell ?? "").trim())) return [];
    const code = String(row[codeIndex] ?? "").trim();
    frequencies.set(code, (frequencies.get(code) ?? 0) + 1);
    return [{ line: index + 2, code, name: String(row[nameIndex] ?? "").trim(), raw: row[quantityIndex] }];
  });
  return entries.map(({ line, code, name, raw }): CountRow => {
    const product = catalog.get(code);
    const entry = { line, code, name: product?.name || name };
    if (!code) return { ...entry, problem: "품목코드 누락" };
    if ((frequencies.get(code) ?? 0) > 1) return { ...entry, problem: "파일에 코드 중복" };
    if (product === null) return { ...entry, problem: "마스터 코드 중복" };
    if (!product) return { ...entry, problem: "미등록 코드" };
    if (manual[product.id]) return { ...entry, problem: "직접 입력한 수량 유지" };
    const quantity = Number(raw);
    if ((typeof raw !== "number" && !(typeof raw === "string" && /^\d+(?:\.\d+)?$/.test(raw.trim()))) || !isStocktakeQuantity(quantity)) {
      return { ...entry, problem: STOCKTAKE_QUANTITY_ERROR };
    }
    return { ...entry, productId: product.id, quantity, problem: "" };
  });
}
