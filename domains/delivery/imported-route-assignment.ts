export type ImportedDeliveryItem = {
  productKey: string;
  productName: string;
  quantity: number;
  specification?: string;
  unit?: string;
  unitPrice?: string;
  vat?: string;
};

export type ImportedDeliveryRow = {
  rowKey: string;
  customerId: string;
  deliveryDate: string;
  documentKey?: string;
  documentSummaryOnly?: boolean;
  memo?: string;
  items?: ImportedDeliveryItem[];
  /** 앱 주문과 같은 원주문인지 모르면 생략한다. 사람이 추가 주문으로 확인한 행만 합산한다. */
  quantityMode?: "additional";
};

export type ExistingDeliveryOrder = {
  orderId: string;
  customerId: string;
  deliveryDate: string;
  items?: ImportedDeliveryItem[];
};

export type DeliveryCustomerAssignment = {
  customerId: string;
  territoryId?: string;
};

export type DeliveryRouteUnitAssignment = {
  id: string;
  territoryId: string;
  name: string;
  driverName?: string;
  vehicleName?: string;
  isActive: boolean;
};

export type ImportedRouteStop = {
  key: string;
  customerId: string;
  deliveryDate: string;
  routeUnitId?: string;
  routeUnitName?: string;
  driverName?: string;
  documents: Array<{ documentKey: string; items: ImportedDeliveryItem[]; summaryOnly: boolean }>;
  vehicleName?: string;
  status: "ready" | "assignment_required";
  rowKeys: string[];
  appOrderIds: string[];
  memos: string[];
  items: ImportedDeliveryItem[];
};

/** CX-162: 01방의 매칭 결과를 기존 권역→호차 계약에 잇는 순수 경계. DB/UI를 소유하지 않는다. */
export function assignImportedRowsToRoutes(
  rows: ImportedDeliveryRow[],
  customers: DeliveryCustomerAssignment[],
  routeUnits: DeliveryRouteUnitAssignment[],
  appOrders: ExistingDeliveryOrder[] = [],
): ImportedRouteStop[] {
  const customerById = new Map(customers.map((customer) => [customer.customerId, customer]));
  const activeUnitsByTerritory = new Map<string, DeliveryRouteUnitAssignment[]>();
  for (const unit of routeUnits) {
    if (!unit.isActive) continue;
    activeUnitsByTerritory.set(unit.territoryId, [...(activeUnitsByTerritory.get(unit.territoryId) || []), unit]);
  }

  const stops = new Map<string, ImportedRouteStop>();
  const stopFor = (customerId: string, deliveryDate: string) => {
    const key = `${deliveryDate}|${customerId}`;
    const territoryId = customerById.get(customerId)?.territoryId;
    const units = territoryId ? activeUnitsByTerritory.get(territoryId) || [] : [];
    const unit = units.length === 1 ? units[0] : undefined;
    const stop = stops.get(key) || {
      key,
      customerId,
      deliveryDate,
      routeUnitId: unit?.id,
      routeUnitName: unit?.name,
      driverName: unit?.driverName,
      documents: [],
      vehicleName: unit?.vehicleName,
      status: unit ? "ready" as const : "assignment_required" as const,
      rowKeys: [],
      appOrderIds: [],
      memos: [],
      items: [],
    };
    stops.set(key, stop);
    return stop;
  };
  const addItems = (target: ImportedDeliveryItem[], items: ImportedDeliveryItem[] = []) => {
    for (const item of items) {
      const existing = target.find((candidate) => candidate.productKey === item.productKey && candidate.unit === item.unit);
      if (existing) existing.quantity += item.quantity;
      else target.push({ ...item });
    }
  };

  for (const order of appOrders) {
    const stop = stopFor(order.customerId, order.deliveryDate);
    if (!stop.appOrderIds.includes(order.orderId)) stop.appOrderIds.push(order.orderId);
    addItems(stop.items, order.items);
  }
  for (const row of rows) {
    const stop = stopFor(row.customerId, row.deliveryDate);
    stop.rowKeys.push(row.rowKey);
    if (row.memo?.trim() && !stop.memos.includes(row.memo.trim())) stop.memos.push(row.memo.trim());
    if (row.documentKey) {
      const document = stop.documents.find((candidate) => candidate.documentKey === row.documentKey) || { documentKey: row.documentKey, items: [], summaryOnly: Boolean(row.documentSummaryOnly) };
      if (!stop.documents.includes(document)) stop.documents.push(document);
      addItems(document.items, row.items);
    }
    if (!stop.appOrderIds.length || row.quantityMode === "additional") addItems(stop.items, row.items);
  }

  return Array.from(stops.values()).sort((a, b) => a.key.localeCompare(b.key));
}
