import { isValidBusinessRegistrationNumber } from "../../lib/business-number";

export type DeliveryImportRow = {
  address?: string;
  businessNumber?: string;
  customerCode?: string;
  customerName?: string;
  deliveryDate?: string;
  documentKey?: string;
  documentSummaryOnly?: boolean;
  memo?: string;
  phone?: string;
  productKey?: string;
  productName?: string;
  quantity?: string;
  quantityMode?: "additional";
  specification?: string;
  supplyAmount?: string;
  totalAmount?: string;
  unit?: string;
  unitPrice?: string;
  vat?: string;
};

export type DeliveryImportField = "customerName" | "productName" | "quantity" | "specification" | "unit" | "unitPrice" | "vat" | "businessNumber" | "customerCode" | "phone";
export type DeliveryImportMapping = Partial<Record<DeliveryImportField, string>>;
export type EcountDeliveryFormat = "item-detail" | "document-summary" | "unknown";
export type EcountDeliveryParseResult = { excludedOtherDates: number; format: EcountDeliveryFormat; ignoredRows: number; rows: DeliveryImportRow[] };

export type DeliveryImportCustomer = {
  address?: string;
  businessNumber?: string;
  customerCode?: string;
  id: string;
  name: string;
  phone?: string;
};

export type DeliveryImportMatch = {
  candidates: DeliveryImportCustomer[];
  customer?: DeliveryImportCustomer;
  key: string;
  method: "business_number" | "customer_code" | "phone" | "name" | "memory" | "unmatched";
  status: "matched" | "needs_review";
};

const digits = (value?: string) => String(value || "").replace(/\D/g, "");
const text = (value?: string) => String(value || "").normalize("NFKC").toLowerCase().replace(/\s+/g, "").replace(/[()\[\]{}.,·-]/g, "");
const withoutCompanyName = (value?: string) => String(value || "").normalize("NFKC").replace(/주식회사|㈜|\(주\)/g, "");
const customerName = (value?: string) => text(withoutCompanyName(value));
const customerNameWithoutSuffix = (value?: string) => text(withoutCompanyName(value).replace(/\([^()]*\)\s*$/, ""));
const header = (value?: string) => text(value).replace(/[\/]/g, "");

const headerAliases: Record<DeliveryImportField, string[]> = {
  customerName: ["상호", "거래처명", "매장명", "고객명"], productName: ["상품명", "품목명", "제품명", "품목명(규격)", "품목명(요약)"], quantity: ["수량", "주문수량"],
  specification: ["규격", "사이즈"], unit: ["단위"], unitPrice: ["단가", "판매단가"], vat: ["부가세", "부가세액", "세액"],
  businessNumber: ["사업자번호", "사업자등록번호"], customerCode: ["거래처코드", "고객코드"], phone: ["전화", "전화번호", "연락처"]
};

export function deliveryImportPresetName(headers: readonly string[]) {
  let hash = 2166136261;
  for (const character of headers.map(header).sort().join("|")) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return `headers-${(hash >>> 0).toString(16)}`;
}

export function suggestDeliveryImportMapping(headers: readonly string[]): DeliveryImportMapping {
  const byNormalized = new Map(headers.map((value) => [header(value), value]));
  return Object.fromEntries(Object.entries(headerAliases).flatMap(([field, aliases]) => {
    const match = aliases.map(header).map((alias) => byNormalized.get(alias)).find(Boolean);
    return match ? [[field, match]] : [];
  })) as DeliveryImportMapping;
}

export function missingDeliveryImportFields(mapping: DeliveryImportMapping) {
  return (["customerName", "productName", "quantity"] as const).filter((field) => !mapping[field]);
}

export function mapDeliveryImportRecord(record: Record<string, unknown>, mapping: DeliveryImportMapping): DeliveryImportRow {
  return Object.fromEntries(Object.entries(mapping).map(([field, source]) => [field, String(record[source] ?? "").trim()])) as DeliveryImportRow;
}

export function detectEcountDeliveryFormat(headers: readonly unknown[]): EcountDeliveryFormat {
  const names = new Set(headers.map((value) => String(value || "").trim()));
  if (names.has("품목명(규격)") && names.has("수량")) return "item-detail";
  if (names.has("품목명(요약)") && names.has("금액합계")) return "document-summary";
  return "unknown";
}

function splitProductSpecification(value: unknown) {
  const source = String(value || "").trim();
  if (!source.endsWith("]")) return { productName: source };
  let depth = 0;
  for (let index = source.length - 1; index >= 0; index--) {
    if (source[index] === "]") depth++;
    if (source[index] === "[" && --depth === 0) return { productName: source.slice(0, index).trim(), specification: source.slice(index + 1, -1).trim() };
  }
  return { productName: source };
}

const numberText = (value: unknown, blank = "") => String(value ?? blank).replace(/,/g, "").trim();
const dateNoPattern = /^(\d{4})\/(\d{2})\/(\d{2}) -(\d+)$/;

export function parseEcountDeliverySheet(sheet: readonly (readonly unknown[])[], selectedDate: string): EcountDeliveryParseResult {
  const headers = sheet[1] || [];
  const format = detectEcountDeliveryFormat(headers);
  if (format === "unknown") return { excludedOtherDates: 0, format, ignoredRows: Math.max(0, sheet.length - 2), rows: [] };
  const column = new Map(headers.map((value, index) => [String(value || "").trim(), index]));
  const read = (row: readonly unknown[], name: string) => row[column.get(name) ?? -1];
  const rows: DeliveryImportRow[] = [];
  let excludedOtherDates = 0;
  let ignoredRows = 0;
  for (const source of sheet.slice(2)) {
    const dateNo = String(read(source, "일자-No.") || "").trim();
    const match = dateNo.match(dateNoPattern);
    if (!match) { ignoredRows++; continue; }
    const deliveryDate = `${match[1]}-${match[2]}-${match[3]}`;
    if (deliveryDate !== selectedDate) { excludedOtherDates++; continue; }
    const customer = String(read(source, "거래처명") || "").trim();
    const customerCode = String(read(source, "거래처코드") || "").trim() || undefined;
    if (format === "document-summary") {
      rows.push({ customerCode, customerName: customer, deliveryDate, documentKey: dateNo, documentSummaryOnly: true, totalAmount: numberText(read(source, "금액합계")) });
      continue;
    }
    const product = splitProductSpecification(read(source, "품목명(규격)"));
    rows.push({
      customerCode, customerName: customer, deliveryDate, documentKey: dateNo, productName: product.productName,
      quantity: numberText(read(source, "수량")), specification: product.specification,
      supplyAmount: numberText(read(source, "공급가액")), totalAmount: numberText(read(source, "합계")),
      unitPrice: numberText(read(source, "단가")), vat: numberText(read(source, "부가세"), "0") || "0"
    });
  }
  return { excludedOtherDates, format, ignoredRows, rows };
}

/** 이카운트의 거래처코드는 매장 사업자등록번호다. 다른 프로그램의 코드와 섞이지 않게 번호 검증을 통과할 때만 사업자번호로 본다. */
function rowBusinessNumber(row: DeliveryImportRow) {
  return digits(row.businessNumber) || (isValidBusinessRegistrationNumber(row.customerCode || "") ? digits(row.customerCode) : "");
}

export function deliveryImportMatchKey(row: DeliveryImportRow) {
  if (rowBusinessNumber(row)) return `business:${rowBusinessNumber(row)}`;
  if (text(row.customerCode)) return `code:${text(row.customerCode)}`;
  if (digits(row.phone)) return `phone:${digits(row.phone)}`;
  return `name:${customerName(row.customerName)}`;
}
export function deliveryImportRowKey(row: DeliveryImportRow, rowNumber?: number) {
  return [rowNumber || "", deliveryImportMatchKey(row), row.deliveryDate || "today", text(row.productKey || row.productName), text(row.quantity), text(row.unit), text(row.memo)].join("|");
}

export function toImportedDeliveryRow(row: DeliveryImportRow, customerId: string, deliveryDate: string, rowNumber?: number) {
  const quantity = Number(row.quantity);
  return {
    rowKey: deliveryImportRowKey({ ...row, deliveryDate }, rowNumber),
    customerId,
    deliveryDate,
    documentKey: row.documentKey,
    documentSummaryOnly: row.documentSummaryOnly,
    memo: row.memo?.trim() || undefined,
    quantityMode: row.quantityMode,
    items: row.productName?.trim() && Number.isFinite(quantity) && quantity > 0 ? [{
      productKey: row.productKey?.trim() || text(row.productName),
      productName: row.productName.trim(),
      quantity,
      specification: row.specification?.trim() || undefined,
      unit: row.unit?.trim() || undefined,
      unitPrice: row.unitPrice?.trim() || undefined,
      vat: row.vat?.trim() || undefined
    }] : undefined
  };
}

// 판매조회에서 부서별 코드가 달라도 한 번 확인한 매장을 다시 쓴다. 지점명과 원본 행 키는 보존한다.
function accountMemoryKey(row: DeliveryImportRow) {
  if (rowBusinessNumber(row) || digits(row.phone)) return;
  const name = withoutCompanyName(row.customerName).trim();
  const suffix = /\(\s*(?:부식|홀|행사)\s*\)$/;
  if (!suffix.test(name)) return;
  const base = text(name.replace(suffix, ""));
  return base ? `ecount-account:${base}` : undefined;
}

export function matchDeliveryImportRow(
  row: DeliveryImportRow,
  customers: DeliveryImportCustomer[],
  memory?: string | ReadonlyMap<string, string>
): DeliveryImportMatch {
  const originalKey = deliveryImportMatchKey(row);
  const companyMemory = typeof memory === "string" ? undefined : memory;
  const rememberedId = typeof memory === "string" ? memory : companyMemory?.get(originalKey);
  const remembered = rememberedId ? customers.find(customer => customer.id === rememberedId) : undefined;
  if (remembered) return { candidates: [remembered], customer: remembered, key: originalKey, method: "memory", status: "matched" };
  const accountKey = companyMemory && accountMemoryKey(row);
  const key = accountKey ?? originalKey;
  const linkedId = accountKey && companyMemory?.get(accountKey);
  const linked = linkedId && customers.find(customer => customer.id === linkedId);

  const rules: Array<[DeliveryImportMatch["method"], (customer: DeliveryImportCustomer) => boolean]> = [
    ["business_number", (customer) => Boolean(rowBusinessNumber(row)) && rowBusinessNumber(row) === digits(customer.businessNumber)],
    ["customer_code", (customer) => Boolean(text(row.customerCode)) && text(row.customerCode) === text(customer.customerCode)],
    ["phone", (customer) => Boolean(digits(row.phone)) && digits(row.phone) === digits(customer.phone)],
    ["name", (customer) => Boolean(customerName(row.customerName)) && customerName(row.customerName) === customerName(customer.name)],
    ["name", (customer) => Boolean(customerNameWithoutSuffix(row.customerName)) && customerNameWithoutSuffix(row.customerName) === customerNameWithoutSuffix(customer.name)]
  ];
  for (const [method, predicate] of rules) {
    // 계정 기억보다 명시적인 식별값을 먼저 확인한다. 다른 거래처 코드라면 그 행만 다시 묻는다.
    if (linked && method === "name") return { candidates: [linked], customer: linked, key, method: "memory", status: "matched" };
    const candidates = customers.filter(predicate);
    if (linked && candidates.some(customer => customer.id !== linked.id)) {
      return { candidates, key: originalKey, method, status: "needs_review" };
    }
    if (candidates.length === 1 && (rememberedId || linkedId) && !linked) {
      // 저장한 매장이 사라져도 이름이 비슷한 다른 지점으로 자동 배차하지 않는다.
      return { candidates, key: rememberedId ? originalKey : key, method, status: "needs_review" };
    }
    if (candidates.length === 1) return { candidates, customer: candidates[0], key, method, status: "matched" };
    if (candidates.length > 1) return { candidates, key, method, status: "needs_review" };
  }
  return { candidates: [], key, method: "unmatched", status: "needs_review" };
}
