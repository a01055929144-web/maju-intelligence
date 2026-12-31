import { customerSidebar } from "@/lib/customer-sidebar";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowRight, BarChart3, Building2, CalendarDays, CheckCircle2, ClipboardList, HeartPulse, MapPin, Route, ShieldAlert, Target, TrendingUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CustomerAppShell } from "@/components/customer-app-shell";
import { Progress } from "@/components/ui/progress";
import { customerHasCapability, getAdminSession, getCustomerSession, resolvePageCompanyId } from "@/lib/auth";
import { getLatestReport, getReportById } from "@/lib/store";
import { ReportActions } from "./report-actions";

export default async function ReportDetailPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ companyId?: string }>;
}) {
  const [{ id }, resolvedSearchParams] = await Promise.all([params, searchParams]);
  const customerSession = await getCustomerSession();
  const adminSession = await getAdminSession();

  if (!customerSession && !adminSession) {
    redirect("/dashboard/login");
  }
  if (!customerSession && adminSession && !resolvedSearchParams?.companyId) redirect("/admin/companies");

  const canViewCompanyReport = Boolean(adminSession) || customerHasCapability(customerSession, "view_company_operations");
  if (!canViewCompanyReport) {
    return (
      <CustomerAppShell initialSidebar={customerSidebar(customerSession)}
        active="report"
        companyName={customerSession?.companyName || "고객사"}
        subtitle="회사 전체 분석은 대표 또는 관리자 권한이 필요합니다."
        title="AI 리포트"
        userName={customerSession?.name || "사용자"}
        workspaceRole={customerSession?.workspaceRole}
      >
        <section className="mx-auto max-w-[720px] px-4 py-10 sm:py-16">
          <div className="maju-section-card px-5 py-8 text-center sm:p-10">
            <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-700"><ShieldAlert className="h-6 w-6" aria-hidden="true" /></span>
            <h2 className="mt-3 text-lg font-bold text-slate-950">리포트 조회 권한이 없습니다.</h2>
            <p className="mt-2 text-sm font-semibold text-slate-600">대표 또는 관리자에게 권한을 요청하세요.</p>
            <Link className="maju-button-primary mt-5" href="/map">
              지도 홈으로 이동
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>
      </CustomerAppShell>
    );
  }

  const companyId = resolvePageCompanyId(customerSession, adminSession, resolvedSearchParams?.companyId);
  const report = id === "latest" ? await getLatestReport(companyId) : await getReportById(id, companyId);
  if (!report) notFound();

  const scoreRows = [
    ["영업력", report.health.salesPower],
    ["배송효율", report.health.deliveryEfficiency],
    ["CRM관리", report.health.crmManagement],
    ["신규영업", report.health.newSales],
    ["집중도", report.health.concentration],
    ["리스크", report.health.risk]
  ];
  const topRegion = report.regionDistribution[0];
  const topWhitespace = [...report.regionDistribution].sort((a, b) => b.whitespace - a.whitespace)[0];
  const topIndustry = report.industryDistribution[0];
  const reportGrade = report.health.total >= 85 ? "확장 가능" : report.health.total >= 70 ? "운영 보완" : "집중 개선";
  const reportSummary = [
    {
      label: "핵심 거래권",
      title: topRegion ? `${topRegion.region} ${topRegion.count}개 거래처` : "거래권 확인 필요",
      body: topRegion ? `${topRegion.region} 비중이 가장 높습니다. 기존 강점 지역의 밀도를 유지하면서 인접 지역으로 확장하세요.` : "거래처 등록 후 핵심 거래권을 확인할 수 있습니다."
    },
    {
      label: "확장 여지",
      title: topWhitespace ? `${topWhitespace.region} White Space ${topWhitespace.whitespace}곳` : "White Space 확인 필요",
      body: topWhitespace ? `${topWhitespace.region}는 현재 거래처 대비 잠재 매장이 많습니다. 이번 주 영업 후보에 우선 반영하세요.` : "지역별 시장 잠재값과 거래처 분포가 필요합니다."
    },
    {
      label: "업종 전략",
      title: topIndustry ? `${topIndustry.industry} ${topIndustry.share}%` : "업종 데이터 확인 필요",
      body: topIndustry ? `${topIndustry.industry} 업종의 전문성이 보입니다. 주력 업종은 확장하고 낮은 비중 업종은 테스트 리드로 분리하세요.` : "업종 컬럼을 등록하면 전문 업종과 제외 업종을 나눌 수 있습니다."
    }
  ];
  const actionPlan = [
    ["오늘", "A/B등급 거래처의 사업자 상태, 배송주소, 적재위치 자료를 먼저 정리합니다."],
    ["이번 주", `${report.missingRegions.slice(0, 3).join(", ") || "White Space"} 지역에 신규 리드 후보를 넣고 방문 코스를 계산합니다.`],
    ["이번 달", "매출 거래원장을 다시 업로드해 거래처 등급 변화와 품목 이탈 여부를 비교합니다."]
  ] as const;
  const scoreActions = [
    {
      href: companyId ? `/crm/timeline?companyId=${encodeURIComponent(companyId)}` : "/crm/timeline",
      label: "CRM관리",
      score: report.health.crmManagement,
      title: "거래처 원장 보완",
      description: "사업자 상태, 연락처, 배송주소, 적재위치, 메모 이력을 정리합니다."
    },
    {
      href: companyId ? `/map?companyId=${encodeURIComponent(companyId)}` : "/map",
      label: "배송효율",
      score: report.health.deliveryEfficiency,
      title: "경유 코스 계산",
      description: "배송차별 담당 매장을 선택하고 티맵 기준 경유 순서를 계산합니다."
    },
    {
      href: companyId ? `/?companyId=${encodeURIComponent(companyId)}` : "/",
      label: "신규영업",
      score: report.health.newSales,
      title: "매출/거래처 업데이트",
      description: "거래처와 매출 원장을 갱신해 등급과 추천 리드를 재계산합니다."
    },
    {
      href: companyId ? `/revenue/pipeline?companyId=${encodeURIComponent(companyId)}` : "/revenue/pipeline",
      label: "영업력",
      score: report.health.salesPower,
      title: "파이프라인 확인",
      description: "방문 결과와 견적 요청을 매출 기회로 전환하는 흐름을 점검합니다."
    }
  ].sort((a, b) => a.score - b.score);
  const primaryAction = scoreActions[0];
  const dataConfidence = Math.min(100, Math.max(45, Math.round(report.customers * 0.8 + report.regions * 4 + (report.totalRevenue > 0 ? 20 : 0))));
  const isAdminPreview = Boolean(adminSession && !customerSession);

  return (
    <CustomerAppShell initialSidebar={customerSidebar(customerSession)}
      active="report"
      companyName={customerSession?.companyName || "선택 고객사"}
      mode={isAdminPreview ? "admin-preview" : "customer"}
      previewCompanyId={isAdminPreview ? companyId : undefined}
      subtitle={`운영 우선순위 · 거래처 ${report.customers}개 · 지역 ${report.regions}개`}
      title="AI 리포트"
      userName={customerSession?.name || "관리자"}
      workspaceRole={customerSession?.workspaceRole}
    >
      <section className="mx-auto max-w-[1500px] space-y-3 px-3 py-3 print:max-w-none print:space-y-2 print:p-0 sm:px-4 sm:py-4">
        <Card className="break-inside-avoid border-slate-200 bg-white shadow-sm print:shadow-none">
          <CardContent className="grid gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_280px] lg:items-center lg:p-5 print:grid-cols-[minmax(0,1fr)_240px] print:p-3">
            <div>
              <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge className="bg-teal-700 text-white">핵심 결론 · {report.companyName}</Badge>
                  <Badge className="border border-slate-200 bg-white text-slate-600">실제 운영 데이터 기반</Badge>
                </div>
                <ReportActions companyName={report.companyName} />
              </div>
              <h2 className="text-xl font-bold leading-snug text-slate-950 sm:text-2xl print:text-xl">{reportGrade} · {primaryAction.title}부터 시작하세요</h2>
              <p className="mt-2 text-sm font-medium leading-6 text-slate-600">가장 낮은 {primaryAction.label}부터 보완하면 운영 데이터의 정확도를 함께 높일 수 있습니다.</p>
              <div className="mt-4 grid grid-cols-2 gap-2 print:hidden sm:flex sm:flex-wrap">
                <Link className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-teal-700 px-4 text-sm font-bold text-white transition hover:bg-teal-800" href={primaryAction.href}>
                  우선 작업 열기
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50" href={companyId ? `/map?companyId=${encodeURIComponent(companyId)}` : "/map"}>
                  지도 홈
                </Link>
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <p className="text-xs font-semibold text-slate-500">결론을 뒷받침하는 핵심 근거</p>
              <div className="mt-3 grid gap-2">
                <ReportRunMetric label="회사 건강도" value={`${report.health.total}점`} />
                <ReportRunMetric label="우선 보완 항목" value={primaryAction.label} />
                <ReportRunMetric label="데이터 신뢰도" value={`${dataConfidence}%`} />
              </div>
            </div>
          </CardContent>
        </Card>

        <div aria-labelledby="report-actions-title" className="space-y-3">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold text-teal-700">1. 다음 행동</p>
              <h2 className="mt-1 text-lg font-semibold text-slate-950" id="report-actions-title">낮은 점수부터 실행</h2>
            </div>
            <p className="text-xs font-medium text-slate-500">각 항목을 누르면 실제 작업 화면으로 이동합니다.</p>
          </div>
          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-4 print:grid-cols-4">
            {scoreActions.map((item) => (
              <ScoreActionCard key={item.label} {...item} />
            ))}
          </div>
        </div>

        <div aria-labelledby="report-evidence-title" className="break-inside-avoid space-y-2">
          <div>
            <p className="text-xs font-semibold text-teal-700">2. 판단 근거</p>
            <h2 className="mt-1 text-lg font-bold text-slate-950" id="report-evidence-title">운영 데이터와 점수</h2>
          </div>
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4 print:grid-cols-4">
          <Metric icon={Building2} label="거래처" value={`${report.customers}개`} />
          <Metric icon={MapPin} label="거래지역" value={`${report.regions}개`} />
          <Metric icon={Target} label="신규 기회" value={`${report.newOpportunities}곳`} />
          <Metric icon={Route} label="평균 배송거리" value={`${report.avgDeliveryKm.toFixed(1)}km`} />
          </div>
        </div>

        <ReportBasisPanel
          avgDeliveryKm={report.avgDeliveryKm}
          companyId={isAdminPreview ? companyId || "" : ""}
          customers={report.customers}
          dataConfidence={dataConfidence}
          healthScore={report.health.total}
          potentialRevenue={report.potentialRevenue}
          regions={report.regions}
        />

        <div className="grid gap-3 lg:grid-cols-[0.85fr_1.15fr] print:grid-cols-[0.85fr_1.15fr]">
          <Card className="break-inside-avoid">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2">
                <HeartPulse className="h-5 w-5 text-primary" />
                회사 건강도
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="mb-3 flex items-end gap-2">
                <span className="text-5xl font-bold text-primary">{report.health.total}</span>
                <span className="pb-2 text-sm font-bold text-muted-foreground">점</span>
              </div>
              <div className="mb-4 rounded-md border border-primary/15 bg-primary/5 px-3 py-2.5">
                <p className="text-sm font-bold text-primary">{reportGrade}</p>
                <p className="mt-1 text-sm font-semibold leading-6 text-muted-foreground">
                  영업력, 배송효율, CRM관리, 신규영업, 거래처 집중도, 리스크를 가중 평균한 회사 건강도입니다.
                </p>
              </div>
              <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
                {scoreRows.map(([label, value]) => (
                  <div key={label as string}>
                    <div className="mb-1 flex justify-between text-sm font-bold">
                      <span>{label as string}</span>
                      <span>{value as number}</span>
                    </div>
                    <Progress value={value as number} />
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card className="break-inside-avoid">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2">
                <TrendingUp className="h-5 w-5 text-primary" />
                운영 진단 요약
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-2">
              {reportSummary.map((item) => (
                <div key={item.label} className="rounded-md border border-border bg-muted/35 p-3">
                  <Badge className="mb-2 bg-white text-slate-600">{item.label}</Badge>
                  <p className="text-base font-bold text-slate-950">{item.title}</p>
                  <p className="mt-1 text-sm font-semibold leading-5 text-muted-foreground">{item.body}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        <div aria-labelledby="report-plan-title" className="space-y-3">
          <div>
            <p className="text-xs font-semibold text-teal-700">3. 권장 행동</p>
            <h2 className="mt-1 text-lg font-semibold text-slate-950" id="report-plan-title">실행 일정</h2>
          </div>
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_320px] print:grid-cols-[minmax(0,1fr)_260px]">
          <Card className="break-inside-avoid">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-primary" />
                우선 실행 액션
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 md:grid-cols-3">
              {actionPlan.map(([period, action]) => (
                <div key={period} className="rounded-md border border-border bg-white p-3">
                  <p className="text-sm font-bold text-primary">{period}</p>
                  <p className="mt-2 text-sm font-semibold leading-6 text-slate-700">{action}</p>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card className="break-inside-avoid">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2">
                <CalendarDays className="h-5 w-5 text-primary" />
                데이터 신뢰도
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="mb-3 flex items-end gap-2">
                <span className="text-4xl font-bold text-slate-950">{dataConfidence}</span>
                <span className="pb-1 text-sm font-bold text-muted-foreground">%</span>
              </div>
              <Progress value={dataConfidence} />
              <p className="mt-3 text-xs font-semibold leading-5 text-muted-foreground">
                거래처, 지역, 매출 원장 기준입니다. 자료가 늘수록 리포트 품질이 올라갑니다.
              </p>
            </CardContent>
          </Card>
          </div>
        </div>

        <details className="maju-section-card group break-inside-avoid">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 print:hidden">
            <div>
              <p className="text-xs font-semibold text-slate-500">세부 분석</p>
              <h2 className="mt-1 text-base font-semibold text-slate-950" id="report-detail-title">지역·업종·추천 리드 근거</h2>
            </div>
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-teal-700">
              상세 보기
              <ArrowRight className="h-4 w-4 transition group-open:rotate-90" />
            </span>
          </summary>
          <div className="grid gap-3 border-t border-slate-100 p-3 lg:grid-cols-3 print:grid-cols-3">
          <ReportBlock title="거래처 분포" icon={MapPin}>
            {report.regionDistribution.length ? report.regionDistribution.slice(0, 6).map((item) => (
              <Line key={item.region} label={item.region} value={`${item.count}개`} hint={`잠재 ${item.potential}곳`} />
            )) : <EmptyReportBlock message="거래처 주소를 등록하면 지역별 분포가 표시됩니다." />}
          </ReportBlock>
          <ReportBlock title="업종 분석" icon={BarChart3}>
            {report.industryDistribution.length ? report.industryDistribution.map((item) => (
              <Line key={item.industry} label={item.industry} value={`${item.share}%`} hint={`${item.count}개`} />
            )) : <EmptyReportBlock message="거래처 업종을 등록하면 업종 비중이 표시됩니다." />}
          </ReportBlock>
          <ReportBlock title="추천 리드" icon={ClipboardList}>
            {report.leadRecommendations.length ? report.leadRecommendations.slice(0, 6).map((lead) => (
              <Line key={lead.name} label={lead.name} value={`${lead.score}점`} hint={lead.region} />
            )) : <EmptyReportBlock message="리드 데이터가 쌓이면 우선 추천 대상이 표시됩니다." />}
          </ReportBlock>
          </div>
        </details>

        <details className="maju-section-card group break-inside-avoid">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 print:hidden">
            <span>
              <span className="flex items-center gap-2 text-base font-semibold text-slate-950">
                <BarChart3 className="h-5 w-5 text-primary" />
                AI 실행 제안
              </span>
              <span className="mt-1 block text-xs font-medium text-slate-500">운영 데이터를 바탕으로 만든 참고 제안이며, 확정 판단은 담당자가 검토합니다.</span>
            </span>
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-teal-700">
              {report.aiInsights.length.toLocaleString()}개 보기
              <ArrowRight className="h-4 w-4 transition group-open:rotate-90" />
            </span>
          </summary>
          <div className="grid gap-2 border-t border-slate-100 p-3 sm:grid-cols-2 print:grid-cols-2">
            {report.aiInsights.length ? report.aiInsights.map((insight) => (
              <div key={insight} className="rounded-md border border-border bg-muted/35 p-4 text-sm font-semibold leading-6">
                {insight}
              </div>
            )) : <EmptyReportBlock message="분석할 운영 데이터가 충분해지면 실행 제안이 표시됩니다." />}
          </div>
        </details>
      </section>
    </CustomerAppShell>
  );
}

function ReportBasisPanel({
  avgDeliveryKm,
  companyId,
  customers,
  dataConfidence,
  healthScore,
  potentialRevenue,
  regions
}: {
  avgDeliveryKm: number;
  companyId: string;
  customers: number;
  dataConfidence: number;
  healthScore: number;
  potentialRevenue: number;
  regions: number;
}) {
  const withCompanyQuery = (href: string) => (companyId ? `${href}?companyId=${encodeURIComponent(companyId)}` : href);
  const items = [
    { label: "거래처 원장", value: `${customers.toLocaleString()}개`, helper: "히스토리·지도 기준" },
    { label: "거래지역", value: `${regions.toLocaleString()}개`, helper: "White Space 기준" },
    { label: "평균 배송거리", value: `${avgDeliveryKm.toFixed(1)}km`, helper: "출발지·주소 기준" },
    { label: "잠재 매출", value: `${potentialRevenue.toLocaleString()}만원`, helper: "리드 추천 기준" },
    { label: "데이터 신뢰도", value: `${dataConfidence}%`, helper: `건강도 ${healthScore}점` }
  ];
  const actions = [
    { href: withCompanyQuery("/crm/timeline"), label: "거래처 원장 보완" },
    { href: withCompanyQuery("/map"), label: "지도 홈" },
    { href: withCompanyQuery("/revenue/transactions"), label: "매출 원장 확인" }
  ];

  return (
    <details className="maju-section-card group break-inside-avoid print:hidden">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3">
        <div>
          <p className="maju-section-title">진단 기준</p>
          <p className="mt-1 text-xs font-medium text-slate-500">거래처·지역·배송·매출 데이터의 산정 근거</p>
        </div>
        <span className="inline-flex items-center gap-2 text-xs font-semibold text-teal-700">
          기준 확인
          <ArrowRight className="h-4 w-4 transition group-open:rotate-90" />
        </span>
      </summary>
      <div className="grid gap-3 border-y border-slate-200/80 bg-slate-50/70 px-4 py-4 xl:grid-cols-[220px_minmax(0,1fr)_minmax(0,auto)] xl:items-center">
        <div>
          <p className="maju-section-title">진단 기준</p>
          <p className="mt-1 text-xs font-bold leading-5 text-slate-500">거래처, 지역, 배송, 매출 기준값입니다.</p>
        </div>
        <p className="text-xs font-bold leading-5 text-slate-600">
          점수는 확정 판단이 아니라 운영 우선순위입니다. 기본정보, 매출 원장, 배송 코스가 보완될수록 품질이 올라갑니다.
        </p>
        <div className="flex flex-wrap gap-2">
          {actions.map((action) => (
            <Link className="maju-button-secondary" href={action.href} key={action.label}>
              {action.label}
              <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
            </Link>
          ))}
        </div>
      </div>
      <div className="grid divide-y divide-slate-100 md:grid-cols-5 md:divide-x md:divide-y-0">
        {items.map((item) => (
          <div className="min-w-0 px-4 py-3" key={item.label}>
            <p className="maju-muted-label">{item.label}</p>
            <p className="mt-1 truncate text-sm font-bold text-slate-950">{item.value}</p>
            <p className="mt-1 truncate text-xs font-medium text-slate-500">{item.helper}</p>
          </div>
        ))}
      </div>
    </details>
  );
}

function Metric({ icon: Icon, label, value }: { icon: typeof Building2; label: string; value: string }) {
  return (
    <Card className="min-w-0 break-inside-avoid shadow-none">
      <CardContent className="flex min-w-0 items-center gap-3 p-3">
        <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-teal-50"><Icon className="h-4 w-4 text-primary" /></span>
        <div className="min-w-0">
        <p className="truncate text-xs font-bold text-muted-foreground">{label}</p>
        <p className="truncate text-xl font-bold">{value}</p>
        </div>
      </CardContent>
    </Card>
  );
}

function ReportRunMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
      <p className="text-xs font-semibold text-slate-500">{label}</p>
      <p className="mt-1 truncate text-sm font-bold text-slate-950">{value}</p>
    </div>
  );
}

function ScoreActionCard({
  description,
  href,
  label,
  score,
  title
}: {
  description: string;
  href: string;
  label: string;
  score: number;
  title: string;
}) {
  const tone =
    score < 60
      ? { badge: "bg-rose-100 text-rose-800", text: "집중 보완", value: "text-rose-700" }
      : score < 75
        ? { badge: "bg-amber-100 text-amber-800", text: "운영 보완", value: "text-amber-700" }
        : { badge: "bg-emerald-100 text-emerald-800", text: "양호", value: "text-emerald-700" };

  return (
    <Link className="group flex min-h-32 break-inside-avoid flex-col rounded-lg border border-slate-200 bg-white p-3 transition hover:border-teal-300 hover:bg-teal-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 print:min-h-0" href={href}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-slate-500">{label}</p>
          <p className={`mt-1 text-2xl font-bold leading-none ${tone.value}`}>{score}<span className="ml-1 text-xs font-semibold text-slate-400">점</span></p>
        </div>
        <Badge className={tone.badge}>{tone.text}</Badge>
      </div>
      <p className="mt-2 text-sm font-semibold text-slate-950">{title}</p>
      <p className="mt-1 line-clamp-2 text-xs font-medium leading-5 text-slate-500">{description}</p>
      <span className="mt-auto inline-flex items-center gap-1 pt-2 text-xs font-semibold text-teal-800 transition group-hover:translate-x-0.5 print:hidden">작업 열기 <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /></span>
    </Link>
  );
}

function ReportBlock({ icon: Icon, title, children }: { icon: typeof MapPin; title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Icon className="h-5 w-5 text-primary" />
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function Line({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="flex items-center justify-between border-b border-border py-2 last:border-0">
      <div>
        <p className="font-bold">{label}</p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      <span className="text-lg font-bold">{value}</span>
    </div>
  );
}

function EmptyReportBlock({ message }: { message: string }) {
  return <p className="rounded-md border border-dashed border-slate-200 bg-slate-50 px-3 py-5 text-center text-xs font-semibold leading-5 text-slate-500">{message}</p>;
}
