import { aliasKey, matchByAlias, matchCostImportRow, mergePurchaseLinesForCatalog, type CostProduct } from "@/domains/pricing/purchase-cost";
import { buildPurchaseSheet, parsePurchaseLines, suggestPurchaseMapping, type PurchaseImportLine, type PurchaseImportMapping, type PurchaseSheet, type VatMode } from "@/domains/pricing/purchase-import";
import { flagSummaryLines, matchesExcludedCode, type ExcludedCode } from "@/domains/pricing/purchase-excluded-codes";
import { validDate, validId } from "@/domains/pricing/purchase-cost-date";
import { buildPurchaseReceiptRows } from "@/domains/pricing/purchase-receipt";

export type PurchaseImportProduct = CostProduct & { priceDate?: string };

/** Shared preview only: manual selection, registration and price writes remain explicit UI commands. */
export function preparePurchaseImport(input: {
  sheet: PurchaseSheet; today?: string; mapping?: PurchaseImportMapping; vatMode: VatMode; receiptDate: string;
  products: readonly PurchaseImportProduct[]; skipRows?: ReadonlySet<number>; excludedCodes?: ExcludedCode[];
  shouldExcludeReturn?: (rowNumber: number) => boolean;
}) {
  const { sheet, vatMode, receiptDate, products, skipRows = new Set<number>(), excludedCodes = [] } = input;
  const mapping = input.mapping ?? suggestPurchaseMapping(sheet);
  const parsed = parsePurchaseLines(sheet, mapping, vatMode, input.shouldExcludeReturn, input.today);
  const { excludedReturnRows } = parsed;
  if (!parsed.lines.length && !parsed.issues.length && !excludedReturnRows.length) throw new Error("적용할 품목·단가가 없습니다. 파일과 필수 열을 확인해 주세요.");
  const invalidDates = new Set(parsed.dateIssues);
  const dateHolds = sheet.rows.filter(row => invalidDates.has(row.rowNumber))
    .map(row => ({ rowNumber: row.rowNumber, name: row.cells[mapping.name!] || "품목 미입력" }));
  const hasDates = mapping.purchaseDate !== undefined;
  const savedOut = (line: PurchaseImportLine) => matchesExcludedCode(line, excludedCodes);
  const kept = parsed.lines.filter(line => !skipRows.has(line.rowNumber) && !savedOut(line));
  const all = parsed.lines.map(line => ({ ...line, purchaseDate: hasDates ? line.purchaseDate : receiptDate }));
  const savedSkipped = parsed.lines.filter(savedOut).length;
  if (!kept.length) return {
    lines: [], merged: [], conflicts: [], skipped: parsed.skipped, issues: parsed.issues, dateHolds, hasDates, all, savedSkipped, excludedReturnRows,
    error: !parsed.lines.length && dateHolds.length ? "저장할 수 있는 구매일이 없습니다. 보류 행의 날짜를 수정해 주세요."
      : !parsed.lines.length && parsed.skipped.length ? "보류 행의 품목과 단가를 확인해 주세요."
      : !parsed.lines.length && excludedReturnRows.length
      ? "반품 행만 있어 저장할 정상 매입 행이 없습니다."
      : "모든 줄이 제외되었습니다. 제외를 풀거나 다른 파일을 올려 주세요.",
  };
  const lines = kept.map(line => {
    const date = hasDates ? line.purchaseDate : receiptDate;
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date + "T00:00:00Z")))
      throw new Error(`${line.rowNumber}행의 적용일을 확인해 주세요. 구매일 열이 있으면 빈 날짜를 업로드 적용일로 대신하지 않습니다.`);
    return { ...line, purchaseDate: date };
  });
  const merged = mergePurchaseLinesForCatalog(lines, products);
  return { lines, merged: merged.merged, conflicts: merged.conflicts, skipped: parsed.skipped, issues: parsed.issues, dateHolds, hasDates, all, savedSkipped, excludedReturnRows, error: "" };
}

export function matchPurchaseImportLines(lines: readonly PurchaseImportLine[], products: readonly PurchaseImportProduct[]) {
  return new Map(lines.map(line => [line.rowNumber,
    matchByAlias(aliasKey(line.rawName, line.spec, line.unit), line.supplier, products) || matchCostImportRow(line, products)]));
}

export function partitionMasterRows(lines: readonly PurchaseImportLine[], products: readonly PurchaseImportProduct[]) {
  const matches = matchPurchaseImportLines(lines, products);
  const held: PurchaseImportLine[] = [];
  for (const line of lines) {
    const product = matches.get(line.rowNumber);
    if (!product || (line.supplier && !product.supplierProductId)) held.push(line);
  }
  return { held, matches };
}

export type PendingPurchasePrice = {
  productId: string; supplierProductId?: string; expectedCost: number; expectedSupplierCost?: number | null;
  cost: number | null; priceDate: string; sourceRows: number[]; reviewReason: string;
};
export type PurchaseFileRepository = {
  // The authenticated ERP entry owns company/role/feature checks and company-scoped snapshots.
  load(companyId: string): Promise<{ products: PurchaseImportProduct[]; excludedCodes: ExcludedCode[] }>;
  // Receipts upsert only. Never invoke date-batches (recalculation/daily replacement).
  saveHistory(companyId: string, rows: ReturnType<typeof buildPurchaseReceiptRows>): Promise<void>;
};

/** Server entry for a verified purchase workbook. Returns pending prices; never applies them. */
export async function importPurchaseFile(repository: PurchaseFileRepository, input: {
  companyId: string; masterFirst?: boolean; kind: "sales" | "purchase"; matrix: readonly unknown[][];
  receiptDate: string; today: string; fileName: string; actor: string;
}) {
  if (input.kind !== "purchase") throw new Error("판매 파일은 매입가 화면에서 가져올 수 없습니다.");
  if (!validId(input.companyId) || !validDate(input.receiptDate) || !validDate(input.today)
    || !input.fileName.trim() || input.fileName.length > 255) throw new Error("회사·파일·적용일을 확인해 주세요.");
  const sheet = buildPurchaseSheet(input.matrix);
  if (sheet.rows.length > 5000) throw new Error("최대 5,000행까지 가능합니다.");
  const { products, excludedCodes } = await repository.load(input.companyId);
  const mapping = suggestPurchaseMapping(sheet);
  const parsed = parsePurchaseLines(sheet, mapping, "auto", undefined, input.today);
  const summaries = flagSummaryLines(parsed.lines);
  const preview = preparePurchaseImport({ sheet, today: input.today, mapping, vatMode: "auto", receiptDate: input.receiptDate, products,
    excludedCodes, skipRows: new Set(summaries) });
  if (preview.error) throw new Error(preview.error);
  const matches = matchPurchaseImportLines(preview.lines, products);
  const reviewRows: number[] = [], returnRows: number[] = [];
  const matched = preview.lines.flatMap(line => {
    if (line.quantity != null && line.quantity < 0) { returnRows.push(line.rowNumber); return []; }
    const product = matches.get(line.rowNumber);
    if (!product || line.supplier && !product.supplierProductId) { reviewRows.push(line.rowNumber); return []; }
    return [{ ...line, productId: product.id, supplierProductId: product.supplierProductId }];
  });
  const byDate = new Map<string, typeof matched>();
  for (const line of matched) byDate.set(line.purchaseDate!, [...(byDate.get(line.purchaseDate!) || []), line]);
  const knownProductIds = new Set(products.map(product => product.id));
  const rows = Array.from(byDate, ([receiptDate, lines]) => buildPurchaseReceiptRows({ companyId: input.companyId,
    receiptDate, lines, fileName: input.fileName, actorName: input.actor, knownProductIds })).flat();
  const candidates: PendingPurchasePrice[] = [];
  const groups = new Map<string, typeof matched>();
  for (const line of matched) groups.set(line.productId, [...(groups.get(line.productId) || []), line]);
  for (const [productId, lines] of Array.from(groups.entries())) {
    const date = lines.reduce((latest, line) => line.purchaseDate! > latest ? line.purchaseDate! : latest, "");
    const latest = lines.filter(line => line.purchaseDate === date);
    const product = matches.get(latest[0].rowNumber)!;
    const currentDate = products.find(item => item.id === productId)?.priceDate;
    if (currentDate && date < currentDate) continue;
    const prices = new Set(latest.map(line => line.cost));
    const unit = product.unit.trim().toLocaleLowerCase("ko");
    const reason = prices.size !== 1 ? "같은 상품·적용일의 상이 단가 확인 필요" : date > input.today ? "미래 적용일 확인 필요"
      : latest.some(line => !unit || line.unit.trim().toLocaleLowerCase("ko") !== unit) ? "단위 환산 확인 필요"
      : latest[0].cost <= 0 ? "0원 확인 필요" : "";
    if (!reason && latest[0].cost === product.cost) continue;
    candidates.push({ productId, supplierProductId: product.supplierProductId, expectedCost: product.cost,
      ...(product.supplierProductId ? { expectedSupplierCost: product.supplierRawCost ?? null } : {}),
      cost: prices.size === 1 ? latest[0].cost : null, priceDate: date, sourceRows: latest.map(line => line.rowNumber), reviewReason: reason });
  }
  // Existing company/date/supplier/purchaseLineKey upsert is retry-safe, including partial writes.
  if (rows.length) await repository.saveHistory(input.companyId, rows);
  const masterHolds = reviewRows.map(rowNumber => ({ rowNumber, reason: "마스터 등록 필요" }));
  return { ...(input.masterFirst ? { masterHolds } : {}), issues: preview.issues, receiptCount: rows.length, targetDates: Array.from(byDate.keys()).sort(), candidates, reviewRows, returnRows,
    skippedCount: preview.skipped.length + preview.dateHolds.length + preview.savedSkipped + summaries.length };
}
