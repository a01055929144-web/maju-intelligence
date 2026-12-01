import { deliveryImportMatchKey, deliveryImportRowKey, matchDeliveryImportRow, parseEcountDeliverySheet, toImportedDeliveryRow, type DeliveryImportCustomer } from "@/domains/route/delivery-import";

export type ImportRouteFileInput = {
  companyId: string;
  deliveryDate: string;
  runId: string;
  sheet: readonly (readonly unknown[])[];
  source: "manual" | "bot";
};

export function importRouteFile(input: ImportRouteFileInput, context: { customers: DeliveryImportCustomer[]; memory: ReadonlyMap<string, string> }) {
  if (!input.companyId || !input.runId || !/^\d{4}-\d{2}-\d{2}$/.test(input.deliveryDate)) throw new Error("invalid_route_import_input");
  const parsed = parseEcountDeliverySheet(input.sheet, input.deliveryDate);
  if (parsed.format === "unknown") throw new Error("delivery_route_mapping_required");
  const items = parsed.rows.map((row, index) => {
    const match = matchDeliveryImportRow(row, context.customers, context.memory.get(deliveryImportMatchKey(row)));
    return {
      index: index + 1, match, row, rowKey: deliveryImportRowKey(row, index + 1),
      routeRow: match.customer ? toImportedDeliveryRow(row, match.customer.id, input.deliveryDate, index + 1) : undefined
    };
  });
  return { ...parsed, items, matched: items.filter((item) => item.match.status === "matched").length, needsReview: items.filter((item) => item.match.status === "needs_review").length, runId: input.runId, source: input.source };
}
