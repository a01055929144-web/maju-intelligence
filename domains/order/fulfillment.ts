export type FulfillmentMode = "inventory" | "purchase" | "market";
export type FulfillmentSource = "app" | "excel";
export type FulfillmentSourceLine = {
  customerId?: string; routePosition?: number; orderId: string; customerName: string; deliveryDate: string; territory: string; vehicle: string; requestMemo: string;
  productId: string; productName: string; specification: string; unit: string; quantity: number; marketPrice: boolean;
  source?: FulfillmentSource; trackingEnabled?: boolean; supplierNames: string[]; storageLocation?: string;
};
export type FulfillmentLine = FulfillmentSourceLine & { mode: FulfillmentMode; source: FulfillmentSource; supplier: string };
export type FulfillmentOrderStatusRow = { deliveryDate: string; status: "submitted" | "received"; needsReconfirm?: boolean };

export function resolveFulfillmentOverview(rows: FulfillmentOrderStatusRow[], today: string, selectedDate?: string) {
  const fallback = new Date(`${today}T00:00:00Z`); fallback.setUTCDate(fallback.getUTCDate() + 1);
  const deliveryDate = selectedDate || rows.map((row) => row.deliveryDate).sort()[0] || fallback.toISOString().slice(0, 10);
  const selected = rows.filter((row) => row.deliveryDate === deliveryDate);
  return {
    deliveryDate,
    confirmedCount: selected.filter((row) => row.status === "received" && !row.needsReconfirm).length,
    needsConfirmationCount: selected.filter((row) => row.status === "submitted" || row.needsReconfirm).length,
  };
}

export function fulfillmentMode(line: Pick<FulfillmentSourceLine, "marketPrice" | "trackingEnabled">): FulfillmentMode {
  if (line.marketPrice) return "market";
  return line.trackingEnabled === true ? "inventory" : "purchase";
}

export function buildFulfillmentLines(lines: FulfillmentSourceLine[]): FulfillmentLine[] {
  return lines.map((line) => ({ ...line, source: line.source || "app", mode: fulfillmentMode(line), supplier: line.supplierNames[0] || "매입처 미등록" }));
}

export function numberFulfillmentStops(lines: FulfillmentLine[]) {
  let vehicle = "";
  let customer = "";
  let stopNumber = 0;
  return [...lines]
    .sort((a, b) => a.vehicle.localeCompare(b.vehicle, "ko")
      || (a.routePosition ?? Number.MAX_SAFE_INTEGER) - (b.routePosition ?? Number.MAX_SAFE_INTEGER)
      || a.customerName.localeCompare(b.customerName, "ko")
      || (a.customerId || "").localeCompare(b.customerId || ""))
    .map((line) => {
      if (line.vehicle !== vehicle) { vehicle = line.vehicle; customer = ""; stopNumber = 0; }
      const key = line.customerId || line.customerName;
      if (key !== customer) { customer = key; stopNumber += 1; }
      return { ...line, stopNumber };
    });
}

export function aggregateSupplierOrder(lines: FulfillmentLine[], supplier: string) {
  const grouped = new Map<string, FulfillmentLine>();
  for (const line of lines) {
    if (line.mode === "inventory" || line.supplier !== supplier) continue;
    const key = [line.source, line.productId, line.specification, line.unit, line.deliveryDate, line.requestMemo].join("|");
    const row = grouped.get(key);
    if (row) row.quantity += line.quantity;
    else grouped.set(key, { ...line });
  }
  return Array.from(grouped.values()).sort((a, b) =>
    `${a.productName}|${a.specification}|${a.unit}`.localeCompare(`${b.productName}|${b.specification}|${b.unit}`, "ko")
  );
}

export function aggregateFulfillment(lines: FulfillmentLine[]) {
  const grouped = new Map<string, { key: string; productName: string; specification: string; unit: string; deliveryDate: string; territory: string; vehicle: string; source: FulfillmentSource; mode: FulfillmentMode; supplier: string; quantity: number; storeCount: number; requests: string[] }>();
  const stores = new Map<string, Set<string>>();
  for (const line of lines) {
    const key = [line.source, line.deliveryDate, line.territory, line.vehicle, line.productId, line.specification, line.unit, line.mode, line.supplier].join("|");
    const row = grouped.get(key) || { key, productName: line.productName, specification: line.specification, unit: line.unit, deliveryDate: line.deliveryDate, territory: line.territory, vehicle: line.vehicle, source: line.source, mode: line.mode, supplier: line.supplier, quantity: 0, storeCount: 0, requests: [] };
    row.quantity += line.quantity;
    const request = line.requestMemo ? `${line.customerName}: ${line.requestMemo}` : "";
    if (request && !row.requests.includes(request)) row.requests.push(request);
    const names = stores.get(key) || new Set<string>(); names.add(line.customerName); stores.set(key, names); row.storeCount = names.size;
    grouped.set(key, row);
  }
  return Array.from(grouped.values()).sort((a, b) => `${a.deliveryDate}|${a.territory}|${a.vehicle}|${a.productName}`.localeCompare(`${b.deliveryDate}|${b.territory}|${b.vehicle}|${b.productName}`, "ko"));
}
