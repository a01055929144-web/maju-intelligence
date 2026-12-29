import type { PurchaseImportLine } from "./purchase-import";

// A second catalog match can join rows that did not conflict in the file.
export function conflictingPurchaseRows(lines: readonly PurchaseImportLine[], target: (line: PurchaseImportLine) => string, receiptDate: string) {
  const dayKey = (line: PurchaseImportLine) => `${target(line)}|${line.purchaseDate || receiptDate}`;
  const prices = new Map<string, number>();
  const conflicts = new Set<string>();
  for (const line of lines) {
    const key = dayKey(line);
    if (prices.has(key) && prices.get(key) !== line.cost) conflicts.add(key);
    prices.set(key, line.cost);
  }
  return lines.filter(line => conflicts.has(dayKey(line)));
}

export function linkedPriceChoice(lines: readonly PurchaseImportLine[], choice?: string) {
  if (choice) return lines.find(line => String(line.rowNumber) === choice);
  return lines.reduce<PurchaseImportLine | undefined>((best, line) =>
    line.cost > 0 && (line.quantity === undefined || line.quantity > 0) && (!best || line.cost < best.cost) ? line : best, undefined);
}
