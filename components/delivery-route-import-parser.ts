import type { DeliveryImportRow } from "@/domains/route/delivery-import";

export type EcountFormat = "detail" | "summary";
export type ParsedEcountSheet = {
  format?: EcountFormat;
  headers: string[];
  rows: Array<DeliveryImportRow & { deliveryDate: string }>;
};

const clean = (value: unknown) => String(value ?? "").trim();
const dateAndVoucher = /^(\d{4})\/(\d{2})\/(\d{2}) -(\d+)$/;

function splitProduct(value: string) {
  const source = value.trim();
  if (!source.endsWith("]")) return { productName: source };
  let depth = 0;
  for (let index = source.length - 1; index >= 0; index--) {
    if (source[index] === "]") depth++;
    if (source[index] === "[") depth--;
    if (depth === 0) return {
      productName: source.slice(0, index).trim(),
      specification: source.slice(index + 1, -1).trim()
    };
  }
  return { productName: source };
}

export function parseEcountDeliverySheet(table: unknown[][]): ParsedEcountSheet {
  const headerIndex = table.findIndex((row) => {
    const values = row.map(clean);
    return values.includes("일자-No.") && values.includes("거래처명");
  });
  if (headerIndex < 0) return { headers: [], rows: [] };

  const headers = table[headerIndex].map(clean);
  const column = (name: string) => headers.indexOf(name);
  const detail = column("품목명(규격)") >= 0 && column("수량") >= 0;
  const summary = column("품목명(요약)") >= 0 && column("금액합계") >= 0;
  if (!detail && !summary) return { headers, rows: [] };

  const rows = table.slice(headerIndex + 1).flatMap((source) => {
    const match = clean(source[column("일자-No.")]).match(dateAndVoucher);
    if (!match) return [];
    const deliveryDate = `${match[1]}-${match[2]}-${match[3]}`;
    const customerName = clean(source[column("거래처명")]);
    if (!customerName) return [];
    if (detail) {
      const product = splitProduct(clean(source[column("품목명(규격)")]));
      return [{
        ...product,
        customerName,
        deliveryDate,
        memo: `전표 ${match[0]}`,
        quantity: clean(source[column("수량")]),
        unitPrice: clean(source[column("단가")]),
        vat: clean(source[column("부가세")]) || "0"
      }];
    }
    return [{ customerName, deliveryDate, memo: `전표 ${match[0]} · 엑셀 품목 없음(전표 요약만)` }];
  });
  return { format: detail ? "detail" : "summary", headers, rows };
}
