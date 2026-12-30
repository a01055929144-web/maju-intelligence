import { isIsoDate } from "@/domains/shared/kst-date";
import { allRows } from "./all-rows";
import { supabaseRequest } from "./store";

export function periodStatementsEnabled(companyId: string) {
  return !!companyId && process.env.ERP_PERIOD_STATEMENTS_ENABLED === "true"
    && companyId === process.env.FEATURE_PROFILE_REFERENCE_COMPANY_ID;
}

type Statement = {
  id: string; document_date: string; document_number: string; document_type: "sale" | "sale_return";
  partner_name_snapshot: string; total_amount: number;
};
type StatementLine = {
  document_id: string; product_name_snapshot: string; specification_snapshot: string | null;
  quantity: number; unit_snapshot: string; unit_price: number; supply_amount: number; tax_amount: number; total_amount: number;
};

// 호출자가 인증 세션에서 회사와 매출처를 확정한 뒤 호출한다.
export async function readPeriodStatements(companyId: string, customerId: string, from: string, to: string) {
  if (!companyId || !customerId || !isIsoDate(from) || !isIsoDate(to) || from < "0001-01-01" || from > to) {
    throw new Error("매출처와 조회 기간을 확인해 주세요.");
  }
  const scope = "company_id=eq." + encodeURIComponent(companyId);
  const docs = await allRows<Statement>(path => supabaseRequest<Statement[]>(path),
    "business_documents?select=id,document_date,document_number,document_type,partner_name_snapshot,total_amount"
    + `&${scope}&customer_id=eq.${encodeURIComponent(customerId)}&status=eq.confirmed&document_type=in.(sale,sale_return)`
    + `&document_date=gte.${from}&document_date=lte.${to}&order=document_date,id`);
  const grouped = new Map<string, StatementLine[]>();
  for (let index = 0; index < docs.length; index += 50) {
    const ids = docs.slice(index, index + 50).map(doc => encodeURIComponent(doc.id)).join(",");
    const lines = await allRows<StatementLine>(path => supabaseRequest<StatementLine[]>(path),
      "business_document_lines?select=document_id,product_name_snapshot,specification_snapshot,quantity,unit_snapshot,unit_price,supply_amount,tax_amount,total_amount"
      + `&${scope}&document_id=in.(${ids})&order=document_id,sort_order,id`);
    for (const line of lines) {
      const items = grouped.get(line.document_id) ?? [];
      items.push(line);
      grouped.set(line.document_id, items);
    }
  }
  return docs.map(doc => {
    const lines = grouped.get(doc.id);
    if (!lines?.length || lines.reduce((sum, line) => sum + Number(line.total_amount), 0) !== Number(doc.total_amount)) {
      throw new Error("명세서 품목과 전표 합계가 일치하지 않습니다.");
    }
    return { ...doc, lines };
  });
}
