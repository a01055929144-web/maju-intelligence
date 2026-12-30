import { notFound } from "next/navigation";
import { PrintPageButton } from "@/components/print-page-button";
import { gateByPermission } from "@/domains/organization/permission-gate";
import { isIsoDate } from "@/domains/shared/kst-date";
import { formatWon } from "@/domains/shared/money";
import { customerHasCapability, getAdminSession, getCustomerSession, resolvePageCompanyId } from "@/lib/auth";
import { getPartnerLedger } from "@/lib/business-documents";
import { ledgerPrintEnabled } from "@/lib/partner-ledger-print";
import { getCompanySettings, supabaseRequest } from "@/lib/store";

export const dynamic = "force-dynamic";

const labels: Record<string, string> = {
  sale: "매출", purchase: "매입", receipt: "입금", payment: "지급",
  sale_return: "매출 반품", purchase_return: "매입 반품", adjustment: "조정", reversal: "취소",
};

export default async function LedgerPrintPage({ searchParams }: {
  searchParams: Promise<{ companyId?: string; partnerType?: string; partnerId?: string; dateFrom?: string; dateTo?: string }>;
}) {
  const { companyId: requested, partnerType, partnerId, dateFrom, dateTo } = await searchParams;
  const customer = await getCustomerSession();
  const admin = await getAdminSession();
  if (!customer && !admin) notFound();
  const companyId = resolvePageCompanyId(customer, admin, requested);
  if (!companyId || !ledgerPrintEnabled(companyId)) notFound();
  if (!gateByPermission(customer, "vouchers_money", customer ? customerHasCapability(customer, "manage_sales") : !!admin,
    process.env.ROLE_PERMISSIONS_ENABLED === "true")) notFound();
  if ((partnerType !== "customer" && partnerType !== "supplier") || !partnerId || !dateFrom || !dateTo
    || !isIsoDate(dateFrom) || !isIsoDate(dateTo) || dateFrom < "0001-01-01" || dateFrom > dateTo) notFound();

  const source = partnerType === "customer" ? "normalized_customers?select=name:customer_name" : "product_suppliers?select=name";
  const [partner] = await supabaseRequest<Array<{ name: string }>>(
    `${source}&company_id=eq.${encodeURIComponent(companyId)}&id=eq.${encodeURIComponent(partnerId)}&limit=1`
  );
  if (!partner) notFound();
  const [company, ledger] = await Promise.all([
    getCompanySettings(companyId),
    getPartnerLedger(companyId, { partnerType, partnerId, dateFrom, dateTo }),
  ]);
  const settlement = partnerType === "customer" ? "입금" : "지급";
  return <main className="mx-auto space-y-4 p-4">
    <div className="print:hidden"><PrintPageButton /></div>
    <h1 className="maju-section-title">{partner.name} 거래처 원장</h1>
    <p>{company.name} · {dateFrom} ~ {dateTo} · 원 단위</p>
    <div className="overflow-x-auto print:overflow-visible">
      <table className="w-full text-right text-sm">
        <thead><tr><th scope="col">거래일</th><th scope="col">구분</th><th scope="col">거래·조정</th><th scope="col">{settlement}</th><th scope="col">잔액</th></tr></thead>
        <tbody>
          <tr><th scope="row" colSpan={4}>기초 잔액</th><td>{formatWon(ledger.openingBalance)}</td></tr>
          {ledger.entries.map(entry => {
            const paid = entry.entry_type === "receipt" || entry.entry_type === "payment";
            return <tr className="break-inside-avoid border-b" key={entry.id}>
              <td>{entry.entry_date}</td><td>{labels[entry.entry_type] ?? entry.entry_type}</td>
              <td>{paid ? "" : formatWon(entry.amount)}</td><td>{paid ? formatWon(-entry.amount) : ""}</td>
              <td>{formatWon(entry.runningBalance)}</td>
            </tr>;
          })}
          <tr><th scope="row" colSpan={4}>기말 잔액</th><td>{formatWon(ledger.closingBalance)}</td></tr>
        </tbody>
      </table>
    </div>
  </main>;
}
