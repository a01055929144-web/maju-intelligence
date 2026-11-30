import { aliasKey, matchByAlias, matchCostImportRow, mergePurchaseLinesForCatalog, type CostProduct } from "@/domains/pricing/purchase-cost";
import { buildPurchaseSheet, parsePurchaseLines, suggestPurchaseMapping, type PurchaseImportLine, type PurchaseImportMapping, type PurchaseSheet, type VatMode } from "@/domains/pricing/purchase-import";
import { flagSummaryLines, matchesExcludedCode, type ExcludedCode } from "@/domains/pricing/purchase-excluded-codes";
import { buildPurchaseDateRows, validDate, validId, type PurchaseDateRow } from "@/domains/pricing/purchase-cost-date";

export type PurchaseImportProduct = CostProduct & { priceDate?: string };

/** Shared preview only: manual selection, registration and price writes remain explicit UI commands. */
export function preparePurchaseImport(input: {
  sheet: PurchaseSheet; mapping?: PurchaseImportMapping; vatMode: VatMode; receiptDate: string;
  products: readonly PurchaseImportProduct[]; skipRows?: ReadonlySet<number>; excludedCodes?: ExcludedCode[];
}) {
  const { sheet, vatMode, receiptDate, products, skipRows = new Set<number>(), excludedCodes = [] } = input;
  const mapping = input.mapping ?? suggestPurchaseMapping(sheet);
  const parsed = parsePurchaseLines(sheet, mapping, vatMode);
  if (!parsed.lines.length && !parsed.dateIssues.length) throw new Error("적용할 품목·단가가 없습니다. 파일과 필수 열을 확인해 주세요.");
  if (parsed.dateIssues.length) throw new Error(`구매일을 읽지 못한 원본 ${parsed.dateIssues.join(", ")}행을 수정해 주세요. 날짜 오류 행을 생략하고 저장하지 않습니다.`);
  const hasDates = mapping.purchaseDate !== undefined;
  const savedOut = (line: PurchaseImportLine) => matchesExcludedCode(line, excludedCodes);
  const kept = parsed.lines.filter(line => !skipRows.has(line.rowNumber) && !savedOut(line));
  const all = parsed.lines.map(line => ({ ...line, purchaseDate: hasDates ? line.purchaseDate : receiptDate }));
  const savedSkipped = parsed.lines.filter(savedOut).length;
  if (!kept.length) return { lines: [], merged: [], conflicts: [], skipped: [], hasDates, all, savedSkipped, error: "모든 줄이 제외되었습니다. 제외를 풀거나 다른 파일을 올려 주세요." };
  const lines = kept.map(line => {
    const date = hasDates ? line.purchaseDate : receiptDate;
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date + "T00:00:00Z")))
      throw new Error(`${line.rowNumber}행의 적용일을 확인해 주세요. 구매일 열이 있으면 빈 날짜를 업로드 적용일로 대신하지 않습니다.`);
    return { ...line, purchaseDate: date };
  });
  const merged = mergePurchaseLinesForCatalog(lines, products);
  return { lines, merged: merged.merged, conflicts: merged.conflicts, skipped: parsed.skipped, hasDates, all, savedSkipped, error: "" };
}

export function matchPurchaseImportLines(lines: readonly PurchaseImportLine[], products: readonly PurchaseImportProduct[]) {
  return new Map(lines.map(line => [line.rowNumber,
    matchByAlias(aliasKey(line.rawName, line.spec, line.unit), line.supplier, products) || matchCostImportRow(line, products)]));
}

export type PendingPurchasePrice = {
  productId: string; supplierProductId?: string; expectedCost: number; expectedSupplierCost?: number | null;
  cost: number | null; priceDate: string; sourceRows: number[]; reviewReason: string;
};
export type PurchaseFileRepository = {
  // The authenticated ERP entry owns company/role/feature checks and company-scoped snapshots.
  load(companyId: string): Promise<{ products: PurchaseImportProduct[]; excludedCodes: ExcludedCode[] }>;
  // Requires an independently verified history-only writer. The existing date-batches RPC
  // recalculates prices and invalidates prior daily uploads, so it is NOT a valid adapter.
  // No runtime adapter is wired until that prerequisite is resolved with the ERP entry owner.
  saveHistory(input: { companyId: string; batchId: string; receiptDate: string; fileName: string; actor: string; rows: PurchaseDateRow[] }): Promise<{
    batchId: string; status: string; rowCount: number; recalcRunId: string | null; historyOnlyProductCount: number;
  }>;
};

/** Server entry for a verified purchase workbook. Returns pending prices; never applies them. */
export async function importPurchaseFile(repository: PurchaseFileRepository, input: {
  companyId: string; runId: string; kind: "sales" | "purchase"; matrix: readonly unknown[][];
  receiptDate: string; today: string; fileName: string; actor: string;
}) {
  if (input.kind !== "purchase") throw new Error("판매 파일은 매입가 화면에서 가져올 수 없습니다.");
  if (!validId(input.companyId) || !validId(input.runId) || !validDate(input.receiptDate) || !validDate(input.today)
    || !input.fileName.trim() || input.fileName.length > 255) throw new Error("회사·실행 번호·파일·적용일을 확인해 주세요.");
  const sheet = buildPurchaseSheet(input.matrix);
  if (sheet.rows.length > 5000) throw new Error("최대 5,000행까지 가능합니다.");
  const { products, excludedCodes } = await repository.load(input.companyId);
  const mapping = suggestPurchaseMapping(sheet);
  const parsed = parsePurchaseLines(sheet, mapping, "auto");
  const summaries = flagSummaryLines(parsed.lines);
  const preview = preparePurchaseImport({ sheet, mapping, vatMode: "auto", receiptDate: input.receiptDate, products,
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
  const held = new Map<string, number>();
  for (const line of matched) held.set(`${line.productId}|${line.purchaseDate}`, held.get(`${line.productId}|${line.purchaseDate}`) ?? line.rowNumber);
  const rows = matched.length ? buildPurchaseDateRows(matched, [], Array.from(held.values())) : [];
  const candidates: PendingPurchasePrice[] = [];
  const groups = new Map<string, typeof matched>();
  for (const line of matched) groups.set(line.productId, [...(groups.get(line.productId) || []), line]);
  for (const [productId, lines] of groups) {
    const date = lines.reduce((latest, line) => line.purchaseDate! > latest ? line.purchaseDate! : latest, "");
    const latest = lines.filter(line => line.purchaseDate === date);
    const product = matches.get(latest[0].rowNumber)!;
    if (product.priceDate && date < product.priceDate) continue;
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
  // The ERP run UUID must be reused across retries; the existing RPC rejects changed payloads.
  const batch = rows.length ? await repository.saveHistory({ companyId: input.companyId, batchId: input.runId,
    receiptDate: input.receiptDate, fileName: input.fileName, actor: input.actor, rows }) : null;
  if (batch && (batch.batchId !== input.runId || batch.status !== "completed" || batch.rowCount !== rows.length
    || batch.recalcRunId !== null || batch.historyOnlyProductCount !== new Set(rows.map(row => row.productId)).size))
    throw new Error("이력 전용 저장 결과를 확인하지 못했습니다. 같은 실행 번호로 다시 확인해 주세요.");
  return { batchId: batch?.batchId ?? null, receiptCount: rows.length, candidates, reviewRows, returnRows,
    skippedCount: preview.skipped.length + preview.savedSkipped + summaries.length };
}
