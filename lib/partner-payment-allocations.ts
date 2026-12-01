import { supabaseRequest } from "./store";

export async function listAllocatableDocuments(companyId: string, partnerType: "customer" | "supplier", partnerId: string) {
  const company = encodeURIComponent(companyId);
  const column = partnerType === "customer" ? "customer_id" : "supplier_id";
  const type = partnerType === "customer" ? "sale" : "purchase";
  const documents = await supabaseRequest<Array<{ id: string; document_number: string; document_date: string; total_amount: number }>>(
    `business_documents?select=id,document_number,document_date,total_amount&company_id=eq.${company}&${column}=eq.${encodeURIComponent(partnerId)}&document_type=eq.${type}&status=eq.confirmed&order=document_date.desc&limit=200`,
  );
  if (!documents.length) return [];
  const allocations = await supabaseRequest<Array<{ document_id: string; allocated_amount: number }>>(
    `business_document_payment_allocations?select=document_id,allocated_amount:allocated_amount.sum()&company_id=eq.${company}&document_id=in.(${documents.map(({ id }) => encodeURIComponent(id)).join(",")})`,
  );
  const paid = new Map<string, number>();
  for (const row of allocations) paid.set(row.document_id, (paid.get(row.document_id) || 0) + Number(row.allocated_amount));
  return documents.map((document) => ({ ...document, total_amount: Number(document.total_amount), allocated_amount: paid.get(document.id) || 0,
    remaining_amount: Math.max(0, Number(document.total_amount) - (paid.get(document.id) || 0)) }));
}
