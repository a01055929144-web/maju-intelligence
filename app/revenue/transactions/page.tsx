import { customerSidebar } from "@/lib/customer-sidebar";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Banknote, BarChart3, CalendarDays, FileSpreadsheet, ReceiptText, Store, TrendingUp, UploadCloud } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { CustomerAppShell } from "@/components/customer-app-shell";
import { SalesTransactionMatcher } from "@/components/sales-transaction-matcher";
import { SalesTransactionTable } from "@/components/sales-transaction-table";
import { WorkspaceSectionNav } from "@/components/workspace-section-nav";
import { getAdminSession, getCustomerSession, resolvePageCompanyId } from "@/lib/auth";
import { getSalesTransactions, type SalesTransactionSummary } from "@/lib/store";
import { formatWon } from "@/domains/shared/money";

export const dynamic = "force-dynamic";

const emptySales: SalesTransactionSummary = {
  averageOrderAmount: 0,
  customerCount: 0,
  items: [],
  matchRate: 0,
  matchedAmount: 0,
  matchedCustomerCount: 0,
  topCustomers: [],
  topProducts: [],
  totalAmount: 0,
  transactionCount: 0,
  truncated: false,
  unmatchedAmount: 0,
  unmatchedCustomerCount: 0,
  unmatchedGroups: []
};

export default async function RevenueTransactionsPage({
  searchParams
}: {
  searchParams?: Promise<{ companyId?: string; from?: string; section?: string; to?: string }>;
}) {
  const resolvedSearchParams = await searchParams;
  const customerSession = await getCustomerSession();
  const adminSession = await getAdminSession();

  if (!customerSession && !adminSession) redirect("/dashboard/login");
  if (!customerSession && adminSession && !resolvedSearchParams?.companyId) redirect("/admin/companies");

  const companyId = resolvePageCompanyId(customerSession, adminSession, resolvedSearchParams?.companyId);
  const dateFrom = resolvedSearchParams?.from || "";
  const dateTo = resolvedSearchParams?.to || "";
  const requestedSection = resolvedSearchParams?.section;
  const section = requestedSection === "matching" || requestedSection === "analysis" || requestedSection === "table" ? requestedSection : "summary";
  const sectionHref = (nextSection: string) => {
    const params = new URLSearchParams({ section: nextSection });
    if (companyId) params.set("companyId", companyId);
    if (dateFrom) params.set("from", dateFrom);
    if (dateTo) params.set("to", dateTo);
    return `/revenue/transactions?${params.toString()}`;
  };
  let sales = emptySales;
  let salesError = "";
  try {
    sales = await getSalesTransactions(companyId, { from: dateFrom, to: dateTo });
  } catch (error) {
    salesError = error instanceof Error ? error.message : "매출 원장을 불러오지 못했습니다.";
  }
  const isAdminPreview = Boolean(adminSession && !customerSession);
  const hasSalesData = sales.transactionCount > 0;
  const salesSignals = [
    {
      actionHref: companyId ? `/?companyId=${encodeURIComponent(companyId)}` : "/",
      actionLabel: "매출 업로드",
      description: hasSalesData ? `${sales.transactionCount.toLocaleString()}건의 매출 행이 원장에 누적되어 있습니다.` : "ERP 매출 원장을 업로드하면 거래처별, 품목별 분석이 시작됩니다.",
      label: "원장 적재",
      ready: hasSalesData,
      value: hasSalesData ? `${sales.transactionCount.toLocaleString()}건` : "업로드 필요"
    },
    {
      actionHref: companyId ? `/crm/timeline?companyId=${encodeURIComponent(companyId)}` : "/crm/timeline",
      actionLabel: "거래처 확인",
      description: sales.unmatchedCustomerCount
        ? `${sales.unmatchedCustomerCount.toLocaleString()}곳 미연결 · 상호명이나 사업자번호를 확인하세요.`
        : "매출 거래처가 모두 거래처 원장과 연결되어 있습니다.",
      label: "거래처 연결",
      ready: hasSalesData && sales.unmatchedCustomerCount === 0,
      value: hasSalesData ? `매칭 ${sales.matchRate}%` : "업로드 필요"
    },
    {
      actionHref: companyId ? `/revenue/pipeline?companyId=${encodeURIComponent(companyId)}` : "/revenue/pipeline",
      actionLabel: "파이프라인 보기",
      description: sales.topProducts.length ? "품목별 매출 비중을 확인할 수 있습니다." : "품목 컬럼이 있는 원장을 올리면 분석을 시작합니다.",
      label: "품목 분석",
      ready: sales.topProducts.length > 0,
      value: sales.topProducts.length ? `${sales.topProducts.length}개 품목` : "품목 필요"
    }
  ].sort((left, right) => Number(left.ready) - Number(right.ready));

  return (
    <CustomerAppShell initialSidebar={customerSidebar(customerSession)}
      active="revenue-ledger"
      companyName={customerSession?.companyName || "선택 고객사"}
      mode={isAdminPreview ? "admin-preview" : "customer"}
      previewCompanyId={isAdminPreview ? companyId : undefined}
      rightAction={
        <Link className="maju-button-primary" href={companyId ? `/?companyId=${encodeURIComponent(companyId)}` : "/"}>
          원장 업로드
        </Link>
      }
      subtitle="거래처별 매출과 품목 거래를 확인합니다."
      title="매출 원장"
      userName={customerSession?.name || "관리자"}
      workspaceRole={customerSession?.workspaceRole}
    >
      <section className="w-full lg:p-4">
        <WorkspaceSectionNav
          items={[
            { active: section === "summary", badge: hasSalesData ? "연결" : "필요", description: "매출액·행 수·거래처 수", href: sectionHref("summary"), icon: ReceiptText, label: "현황" },
            { active: section === "matching", description: "거래처 매칭 상태", href: sectionHref("matching"), icon: Store, label: "매칭" },
            { active: section === "analysis", description: "거래처·품목 집중도", href: sectionHref("analysis"), icon: BarChart3, label: "분석" },
            { active: section === "table", description: "최근 원장 행", href: sectionHref("table"), icon: FileSpreadsheet, label: "테이블" }
          ]}
          title="매출 원장"
        />

        <div className="min-w-0 space-y-4">
        {salesError ? (
          <div className="maju-filter-box flex flex-col gap-3 border-rose-200 bg-rose-50 p-4 text-sm text-rose-900 sm:flex-row sm:items-center sm:justify-between" role="alert">
            <div>
              <p className="font-bold">매출 원장을 불러오지 못했습니다.</p>
              <p className="mt-1 font-medium text-rose-700">{salesError}</p>
            </div>
            <Link className="maju-button-secondary min-h-11 shrink-0 justify-center bg-white" href={sectionHref(section)}>다시 불러오기</Link>
          </div>
        ) : null}
        <form className="maju-filter-box flex flex-col gap-3 p-3 sm:flex-row sm:flex-wrap sm:items-end" method="GET">
          {companyId ? <input name="companyId" type="hidden" value={companyId} /> : null}
          <input name="section" type="hidden" value={section} />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-slate-900">조회 기간</p>
            <p className="mt-0.5 text-xs font-medium text-slate-500">현황과 원장 테이블에 같은 기간을 적용합니다.</p>
          </div>
          <label className="min-w-0 space-y-1">
            <span className="block text-xs font-medium text-slate-500">시작일</span>
            <input
              className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm font-medium outline-none focus:border-teal-400 sm:w-auto"
              defaultValue={dateFrom}
              name="from"
              type="date"
            />
          </label>
          <label className="min-w-0 space-y-1">
            <span className="block text-xs font-medium text-slate-500">종료일</span>
            <input
              className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm font-medium outline-none focus:border-teal-400 sm:w-auto"
              defaultValue={dateTo}
              name="to"
              type="date"
            />
          </label>
          <button className="maju-button-primary min-h-10 w-full justify-center sm:w-auto" type="submit">기간 적용</button>
          {dateFrom || dateTo ? (
            <Link className="maju-button-secondary min-h-10 w-full justify-center sm:w-auto" href={companyId ? `/revenue/transactions?section=${section}&companyId=${encodeURIComponent(companyId)}` : `/revenue/transactions?section=${section}`}>
              초기화
            </Link>
          ) : null}
        </form>
        <div className={`${section === "summary" ? "maju-section-card" : "hidden"} scroll-mt-28`} id="ledger-summary">
          <div className="maju-card-header flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="maju-section-title">매출 원장 현황</p>
              <p className="mt-1 maju-muted-label">업로드된 거래원장 기준</p>
            </div>
            <Badge className={hasSalesData ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}>
              {hasSalesData ? "원장 적재 완료" : "매출 원장 필요"}
            </Badge>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4">
            <Metric icon={Banknote} label="총 매출금액" value={formatWon(Math.round(sales.totalAmount))} />
            <Metric icon={ReceiptText} label="거래 행 수" value={`${sales.transactionCount.toLocaleString()}건`} />
            <Metric icon={Store} label="거래처 수" value={`${sales.customerCount.toLocaleString()}곳`} />
            <Metric icon={FileSpreadsheet} label="최근 매출일" value={sales.latestSalesDate || "-"} />
          </div>
          {sales.truncated ? (
            <p className="border-t border-amber-200/80 bg-amber-50/70 px-4 py-2.5 text-xs font-bold leading-5 text-amber-900">
              위 요약 금액과 아래 거래처별·품목별 순위는 최근 거래 {sales.transactionCount.toLocaleString()}건 기준입니다. 원장 테이블에서 더 불러오기로 행을 추가해도 이 요약·순위에는 반영되지 않습니다.
            </p>
          ) : null}
        </div>

        <div className={section === "summary" ? "maju-section-card" : "hidden"}>
          <div className="maju-card-header">
            <p className="maju-section-title">다음 액션 요약</p>
            <p className="mt-1 maju-muted-label">미연결 항목과 바로 할 일</p>
          </div>
          <div className="divide-y divide-slate-100">
            {salesSignals.map((signal) => (
              <SalesSignalCard key={signal.label} {...signal} />
            ))}
          </div>
        </div>

        <div className={section === "matching" ? "scroll-mt-28" : "hidden"} id="ledger-basis">
          <RevenueDataBasisPanel
          customerCount={sales.customerCount}
          latestSalesDate={sales.latestSalesDate || "업로드 후 확인"}
          productCount={sales.topProducts.length}
          transactionCount={sales.transactionCount}
          totalAmount={sales.totalAmount}
          />
        </div>

        {section === "matching" ? <SalesTransactionMatcher companyId={companyId} unmatchedGroups={sales.unmatchedGroups} /> : null}

        <div className={`${section === "analysis" ? "grid" : "hidden"} scroll-mt-28 gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(420px,0.85fr)]`} id="ledger-analysis">
          <section className="maju-section-card">
            <div className="maju-card-header">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <Badge className="mb-2 bg-emerald-100 text-emerald-800">거래처 매출 집중도</Badge>
                  <h2 className="text-lg font-black text-slate-950">거래처별 매출</h2>
                  <p className="mt-1 text-sm font-semibold text-muted-foreground">매출 기여도가 높은 거래처 순서입니다.</p>
                </div>
                <MiniStat label="평균 거래액" value={formatWon(Math.round(sales.averageOrderAmount))} />
              </div>
            </div>
            <div className="divide-y divide-slate-100">
              {sales.topCustomers.length ? (
                sales.topCustomers.map((customer, index) => (
                  <RankedRevenueRow
                    key={customer.customerId || customer.customerName}
                    badge={customer.matched ? `${customer.grade}등급` : "미매칭"}
                    badgeTone={customer.matched ? "emerald" : "amber"}
                    index={index + 1}
                    label={customer.customerName}
                    meta={`${customer.transactionCount.toLocaleString()}건 · 최근 ${customer.latestSalesDate || "-"}`}
                    share={customer.share}
                    value={formatWon(Math.round(customer.totalAmount))}
                  />
                ))
              ) : (
                <EmptyPanel message="거래처별 매출 분석을 위해 매출 원장을 업로드하세요." />
              )}
            </div>
          </section>

          <div className="space-y-4">
            <section className="maju-section-card">
              <div className="maju-card-header">
                <Badge className="mb-2 w-fit bg-teal-50 text-teal-700 ring-1 ring-inset ring-teal-100">품목 이탈 기준</Badge>
                <h2 className="text-lg font-black text-slate-950">품목별 매출</h2>
                <p className="mt-1 text-sm font-semibold text-muted-foreground">품목 비중과 감소 가능성을 봅니다.</p>
              </div>
              <div className="divide-y divide-slate-100">
                {sales.topProducts.length ? (
                  sales.topProducts.map((product, index) => (
                    <RankedRevenueRow
                      key={product.productName}
                      index={index + 1}
                      label={product.productName}
                      meta={`${product.transactionCount.toLocaleString()}건`}
                      share={product.share}
                      value={formatWon(Math.round(product.totalAmount))}
                    />
                  ))
                ) : (
                  <EmptyPanel message="품목 컬럼이 포함된 거래원장을 업로드하면 품목별 구조가 표시됩니다." />
                )}
              </div>
            </section>

            <section className="maju-section-card">
              <div className="maju-card-header">
                <h2 className="text-lg font-black text-slate-950">운영 체크포인트</h2>
              </div>
              <div className="grid gap-2 p-4">
                <InsightRow icon={UploadCloud} label="업로드 방식" value="ERP 거래원장 반복 업데이트" />
                <InsightRow icon={CalendarDays} label="분석 기준" value={sales.latestSalesDate ? `${sales.latestSalesDate} 최신 매출일` : "업로드 후 자동 갱신"} />
                <InsightRow icon={TrendingUp} label="개발 예정(아직 미제공)" value="월별 증감, 품목 이탈, 거래처 등급 변동 추적" />
              </div>
            </section>
          </div>
        </div>

        {section === "table" ? <SalesTransactionTable companyId={companyId} dateFrom={dateFrom} dateTo={dateTo} initialItems={sales.items} initialTruncated={sales.truncated} settingsKey={`revenue-transactions:${customerSession?.userId || adminSession?.email || "unknown"}`} /> : null}
        </div>
      </section>
    </CustomerAppShell>
  );
}

function RevenueDataBasisPanel({
  customerCount,
  latestSalesDate,
  productCount,
  transactionCount,
  totalAmount
}: {
  customerCount: number;
  latestSalesDate: string;
  productCount: number;
  transactionCount: number;
  totalAmount: number;
}) {
  const items = [
    { label: "매출 원장", value: `${transactionCount.toLocaleString()}건`, helper: "ERP 거래내역 기준" },
    { label: "거래처 연결", value: `${customerCount.toLocaleString()}곳`, helper: "거래처 원장 매칭 기준" },
    { label: "품목 기준", value: `${productCount.toLocaleString()}개`, helper: "품목 이탈 분석 기준" },
    { label: "최근 매출일", value: latestSalesDate, helper: "기간 분석 기준" },
    { label: "누적 매출", value: formatWon(Math.round(totalAmount)), helper: "등급·리포트 기준" }
  ];

  return (
    <details className="maju-section-card group">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3">
        <div>
          <p className="maju-section-title">운영 기준 데이터</p>
          <p className="mt-1 text-xs font-medium text-slate-500">거래처 매칭·품목·누적 매출 산정 기준</p>
        </div>
        <span className="inline-flex items-center gap-2 text-xs font-semibold text-teal-700">
          기준 확인
          <TrendingUp className="h-4 w-4 transition group-open:rotate-90" />
        </span>
      </summary>
      <div className="grid gap-3 border-y border-slate-200/80 bg-slate-50/70 px-4 py-4 lg:grid-cols-[220px_minmax(0,1fr)] lg:items-center">
        <div>
          <p className="maju-section-title">운영 기준 데이터</p>
          <p className="mt-1 maju-muted-label normal-case tracking-normal">매출 원장이 지도 홈과 AI 리포트에 반영되는 기준값입니다.</p>
        </div>
        <p className="text-sm font-medium leading-6 text-slate-600">
          거래처 정보와 매출 원장의 사업자번호 또는 상호명·주소가 맞아야 거래처별 매출, 등급, 품목 이탈 분석이 정확해집니다.
        </p>
      </div>
      <div className="grid divide-y divide-slate-100 md:grid-cols-5 md:divide-x md:divide-y-0">
        {items.map((item) => (
          <div className="min-w-0 px-4 py-3" key={item.label}>
            <p className="maju-muted-label">{item.label}</p>
            <p className="mt-1 truncate text-sm font-semibold text-slate-950" title={item.value}>
              {item.value}
            </p>
            <p className="mt-1 truncate text-xs font-medium text-slate-500">{item.helper}</p>
          </div>
        ))}
      </div>
    </details>
  );
}

function Metric({ icon: Icon, label, value }: { icon: typeof Banknote; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 border-b border-slate-200/80 p-3 md:border-b-0 md:border-r last:md:border-r-0">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0">
        <p className="maju-muted-label">{label}</p>
        <p className="mt-0.5 truncate text-xl font-semibold text-slate-950">{value}</p>
      </div>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="maju-stat-card min-w-[132px] shrink-0 text-right sm:min-w-[150px]">
      <p className="maju-muted-label">{label}</p>
      <p className="mt-1 text-lg font-black text-slate-950">{value}</p>
    </div>
  );
}

function SalesSignalCard({
  actionHref,
  actionLabel,
  description,
  label,
  ready,
  value
}: {
  actionHref: string;
  actionLabel: string;
  description: string;
  label: string;
  ready: boolean;
  value: string;
}) {
  return (
    <div className="grid gap-3 px-4 py-3 sm:grid-cols-[minmax(150px,0.7fr)_minmax(0,1.8fr)_auto] sm:items-center">
      <div className="flex min-w-0 items-center gap-2">
        <Badge className={ready ? "bg-emerald-50 text-emerald-800 ring-1 ring-inset ring-emerald-100" : "bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-100"}>
          {ready ? "준비" : "확인"}
        </Badge>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-500">{label}</p>
          <p className="truncate text-sm font-bold text-slate-950">{value}</p>
        </div>
      </div>
      <p className="text-sm font-medium leading-5 text-slate-600">{description}</p>
      <Link className="maju-button-secondary w-full justify-center sm:w-auto" href={actionHref}>
        {actionLabel}
        <ArrowRight className="h-3.5 w-3.5" />
      </Link>
    </div>
  );
}

function RankedRevenueRow({
  badge,
  badgeTone = "emerald",
  index,
  label,
  meta,
  share,
  value
}: {
  badge?: string;
  badgeTone?: "emerald" | "amber";
  index: number;
  label: string;
  meta: string;
  share: number;
  value: string;
}) {
  return (
    <div className="bg-white p-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-teal-700 text-xs font-black text-white">{index}</span>
            <p className="truncate text-sm font-black text-slate-950">{label}</p>
            {badge ? <Badge className={badgeTone === "amber" ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"}>{badge}</Badge> : null}
          </div>
          <p className="mt-1 text-xs font-bold text-muted-foreground">{meta}</p>
        </div>
        <p className="shrink-0 text-sm font-black text-primary sm:text-right">{value}</p>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(4, Math.min(100, share))}%` }} />
        </div>
        <span className="w-12 text-right text-xs font-black text-slate-600">{share}%</span>
      </div>
    </div>
  );
}

function InsightRow({ icon: Icon, label, value }: { icon: typeof BarChart3; label: string; value: string }) {
  return (
    <div className="maju-stat-card flex items-start gap-3">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
      <div>
        <p className="maju-muted-label">{label}</p>
        <p className="mt-1 text-sm font-black text-slate-950">{value}</p>
      </div>
    </div>
  );
}

function EmptyPanel({ message }: { message: string }) {
  return <div className="maju-empty-state m-4 text-sm font-bold text-slate-500">{message}</div>;
}
