import { customerSidebar } from "@/lib/customer-sidebar";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BellRing, CalendarClock, CheckCircle2, FileText, History, Search, Smartphone } from "lucide-react";
import { CustomerAppShell } from "@/components/customer-app-shell";
import { SalesWorkspaceNav } from "@/components/sales-workspace-nav";
import { SalesContactsTable } from "@/components/sales-contacts-table";
import { getAdminSession, getCustomerSession, resolvePageCompanyId } from "@/lib/auth";
import { formatNumber } from "@/domains/shared/money";
import { areHoldModulesEnabled } from "@/lib/feature-modules";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { recontactBucket, type RecontactBucket } from "@/domains/lead/follow-up-rule";
import { listSalesContactLedger, type SalesContactLedgerItem } from "@/lib/store";

type DueFilter = "all" | "overdue" | "today" | "upcoming" | "none" | "action";
type StageFilter = "all" | "contacted" | "quoted" | "conversion-pending" | "converted";

export default async function SalesContactsPage({
  searchParams
}: {
  searchParams?: Promise<{ action?: string; assignee?: string; companyId?: string; due?: string; from?: string; q?: string; region?: string; stage?: string; to?: string }>;
}) {
  const params = await searchParams;
  const customerSession = await getCustomerSession();
  const adminSession = await getAdminSession();
  if (!customerSession && !adminSession) redirect("/dashboard/login");
  if (!customerSession && adminSession && !params?.companyId) redirect("/admin/companies");

  const companyId = resolvePageCompanyId(customerSession, adminSession, params?.companyId);
  const isAdminPreview = Boolean(adminSession && !customerSession);
  const showHoldModules = areHoldModulesEnabled(companyId);
  const query = params?.q?.trim() || "";
  const action = params?.action?.trim() || "";
  const due = isDueFilter(params?.due) ? params.due : "all";
  const stage = isStageFilter(params?.stage) ? params.stage : "all";
  const assignee = params?.assignee?.trim() || "";
  const region = params?.region?.trim() || "";
  const from = isDateKey(params?.from) ? params.from : "";
  const to = isDateKey(params?.to) ? params.to : "";
  let items: SalesContactLedgerItem[] = [];
  let loadError = "";
  try {
    items = companyId ? await listSalesContactLedger(companyId) : [];
  } catch (error) {
    loadError = error instanceof Error ? error.message : "컨택 원장을 불러오지 못했습니다.";
  }

  const today = getSeoulDateKey(new Date());
  const recontactEnabled = isFeatureEnabled("FIELD_CONTACT_V1", companyId) && customerSession?.workspaceRole !== "temporary";
  const recontactGroups = { overdue: [] as SalesContactLedgerItem[], today: [] as SalesContactLedgerItem[], upcoming: [] as SalesContactLedgerItem[] };
  for (const item of items) {
    const bucket = recontactBucket(item.followUpAt, today);
    if (bucket) recontactGroups[bucket].push(item);
  }
  recontactGroups.overdue.sort((a, b) => b.followUpAt!.localeCompare(a.followUpAt!));
  recontactGroups.today.sort((a, b) => a.followUpAt!.localeCompare(b.followUpAt!));
  recontactGroups.upcoming.sort((a, b) => a.followUpAt!.localeCompare(b.followUpAt!));
  const recontactTab: RecontactBucket = due === "overdue" || due === "upcoming" ? due : "today";
  const normalizedQuery = query.toLocaleLowerCase("ko-KR");
  const visibleItems = items.filter((item) => {
    const matchesQuery = !normalizedQuery || [item.businessName, item.address, item.phone, item.actorName, item.memo, item.result]
      .some((value) => value?.toLocaleLowerCase("ko-KR").includes(normalizedQuery));
    const matchesAction = !action || item.actionType === action;
    const matchesAssignee = !assignee || item.actorName === assignee;
    const matchesRegion = !region || item.address?.startsWith(region);
    const createdDate = getSeoulDateKey(new Date(item.createdAt));
    const matchesDate = (!from || createdDate >= from) && (!to || createdDate <= to);
    const matchesStage = stage === "all"
      || (stage === "contacted" && !item.quoteIssuedAt && !item.customerId)
      || (stage === "quoted" && Boolean(item.quoteIssuedAt))
      || (stage === "conversion-pending" && Boolean(item.quoteIssuedAt && !item.customerId))
      || (stage === "converted" && Boolean(item.customerId));
    const followUpDate = item.followUpAt?.slice(0, 10);
    const matchesDue = due === "all"
      || (due === "none" && !followUpDate)
      || (due === "overdue" && Boolean(followUpDate && followUpDate < today))
      || (due === "today" && followUpDate === today)
      || (due === "upcoming" && Boolean(followUpDate && followUpDate > today))
      || (due === "action" && Boolean(followUpDate && followUpDate <= today));
    return matchesQuery && matchesAction && matchesAssignee && matchesRegion && matchesDate && matchesStage && matchesDue;
  });
  const overdueCount = items.filter((item) => item.followUpAt?.slice(0, 10) && item.followUpAt.slice(0, 10) < today).length;
  const todayCount = items.filter((item) => item.followUpAt?.slice(0, 10) === today).length;
  const reminderCount = items.filter((item) => Boolean(item.followUpAt)).length;
  const uniqueLeads = Array.from(new Map(items.map((item) => [item.leadId, item])).values());
  const quotedCount = uniqueLeads.filter((item) => Boolean(item.quoteIssuedAt)).length;
  const conversionPendingCount = uniqueLeads.filter((item) => Boolean(item.quoteIssuedAt && !item.customerId)).length;
  const convertedCount = uniqueLeads.filter((item) => Boolean(item.customerId)).length;
  const assignees = Array.from(new Set(items.map((item) => item.actorName).filter((value): value is string => Boolean(value)))).sort((a, b) => a.localeCompare(b, "ko-KR"));
  const regions = Array.from(new Set(items.map((item) => getRegion(item.address)).filter((value): value is string => Boolean(value)))).sort((a, b) => a.localeCompare(b, "ko-KR"));
  const scoped = (path: string) => companyId ? `${path}${path.includes("?") ? "&" : "?"}companyId=${encodeURIComponent(companyId)}` : path;

  return (
    <CustomerAppShell initialSidebar={customerSidebar(customerSession)}
      active="sales-contacts"
      companyName={customerSession?.companyName || "선택 고객사"}
      mode={isAdminPreview ? "admin-preview" : "customer"}
      previewCompanyId={isAdminPreview ? companyId : undefined}
      showHoldModules={showHoldModules}
      subtitle="모바일 영업에서 남긴 컨택과 후속 연락일을 한곳에서 관리합니다."
      title={due === "action" ? "후속 대상" : "컨택 기록"}
      userName={customerSession?.name || "관리자"}
      workspaceRole={customerSession?.workspaceRole}
    >
      <section className="w-full space-y-4 lg:p-4">
        <SalesWorkspaceNav
          active={due === "action" ? "followup" : "contacts"}
          companyId={companyId}
          contactCount={items.length}
          followUpCount={overdueCount + todayCount}
        />

        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <SummaryCard icon={History} label="전체 컨택" tone="teal" value={items.length} />
          <SummaryCard icon={BellRing} label="기한 지난 리마인드" tone="rose" value={overdueCount} />
          <SummaryCard icon={CalendarClock} label="오늘 후속 연락" tone="amber" value={todayCount} />
          <SummaryCard icon={FileText} label="견적 발행 리드" tone="violet" value={quotedCount} />
          <SummaryCard icon={CheckCircle2} label={`전환 대기 ${conversionPendingCount} · 완료`} tone="blue" value={convertedCount} />
        </section>

        {recontactEnabled ? <section aria-label="재컨택 목록" className="maju-section-card p-4">
          <h2 className="text-lg font-bold">재컨택</h2>
          <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="재컨택 기간">
            {([ ["today", "오늘"], ["overdue", "지난"], ["upcoming", "다가오는"] ] as const).map(([bucket, label]) =>
              <Link aria-current={recontactTab === bucket ? "page" : undefined} className="maju-button-secondary min-h-11" href={scoped(`/revenue/contacts?due=${bucket}`)} key={bucket}>{label} {recontactGroups[bucket].length}건</Link>)}
          </div>
          {recontactGroups[recontactTab].length ? <ul className="mt-3 divide-y divide-slate-100">
            {recontactGroups[recontactTab].slice(0, 10).map((item) => <li className="flex flex-wrap justify-between gap-2 py-3 text-sm" key={item.id}>
              <span className="font-semibold">{item.businessName} · 기록: {item.actorName || "미기록"}</span>
              <span>{formatKoreanDate(item.followUpAt!)}</span>
            </li>)}
          </ul> : <p className="mt-3 text-sm text-slate-600">{recontactTab === "today" ? "오늘" : recontactTab === "overdue" ? "지난" : "다가오는"} 재컨택 대상이 없습니다.</p>}
          {recontactGroups[recontactTab].length > 10 ? <p className="mt-2 text-xs text-slate-500">최근 10건을 표시합니다. 아래 컨택 목록에서 전체를 확인하세요.</p> : null}
        </section> : null}

        <section className="maju-section-card overflow-hidden">
          <div className="maju-card-header flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="maju-section-title">모바일 컨택 전체 흐름</p>
              <p className="mt-1 text-sm text-slate-500">리마인드 {formatNumber(reminderCount)}건 · 만료 일정은 붉은색으로 우선 표시합니다.</p>
            </div>
            <Link className="maju-button-secondary min-h-10" href={scoped("/mobile/sales")}><Smartphone className="h-4 w-4" />모바일 영업</Link>
          </div>

          <form className="grid gap-3 border-b border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2 xl:grid-cols-4" method="get">
            {companyId ? <input name="companyId" type="hidden" value={companyId} /> : null}
            <label>
              <span className="maju-muted-label">검색</span>
              <span className="mt-1.5 flex min-h-11 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 focus-within:border-teal-500 focus-within:ring-2 focus-within:ring-teal-100">
                <Search className="h-4 w-4 text-slate-400" />
                <input className="min-w-0 flex-1 bg-transparent text-sm outline-none" defaultValue={query} name="q" placeholder="매장명, 주소, 담당자, 메모" type="search" />
              </span>
            </label>
            <FilterSelect label="담당자" name="assignee" value={assignee} options={assignees} emptyLabel="전체 담당자" />
            <FilterSelect label="지역" name="region" value={region} options={regions} emptyLabel="전체 지역" />
            <label>
              <span className="maju-muted-label">액션 유형</span>
              <select className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold" defaultValue={action} name="action">
                <option value="">전체 액션</option><option value="call">전화</option><option value="dm">DM</option><option value="visit">방문</option><option value="quote">견적</option><option value="hold">보류</option><option value="exclude">제외</option>
              </select>
            </label>
            <label><span className="maju-muted-label">영업 단계</span><select className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold" defaultValue={stage} name="stage"><option value="all">전체 단계</option><option value="contacted">컨택 진행</option><option value="quoted">견적 발행</option><option value="conversion-pending">전환 대기</option><option value="converted">거래처 전환</option></select></label>
            <label><span className="maju-muted-label">기록 시작일</span><input className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold" defaultValue={from} name="from" type="date" /></label>
            <label><span className="maju-muted-label">기록 종료일</span><input className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold" defaultValue={to} name="to" type="date" /></label>
            <label>
              <span className="maju-muted-label">후속 일정</span>
              <select className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold" defaultValue={due} name="due">
                <option value="all">전체 일정</option><option value="overdue">기한 지남</option><option value="today">오늘</option><option value="upcoming">예정</option><option value="none">일정 없음</option>
              </select>
            </label>
            <div className="flex items-end gap-2"><button className="maju-button-primary min-h-11 flex-1 justify-center" type="submit">조회</button><Link className="maju-button-secondary min-h-11 flex-1 justify-center" href={scoped("/revenue/contacts")}>초기화</Link></div>
          </form>

          {loadError ? <div className="m-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm font-semibold text-amber-900">{loadError}</div> : null}
          {!loadError && visibleItems.length ? (
            <SalesContactsTable companyId={isAdminPreview ? companyId : undefined} companyQuery={companyId ? `companyId=${encodeURIComponent(companyId)}` : ""} customerLedgerHref={scoped("/customers/data")} items={visibleItems} today={today} />
          ) : !loadError ? <div className="px-5 py-12 text-center"><p className="font-semibold text-slate-950">조건에 맞는 컨택 기록이 없습니다.</p><p className="mt-1 text-sm text-slate-500">모바일 영업에서 기록하면 회사별 원장에 자동으로 쌓입니다.</p></div> : null}
        </section>
      </section>
    </CustomerAppShell>
  );
}

function SummaryCard({ icon: Icon, label, tone, value }: { icon: typeof History; label: string; tone: "amber" | "blue" | "rose" | "teal" | "violet"; value: number }) {
  const tones = { amber: "bg-amber-50 text-amber-800", blue: "bg-teal-50 text-teal-700", rose: "bg-rose-50 text-rose-700", teal: "bg-teal-50 text-teal-800", violet: "bg-teal-50 text-teal-700" };
  return <div className="maju-section-card flex items-center gap-3 p-4"><span className={`grid h-11 w-11 place-items-center rounded-lg ${tones[tone]}`}><Icon className="h-5 w-5" /></span><div><p className="text-xs font-semibold text-slate-500">{label}</p><p className="mt-0.5 text-2xl font-black text-slate-950">{formatNumber(value)}건</p></div></div>;
}

function FilterSelect({ emptyLabel, label, name, options, value }: { emptyLabel: string; label: string; name: string; options: string[]; value: string }) {
  return <label><span className="maju-muted-label">{label}</span><select className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold" defaultValue={value} name={name}><option value="">{emptyLabel}</option>{options.map((option) => <option key={option} value={option}>{option}</option>)}</select></label>;
}

function isDueFilter(value?: string): value is DueFilter { return value === "all" || value === "overdue" || value === "today" || value === "upcoming" || value === "none" || value === "action"; }
function isStageFilter(value?: string): value is StageFilter { return value === "all" || value === "contacted" || value === "quoted" || value === "conversion-pending" || value === "converted"; }
function isDateKey(value?: string): value is string { return Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value)); }
function getRegion(address?: string) { return address?.trim().split(/\s+/).slice(0, 2).join(" ") || undefined; }
function getSeoulDateKey(date: Date) { return new Intl.DateTimeFormat("sv-SE", { day: "2-digit", month: "2-digit", timeZone: "Asia/Seoul", year: "numeric" }).format(date); }
function formatKoreanDate(value: string) { return new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeZone: "Asia/Seoul" }).format(new Date(value)); }
