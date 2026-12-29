import { splitNameSpec } from "../pricing/purchase-import";
import { supplierNameKey } from "../pricing/supplier-name";
import { customerErpCode } from "./customer-erp-code";

/** ERP 품목등록 파일 한 줄. sourceName은 매입 파일과 같은 "품목명 [규격]" 모양의 원문이다. */
export type ErpMasterRow = { code: string; sourceName: string; name: string; spec: string; unit: string; supplier: string; taxType?: "taxable" | "exempt" };
export type ErpMasterProduct = {
  id: string; code: string; name: string; taxType?: "taxable" | "exempt"; managementName?: string; unit: string; hidden: boolean;
  /** 이 상품에 확정 연결된 매입처 원문. */
  sources: { name: string; spec: string; supplier: string }[];
  defaultSupplier?: string;
};
export type ErpMasterReview = { productId: string; name: string; unit: string; reason: string; candidates: ErpMasterRow[] };
export type ErpMasterPlan = {
  matched: { productId: string; productName: string; fromCode: string; row: ErpMasterRow; changed: boolean; supplierDiffers: boolean }[];
  review: ErpMasterReview[];
  create: ErpMasterRow[];
};

export const MAX_ERP_MASTER_ROWS = 5_000;
const HEADERS = {
  // 12/29: 중앙식자재 ERP는 "물품코드·물품명"으로 내려준다(품목·상품과 같은 뜻).
  code: ["품목코드", "상품코드", "물품코드"], name: ["품목명", "상품명", "물품명"], spec: ["규격정보", "규격"], supplier: ["구매처명", "매입처명", "매입처"],
} as const;
const text = (value: unknown) => String(value ?? "").trim();
const key = (value: string) => value.normalize("NFKC").replace(/\s+/g, "").toLocaleLowerCase("ko");
const fullName = (name: string, spec: string) => spec ? `${name} [${spec}]` : name;

/** 첫 줄 회사명과 마지막 출력 시각처럼 코드·이름이 함께 없는 줄은 건너뛴다. */
function readTax(header: readonly unknown[], cells: readonly unknown[]) {
  let result: ErpMasterRow["taxType"];
  for (const [i, column] of header.entries()) {
    const label = key(text(column)).replace(/^과세구분\(과세\/면세\)$/, "과세구분");
    if (!["과세구분", "과세여부", "면세여부"].includes(label)) continue;
    const value = key(text(cells[i]));
    if (!value) continue;
    const yes = label === "면세여부" ? "exempt" : "taxable";
    const no = label === "면세여부" ? "taxable" : "exempt";
    const tax = value === "과세" ? "taxable" : value === "면세" ? "exempt"
      : label === "과세구분" ? undefined
      : ["y", "예", "1", "true", "o"].includes(value) ? yes
      : ["n", "아니오", "0", "false", "x"].includes(value) ? no : undefined;
    if (!tax || (result && result !== tax)) throw new Error("과세구분을 확인해 주세요. 과세 또는 면세 중 하나만 입력해 주세요.");
    result = tax;
  }
  return result;
}

export function parseErpMaster(matrix: readonly (readonly unknown[])[]): ErpMasterRow[] {
  const find = (row: readonly unknown[], names: readonly string[]) => row.findIndex((cell) => names.includes(text(cell).replace(/\s+/g, "")));
  const headerIndex = matrix.slice(0, 20).findIndex((row) => find(row, HEADERS.code) >= 0 && find(row, HEADERS.name) >= 0);
  if (headerIndex < 0) throw new Error("품목코드와 품목명 열이 있는 ERP 품목등록 파일을 선택해 주세요.");
  const header = matrix[headerIndex];
  const at = { code: find(header, HEADERS.code), name: find(header, HEADERS.name), spec: find(header, HEADERS.spec), supplier: find(header, HEADERS.supplier) };
  const seen = new Set<string>();
  const rows = matrix.slice(headerIndex + 1).flatMap((cells) => {
    const read = (index: number) => index < 0 ? "" : text(cells[index]);
    const code = read(at.code), name = read(at.name), spec = read(at.spec);
    if (!code || !name) return [];
    if (seen.has(code)) throw new Error(`품목코드 ${code}가 파일에 두 번 이상 있습니다. ERP에서 확인한 뒤 다시 내려받아 주세요.`);
    seen.add(code);
    const sourceName = fullName(name, spec);
    const taxType = readTax(header, cells);
    return [{ code, sourceName, ...splitNameSpec(sourceName, ""), supplier: read(at.supplier), ...(taxType ? { taxType } : {}) }];
  });
  if (!rows.length) throw new Error("파일에서 품목을 찾지 못했습니다.");
  if (rows.length > MAX_ERP_MASTER_ROWS) throw new Error(`한 번에 ${MAX_ERP_MASTER_ROWS.toLocaleString("ko-KR")}개까지 올릴 수 있습니다.`);
  return rows;
}

/**
 * 파일과 상품관리를 맞춘다. 순서: 이미 저장된 품목코드 → 이름+규격이 같은 원문.
 * 이름만 같거나 후보가 여럿이면 추정하지 않고 확인 목록으로 보낸다. 확인할 후보는 새 상품으로도 만들지 않는다.
 */
export function planErpMaster(rows: readonly ErpMasterRow[], products: readonly ErpMasterProduct[], picks: Readonly<Record<string, string>> = {}): ErpMasterPlan {
  const byCode = new Map(rows.map((row) => [row.code, row]));
  const group = (read: (row: ErpMasterRow) => string) => {
    const map = new Map<string, ErpMasterRow[]>();
    for (const row of rows) map.set(read(row), [...(map.get(read(row)) || []), row]);
    return map;
  };
  const bySource = group((row) => key(row.sourceName)), byName = group((row) => key(row.name));
  const found = products.map((product) => {
    const own = customerErpCode(product.code);
    if (own) return { product, own, rows: byCode.has(own) ? [byCode.get(own)!] : [], exact: true };
    const texts = [product.name, product.managementName || "", ...product.sources.flatMap((source) => [source.name, fullName(source.name, source.spec)])].filter(Boolean);
    const exact = new Set(texts.flatMap((value) => bySource.get(key(value)) || []));
    const loose = new Set(texts.flatMap((value) => byName.get(key(splitNameSpec(value, "").name)) || []));
    return { product, own: "", rows: Array.from(exact.size ? exact : loose), exact: exact.size === 1 };
  });
  // 이미 코드가 있는 상품과 판매 중 상품이 먼저다. 숨긴 상품은 남은 코드만 받는다.
  const taken = new Set(found.filter((item) => item.own && item.rows.length).map((item) => item.own));
  const claims = new Map<string, number>();
  for (const item of found) if (!item.own && !item.product.hidden && item.exact) claims.set(item.rows[0].code, (claims.get(item.rows[0].code) || 0) + 1);
  const plan: ErpMasterPlan = { matched: [], review: [], create: [] };
  const held = new Set<string>();
  const match = (product: ErpMasterProduct, row: ErpMasterRow) => {
    taken.add(row.code);
    const real = product.sources.map((source) => source.supplier).filter(Boolean);
    plan.matched.push({ productId: product.id, productName: product.name, fromCode: product.code, row,
      changed: product.code !== row.code || Boolean(row.taxType && !product.taxType) || Boolean(row.supplier) && supplierNameKey(row.supplier) !== supplierNameKey(product.defaultSupplier || ""),
      supplierDiffers: Boolean(row.supplier && real.length) && !real.some((name) => supplierNameKey(name) === supplierNameKey(row.supplier)) });
  };
  const waiting: typeof found = [];
  for (const item of found) {
    if (item.own) { if (item.rows.length) match(item.product, item.rows[0]); continue; }
    if (item.product.hidden) continue;
    const code = item.exact ? item.rows[0].code : "";
    if (code && claims.get(code) === 1 && !taken.has(code)) match(item.product, item.rows[0]);
    else waiting.push(item);
  }
  // 직접 고른 코드(후보가 없으면 파일의 다른 코드도 고를 수 있다). 파일에 없는 코드나 이미 쓰인 코드는 받지 않는다.
  for (const item of waiting) {
    const candidates = item.rows.filter((row) => !taken.has(row.code));
    const picked = picks[item.product.id];
    if (picked) {
      const row = byCode.get(picked);
      if (!row || taken.has(picked)) throw new Error(`${item.product.name}에 고른 품목코드 ${picked}를 쓸 수 없습니다. 다시 골라 주세요.`);
      match(item.product, row);
      continue;
    }
    plan.review.push({ productId: item.product.id, name: item.product.name, unit: item.product.unit, candidates,
      reason: !item.rows.length ? "마스터에 같은 이름이 없음" : !candidates.length ? "같은 코드를 다른 상품이 사용 중" : item.exact ? "같은 품목으로 보이는 상품이 둘 이상" : candidates.length > 1 ? "후보가 여럿" : "규격이 다름" });
  }
  for (const item of plan.review) for (const row of item.candidates) held.add(row.code);
  for (const item of found) if (!item.own && item.product.hidden && item.exact && !taken.has(item.rows[0].code) && !held.has(item.rows[0].code)) match(item.product, item.rows[0]);
  plan.create = rows.filter((row) => !taken.has(row.code) && !held.has(row.code));
  return plan;
}
