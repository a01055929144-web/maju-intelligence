import { supabaseRequest } from "./store";

export async function listAllocatableDocuments(companyId: string, partnerType: "customer" | "supplier", partnerId: string) {
  const company = encodeURIComponent(companyId);
  const column = partnerType === "customer" ? "customer_id" : "supplier_id";
  const type = partnerType === "customer" ? "sale" : "purchase";
  const documents = await supabaseRequest<Array<{ id: string; document_number: string; document_date: string; total_amount: string }>>(
    `business_documents?select=id,document_number,document_date,total_amount::text&company_id=eq.${company}&${column}=eq.${encodeURIComponent(partnerId)}&document_type=eq.${type}&status=eq.confirmed&order=document_date.desc,id.desc&limit=200`,
  );
  if (!documents.length) return [];

  const documentIds = documents.map(({ id }) => encodeURIComponent(id)).join(",");
  const query = `business_document_payment_allocations?select=id,document_id,allocated_amount::text&company_id=eq.${company}&document_id=in.(${documentIds})&order=id&limit=1000`;
  const zero = BigInt(0);
  const paid = new Map<string, bigint>();
  let after = "";
  // A short page can reflect the server cap. Only an empty page ends the scan.
  while (true) {
    const page = await supabaseRequest<Array<{ id: string; document_id: string; allocated_amount: string }>>(
      query + (after ? `&id=gt.${encodeURIComponent(after)}` : ""),
    );
    const last = page.at(-1);
    if (!last) break;
    if (last.id <= after) throw new Error("다음 전표 배분 내역을 불러오지 못했습니다.");
    for (const row of page) paid.set(row.document_id, (paid.get(row.document_id) ?? zero) + BigInt(row.allocated_amount));
    after = last.id;
  }

  return documents.map((document) => {
    const total = BigInt(document.total_amount);
    const allocated = paid.get(document.id) ?? zero;
    const totalAmount = Number(total);
    const allocatedAmount = Number(allocated);
    if (!Number.isSafeInteger(totalAmount) || !Number.isSafeInteger(allocatedAmount)) {
      throw new Error("전표 배분 금액이 지원되는 정수 범위를 벗어났습니다.");
    }
    const remaining = total - allocated;
    return {
      ...document,
      total_amount: totalAmount,
      allocated_amount: allocatedAmount,
      remaining_amount: remaining > zero ? Number(remaining) : 0,
    };
  });
}

