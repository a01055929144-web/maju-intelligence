import { Button } from "@/components/ui/button";
import { notFound } from "next/navigation";
import { gateByPermission } from "@/domains/organization/permission-gate";
import { kstToday } from "@/domains/shared/kst-date";
import { formatWon } from "@/domains/shared/money";
import { getAdminSession, getCustomerSession, resolvePageCompanyId, customerHasCapability } from "@/lib/auth";
import { readTaxSummary, taxSummaryEnabled } from "@/lib/partner-ledger-tax-summary";

export const dynamic = "force-dynamic";

export default async function TaxSummaryPage({ searchParams }: { searchParams: Promise<{ month?: string; companyId?: string }> }) {
  const { month = kstToday().slice(0, 7), companyId: requested } = await searchParams;
  const customer = await getCustomerSession();
  const admin = await getAdminSession();
  const companyId = resolvePageCompanyId(customer, admin, requested);
  if (!companyId || !taxSummaryEnabled(companyId) || !/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)) notFound();
  if (!gateByPermission(customer, "vouchers_money", customer ? customerHasCapability(customer, "manage_sales") : !!admin,
    process.env.ROLE_PERMISSIONS_ENABLED === "true")) notFound();
  const rows = await readTaxSummary(companyId, month);
  const query = customer ? "" : "?companyId=" + encodeURIComponent(companyId);
  return <main className="mx-auto space-y-4 p-4">
    <a className="maju-button-secondary" href={"/operations/documents" + query}>전표로 돌아가기</a>
    <h1 className="maju-section-title">{month} 세금계산서 대상</h1>
    <form className="flex flex-wrap items-center gap-2">
      {!customer && <input type="hidden" name="companyId" value={companyId} />}
      <label>매출 월 <input className="maju-input" name="month" type="month" required defaultValue={month} /></label>
      <Button type="submit">조회</Button>
    </form>
    <p>확정 매출 전표 기준 · 잠긴 전표는 별도 행으로 표시합니다.</p>
    {!rows.length && <p>이달 확정 매출 전표가 없습니다.</p>}
    {rows.map(row => <section key={row.key} className="space-y-2 border-b py-3">
      <h2 className="font-bold">{row.name} · {row.locked ? "잠김" : "미잠금"} · {row.numbers.length}건</h2>
      {(row.taxable !== 0 || row.tax !== 0) && <p>과세 공급가 {formatWon(row.taxable)} · 세액 {formatWon(row.tax)}</p>}
      {row.exempt !== 0 && <p>면세 계산서 {formatWon(row.exempt)}</p>}
      <details><summary>전표 번호 보기</summary><p className="break-all">{row.numbers.join(", ")}</p></details>
    </section>)}
  </main>;
}
