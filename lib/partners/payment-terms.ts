import { supabaseRequest } from "../store";

// R35 결정 3: 회사별 결제 조건 선택지. 지우지 않고 숨긴다. 모든 조회·수정에 company_id를 건다.
export type PaymentTerm = { id: string; label: string; hidden: boolean };
export class PaymentTermError extends Error { constructor(message: string, readonly status = 400) { super(message); } }

const table = "company_payment_terms";
const eq = (value: string) => `eq.${encodeURIComponent(value)}`;

async function write<T>(path: string, init: RequestInit): Promise<T> {
  try { return await supabaseRequest<T>(path, init); }
  catch (error) {
    const text = error instanceof Error ? error.message : "";
    if (text.includes("23505") || text.includes("duplicate key")) throw new PaymentTermError("같은 이름의 결제 조건이 이미 있습니다.", 409);
    if (text.includes("23503") || text.includes("normalized_customers_payment_term_fk")) throw new PaymentTermError("결제 조건을 다시 골라 주세요.", 409);
    throw error;
  }
}

export const listPaymentTerms = (companyId: string) =>
  supabaseRequest<PaymentTerm[]>(`${table}?company_id=${eq(companyId)}&select=id,label,hidden&order=sort_order.asc,created_at.asc`);

export const addPaymentTerm = (companyId: string, label: string) =>
  write(table, { method: "POST", body: JSON.stringify({ company_id: companyId, label, sort_order: 100 }) });

export async function updatePaymentTerm(companyId: string, id: string, patch: { label?: string; hidden?: boolean }) {
  const rows = await write<unknown[]>(`${table}?company_id=${eq(companyId)}&id=${eq(id)}`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(patch) });
  if (!rows?.length) throw new PaymentTermError("결제 조건을 찾을 수 없습니다.", 404);
}

export async function setCustomerPaymentTerm(companyId: string, customerId: string, termId: string) {
  // 화면이 열린 사이에 숨긴 선택지는 저장하지 않는다.
  const visible = await supabaseRequest<unknown[]>(`${table}?company_id=${eq(companyId)}&id=${eq(termId)}&hidden=eq.false&select=id`);
  if (!visible?.length) throw new PaymentTermError("숨긴 결제 조건이에요. 다시 골라 주세요.", 409);
  const rows = await write<unknown[]>(`normalized_customers?company_id=${eq(companyId)}&id=${eq(customerId)}&select=id`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ payment_term_id: termId }) });
  if (!rows?.length) throw new PaymentTermError("거래처를 찾을 수 없습니다.", 404);
}
