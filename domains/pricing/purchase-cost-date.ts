import type { PurchaseImportLine } from "./purchase-import";

export const MAX_PURCHASE_DATE_BODY_BYTES = 4_000_000;
export type DatedPurchaseLine = PurchaseImportLine & { productId?: string; supplierProductId?: string };
export type PurchaseDateRow = {
  recoveryId?: string;
  replaceUndatedCurrent?: boolean; expectedPurchasePrice?: number;
  productId: string; supplierProductId?: string; priceDate: string; cost: number; supplierCost?: number;
  selectedSourceRowNumber: number; priceSelected: boolean; priceHeld: boolean; lineKey: string;
  productName: string; spec: string; unit: string; supplierName: string; erpCode: string;
  quantity?: number; unitPrice: number; priceIncludesVat: boolean; taxType?: "taxable" | "exempt";
  supplyAmount?: number; vatAmount?: number; totalAmount?: number; rawValues: string[];
};
export const validDate = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && !Number.isNaN(Date.parse(value + "T00:00:00Z")) && new Date(value + "T00:00:00Z").toISOString().slice(0, 10) === value;
export const validId = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const money = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 999999999999.99 && Number(value.toFixed(2)) === value;

/** Price selection may collapse candidates; receipt rows always come from the original parser output. */
export function purchaseRowHolds(lines: readonly DatedPurchaseLine[], selectedRows: readonly number[], heldRows: readonly number[], conflicted = new Set<string>()) {
  const selected = new Set(selectedRows), held = new Set(heldRows);
  const groups = new Map<string, DatedPurchaseLine[]>();
  const reasons = new Map<number, string>();
  for (const line of lines) {
    const key = JSON.stringify([line.productId, line.purchaseDate]);
    const group = groups.get(key) ?? [];
    group.push(line);
    groups.set(key, group);
    if (line.productId && conflicted.has(line.productId)) reasons.set(line.rowNumber, "현재가 후보 겹침");
    else if (line.cost === 0) reasons.set(line.rowNumber, "단가 0원");
    else if (line.quantity === 0) reasons.set(line.rowNumber, "수량 0");
  }
  for (const group of Array.from(groups.values())) {
    const picks = group.filter(line => selected.has(line.rowNumber));
    const blocked = group.some(line => held.has(line.rowNumber));
    const conflict = new Set(picks.map(line => line.cost)).size > 1;
    if (blocked || conflict || !picks.length || picks.some(line => reasons.has(line.rowNumber))) {
      held.add(group[0].rowNumber);
      for (const line of picks) selected.delete(line.rowNumber);
      for (const line of group) if (!reasons.has(line.rowNumber) && (conflict || (!picks.length && new Set(group.map(line => line.cost)).size > 1))) {
        reasons.set(line.rowNumber, "같은 날 적용 단가 미확정");
      }
    }
  }
  return { selected: Array.from(selected), held: Array.from(held), notes: lines.filter(line => reasons.has(line.rowNumber)).map(line => `${line.rowNumber}행 ${line.name}: ${reasons.get(line.rowNumber)}`) };
}

export function buildPurchaseDateRows(lines: readonly DatedPurchaseLine[], selectedRows: readonly number[], heldRows: readonly number[], priceOrigins: ReadonlyMap<number, "automatic" | "customer"> = new Map()): PurchaseDateRow[] {
  const selected = new Set(selectedRows), held = new Set(heldRows);
  const groups = new Map<string, DatedPurchaseLine[]>();
  for (const line of lines) {
    if (!line.productId || !validDate(line.purchaseDate)) throw new Error("원본 거래의 상품 연결과 적용일을 확인해 주세요.");
    const key = `${line.productId}|${line.purchaseDate}`;
    const group = groups.get(key) || []; group.push(line); groups.set(key, group);
  }
  const chosen = new Set<number>(), heldChosen = new Set<number>();
  for (const group of Array.from(groups.values())) {
    const holds = group.filter(line => held.has(line.rowNumber));
    const picks = group.filter(line => selected.has(line.rowNumber));
    if (holds.length && picks.length) throw new Error("같은 상품·날짜에 선택과 보류가 함께 있습니다.");
    if (holds.length) heldChosen.add(holds[0].rowNumber);
    else if (picks.length && new Set(picks.map(line => line.cost)).size === 1) chosen.add(picks[0].rowNumber);
    else throw new Error("상품·날짜마다 적용할 원문 행 또는 보류를 확인해 주세요.");
  }
  const rows = lines.map(line => ({ productId: line.productId!, supplierProductId: line.supplierProductId, priceDate: line.purchaseDate!,
    cost: line.cost, supplierCost: line.supplierProductId ? line.cost : undefined, selectedSourceRowNumber: line.rowNumber,
    priceSelected: chosen.has(line.rowNumber), priceHeld: heldChosen.has(line.rowNumber), lineKey: line.lineKey,
    productName: line.name, spec: line.spec, unit: line.unit, supplierName: line.supplier, erpCode: line.code,
    quantity: line.quantity, unitPrice: line.rawCost, priceIncludesVat: line.vatIncluded, taxType: line.taxType,
    supplyAmount: line.supplyAmount, vatAmount: line.vatAmount, totalAmount: line.totalAmount, rawValues: chosen.has(line.rowNumber) && priceOrigins.has(line.rowNumber) ? [...line.raw, "maju:priceChoice=" + priceOrigins.get(line.rowNumber)] : line.raw }));
  // Keep a linked return as a structured receipt row, but never let it create or update the current purchase price.
  for (const row of rows) if (typeof row.quantity === "number" && row.quantity < 0) {
    if (row.priceSelected) { row.priceSelected = false; row.priceHeld = true; }
  }
  const candidateRows: PurchaseDateRow[] = rows;
  if (!validPurchaseDateRows(rows)) {
    // 12/29: 어떤 줄이 문제인지 몰라 "최대 5,000행" 안내만 보고 행 수 문제로 오해했다 → 형식이 틀린 첫 원본 행 번호를 알려 준다.
    const prefix = "저장할 원본 거래행을 확인해 주세요.";
    if (candidateRows.length > 5000) throw new Error(`${prefix} 한 번에 5,000행까지 저장할 수 있습니다. 파일을 나눠 올려 주세요.`);
    const zero = candidateRows.find(row => row.priceSelected && !(row.cost > 0));
    if (zero) throw new Error(`${prefix} 원본 ${zero.selectedSourceRowNumber}행(${zero.productName})은 단가가 0원이라 현재 매입가로 쓸 수 없습니다. 보류해 주세요.`);
    const bad = candidateRows.find(row => !validPurchaseDateRows([{ ...row, priceSelected: true, priceHeld: false, cost: row.cost > 0 ? row.cost : 1 }]));
    throw new Error(bad ? `${prefix} 원본 ${bad.selectedSourceRowNumber}행(${bad.productName})의 값 형식을 확인해 주세요. 금액은 소수 둘째 자리까지 저장됩니다.`
      : `${prefix} 같은 상품·같은 날짜에 현재 매입가로 쓸 행을 하나만 고르거나 보류해 주세요.`);
  }
  return rows;
}

const PRICE_MULTIPLIERS = [4, 6, 8, 10, 12, 20, 24, 30];
export function purchasePriceJump(previous: number, next: number) {
  if (previous <= 0 || next <= 0) return false;
  const ratio = Math.max(previous, next) / Math.min(previous, next);
  return Math.abs(next / previous - 1) > 0.3 || PRICE_MULTIPLIERS.some(value => Math.abs(ratio - value) / value <= 0.05);
}

/**
 * 저장 중에 기존 상품으로 연결된 행은 화면의 급변·상이 단가 확인을 거치지 않았습니다.
 * 가격에 쓸 행(pickedRows)이 급변이거나, 단가가 서로 다르거나, 보류한 행과 섞이면 이력만 남기고 현재 매입가 변경을 보류합니다.
 * 이미 하나로 고른 가격은 그대로 존중합니다.
 */
export function relinkedPriceHolds(lines: readonly DatedPurchaseLine[], relinkedRows: ReadonlySet<number>, currentCosts: ReadonlyMap<string, number>,
  pickedRows: ReadonlySet<number>, heldRows: ReadonlySet<number>) {
  const groups = new Map<string, DatedPurchaseLine[]>();
  for (const line of lines) {
    const key = `${line.productId}|${line.purchaseDate}`;
    groups.set(key, [...(groups.get(key) || []), line]);
  }
  return Array.from(groups.values()).flatMap(group => {
    if (!group.some(line => relinkedRows.has(line.rowNumber))) return [];
    const current = currentCosts.get(group[0].productId || "") || 0;
    const picks = group.filter(line => pickedRows.has(line.rowNumber) && !heldRows.has(line.rowNumber));
    const review = picks.length > 0 && (group.some(line => heldRows.has(line.rowNumber))
      || new Set(picks.map(line => line.cost)).size > 1 || picks.some(line => purchasePriceJump(current, line.cost)));
    return review ? group.map(line => line.rowNumber) : [];
  });
}

/** Keeps every receipt row but holds current price until units match or a conversion contract is confirmed. */
/**
 * ERP 매입 파일은 "[1KG*10EA]"처럼 규격만 있고 단위가 빈 행이 많다. 낱개(EA)로 파는 상품이면 그 단가를 낱개 단가로 본다.
 * KG·BOX처럼 무게나 묶음으로 파는 상품은 포장 단가일 수 있어 추정하지 않는다. 30% 넘는 급변 보류는 화면에서 따로 적용한다.
 */
// ERP 파일에 단위 열이 없고 규격이 "KG"·"BOX"·"마리"처럼 단위 한 단어뿐이면 그 단위를 매입 단위로 본다(12/30 중앙식자재).
// "BOX(4KG)"처럼 괄호가 붙은 포장 규격은 상품 마스터도 EA로 팔기 때문에 추정하지 않는다(기존처럼 빈 단위 = 낱개 규칙).
const SPEC_UNITS = new Set(["ea", "개", "box", "박스", "pack", "팩", "kg", "g", "l", "ml", "통", "봉", "병", "캔", "판", "단", "망", "포", "미", "마리", "set", "롤", "장"]);
export function effectivePurchaseUnit(unit: string, spec = "") {
  if (unit.trim()) return unit.trim();
  const head = spec.trim().match(/^([A-Za-z가-힣]+)$/)?.[1] ?? "";
  return SPEC_UNITS.has(head.toLocaleLowerCase("ko")) ? head : "";
}

// 12/30 대표: 매입 줄이 상품 마스터에 연결됐는데 파일에 단위가 없으면 마스터 단위를 그대로 쓴다(매번 단위를 묻지 않는다).
// 마스터에도 단위가 없으면 단위를 알 수 없으므로 기존처럼 확인한다.
export function blankUnitIsEach(purchaseUnit: string, salesUnit: string) {
  return !purchaseUnit.trim() && Boolean(salesUnit.trim());
}

/** 연결된 상품에 과세 구분이 있으면 파일의 세액 추정보다 상품 마스터를 따른다. */
export function withMasterTaxType<T extends { productId?: string; taxType?: "taxable" | "exempt" }>(lines: readonly T[], masterTax: ReadonlyMap<string, "taxable" | "exempt" | undefined>) {
  return lines.map(line => {
    const tax = line.productId ? masterTax.get(line.productId) : undefined;
    return tax && tax !== line.taxType ? { ...line, taxType: tax } : line;
  });
}

export function holdUnitMismatchedPrices(
  rows: readonly PurchaseDateRow[],
  salesUnits: ReadonlyMap<string, string>,
  confirmedSupplierProducts: ReadonlySet<string> = new Set(),
  confirmedProductUnits: ReadonlySet<string> = new Set()
) {
  return rows.map(row => {
    const salesUnit = (salesUnits.get(row.productId) || "").trim().toLocaleLowerCase("ko");
    const purchaseUnit = effectivePurchaseUnit(row.unit, row.spec).toLocaleLowerCase("ko");
    const conversionConfirmed = Boolean(row.supplierProductId && confirmedSupplierProducts.has(`${row.productId}|${row.supplierProductId}`))
      || Boolean(purchaseUnit && confirmedProductUnits.has(`${row.productId}|${purchaseUnit}`));
    if (!row.priceSelected || blankUnitIsEach(purchaseUnit, salesUnit) || purchaseUnit && salesUnit && (purchaseUnit === salesUnit || conversionConfirmed)) return row;
    return { ...row, priceSelected: false, priceHeld: true, replaceUndatedCurrent: undefined, expectedPurchasePrice: undefined };
  });
}

/** Future receipt rows remain history, but cannot become the current price before their effective day. */
export function holdFuturePrices(rows: readonly PurchaseDateRow[], today: string) {
  if (!validDate(today)) throw new Error("현재 날짜를 확인해 주세요.");
  return rows.map(row => row.priceSelected && row.priceDate > today
    ? { ...row, priceSelected: false, priceHeld: true, replaceUndatedCurrent: undefined, expectedPurchasePrice: undefined }
    : row);
}

export function validPurchaseDateRows(value: unknown): value is PurchaseDateRow[] {
  if (!Array.isArray(value) || !value.length || value.length > 5000) return false;
  const sourceRows = new Set<number>();
  const groups = new Map<string, { selected: number; held: number }>();
  const keys = new Set(["recoveryId", "replaceUndatedCurrent", "expectedPurchasePrice", "productId", "supplierProductId", "priceDate", "cost", "supplierCost", "selectedSourceRowNumber", "priceSelected", "priceHeld", "lineKey", "productName", "spec", "unit", "supplierName", "erpCode", "quantity", "unitPrice", "priceIncludesVat", "taxType", "supplyAmount", "vatAmount", "totalAmount", "rawValues"]);
  for (const row of value) {
    if (!row || typeof row !== "object" || Array.isArray(row) || Object.keys(row).some(key => !keys.has(key))
      || !validId(row.productId) || (row.supplierProductId !== undefined && !validId(row.supplierProductId))
      || (row.replaceUndatedCurrent !== undefined && typeof row.replaceUndatedCurrent !== "boolean")
      || (row.replaceUndatedCurrent === true && (!row.priceSelected || !money(row.expectedPurchasePrice)))
      || (row.expectedPurchasePrice !== undefined && !money(row.expectedPurchasePrice))
      || (row.recoveryId !== undefined && !validId(row.recoveryId))
      || !validDate(row.priceDate) || !money(row.cost) || !money(row.unitPrice)
      || (row.priceSelected && row.cost <= 0)
      || (row.supplierProductId && !money(row.supplierCost))
      || !Number.isSafeInteger(row.selectedSourceRowNumber) || row.selectedSourceRowNumber < 1 || sourceRows.has(row.selectedSourceRowNumber)
      || typeof row.priceSelected !== "boolean" || typeof row.priceHeld !== "boolean" || typeof row.priceIncludesVat !== "boolean"
      || ["lineKey", "productName", "spec", "unit", "supplierName", "erpCode"].some(key => typeof row[key] !== "string" || row[key].length > 1000)
      || !row.productName.trim()
      || (row.taxType !== undefined && !["taxable", "exempt"].includes(row.taxType))
      || ["quantity", "supplyAmount", "vatAmount", "totalAmount"].some(key => row[key] !== undefined && (typeof row[key] !== "number" || !Number.isFinite(row[key]) || Math.abs(row[key]) > 999999999999.99))
      || !Array.isArray(row.rawValues) || row.rawValues.length > 201
      || (row.rawValues.length === 201 && !["maju:priceChoice=automatic", "maju:priceChoice=customer"].includes(row.rawValues[200]))
      || row.rawValues.some((cell: unknown) => typeof cell !== "string" || cell.length > 10000)) return false;
    sourceRows.add(row.selectedSourceRowNumber);
    const key = `${row.productId}|${row.priceDate}`;
    const group = groups.get(key) || { selected: 0, held: 0 };
    group.selected += Number(row.priceSelected); group.held += Number(row.priceHeld); groups.set(key, group);
  }
  return Array.from(groups.values()).every(group => group.selected === 1 && group.held === 0 || group.selected === 0 && group.held === 1);
}
