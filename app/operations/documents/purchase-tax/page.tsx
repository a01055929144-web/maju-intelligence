import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { CompareInvoice } from "./compare-invoice";
import { gateByPermission } from "@/domains/organization/permission-gate";
import { kstToday } from "@/domains/shared/kst-date";
import { formatWon } from "@/domains/shared/money";
import { customerHasCapability, getAdminSession, getCustomerSession, resolvePageCompanyId } from "@/lib/auth";
import { allRows } from "@/lib/all-rows";
import { purchaseTaxTotals, type PurchaseTaxRow } from "@/domains/erp/purchase-tax";
import { purchaseTaxEnabled } from "@/lib/partner-ledger-purchase-tax";
import { supabaseRequest } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function PurchaseTaxPage({ searchParams }: { searchParams: Promise<{ companyId?: string; month?: string }> }) {
  const { companyId: requested, month = kstToday().slice(0, 7) } = await searchParams;
  const customer = await getCustomerSession();
  const admin = await getAdminSession();
  if (!customer && !admin) notFound();
  const companyId = resolvePageCompanyId(customer, admin, requested);
  if (!companyId || !purchaseTaxEnabled(companyId)) notFound();
  if (!gateByPermission(customer, "vouchers_money", customer ? customerHasCapability(customer, "manage_sales") : !!admin,
    process.env.ROLE_PERMISSIONS_ENABLED === "true")) notFound();
  if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)) notFound();
  const last = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
  const documents = await allRows<PurchaseTaxRow>(path => supabaseRequest<PurchaseTaxRow[]>(path),
    "business_documents?select=id,supplier_id,partner_name_snapshot,document_type,taxable_supply_amount,tax_amount,exempt_supply_amount"
    + `&company_id=eq.${encodeURIComponent(companyId)}&document_type=in.(purchase,purchase_return)&status=eq.confirmed`
    + `&document_date=gte.${month}-01&document_date=lte.${month}-${last}&order=document_date,id`);
  const rows = purchaseTaxTotals(documents);
  return <main className="space-y-4 p-4">
    <a className="maju-button-secondary" href={"/operations/documents" + (customer ? "" : "?companyId=" + encodeURIComponent(companyId))}>전표로 돌아가기</a>
    <h1 className="maju-section-title">{month} 매입 세금계산서 대조</h1>
    <form className="flex flex-wrap items-center gap-2">
      {!customer && <input type="hidden" name="companyId" value={companyId} />}
      <label>매입 월 <input type="month" name="month" className="maju-input" required defaultValue={month} /></label>
      <Button type="submit">조회</Button>
    </form>
    <p>확정 매입에서 반품을 뺀 금액입니다. 받은 세금계산서 합계는 이 화면에서만 사용하며 다시 조회하면 초기화됩니다.</p>
    {!rows.length && <p>선택한 월에 확정된 매입·반품 전표가 없습니다.</p>}
    {rows.map(row => <section key={row.id} className="space-y-2 border-b py-3">
      <h2 className="font-bold">{row.name} · 전표 {row.count}건</h2>
      <p>과세 공급가 {formatWon(row.supply)} · 세액 {formatWon(row.tax)} · 과세 합계 {formatWon(row.supply + row.tax)}</p>
      <p>면세 별도 {formatWon(row.exempt)}</p>
      <CompareInvoice key={month + row.id} name={row.name} expected={row.supply + row.tax} />
    </section>)}
  </main>;
}
