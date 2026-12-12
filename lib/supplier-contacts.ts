import { supabaseRequest } from "@/lib/store/00-core";

export type SupplierContact = {
  id: string;
  supplierId: string;
  role: string;
  name: string;
  phone?: string;
  email?: string;
  memo?: string;
  isPrimary: boolean;
};

type SupplierContactRow = {
  id: string;
  supplier_id: string;
  role: string;
  name: string;
  phone: string | null;
  email: string | null;
  memo: string | null;
  is_primary: boolean;
};

const enc = encodeURIComponent;
const toContact = (row: SupplierContactRow): SupplierContact => ({
  id: row.id,
  supplierId: row.supplier_id,
  role: row.role,
  name: row.name,
  phone: row.phone || undefined,
  email: row.email || undefined,
  memo: row.memo || undefined,
  isPrimary: row.is_primary
});

export async function listSupplierContacts(companyId: string, supplierId: string) {
  const rows = await supabaseRequest<SupplierContactRow[]>(
    `supplier_contacts?select=id,supplier_id,role,name,phone,email,memo,is_primary&company_id=eq.${enc(companyId)}&supplier_id=eq.${enc(supplierId)}&order=sort_order.asc,created_at.asc`
  );
  return rows.map(toContact);
}

export async function createSupplierContact(companyId: string, supplierId: string, input: { role: string; name: string; phone?: string; email?: string; memo?: string }) {
  const rows = await supabaseRequest<SupplierContactRow[]>("supplier_contacts?select=id,supplier_id,role,name,phone,email,memo,is_primary", {
    body: JSON.stringify([{
      company_id: companyId,
      supplier_id: supplierId,
      role: input.role,
      name: input.name,
      phone: input.phone || null,
      email: input.email || null,
      memo: input.memo || null,
      is_primary: false
    }]),
    headers: { Prefer: "return=representation" },
    method: "POST"
  });
  if (!rows[0]) throw new Error("연락처를 저장하지 못했습니다.");
  return toContact(rows[0]);
}

export async function deleteSupplierContact(companyId: string, supplierId: string, contactId: string) {
  const rows = await supabaseRequest<SupplierContactRow[]>(
    `supplier_contacts?company_id=eq.${enc(companyId)}&supplier_id=eq.${enc(supplierId)}&id=eq.${enc(contactId)}&is_primary=eq.false`,
    { headers: { Prefer: "return=representation" }, method: "DELETE" }
  );
  if (!rows[0]) throw new Error("대표 연락처이거나 삭제할 연락처를 찾지 못했습니다.");
}
