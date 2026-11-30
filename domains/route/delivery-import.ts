export type DeliveryImportRow = {
  address?: string;
  businessNumber?: string;
  customerCode?: string;
  customerName?: string;
  deliveryDate?: string;
  memo?: string;
  phone?: string;
  productKey?: string;
  productName?: string;
  quantity?: string;
  quantityMode?: "additional";
  unit?: string;
};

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
  method: "business_number" | "customer_code" | "phone" | "name_address" | "memory" | "unmatched";
  status: "matched" | "needs_review";
};

const digits = (value?: string) => String(value || "").replace(/\D/g, "");
const text = (value?: string) => String(value || "").normalize("NFKC").toLowerCase().replace(/\s+/g, "").replace(/[()\[\]{}.,·-]/g, "");

export function deliveryImportMatchKey(row: DeliveryImportRow) {
  if (digits(row.businessNumber)) return `business:${digits(row.businessNumber)}`;
  if (text(row.customerCode)) return `code:${text(row.customerCode)}`;
  if (digits(row.phone)) return `phone:${digits(row.phone)}`;
  return `name_address:${text(row.customerName)}|${text(row.address)}`;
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
    memo: row.memo?.trim() || undefined,
    quantityMode: row.quantityMode,
    items: row.productName?.trim() && Number.isFinite(quantity) && quantity > 0 ? [{
      productKey: row.productKey?.trim() || text(row.productName),
      productName: row.productName.trim(),
      quantity,
      unit: row.unit?.trim() || undefined
    }] : undefined
  };
}

export function matchDeliveryImportRow(
  row: DeliveryImportRow,
  customers: DeliveryImportCustomer[],
  rememberedCustomerId?: string
): DeliveryImportMatch {
  const key = deliveryImportMatchKey(row);
  const remembered = rememberedCustomerId ? customers.find((customer) => customer.id === rememberedCustomerId) : undefined;
  if (remembered) return { candidates: [remembered], customer: remembered, key, method: "memory", status: "matched" };

  const rules: Array<[DeliveryImportMatch["method"], (customer: DeliveryImportCustomer) => boolean]> = [
    ["business_number", (customer) => Boolean(digits(row.businessNumber)) && digits(row.businessNumber) === digits(customer.businessNumber)],
    ["customer_code", (customer) => Boolean(text(row.customerCode)) && text(row.customerCode) === text(customer.customerCode)],
    ["phone", (customer) => Boolean(digits(row.phone)) && digits(row.phone) === digits(customer.phone)],
    ["name_address", (customer) => Boolean(text(row.customerName) && text(row.address)) && text(row.customerName) === text(customer.name) && text(row.address) === text(customer.address)]
  ];
  for (const [method, predicate] of rules) {
    const candidates = customers.filter(predicate);
    if (candidates.length === 1) return { candidates, customer: candidates[0], key, method, status: "matched" };
    if (candidates.length > 1) return { candidates, key, method, status: "needs_review" };
  }
  return { candidates: [], key, method: "unmatched", status: "needs_review" };
}

