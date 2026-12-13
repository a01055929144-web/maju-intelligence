import { hasOrderQuantityPrecision } from "@/domains/order/quantity-step";

export type FixedItemImportRow = {
  sourceRowNumber: number;
  companyName: string;
  customerName: string;
  productCode: string;
  defaultQuantity: string;
};

export type FixedItemImportReference = {
  companyName: string;
  customers: Array<{ id: string; name: string }>;
  products: Array<{ id: string; code: string }>;
};

export type FixedItemImportIssue = { sourceRowNumber: number; message: string };
export type FixedItemImportGroup = { customerId: string; customerName: string; items: Array<{ productId: string; defaultQuantity: number | null }> };

export const normalizeFixedItemKey = (value: string) => value.trim().toLocaleLowerCase("ko");

export function validateFixedItemImport(rows: FixedItemImportRow[], reference: FixedItemImportReference) {
  const issues: FixedItemImportIssue[] = [];
  const customers = uniqueIndex(reference.customers, item => normalizeFixedItemKey(item.name));
  const products = uniqueIndex(reference.products.filter(item => item.code.trim()), item => normalizeFixedItemKey(item.code));
  const grouped = new Map<string, FixedItemImportGroup>();

  rows.forEach(row => {
    const companyName = normalizeFixedItemKey(row.companyName);
    const customerName = normalizeFixedItemKey(row.customerName);
    const productCode = normalizeFixedItemKey(row.productCode);
    const customer = customers.get(customerName);
    const product = products.get(productCode);
    const quantity = parseQuantity(row.defaultQuantity);
    const rowIssues = [
      !companyName || companyName !== normalizeFixedItemKey(reference.companyName) ? "로그인한 회사와 회사명이 다릅니다." : "",
      !customerName || !customer ? "회사 안에서 매장명을 하나로 찾지 못했습니다." : "",
      !productCode || !product ? "회사 안의 판매 중 상품코드를 하나로 찾지 못했습니다." : "",
      quantity === undefined ? "기본 수량은 비우거나 0 초과 100000 이하, 소수 3자리까지 입력해 주세요." : "",
    ].filter(Boolean);
    if (rowIssues.length) {
      rowIssues.forEach(message => issues.push({ sourceRowNumber: row.sourceRowNumber, message }));
      return;
    }
    const group = grouped.get(customer!.id) ?? { customerId: customer!.id, customerName: customer!.name, items: [] };
    if (group.items.some(item => item.productId === product!.id)) {
      issues.push({ sourceRowNumber: row.sourceRowNumber, message: "같은 매장과 상품코드가 파일에 두 번 있습니다." });
      return;
    }
    group.items.push({ productId: product!.id, defaultQuantity: quantity! });
    grouped.set(customer!.id, group);
  });

  grouped.forEach(group => {
    if (group.items.length > 100) issues.push({ sourceRowNumber: 0, message: `${group.customerName}: 즐겨찾기 품목(★)은 최대 100개입니다.` });
  });
  return { groups: issues.length ? [] : Array.from(grouped.values()), issues };
}

function uniqueIndex<T>(items: T[], getKey: (item: T) => string) {
  const index = new Map<string, T | null>();
  items.forEach(item => {
    const itemKey = getKey(item);
    index.set(itemKey, index.has(itemKey) ? null : item);
  });
  return new Map(Array.from(index).filter((entry): entry is [string, T] => entry[1] !== null));
}

function parseQuantity(value: string): number | null | undefined {
  if (!value.trim()) return null;
  const quantity = Number(value.replaceAll(",", ""));
  return Number.isFinite(quantity) && quantity > 0 && quantity <= 100000 && hasOrderQuantityPrecision(quantity) ? quantity : undefined;
}
