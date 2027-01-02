import Link from "next/link";
import { redirect } from "next/navigation";
import { getCompanySalesSummary, getCompanyTrends } from "@/application/admin/company-sales-summary";
import { EmptyState, ErrorState } from "@/components/ui/state";
import { tabButtonClass } from "@/components/ui/tab-button";
import { getAdminSession } from "@/lib/auth";
import { AdminPageHeader } from "../admin-page-header";
import AdminMapPage from "../map/page";
import { SalesTable } from "./sales-table";

type MapParams = Awaited<Parameters<typeof AdminMapPage>[0]["searchParams"]>;

export default async function SalesPage({ searchParams }: { searchParams: Promise<MapParams & { tab?: string }> }) {
  const session = await getAdminSession();
  if (!session) redirect("/admin/login");
  const map = (await searchParams).tab === "map";
  const now = new Date();
  const summary = map ? null : await getCompanySalesSummary(undefined, now);
  if (!map && !summary) redirect("/admin/login");

  const trends = summary?.status === "ok" && summary.rows.length ? await getCompanyTrends(undefined, now) : null;
  const byCompany = new Map(trends?.status === "ok" ? trends.rows.map(row => [row.companyId, row] as const) : []);
  const rows = summary?.rows.map(row => ({ ...row, trend: byCompany.get(row.companyId) }));

  return <div className="min-h-screen maju-app-bg">
    <nav aria-label="영업 보기" className="mx-auto flex max-w-7xl gap-2 px-4">
      <Link className={tabButtonClass({ selected: !map })} aria-current={!map ? "page" : undefined} href="/admin/sales">현황</Link>
      <Link className={tabButtonClass({ selected: map })} aria-current={map ? "page" : undefined} href="/admin/sales?tab=map" prefetch={false}>지도</Link>
    </nav>
    {map ? <AdminMapPage searchParams={searchParams} /> : <main>
      <AdminPageHeader active="map" session={session} title="영업 현황" subtitle="고객사를 누르면 해당 고객사의 영업 탭이 열립니다." />
      <section className="mx-auto max-w-7xl space-y-3 px-4 py-4" aria-label="고객사별 영업 현황">
        {summary?.status === "off" ? <EmptyState message="영업 현황 기능이 꺼져 있습니다." />
          : summary?.status === "ok" ? <>
            <p className="text-sm text-slate-600">리드는 누적 건수입니다. 연락·새 매장 연결·첫 주문은 이번 주 월요일부터 집계합니다. 마지막 사용일은 활성 구성원의 최근 로그인 날짜입니다.</p>
            <p className="text-sm text-slate-600">매장은 활성 계정, 주문은 취소 제외 누적입니다. 문의는 연락·종료, 받은 제휴 상담은 연락·견적·첫 거래·반려·종료를 처리로 집계합니다. 괄호는 처리 건수/전체 건수입니다.</p>
            <p className="text-sm text-slate-600">지난달은 한 달 전체, 이번 달은 오늘까지입니다. 신규 매장은 이번 달에 만든 활성 매장입니다. 활성 구성원이 14일 동안 로그인하지 않으면 휴면으로 표시합니다.</p>
            <SalesTable rows={rows ?? []} settingsKey={`admin-sales:${session.userId || session.role}`} />
          </> : <ErrorState message="영업 현황을 불러오지 못했습니다." />}
      </section>
    </main>}
  </div>;
}
