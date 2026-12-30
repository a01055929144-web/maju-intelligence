import { notFound } from "next/navigation";
import { PrintPageButton } from "@/components/print-page-button";
import { gateByPermission } from "@/domains/organization/permission-gate";
import { isIsoDate } from "@/domains/shared/kst-date";
import { formatWon } from "@/domains/shared/money";
import { customerHasCapability, getAdminSession, getCustomerSession, resolvePageCompanyId } from "@/lib/auth";

import { periodStatementsEnabled, readPeriodStatements } from "@/lib/partner-ledger-period-statements";
import { getCompanySettings } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function StatementPrintPage({ searchParams }: {
  searchParams: Promise<{ companyId?: string; partnerType?: string; partnerId?: string; dateFrom?: string; dateTo?: string }>;
}) {
  const { companyId: requested, partnerType, partnerId, dateFrom, dateTo } = await searchParams;
  const customer = await getCustomerSession();
  const admin = await getAdminSession();
  if (!customer && !admin) notFound();
  const companyId = resolvePageCompanyId(customer, admin, requested);
  if (!companyId || !periodStatementsEnabled(companyId)) notFound();
  if (!gateByPermission(customer, "vouchers_money", customer ? customerHasCapability(customer, "manage_sales") : !!admin,
    process.env.ROLE_PERMISSIONS_ENABLED === "true")) notFound();
  if (partnerType !== "customer" || !partnerId || !dateFrom || !dateTo
    || !isIsoDate(dateFrom) || !isIsoDate(dateTo) || dateFrom < "0001-01-01" || dateFrom > dateTo) notFound();

  const [company, documents] = await Promise.all([
    getCompanySettings(companyId), readPeriodStatements(companyId, partnerId, dateFrom, dateTo),
  ]);
  return <main className="space-y-4 p-4 print:space-y-0">
    {documents.length ? <div className="print:hidden"><PrintPageButton /></div> : <p>선택한 기간에 확정된 매출·반품 전표가 없습니다.</p>}
    {documents.map(doc => <article className="space-y-3 break-after-page last:break-after-auto" key={doc.id}>
      <h1 className="maju-section-title">{doc.document_type === "sale" ? "거래명세서" : "반품 거래명세서"}</h1>
      <p>{company.name} · {doc.partner_name_snapshot} 귀하</p>
      <p>{doc.document_date} · {doc.document_number} · 조회 기간 {dateFrom} ~ {dateTo}</p>
      <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full text-right text-sm">
          <thead><tr><th scope="col">품목·규격</th><th scope="col">수량</th><th scope="col">단가</th><th scope="col">공급가</th><th scope="col">세액</th><th scope="col">금액</th></tr></thead>
          <tbody>{doc.lines.map((line, index) => <tr key={index} className="break-inside-avoid border-b">
            <td className="break-all text-left">{line.product_name_snapshot} {line.specification_snapshot}</td>
            <td>{line.quantity} {line.unit_snapshot}</td><td>{formatWon(line.unit_price)}</td>
            <td>{formatWon(line.supply_amount)}</td><td>{formatWon(line.tax_amount)}</td><td>{formatWon(line.total_amount)}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <p className="text-right font-bold">{doc.document_type === "sale" ? "매출" : "반품"} 합계 {formatWon(doc.total_amount)}</p>
    </article>)}
  </main>;
}
