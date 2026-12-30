export type SupplierMatch = {
  id: string;
  supplier_product_id: string;
  product_catalog_id: string;
  match_status: "auto" | "candidate" | "confirmed" | "rejected";
  candidate_rank: number | null;
  updated_at: string;
};

export function groupSupplierMatches(rows: readonly SupplierMatch[]) {
  const grouped = new Map<string, { active?: SupplierMatch; candidates: SupplierMatch[] }>();
  for (const row of rows) {
    const group = grouped.get(row.supplier_product_id) ?? { candidates: [] as SupplierMatch[] };
    if (row.match_status === "candidate") group.candidates.push(row);
    else if (row.match_status === "auto" || row.match_status === "confirmed") group.active = row;
    grouped.set(row.supplier_product_id, group);
  }
  grouped.forEach(group => {
    group.candidates.sort((a, b) => (a.candidate_rank ?? 4) - (b.candidate_rank ?? 4));
  });
  return grouped;
}

export type SupplierMatchCommand = {
  action: "confirm" | "disconnect";
  productId: string;
  expectedMatchId: string | null;
  expectedUpdatedAt: string | null;
};

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export function validSupplierMatchCommand(id: string, body: Partial<SupplierMatchCommand> | null): body is SupplierMatchCommand {
  if (!uuid.test(id) || !body || typeof body.productId !== "string" || !uuid.test(body.productId)) return false;
  if (body.action !== "confirm" && body.action !== "disconnect") return false;
  if (body.expectedMatchId === null) return body.expectedUpdatedAt === null && body.action === "confirm";
  return typeof body.expectedMatchId === "string" && uuid.test(body.expectedMatchId)
    && typeof body.expectedUpdatedAt === "string" && Number.isFinite(Date.parse(body.expectedUpdatedAt));
}

export type SupplierMasterChoice = {
  id: string;
  canonical_name: string | null;
  purchase_product_name: string;
  product_code?: string;
  sales_unit?: string;
  spec_value?: number | null;
  spec_unit?: string | null;
};

export function masterChoiceName(item: SupplierMasterChoice) {
  const spec = [item.spec_value, item.spec_unit].join("");
  return [item.canonical_name || item.purchase_product_name, item.product_code, spec, item.sales_unit].filter(Boolean).join(" · ");
}
