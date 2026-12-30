import { supabaseRequest as db } from "./store";

export type MasterUpload = {
  id: string;
  file_name: string;
  actor_name: string | null;
  status: "applied" | "restored";
  updated_count: number;
  created_count: number;
  created_at: string;
  restored_at: string | null;
};

type Before = {
  id: string;
  productCode: string | null;
  newCode: string;
  defaultSupplierId: string | null;
  taxFilled?: boolean;
  appliedTax?: "taxable" | "exempt" | null;
};
type Snapshot = MasterUpload & { before_rows: Before[]; created_ids: string[] };
type Current = { id: string; canonical_name: string | null; purchase_product_name: string; product_code: string | null; default_supplier_id: string | null };

export type MasterChange = {
  productId: string;
  name: string;
  field: string;
  before: string;
  after: string;
  currentSupplier?: string;
};

const order = "order=created_at.desc,id.desc";
const fields = "id,file_name,actor_name,status,updated_count,created_count,created_at,restored_at";
const enc = encodeURIComponent;

export async function readMasterHistory(companyId: string, importId: string | undefined, page: number) {
  const scope = `company_id=eq.${enc(companyId)}`;
  const history = `product_master_imports?${scope}`;
  const pageSize = importId ? 25 : 10;
  const offset = page * pageSize;
  if (!importId) {
    const records = await db<MasterUpload[]>(`${history}&select=${fields}&${order}&limit=${pageSize + 1}&offset=${offset}`);
    return { uploads: records.slice(0, pageSize), more: records.length > pageSize };
  }

  // 복원 RPC와 동일한 정렬. 이미 되돌린 업로드는 다음 복원 대상에서 제외한다.
  const [records, latest] = await Promise.all([
    db<Snapshot[]>(`${history}&select=${fields},before_rows,created_ids&id=eq.${enc(importId)}&limit=1`),
    db<{ id: string }[]>(`${history}&select=id&status=eq.applied&${order}&limit=1`),
  ]);
  if (!records.length) return null;
  const { before_rows, created_ids, ...upload } = records[0];
  const end = offset + pageSize;
  const changed = before_rows.slice(offset, end);
  const added = created_ids.slice(Math.max(0, offset - before_rows.length), Math.max(0, end - before_rows.length));
  const ids = [...changed.map(item => item.id), ...added];
  const products = ids.length ? await db<Current[]>(
    `product_catalog?select=id,canonical_name,purchase_product_name,product_code,default_supplier_id&${scope}&id=in.(${ids.map(enc).join(",")})`) : [];
  const byId = new Map(products.map(item => [item.id, item]));
  const supplierIds = Array.from(new Set([...changed.map(item => item.defaultSupplierId), ...products.map(item => item.default_supplier_id)]
    .filter((id): id is string => Boolean(id))));
  const suppliers = supplierIds.length ? await db<{ id: string; name: string }[]>(
    `product_suppliers?select=id,name&${scope}&id=in.(${supplierIds.map(enc).join(",")})`) : [];
  const names = new Map(suppliers.map(item => [item.id, item.name]));
  const supplier = (id: string | null) => id ? names.get(id) || `구매처 ID ${id}` : "미지정";
  const changes: MasterChange[] = [];
  for (const item of changed) {
    const product = byId.get(item.id);
    const name = product?.canonical_name || product?.purchase_product_name || item.newCode;
    const codeChanged = item.productCode !== item.newCode;
    if (codeChanged) changes.push({ productId: item.id, name, field: "품목코드", before: item.productCode ?? "미입력", after: item.newCode });
    if (item.taxFilled) changes.push({ productId: item.id, name, field: "과세구분", before: "미입력",
      after: item.appliedTax === "taxable" ? "과세" : item.appliedTax === "exempt" ? "면세" : "기록 없음" });
    // 기존 반영 함수는 코드·과세·구매처 중 하나 이상이 바뀐 경우만 저장한다.
    // 구매처의 반영 후 ID는 기록하지 않으므로 현재 값을 과거 변경값으로 단정하지 않는다.
    changes.push({ productId: item.id, name, field: codeChanged || item.taxFilled ? "기본 구매처 · 변경 여부 미기록" : "기본 구매처 변경",
      before: supplier(item.defaultSupplierId), after: "반영값 미기록", currentSupplier: product ? supplier(product.default_supplier_id) : undefined });
  }
  for (const id of added) {
    const product = byId.get(id);
    changes.push({ productId: id, name: product?.canonical_name || product?.purchase_product_name || `상품 ID ${id}`,
      field: "신규 등록", before: "미등록", after: "숨김 등록", currentSupplier: product ? supplier(product.default_supplier_id) : undefined });
  }
  return { upload, changes, more: end < before_rows.length + created_ids.length,
    canRestore: upload.status === "applied" && latest[0]?.id === importId };
}

export type MasterHistoryResult = NonNullable<Awaited<ReturnType<typeof readMasterHistory>>>;
