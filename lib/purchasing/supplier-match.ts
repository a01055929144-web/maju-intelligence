import { masterChoiceName, type SupplierMasterChoice, type SupplierMatch, type SupplierMatchCommand } from "../../domains/purchasing/supplier-match";
import { supabaseRequest } from "../store";

type Db = typeof supabaseRequest;
const enc = encodeURIComponent;
const masterFields = "id,canonical_name,purchase_product_name,product_code,sales_unit,spec_value,spec_unit";

export async function searchSupplierMasters(companyId: string, query: string, db: Db = supabaseRequest) {
  const term = query.trim().replace(/[(),.*%_"\\]/g, " ").trim();
  if (!term || term.length > 80) return [];
  const pattern = "*" + enc(term) + "*";
  const products = await db<SupplierMasterChoice[]>(
    `product_catalog?select=${masterFields}&company_id=eq.${enc(companyId)}&is_active=eq.true`
    + `&or=(canonical_name.ilike.${pattern},purchase_product_name.ilike.${pattern},product_code.ilike.${pattern})&order=canonical_name,id&limit=20`);
  return products.map(item => ({ id: item.id, name: masterChoiceName(item) }));
}

export class MatchConflict extends Error {}

export async function reviewSupplierMatch(companyId: string, sourceId: string, command: SupplierMatchCommand, db: Db = supabaseRequest) {
  const scope = `company_id=eq.${enc(companyId)}`;
  const source = `${scope}&supplier_product_id=eq.${enc(sourceId)}`;
  const pair = `${source}&product_catalog_id=eq.${enc(command.productId)}`;
  const disconnect = command.action === "disconnect";
  const [sources, rows] = await Promise.all([
    db<{ id: string }[]>(`supplier_products?select=id&${scope}&id=eq.${enc(sourceId)}&limit=1`),
    db<SupplierMatch[]>(`supplier_product_matches?select=id,supplier_product_id,product_catalog_id,match_status,updated_at&${source}`),
  ]);
  if (!sources.length) throw new MatchConflict("매입처 상품을 찾을 수 없습니다.");
  const active = rows.find(row => row.match_status === "confirmed" || row.match_status === "auto");
  const target = rows.find(row => row.product_catalog_id === command.productId);
  const changed = "연결 상태가 바뀌었습니다. 목록을 새로고침해 주세요.";
  if (disconnect && !active) throw new MatchConflict(changed);
  if (active && active.id !== target?.id) throw new MatchConflict("현재 연결을 먼저 확인하고 끊어 주세요.");
  if (command.expectedMatchId) {
    if (!target || target.id !== command.expectedMatchId || target.updated_at !== command.expectedUpdatedAt || target.match_status === "rejected")
      throw new MatchConflict(changed);
  } else if (active || disconnect) throw new MatchConflict(changed);

  if (!disconnect) {
    const products = await db<{ id: string }[]>(`product_catalog?select=id&${scope}&id=eq.${enc(command.productId)}&is_active=eq.true&limit=1`);
    if (!products.length) throw new MatchConflict("사용할 수 있는 마스터 상품을 선택해 주세요.");
  }

  const now = new Date().toISOString();
  const state = disconnect
    ? { match_status: "rejected", confirmed_at: null, conversion_confirmed: false }
    : { match_status: "confirmed", confirmed_at: now };
  const options = { headers: { Prefer: "return=representation" } };
  // 상품쌍과 활성 연결의 고유 제약을 유지하며 원가·전표·상품 원문은 건드리지 않는다.
  const result = target
    ? await db<{ id: string }[]>(
      `supplier_product_matches?${pair}&id=eq.${enc(target.id)}&match_status=eq.${target.match_status}&updated_at=eq.${enc(target.updated_at)}&select=id`,
      { ...options, method: "PATCH", body: JSON.stringify({ ...state, updated_at: now, candidate_rank: null }) })
    : await db<{ id: string }[]>("supplier_product_matches?select=id", {
      ...options, method: "POST", body: JSON.stringify({ ...state, company_id: companyId, supplier_product_id: sourceId,
        product_catalog_id: command.productId, match_score: 100, conversion_confirmed: false }),
    });
  if (result.length !== 1) throw new MatchConflict(changed);
}
