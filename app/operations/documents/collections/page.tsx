import { Button } from "@/components/ui/button";
import { notFound } from "next/navigation";
import { CopyReminder } from "./copy-reminder";
import { gateByPermission } from "@/domains/organization/permission-gate";
import { kstToday } from "@/domains/shared/kst-date";
import { formatWon } from "@/domains/shared/money";
import { customerHasCapability, getAdminSession, getCustomerSession, resolvePageCompanyId } from "@/lib/auth";
import { allRows } from "@/lib/all-rows";
import { collectionList, type DueSale } from "@/domains/erp/partner-ledger-collections";
import { receivablesEnabled } from "@/lib/partner-ledger-receivables";
import { supabaseRequest } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function CollectionsPage({ searchParams }: { searchParams: Promise<{ companyId?: string; overdue?: string }> }) {
  const { companyId: requested, overdue } = await searchParams;
  const customer = await getCustomerSession();
  const admin = await getAdminSession();
  if (!customer && !admin) notFound();
  const companyId = resolvePageCompanyId(customer, admin, requested);
  if (!companyId || !receivablesEnabled(companyId) || process.env.ERP_COLLECTIONS_ENABLED !== "true") notFound();
  if (!gateByPermission(customer, "vouchers_money", customer ? customerHasCapability(customer, "manage_sales") : !!admin,
    process.env.ROLE_PERMISSIONS_ENABLED === "true")) notFound();
  const scope = "company_id=eq." + encodeURIComponent(companyId);
  const sales = await allRows<DueSale>(path => supabaseRequest<DueSale[]>(path),
    "business_documents?select=id,document_number,partner_name_snapshot,total_amount,payment_due_date&" + scope
    + "&document_type=eq.sale&status=eq.confirmed&customer_id=not.is.null&order=payment_due_date.asc.nullslast,id");
  type Allocation = { document_id: string; allocated_amount: number };
  const allocations: Allocation[] = [];
  for (let i = 0; i < sales.length; i += 50) {
    const ids = sales.slice(i, i + 50).map(item => encodeURIComponent(item.id)).join(",");
    const page = await allRows<Allocation>(path => supabaseRequest<Allocation[]>(path),
      "business_document_payment_allocations?select=document_id,allocated_amount&" + scope + "&document_id=in.(" + ids + ")&order=id");
    allocations.push(...page);
  }
  const today = kstToday();
  const rows = collectionList(sales, allocations, today).filter(item => overdue !== "1" || item.overdue);
  return <main className="space-y-4 p-4">
    <h1 className="maju-section-title">미수 관리 · {today}</h1>
    <p>확정 매출 전표에 배분한 입금만 반영합니다. 연락 전 미배분 입금과 반품을 확인하세요.</p>
    <form className="flex flex-wrap items-center gap-2">
      {!customer && <input type="hidden" name="companyId" value={companyId} />}
      <label><input name="overdue" value="1" type="checkbox" defaultChecked={overdue === "1"} /> 기한 지난 전표만 보기</label>
      <Button variant="outline" type="submit">조회</Button>
    </form>
    {!rows.length && <p>조건에 맞는 미수 전표가 없습니다.</p>}
    {rows.map(row => <section key={row.id} className="space-y-2 border-b py-3">
      <h2 className="font-bold">{row.partner_name_snapshot} · {row.document_number}</h2>
      <p>입금 예정일 {row.payment_due_date ?? "미정"} · 전표 미수액 {formatWon(row.balance)}</p>
      {row.overdue && <CopyReminder text={`안녕하세요. 전표 ${row.document_number}의 입금 예정일(${row.payment_due_date})이 지나 잔액 ${formatWon(row.balance)}의 입금 여부를 확인 부탁드립니다. 이미 입금하셨다면 입금일을 알려주세요.`} />}
    </section>)}
  </main>;
}
