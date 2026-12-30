import { mergeDuplicateLines, purchaseSpecification, splitNameSpec, type PurchaseImportLine, type PurchasePriceConflict } from "./purchase-import";
import { supplierNameKey } from "./supplier-name";

export type CostProduct = {
  id: string;
  code: string;
  name: string;
  spec: string;
  unit: string;
  cost: number;
  createdAt?: string;
  /** 판매중지·숨김 상품. 매입처 연결은 유지하지만 목록과 새 연결 후보에는 보이지 않습니다. */
  hidden?: boolean;
  /** ERP 마스터에서 숨김으로 등록해 아직 매입한 적 없는 상품. 원문이나 코드가 똑같을 때만 붙이고 이름으로는 추정하지 않는다. */
  sourceOnly?: boolean;
  taxType?: "taxable" | "exempt";
  supplierProductId?: string;
  supplierCode?: string;
  supplierName?: string;
  supplierAliases?: string[];
  /** 매입처 상품이 기억하는 엑셀 원문 키(원문 상품명|규격|단위). 이름을 고쳐도 원문으로 다시 찾습니다. */
  supplierRawKey?: string;
  /** 12/29: 마스터 원문("품목명 [규격]")을 품목명·규격이 나뉜 매입 파일 줄과도 맞추기 위한 두 번째 키. */
  supplierRawKeyAlt?: string;
  /** Raw supplier-unit amount for the atomic batch's optimistic concurrency check. */
  supplierRawCost?: number | null;
};

export type PurchaseCostCandidate = {
  productId: string;
  supplierProductId: string;
  supplierName: string;
  cost: number;
  direction: "increase" | "decrease" | "review";
  reviewReason?: string;
};

export function selectPurchaseCostCandidate(
  productId: string,
  currentCost: number,
  suppliers: readonly { id: string; supplierName: string; latestCost: number | null; confirmed: boolean }[]
): PurchaseCostCandidate | null {
  const selected = suppliers
    .filter((supplier) => supplier.confirmed && supplier.latestCost != null && Number.isFinite(supplier.latestCost) && supplier.latestCost > 0)
    .sort((a, b) => Number(a.latestCost) - Number(b.latestCost) || a.id.localeCompare(b.id))[0];
  if (!selected || selected.latestCost === currentCost) return null;
  return {
    productId,
    supplierProductId: selected.id,
    supplierName: selected.supplierName,
    cost: Number(selected.latestCost),
    direction: Number(selected.latestCost) > currentCost ? "increase" : "decrease"
  };
}

export type CostImportRow = {
  code: string;
  name: string;
  spec: string;
  unit: string;
  supplier: string;
  cost: number;
};

const normalized = (value: string) => value.normalize("NFKC").toLocaleLowerCase("ko").replace(/\s+/g, "").trim();

/**
 * 상품관리에 이미 연결된 매입처 원문(이름+규격)과 같으면 그 상품으로 봅니다.
 * 상품관리 규격은 "720g(60g*12)" → "720g"처럼 줄어 저장돼 규격끼리 비교하면 놓칩니다.
 * 단위가 서로 다르거나 후보 상품이 둘 이상이면 추정하지 않습니다.
 */
function matchConfirmedSource(row: CostImportRow, choices: readonly CostProduct[]) {
  if (!row.supplier.trim()) return null;
  const identity = looseKey(`${row.name}${row.spec}`);
  const unit = looseKey(row.unit);
  if (!identity) return null;
  const hits = choices.filter((product) => {
    if (!product.supplierProductId || !product.supplierName || !product.supplierRawKey) return false;
    const [rawName, rawSpec = "", rawUnit = ""] = product.supplierRawKey.split("|");
    // 원문 이름에 규격이 이미 들어 있으면("피스타치오 [1KG*10EA]") 규격을 두 번 붙이지 않는다.
    return (`${rawName}${rawSpec}` === identity || Boolean(rawSpec) && rawName.endsWith(rawSpec) && rawName === identity) && (!unit || !rawUnit || unit === rawUnit);
  });
  return new Set(hits.map((product) => product.id)).size === 1 ? hits[0] : null;
}

export function matchCostImportRow(row: CostImportRow, products: readonly CostProduct[]) {
  const supplier = supplierNameKey(row.supplier);
  const choices = supplier ? products.filter((product) => !product.supplierName || supplierNameKey(product.supplierName) === supplier) : products;
  const code = normalized(row.code);
  const byCode = code ? choices.filter((product) => [product.supplierCode, product.code].some((value) => value && normalized(value) === code)) : [];
  if (byCode.length === 1) return byCode[0];
  if (byCode.length > 1) return null;
  return matchByNameAndSpec(row, choices.filter((product) => !product.sourceOnly));
}

function matchByNameAndSpec(row: CostImportRow, choices: readonly CostProduct[]) {
  const linked = matchConfirmedSource(row, choices);
  if (linked) return linked;
  const name = normalized(row.name);
  const spec = normalized(row.spec);
  const byName = choices.filter((product) => normalized(product.name) === name && normalized(product.spec) === spec);
  if (byName.length === 1) return byName[0];
  if (byName.length > 1 && new Set(byName.map((product) => product.id)).size === 1) {
    return { ...byName[0], supplierProductId: undefined, supplierCode: undefined, supplierName: undefined };
  }
  if (byName.length) return null;
  const identity = purchaseSpecification(row.name, row.spec, row.unit);
  if (identity.baseName) {
    const bySpecification = choices.filter((product) => {
      const candidate = purchaseSpecification(product.name, product.spec, product.unit);
      return candidate.baseName === identity.baseName && candidate.key === identity.key;
    });
    if (bySpecification.length === 1) return bySpecification[0];
    if (bySpecification.length > 1 && new Set(bySpecification.map((product) => product.id)).size === 1) {
      return { ...bySpecification[0], supplierProductId: undefined, supplierCode: undefined, supplierName: undefined };
    }
  }
  // 11/4: 매일 올려도 같은 품목이 새로 생기지 않도록 이름+규격을 괄호·띄어쓰기 없이 한 번 더 비교합니다.
  const key = looseKey(`${row.name}${row.spec}`);
  if (!key) return null;
  const byKey = choices.filter((product) => looseKey(`${product.name}${product.spec}`) === key);
  if (byKey.length === 1) return byKey[0];
  if (byKey.length > 1 && new Set(byKey.map((product) => product.id)).size === 1) {
    return { ...byKey[0], supplierProductId: undefined, supplierCode: undefined, supplierName: undefined };
  }
  return null;
}

const looseKey = (value: string) => value.normalize("NFKC").toLocaleLowerCase("ko").replace(/[\s_\-./()[\]]/g, "");

export function parseCostImportRows(rows: readonly Record<string, unknown>[], mapping: Record<keyof CostImportRow, string>) {
  return rows.map((row, index) => {
    const read = (key: keyof CostImportRow) => String(row[mapping[key]] ?? "").trim();
    const costText = read("cost").replaceAll(",", "");
    const cost = Number(costText);
    if (!read("name") || !costText || !Number.isFinite(cost) || cost < 0 || cost > 1_000_000_000) throw new Error(`${index + 2}행의 품목명·매입가를 확인해 주세요.`);
    return { code: read("code"), name: read("name"), spec: read("spec"), unit: read("unit"), supplier: read("supplier"), cost };
  });
}

/** 11/4: 엑셀 원문 키 — 원문 상품명(대괄호 포함 그대로)·규격·단위. */
export function aliasKey(rawName: string, spec = "", unit = "") {
  return [rawName, spec, unit].map((value) => looseKey(value)).join("|");
}

/**
 * 12/29: 마스터 원문("품목명 [규격]")으로 만드는 키 2개.
 * - 첫 키: 원문 그대로(품목명 칸에 "[규격]"까지 들어 있는 매입 파일용)
 * - 둘째 키: 품목명·규격 열이 나뉜 매입 파일이 줄을 읽는 방식(splitNameSpec(품목명, 규격열))을 그대로 따라 만든 키
 *   예) "가스점화기 [EA]" ↔ 매입 줄 품목명 "가스점화기"·규격 "EA"
 */
export function masterSourceKeys(source: string) {
  const whole = splitNameSpec(source, "");
  const bracket = source.match(/^(.*?)\s*\[([^\[\]]*)\]\s*$/);
  const namePart = bracket ? bracket[1].trim() : whole.name;
  const split = bracket ? splitNameSpec(namePart, bracket[2], "") : whole;
  return { name: whole.name, spec: whole.spec, unit: whole.unit,
    supplierRawKey: aliasKey(source, whole.spec, whole.unit), supplierRawKeyAlt: aliasKey(namePart, split.spec, split.unit) };
}

/** 한 번 연결한 원문이면 이름이 달라도 같은 상품으로 붙입니다. */
export function matchByAlias(key: string, supplier: string, products: readonly CostProduct[]) {
  if (!key.replaceAll("|", "")) return null;
  const supplierKey = supplierNameKey(supplier);
  const hits = products.filter((product) => (product.supplierRawKey === key || product.supplierRawKeyAlt === key) && (!supplierKey || !product.supplierName || supplierNameKey(product.supplierName) === supplierKey));
  if (!hits.length) return null;
  return new Set(hits.map((product) => product.id)).size === 1 ? hits[0] : null;
}

/** Rebuilds price conflicts after supplier links change which catalog product each source row resolves to. */
export function mergePurchaseLinesForCatalog(lines: readonly PurchaseImportLine[], products: readonly CostProduct[]) {
  const merged = mergeDuplicateLines(lines);
  const unique = Array.from(new Set(products.map(product => product.id))).map(id => {
    const linked = products.filter(product => product.id === id);
    return linked.length === 1 ? linked[0] : { ...linked[0], supplierProductId: undefined, supplierName: "여러 매입처" };
  });
  const groups = new Map<string, { product: CostProduct; lines: PurchaseImportLine[] }>();
  for (const line of lines) {
    const product = matchByAlias(aliasKey(line.rawName, line.spec, line.unit), line.supplier, products)
      || matchCostImportRow(line, products) || matchCostImportRow({ ...line, supplier: "" }, unique);
    if (!product) continue;
    const key = `${product.id}|${line.purchaseDate}`;
    const group = groups.get(key) || { product, lines: [] };
    group.lines.push(line); groups.set(key, group);
  }
  const conflicts: PurchasePriceConflict[] = [], covered = new Set<number>();
  for (const [key, group] of Array.from(groups.entries())) {
    if (new Set(group.lines.map(line => line.cost)).size < 2) continue;
    const suppliers = new Set(group.lines.map(line => line.supplier).filter(Boolean));
    conflicts.push({ key: `product:${key}`, name: group.product.name, spec: group.product.spec, unit: group.product.unit,
      supplier: suppliers.size === 1 ? Array.from(suppliers)[0] : "여러 매입처", purchaseDate: group.lines[0].purchaseDate, candidates: group.lines });
    group.lines.forEach(line => covered.add(line.rowNumber));
  }
  return { merged: merged.filter(line => !covered.has(line.rowNumber)),
    conflicts: [...merged.conflicts.filter(group => !group.candidates.some(line => covered.has(line.rowNumber))), ...conflicts] };
}

function bigrams(value: string) {
  const text = looseKey(value);
  const set = new Set<string>();
  for (let index = 0; index < text.length - 1; index++) set.add(text.slice(index, index + 2));
  if (text.length === 1) set.add(text);
  return set;
}

export function nameSimilarity(a: string, b: string) {
  const left = bigrams(a);
  const right = bigrams(b);
  if (!left.size || !right.size) return 0;
  let common = 0;
  left.forEach((gram) => { if (right.has(gram)) common++; });
  return (2 * common) / (left.size + right.size);
}

export type DuplicateSuspect = { productId: string; name: string; spec: string; unit: string; reason: string; score: number };

/**
 * 11/4: 새 상품처럼 보이지만 기존 상품일 수 있는 것.
 * - 이름은 같은데 규격·단위만 다름 → '규격·단위 변경?'
 * - 이름이 비슷함(글자 쌍 겹침 60% 이상) → '이름 비슷'
 */
export function findDuplicateSuspects(
  row: Pick<CostImportRow, "name" | "spec" | "unit"> & Partial<Pick<CostImportRow, "code" | "supplier">>,
  products: readonly CostProduct[], limit = 3
): DuplicateSuspect[] {
  const seen = new Set<string>();
  const out: DuplicateSuspect[] = [];
  const code = normalized(row.code || "");
  const supplier = supplierNameKey(row.supplier || "");
  const codeMatches = new Set<string>();
  const rowName = looseKey(row.name);
  const rowSpecification = purchaseSpecification(row.name, row.spec, row.unit);
  for (const product of products) {
    if (product.hidden) continue;
    if (code && !codeMatches.has(product.id)) {
      const sameSupplier = !supplier || supplierNameKey(product.supplierName || "") === supplier ||
        product.supplierAliases?.some(alias => supplierNameKey(alias) === supplier);
      if (normalized(product.code) === code || (sameSupplier && normalized(product.supplierCode || "") === code)) {
        codeMatches.add(product.id);
      }
    }
    if (seen.has(product.id)) continue;
    seen.add(product.id);
    const sameName = looseKey(product.name) === rowName;
    const productSpecification = purchaseSpecification(product.name, product.spec, product.unit);
    const sameBaseName = Boolean(rowSpecification.baseName) && productSpecification.baseName === rowSpecification.baseName;
    const differentSpecification = sameBaseName && rowSpecification.key !== productSpecification.key && Boolean(rowSpecification.key || productSpecification.key);
    const score = sameName || sameBaseName ? 1 : nameSimilarity(row.name, product.name);
    if (score < 0.6) continue;
    const diffs = [
      looseKey(product.spec) !== looseKey(row.spec) ? `규격 ${product.spec || "없음"} → ${row.spec || "없음"}` : "",
      looseKey(product.unit) !== looseKey(row.unit) ? `단위 ${product.unit || "없음"} → ${row.unit || "없음"}` : ""
    ].filter(Boolean);
    const reason = differentSpecification ? `규격이 다른 상품 · ${diffs.join(" · ") || `${productSpecification.key || "규격 없음"} → ${rowSpecification.key || "규격 없음"}`}`
      : sameName ? (diffs.length ? `이름 같음 · ${diffs.join(" · ")}` : "같은 상품") : `이름 비슷 ${Math.round(score * 100)}%${diffs.length ? ` · ${diffs.join(" · ")}` : ""}`;
    out.push({ name: product.name, productId: product.id, reason, score, spec: product.spec, unit: product.unit });
  }
  // 매입처 연결이 여러 개인 상품도 모든 연결을 살핀 뒤 한 번만 보여 준다. 자동 연결 판정은 바꾸지 않는다.
  for (const item of out) {
    if (codeMatches.has(item.productId)) item.reason = "코드 일치 · " + item.reason;
  }
  return out.sort((a, b) => Number(codeMatches.has(b.productId)) - Number(codeMatches.has(a.productId)) ||
    b.score - a.score).slice(0, limit);
}

export type SupplierLinkTarget = { productId: string; rawName: string; spec: string; unit: string; cost: number; supplierName: string };

/**
 * 11/17: 엑셀에 매입처 이름이 있는데 그 매입처로 연결된 상품이 아직 없을 때,
 * 이름·규격·코드로 찾은 기존 상품을 그 매입처에 연결할 목록을 만든다(새 상품 중복 생성 방지).
 * 이미 그 매입처로 연결된 줄과 기존 상품이 없는 줄(→ 새 상품 등록 대상)은 빼고, 같은 원문은 한 번만 넣는다.
 */
export function supplierLinkTargets(
  lines: readonly (CostImportRow & { rawName: string })[],
  products: readonly CostProduct[]
): SupplierLinkTarget[] {
  const targets = new Map<string, SupplierLinkTarget>();
  for (const line of lines) {
    const supplierName = line.supplier.trim();
    if (!supplierName || !line.rawName.trim()) continue;
    const alias = aliasKey(line.rawName, line.spec, line.unit);
    const direct = matchByAlias(alias, supplierName, products) || matchCostImportRow(line, products);
    if (direct?.supplierProductId && direct.supplierName && supplierNameKey(direct.supplierName) === supplierNameKey(supplierName)) continue;
    // 다른 매입처로 이미 확정된 같은 원문이 먼저다. 이름만 보면 "무 [ea]"와 "무 [kg]"처럼 단위만 다른 상품을 못 가린다.
    const existing = direct || matchByAlias(alias, "", products) || matchCostImportRow({ ...line, supplier: "" }, products);
    if (!existing) continue;
    const key = [supplierNameKey(supplierName), line.rawName.trim(), line.spec, line.unit].join("|");
    if (!targets.has(key)) targets.set(key, { productId: existing.id, rawName: line.rawName.trim(), spec: line.spec, unit: line.unit, cost: line.cost, supplierName });
  }
  return Array.from(targets.values());
}

/** 저장할 행 가운데 상품은 정해졌지만 그 매입처 원문 연결이 아직 없는 것. 한 원문이 여러 상품으로 갈리면 추정하지 않는다. */
export function unlinkedSourceTargets(lines: readonly (CostImportRow & { rawName: string; productId?: string; supplierProductId?: string })[]): SupplierLinkTarget[] {
  const targets = new Map<string, SupplierLinkTarget | null>();
  for (const line of lines) {
    const supplierName = line.supplier.trim(), rawName = line.rawName.trim();
    if (!line.productId || line.supplierProductId || !supplierName || !rawName) continue;
    const key = `${supplierNameKey(supplierName)}|${aliasKey(rawName, line.spec, line.unit)}`;
    const known = targets.get(key);
    if (known === null) continue;
    targets.set(key, known && known.productId !== line.productId ? null
      : known || { productId: line.productId, rawName, spec: line.spec, unit: line.unit, cost: line.cost, supplierName });
  }
  return Array.from(targets.values()).filter((target): target is SupplierLinkTarget => target !== null);
}
