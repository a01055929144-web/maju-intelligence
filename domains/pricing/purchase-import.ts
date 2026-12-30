/**
 * 매입가 엑셀 읽기 규칙 (11/4 대표 요청).
 * - 제목 줄이 위에 있어도 실제 머리글 줄을 찾아 씁니다(빈 머리글은 'A열'처럼 표시).
 * - 필수는 품목·단가. 수량·공급가액·부가세·합계도 받아 두면 매입 기록으로 남길 수 있습니다.
 * - 단가가 부가세 포함인지 별도인지 행마다 정할 수 있고, 저장되는 매입가는 항상 '부가세 별도' 기준입니다.
 * - 같은 품목이 매일 새로 만들어지지 않도록 비교 키(이름+규격, 괄호·띄어쓰기 무시)를 씁니다.
 */
export const PURCHASE_IMPORT_FIELDS = [
  { key: "name", label: "품목", required: true, aliases: ["품목", "품목명", "물품명", "상품명", "품명", "제품명", "품목명(규격)", "상품명(규격)"] },
  { key: "cost", label: "단가", required: true, aliases: ["단가", "매입가", "매입단가", "입고단가", "단가(원)", "매입단가(원)", "입고단가(원)", "원가", "원가(원)"] },
  { key: "spec", label: "규격", aliases: ["규격", "상품규격", "규격정보"] },
  { key: "unit", label: "단위", aliases: ["단위", "원가단위", "입고단위"] },
  { key: "quantity", label: "수량", aliases: ["수량", "입고수량", "매입수량"] },
  { key: "supplyAmount", label: "공급가액", aliases: ["공급가액", "공급가", "공급액"] },
  { key: "vatAmount", label: "부가세", aliases: ["부가세", "세액", "부가세액", "vat"] },
  { key: "totalAmount", label: "합계", aliases: ["합계", "합계금액", "총액", "금액"] },
  { key: "code", label: "ERP 코드", aliases: ["erp코드", "기본코드", "상품코드", "물품코드", "품목코드", "코드"] },
  { key: "supplier", label: "매입처", aliases: ["매입처", "유통사", "공급처", "거래처", "거래처명"] },
  { key: "purchaseDate", label: "구매일", aliases: ["구매일", "구매일자", "매입일", "매입일자", "입고일", "입고일자", "거래일", "거래일자", "일자", "일자-No.", "날짜"] }
] as const;
export type PurchaseImportFieldKey = (typeof PURCHASE_IMPORT_FIELDS)[number]["key"];
export type PurchaseImportMapping = Partial<Record<PurchaseImportFieldKey, number>>;
export type VatMode = "auto" | "included" | "excluded";

export type PurchaseCatalogUnitEvidence = {
  code?: string;
  correctedUnit?: string;
  originalUnit?: string;
  rawName: string;
  spec: string;
};

/** 거래 보정 단위와 별개로, 같은 ERP 품목의 명시된 원문 단위를 상품 기본 단위로 보존합니다. */
export function catalogRegistrationUnits(rows: readonly PurchaseCatalogUnitEvidence[]) {
  const identity = (row: PurchaseCatalogUnitEvidence) => JSON.stringify([
    row.code || row.rawName,
    row.code ? "" : row.spec,
  ]);
  const sourceUnits = new Map<string, Set<string>>();
  for (const row of rows) {
    const unit = (row.originalUnit || "").trim();
    if (!unit) continue;
    const units = sourceUnits.get(identity(row)) || new Set<string>();
    units.add(unit);
    sourceUnits.set(identity(row), units);
  }
  return rows.map((row) => {
    const units = sourceUnits.get(identity(row));
    return units?.size === 1
      ? Array.from(units)[0]
      : (row.correctedUnit || row.originalUnit || "").trim();
  });
}

export function purchaseCatalogMappingKey(row: {
  code?: string;
  rawName: string;
  spec: string;
  supplier?: string;
  unit: string;
}) {
  return JSON.stringify([row.rawName, row.spec, row.unit, row.code || "", row.supplier || ""]);
}

const norm = (value: unknown) => String(value ?? "").normalize("NFKC").toLowerCase().replace(/[\s_\-./()[\]]/g, "");

const CAPACITY_TOKEN = /\d+(?:[.,]\d+)?\s*(?:ml|kg|l|g)\b/gi;
const GRADE_TOKEN = /b\s*급|정상|정품|특급|상급/gi;

/** 상품명·규격에 섞인 용량과 등급을 같은 비교 형식으로 만듭니다. */
export function purchaseSpecification(name: string, spec = "", unit = "") {
  const source = `${name} ${spec} ${unit}`.normalize("NFKC");
  const tokens = (source.match(CAPACITY_TOKEN) || []).map((raw) => {
    const match = raw.replace(",", ".").match(/([\d.]+)\s*(ml|kg|l|g)/i)!;
    const amount = Number(match[1]);
    const measure = match[2].toLowerCase();
    return measure === "l" ? `${amount * 1000}ml` : measure === "kg" ? `${amount * 1000}g` : `${amount}${measure}`;
  });
  for (const raw of source.match(GRADE_TOKEN) || []) tokens.push(raw.replace(/\s/g, "").toLowerCase());
  const withoutKnown = name.normalize("NFKC").replace(CAPACITY_TOKEN, " ").replace(GRADE_TOKEN, " ");
  const singleGrade = withoutKnown.match(/(?:^|[\s()[\]{}_/.-])([특상])(?:$|[\s()[\]{}_/.-])|([특상])$/);
  if (singleGrade) tokens.push(singleGrade[1] || singleGrade[2]);
  return {
    baseName: norm(singleGrade ? withoutKnown.replace(singleGrade[0], " ") : withoutKnown),
    key: Array.from(new Set(tokens)).sort().join("|")
  };
}

export function columnLetter(index: number) {
  let n = index + 1;
  let out = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    out = String.fromCharCode(65 + r) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function fieldForHeader(header: unknown): PurchaseImportFieldKey | null {
  const value = norm(header);
  if (!value) return null;
  for (const field of PURCHASE_IMPORT_FIELDS) if (field.aliases.some((alias) => norm(alias) === value)) return field.key;
  return null;
}

/** 위 10줄 안에서 알려진 머리글이 2개 이상인 첫 줄을 머리글로 봅니다. 없으면 -1(머리글 없음). */
export function detectHeaderRow(matrix: readonly unknown[][]) {
  for (let index = 0; index < Math.min(matrix.length, 10); index++) {
    const hits = (matrix[index] || []).filter((cell) => fieldForHeader(cell)).length;
    if (hits >= 2) return index;
  }
  return -1;
}

export type PurchaseSheet = { columns: Array<{ index: number; letter: string; header: string }>; headerRowNumber: number; rows: Array<{ rowNumber: number; cells: string[] }> };

export function buildPurchaseSheet(matrix: readonly unknown[][]): PurchaseSheet {
  const headerIndex = detectHeaderRow(matrix);
  const width = Math.max(0, ...matrix.slice(0, 200).map((row) => row.length));
  const header = headerIndex >= 0 ? matrix[headerIndex] : [];
  const columns = Array.from({ length: width }, (_, index) => ({ header: String(header[index] ?? "").trim(), index, letter: columnLetter(index) }));
  const rows = matrix
    .map((row, index) => ({ cells: Array.from({ length: width }, (_, column) => String(row[column] ?? "").trim()), rowNumber: index + 1 }))
    .slice(headerIndex + 1)
    .filter((row) => row.cells.some(Boolean));
  return { columns, headerRowNumber: headerIndex + 1, rows };
}

export function suggestPurchaseMapping(sheet: PurchaseSheet): PurchaseImportMapping {
  const mapping: PurchaseImportMapping = {};
  for (const column of sheet.columns) {
    const key = fieldForHeader(column.header);
    if (key && mapping[key] === undefined) mapping[key] = column.index;
  }
  return mapping;
}

const toNumber = (value: string | undefined) => {
  if (value === undefined) return undefined;
  const raw = value.trim();
  if (!raw) return undefined;
  const compact = raw.replace(/[,\s]/g, "").replace(/원$/, "");
  if (!compact) return undefined;
  const n = Number(compact.replace(/^\(([\d.]+)원?\)$/, "-$1"));
  return Number.isFinite(n) ? n : undefined;
};

/** ERP 일자-No.("2026/11/01 -1")의 뒤 전표 번호를 떼고 날짜만 남깁니다. */
const ERP_VOUCHER_SUFFIX = /^(\d{4}\s*[./-]\s*\d{1,2}\s*[./-]\s*\d{1,2})\s*-\s*\d{1,6}$/;

const toPurchaseDate = (value: string | undefined) => {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  const raw = trimmed.match(ERP_VOUCHER_SUFFIX)?.[1] ?? trimmed;
  if (/^\d{5}(?:\.\d+)?$/.test(raw)) return new Date((Number(raw) - 25569) * 86400000).toISOString().slice(0, 10);
  const monthFirst = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const normalized = monthFirst
    ? `${monthFirst[3]}-${monthFirst[1]}-${monthFirst[2]}`
    : raw.replace(/\s/g, "").replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3").replace(/[.일]$/, "").replace(/[년월./]/g, "-");
  const match = normalized.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!match) return undefined;
  const date = `${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}`;
  const parsed = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return parsed.toISOString().slice(0, 10) === date ? date : undefined;
};

/** 11/4: 자주 쓰는 단위. 고객사마다 다른 말은 직접 입력하면 됩니다. */
export const COMMON_UNITS = ["EA", "개", "BOX", "박스", "PACK", "팩", "KG", "G", "L", "ML", "통", "봉", "병", "캔", "판", "단", "망", "포", "미", "마리", "SET", "롤", "장"];
const UNIT_WORDS = new Set(COMMON_UNITS.map((unit) => unit.toLowerCase()).concat(["ea", "box", "pack", "pk", "kg", "g", "l", "ml", "pcs", "set", "bag", "can", "btl"]));

export function isUnitWord(value: string) {
  return UNIT_WORDS.has(value.trim().toLowerCase());
}

/**
 * "냉동오징어 [EA]" → 이름 냉동오징어 · 단위 EA
 * "껍질가리비 [180G*10EA]" → 이름 껍질가리비 · 규격 180G*10EA (단위는 확인 필요)
 * 대괄호 안이 단위 낱말이면 단위, 숫자가 섞여 있으면 규격으로 봅니다.
 * 끝 괄호에 용량이 있거나 같은 규격이 이중 대괄호로 반복돼도 원문은 보존하고 한 번만 분리합니다.
 */
export function splitNameSpec(name: string, spec: string, unit = "") {
  let base = name.trim().replace(/\[\[([^\[\]]+)\]\]\s*$/, "[$1]");
  const inferredSpecs: string[] = [];
  let parsedUnit = unit.trim();
  for (;;) {
    const match = base.match(/^(.*?)\s*\[([^\]]+)\]\s*$/);
    if (!match) break;
    const inner = match[2].trim();
    base = match[1].trim();
    if (isUnitWord(inner)) parsedUnit ||= inner;
    else {
      const duplicate = inferredSpecs.findIndex(value => norm(value) === norm(inner));
      if (duplicate >= 0) inferredSpecs[duplicate] = inner;
      else inferredSpecs.unshift(inner);
    }
  }
  const parenthetical = base.match(/^(.*?)\s*\(([^()]*)\)\s*$/);
  if (parenthetical && /\d+(?:[.,]\d+)?\s*(?:ml|kg|l|g)\b/i.test(parenthetical[2])) {
    base = parenthetical[1].trim();
    if (!inferredSpecs.some(value => norm(value) === norm(parenthetical[2]))) inferredSpecs.unshift(parenthetical[2].trim());
  }
  return { name: base, spec: spec.trim() || inferredSpecs.join(" "), unit: parsedUnit };
}

/** 품목 비교 키: 이름+규격, 대소문자·띄어쓰기·괄호 무시. 같은 키는 같은 품목으로 봅니다. */
export function purchaseLineKey(name: string, spec: string) {
  return norm(`${name}${spec}`);
}

/** 단가가 부가세 포함인지 추정. 수량·합계·공급가액이 있을 때만 판단하고, 모르면 별도로 봅니다. */
export function inferVatIncluded(input: { cost: number; quantity?: number; supplyAmount?: number; vatAmount?: number; totalAmount?: number }) {
  if (input.vatAmount === 0) return false;
  const qty = input.quantity && input.quantity > 0 ? input.quantity : undefined;
  if (!qty) return false;
  const amount = input.cost * qty;
  const near = (a: number, b?: number) => b !== undefined && b > 0 && Math.abs(a - b) / b <= 0.01;
  if (near(amount, input.supplyAmount)) return false;
  if (near(amount, input.totalAmount) && input.supplyAmount !== undefined && input.totalAmount !== undefined && input.totalAmount > input.supplyAmount) return true;
  return false;
}

export function costExcludingVat(cost: number, included: boolean) {
  return included ? Math.round((cost / 1.1) * 100) / 100 : cost;
}

export type PurchaseImportLine = {
  rowNumber: number;
  code: string;
  name: string;
  spec: string;
  unit: string;
  /** 파일에서 읽은 단위. 화면에서 거래 단위를 보정해도 상품 기본 단위 근거로 보존합니다. */
  sourceUnit?: string;
  supplier: string;
  rawCost: number;
  quantity?: number;
  supplyAmount?: number;
  vatAmount?: number;
  totalAmount?: number;
  vatIncluded: boolean;
  /** 부가세 열을 골랐을 때만: 금액 있음=과세, 명시적 0=면세, 빈칸=미정. */
  taxType?: "taxable" | "exempt";
  cost: number;
  lineKey: string;
  raw: string[];
  /** 엑셀 원문 상품명(대괄호 포함 그대로). 원문 연결(별칭)에 씁니다. */
  rawName: string;
  /** 파일에 구매일 열이 있을 때만 설정됩니다. 없으면 업로드 화면의 날짜를 사용합니다. */
  purchaseDate?: string;
};

/** 새 상품 줄에 해당하는 아직 연결되지 않은 원본 행 번호. 같은 품목이 여러 날짜에 있으면 모두 찾습니다. */
export function newProductSourceRows(
  lines: readonly (PurchaseImportLine & { productId?: string })[],
  rows: readonly { rowId: string; code: string; rawName?: string; fileSpec: string; fileUnit?: string; supplier: string }[],
) {
  return lines.filter((line) => !line.productId && rows.some((row) => String(line.rowNumber) === row.rowId
    || line.supplier === row.supplier && line.code === row.code && (row.code !== "" || line.rawName === row.rawName
      && line.spec === row.fileSpec && (line.sourceUnit ?? line.unit) === (row.fileUnit ?? "")))).map((line) => line.rowNumber);
}

export function catalogTaxEvidence(taxType: "taxable" | "exempt") {
  return { supplyAmount: 100, vat: taxType === "taxable" ? 10 : 0 };
}

export function parsePurchaseLines(
  sheet: PurchaseSheet, mapping: PurchaseImportMapping, vatMode: VatMode,
  shouldExcludeReturn?: (rowNumber: number) => boolean,
  uploadDate = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" }),
) {
  if (mapping.name === undefined || mapping.cost === undefined) throw new Error("필수 열(품목·단가)을 골라 주세요.");
  const lines: PurchaseImportLine[] = [];
  const skipped: number[] = [];
  const issues: { rowNumber: number; reason: string }[] = [];
  const dateIssues: number[] = [];
  const excludedReturnRows: number[] = [];
  const read = (cells: string[], key: PurchaseImportFieldKey) => (mapping[key] === undefined ? "" : cells[mapping[key]!] || "");
  const dates = sheet.rows.map(row => toPurchaseDate(read(row.cells, "purchaseDate")));
  const years = new Set(dates.flatMap(date => date ? [date.slice(0, 4)] : []));
  const fileYear = Array.from(years)[0];
  const uploadYear = Number(uploadDate.slice(0, 4));
  for (let index = 0; index < sheet.rows.length; index++) {
    const row = sheet.rows[index];
    const rawName = read(row.cells, "name");
    // 12/29 중앙식자재: ERP가 단가를 414.285처럼 소수 셋째 자리까지 내보냄 → 저장 검사(원 단위 소수 둘째 자리)에서
    // 파일 전체가 "최대 5,000행" 오류로 막혔다. 단가는 원 단위 소수 둘째 자리로 반올림해 읽는다(원문은 rawValues에 그대로).
    const parsedCost = toNumber(read(row.cells, "cost"));
    const rawCost = parsedCost === undefined ? undefined : Math.round(parsedCost * 100) / 100;
    if (!rawName || rawCost === undefined || rawCost < 0 || rawCost > 1_000_000_000) {
      skipped.push(row.rowNumber);
      issues.push({ rowNumber: row.rowNumber, reason: !rawName ? "품목 미입력" : "단가 형식 또는 범위 오류" });
      continue;
    }
    const quantity = toNumber(read(row.cells, "quantity"));
    if (quantity !== undefined && quantity < 0 && shouldExcludeReturn?.(row.rowNumber)) {
      excludedReturnRows.push(row.rowNumber);
      continue;
    }
    const sourceUnit = read(row.cells, "unit");
    const { name, spec, unit } = splitNameSpec(rawName, read(row.cells, "spec"), sourceUnit);
    let purchaseDate = dates[index];
    if (mapping.purchaseDate !== undefined && !purchaseDate) {
      const short = read(row.cells, "purchaseDate").trim().match(/^(\d{1,2})\/(\d{1,2})$/);
      if (short && years.size <= 1) {
        const monthDay = short[1].padStart(2, "0") + "-" + short[2].padStart(2, "0");
        const year = fileYear ?? (monthDay > uploadDate.slice(5) ? uploadYear - 1 : uploadYear);
        purchaseDate = toPurchaseDate(year + "-" + monthDay);
      }
    }
    if (mapping.purchaseDate !== undefined && !purchaseDate) {
      dateIssues.push(row.rowNumber);
      issues.push({ rowNumber: row.rowNumber, reason: years.size > 1 && /^\d{1,2}\/\d{1,2}$/.test(read(row.cells, "purchaseDate"))
        ? "구매일 연도 확인 필요" : "구매일 누락 또는 형식 오류" });
      continue;
    }
    const supplyAmount = toNumber(read(row.cells, "supplyAmount"));
    const vatAmount = toNumber(read(row.cells, "vatAmount"));
    const totalAmount = toNumber(read(row.cells, "totalAmount"));
    const vatIncluded = vatMode === "auto" ? inferVatIncluded({ cost: rawCost, quantity, supplyAmount, totalAmount, vatAmount }) : vatMode === "included";
    const taxType = mapping.vatAmount === undefined || vatAmount === undefined || vatAmount < 0
      ? undefined
      : vatAmount > 0 ? "taxable" as const : "exempt" as const;
    lines.push({
      code: read(row.cells, "code"),
      cost: costExcludingVat(rawCost, vatIncluded),
      lineKey: purchaseLineKey(name, `${spec}${unit}`),
      name,
      purchaseDate,
      quantity,
      raw: row.cells,
      rawName,
      rawCost,
      rowNumber: row.rowNumber,
      spec,
      sourceUnit: sourceUnit || unit,
      supplier: read(row.cells, "supplier"),
      supplyAmount,
      taxType,
      totalAmount,
      unit,
      vatAmount,
      vatIncluded
    });
  }
  // 12/30 대표: 세액이 파일 전체에서 0뿐이면 ERP가 세액을 채우지 않은 것이라 면세 근거가 아니다(라면·용기도 0).
  // 과세 행(세액 > 0)이 하나라도 있는 파일에서만 0을 면세로 본다. 연결된 상품은 상품 마스터의 과세 구분이 먼저다.
  if (!lines.some(line => line.taxType === "taxable")) for (const line of lines) line.taxType = undefined;
  return { lines, skipped, issues, dateIssues, excludedReturnRows };
}

export type PurchasePriceConflict = {
  key: string;
  purchaseDate?: string;
  name: string;
  spec: string;
  unit: string;
  supplier: string;
  candidates: PurchaseImportLine[];
};

export type PurchaseImportMergeResult = PurchaseImportLine[] & { conflicts: PurchasePriceConflict[] };

/** 같은 품목·구매일·단가만 합치고, 가격이 다르면 자동 선택하지 않고 후보를 반환합니다. */
export function mergeDuplicateLines(lines: readonly PurchaseImportLine[]): PurchaseImportMergeResult {
  const groups = new Map<string, PurchaseImportLine[]>();
  for (const line of lines) {
    const key = `${line.code ? `code:${norm(line.code)}` : line.lineKey}|${norm(line.supplier)}|${line.purchaseDate || "undated"}`;
    groups.set(key, [...(groups.get(key) || []), line]);
  }
  const merged: PurchaseImportLine[] = [];
  const conflicts: PurchasePriceConflict[] = [];
  for (const [key, candidates] of Array.from(groups.entries())) {
    if (new Set(candidates.map((line) => line.cost)).size > 1) {
      const first = candidates[0];
      conflicts.push({ key, purchaseDate: first.purchaseDate, name: first.name, spec: first.spec, unit: first.unit, supplier: first.supplier, candidates: [...candidates] });
      continue;
    }
    merged.push(candidates.slice(1).reduce((line, next) => ({
      ...next,
      quantity: (line.quantity || 0) + (next.quantity || 0) || undefined
    }), candidates[0]));
  }
  return Object.assign(merged, { conflicts });
}
