import Link from "next/link";
import { redirect } from "next/navigation";
import { Building2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { MobileDriverRouteWorkspace } from "@/components/mobile-driver-route-workspace";
import { MobileDriverRunExtras } from "@/components/mobile-driver-run-extras";
import { MobileDriverSalesStops } from "@/components/mobile-driver-sales-stops";
import { MobileDeliveryProofPanel } from "@/components/mobile-delivery-proof-panel";
import { MobileLocationReporter } from "@/components/mobile-location-reporter";
import { StopDetailSheet } from "@/components/mobile/driver/stop-detail-sheet";
import { StopOrderItems } from "@/components/mobile/driver/stop-order-items";
import { NextStopCardHeader, nextStopState } from "@/components/mobile/driver/next-stop-card";
import { MobileLoadingAttachmentPanel } from "@/components/mobile-loading-attachment-panel";
import { MobileThemeShell } from "@/components/mobile-theme-shell";
import { MobileRouteList } from "@/components/mobile-route-list";
import { MobileRouteActionPanel } from "@/components/mobile-route-action-panel";
import { MobileStoreAccessPassword } from "@/components/mobile-store-access-password";
import { MobileVisitNoteForm } from "@/components/mobile-visit-note-form";
import { loadTodayRouteOrderProjection } from "@/application/route/today-route-order-projection";
import { isLegacyDeliveryOwner } from "@/domains/organization/staff-access";
import { getCustomerAssignmentKeys, getCustomerOperationalName, getCustomerSession, shouldScopeCustomerData } from "@/lib/auth";
import { areStructuredFieldRecordsEnabled } from "@/lib/feature-modules";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { usableStoredPoint } from "@/domains/customer/coordinates";
import { countFailedStopsByReason, summarizeDriverDay, type DriverDaySummaryStop } from "@/domains/delivery/driver-day-summary";
import { getCompanySettings, getCustomerMapSummaries, getDeliveryCompletionEvents, getTodayRoutePlan, supabaseRequest } from "@/lib/store";
import { isStoreAccessPasswordReadEnabled } from "@/lib/store/07-store-access-password-feature";
import { normalizeWorkspaceRole, workspaceRoleLabels } from "@/lib/workspace";
import { isCiLayoutFixturesEnabled } from "@/lib/ci-layout-fixtures";
import { MobileLegacyHashRedirect } from "@/components/mobile-legacy-hash-redirect";
import { StaffOrderAlerts } from "@/components/staff-order-alerts";
import { orderPushStaffScope } from "@/lib/order-push";

export default async function MobileTodayPage({ searchParams }: { searchParams?: Promise<{ customer?: string; fixture?: string; shell?: string; pushBadge?: string }> }) {
  const resolvedSearchParams = await searchParams;
  const session = await getCustomerSession();
  if (!session) redirect("/mobile/join");
  // 권한 설정을 켠 사람이 "배송 앱" 권한 없이 배송 화면을 주소로 열면 영업 화면으로 보낸다(켜기 전에는 그대로).
  if (session.rolePermissionGroup && !(session.rolePermissions ?? []).includes("delivery_app") && !session.routeUnitName?.trim()) redirect("/mobile/map");

  const deliveryOwner = isLegacyDeliveryOwner({
    assignedVehicle: session.assignedVehicle,
    staffAccessV2Enabled: process.env.STAFF_ACCESS_V2_ENABLED === "true",
    workspaceRole: normalizeWorkspaceRole(session.workspaceRole)
  });
  const assignmentKeys = getCustomerAssignmentKeys(session, { forceScope: deliveryOwner });
  const isScopedStaffView = shouldScopeCustomerData(session) || deliveryOwner;
  const driverName = getCustomerOperationalName(session);
  const deliveryDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
  const [routePlan, companySettings, completionEvents, mapSummaries] = await Promise.all([
    getTodayRoutePlan(session.companyId, { assignmentKeys }),
    getCompanySettings(session.companyId, session.companyName),
    getDeliveryCompletionEvents(session.companyId, { deliveryVehicle: session.assignedVehicle, driverName, hours: 20 }),
    getCustomerMapSummaries(session.companyId, { assignmentKeys })
  ]);
  const orderProjection = await loadTodayRouteOrderProjection(session.companyId, routePlan, deliveryDate);
  const projectedRoutePlan = orderProjection.routePlan;
  const ciFixture = isCiLayoutFixturesEnabled() && resolvedSearchParams?.fixture === "r22";
  const staffOrderScope = orderPushStaffScope(session) || (ciFixture && resolvedSearchParams?.pushBadge === "1" ? "ci-staff-order-badge" : "");
  const sourceReady = projectedRoutePlan.source === "supabase" || ciFixture;
  const normalizedDriverName = driverName.trim();
  const allStops = sourceReady ? projectedRoutePlan.groups.flatMap((group) => group.stops) : [];
  // 2026-08-28 피드백 대응: 데스크톱에서 확정한 순서(order 필드, route_plan_confirmations 반영)를
  // 그대로 사용하도록 정렬을 명시적으로 추가합니다 — 정렬을 안 하면 원장에 저장된 순서(무작위에
  // 가까움)로 보일 수 있습니다.
  // 2026-09-06 피드백("거래처가 0곳으로 뜸") 대응: 배송담당자 이름을 세션 이름과 정확히
  // 일치(===)시켜야만 코스가 보였는데, 카카오 프로필 이름 표기가 조금만 달라도(공백, 별명 등)
  // 전부 비어 보였습니다. 이제 일반 직원(운영/영업 등, owner·manager가 아닌 계정)은 이미
  // getTodayRoutePlan 단계에서 assignmentKeys(세션 userId/이름/이메일)로 담당 거래처만 걸러
  // 받아오므로 여기서 다시 이름을 엄격히 매칭할 필요가 없습니다.
  const destinationById = new Map(mapSummaries.customers.map((customer) => [customer.id, customer]));
  const myStops = (isScopedStaffView
    ? allStops
    : normalizedDriverName
      ? allStops.filter((stop) => stop.deliveryDriver?.trim() === normalizedDriverName)
      : []
  ).map((stop) => {
    const destination = destinationById.get(stop.id);
    const orderDestination = stop.deliveryDestination;
    const searchAddress = orderDestination?.address || destination?.address || stop.address || stop.region;
    return {
      ...stop,
      address: [searchAddress, orderDestination?.addressDetail || destination?.addressDetail].filter(Boolean).join(" "),
      loadingPosition: orderDestination?.loadingPosition || stop.loadingPosition,
      name: orderDestination?.customerName || stop.name,
      navigationAddress: searchAddress,
      navigationPoint: usableStoredPoint(destination?.storedCoordinate, searchAddress),
      phone: undefined
    };
  }).sort((a, b) => a.order - b.order);
  const isPersonalized = myStops.length > 0 || ciFixture;
  // 2026-08-28 피드백 대응(담당자 이름이 정확히 안 맞으면 엉뚱한 거래처 목록이 뜸): 예전에는
  // 담당자 이름이 매칭되지 않으면 이 기사님과 무관한, 매출 상위 권역의 아무 거래처 6곳을 그냥
  // 보여줘서 실제 내 코스인 것처럼 착각하기 쉬웠습니다. 이제는 매칭된 코스가 없으면 목록을
  // 비워서 아래의 "오늘 배정된 코스가 없습니다" 안내로 명확히 차단합니다.
  const todayStops = ciFixture ? [{
    address: "서울특별시 강남구 테헤란로 1 2층 주방 앞",
    deliveryVehicle: "CI 배송차량",
    distanceKm: 1.2,
    durationMinutes: 8,
    id: "10000000-0000-4000-8000-000000000001",
    industry: "한식",
    loadingPosition: "후문 냉장고 옆",
    name: "테스트 거래처 01",
    navigationAddress: "서울특별시 강남구 테헤란로 1",
    navigationPoint: { lat: 37.501, lng: 127.039 },
    order: 1,
    orderIds: ["40000000-0000-4000-8000-000000000001"],
    orderLines: [{ productName: "깐양파", quantity: 2, specification: "10kg", unit: "망" }, { productName: "냉동 대파", quantity: 3, specification: "1kg", unit: "봉" }],
    orderRequestMemos: ["후문 도착 전에 연락해 주세요."],
    orderRevisions: { "40000000-0000-4000-8000-000000000001": 2 },
    region: "서울특별시 강남구",
    score: 80,
    status: "today",
    expectedRevenue: 1000000
  }] : isPersonalized ? myStops : [];
  // 직원 화면에서는 담당 거래처 수만 노출합니다. routePlan.totalStops는 회사 전체 건수이므로
  // 배정이 0건인 직원에게 폴백으로 보여주면 데이터 범위 정책을 우회해 전체 규모가 노출됩니다.
  const myRegions = Array.from(new Set(myStops.map((stop) => stop.region)));
  const routeArea = isPersonalized
    ? myRegions.length > 1
      ? `${myRegions[0]} 외 ${myRegions.length - 1}곳`
      : myRegions[0] || "전체 권역"
    : sourceReady
      ? normalizedDriverName
        ? "담당 배정 필요"
        : "거래처 등록 필요"
      : "거래처 등록 필요";
  // 2026-08-28 피드백 대응: 담당 코스가 없을 때 회사 전체 거리/시간(routePlan.totalDistanceKm 등)을
  // 보여주면 "이게 내 오늘 거리구나"라고 착각할 수 있어, 매칭된 코스가 없을 때는 0으로 표시합니다.
  // 완료 표시 = 주문 완료 기준(CC29-03 규칙): 그날 주문이 있는데 배송 완료가 아니면 완료로 세지 않는다.
  const completedCustomerIds = new Set(completionEvents.filter((event) => !event.orderPending).map((event) => event.customerId));
  const needsCheckCustomerIds = new Set(completionEvents.filter((event) => event.orderPending).map((event) => event.customerId));
  const selectedStop = todayStops.find((stop) => stop.id === resolvedSearchParams?.customer) || todayStops.find((stop) => !completedCustomerIds.has(stop.id)) || todayStops[0];
  const selectedStopIndex = selectedStop ? todayStops.findIndex((stop) => stop.id === selectedStop.id) : -1;
  const nextPendingStop = selectedStopIndex >= 0
    ? [...todayStops.slice(selectedStopIndex + 1), ...todayStops.slice(0, selectedStopIndex)]
        .find((stop) => !completedCustomerIds.has(stop.id))
    : undefined;
  const selectedStopCompleted = selectedStop ? completedCustomerIds.has(selectedStop.id) : false;
  const workspaceRole = normalizeWorkspaceRole(session.workspaceRole || session.role);
  const roleLabel = workspaceRoleLabels[workspaceRole];
  const receiptWorkflowEnabled = isFeatureEnabled("DRIVER_RECEIPT_WORKFLOW", session.companyId);
  const runExperienceEnabled = isFeatureEnabled("DRIVER_RUN_EXPERIENCE", session.companyId);
  const fixtureShell = ciFixture && ["off", "on"].includes(resolvedSearchParams?.shell || "")
    ? resolvedSearchParams?.shell === "on"
    : undefined;
  const mobileShellV2 = fixtureShell ?? (ciFixture || isFeatureEnabled("MOBILE_SHELL_V2", session.companyId));
  const stopCardDetailsEnabled = runExperienceEnabled || ciFixture;
  const routeStops = (receiptWorkflowEnabled || runExperienceEnabled) && session.companyMemberId ? await supabaseRequest<DriverDaySummaryStop[]>(
    `delivery_route_stops?select=id,customer_id,status,stop_type,reason_code&company_id=eq.${encodeURIComponent(session.companyId)}&driver_member_id=eq.${encodeURIComponent(session.companyMemberId)}&route_date=eq.${deliveryDate}&order=stop_order.asc`,
  ).catch(() => []) : [];
  const routeStopByCustomer = new Map(routeStops.filter(stop => stop.stop_type === "delivery" && ["planned", "arrived"].includes(stop.status) && stop.customer_id).map(stop => [stop.customer_id!, stop.id]));
  if (ciFixture) routeStopByCustomer.set("10000000-0000-4000-8000-000000000001", "50000000-0000-4000-8000-000000000001");
  const stopIds = routeStops.map((stop) => stop.id);
  const stopPhotos = runExperienceEnabled && stopIds.length ? await supabaseRequest<Array<{ id: string }>>(
    `delivery_route_stop_photos?select=id&company_id=eq.${encodeURIComponent(session.companyId)}&stop_id=in.(${stopIds.map(encodeURIComponent).join(",")})&limit=1000`,
  ).catch(() => []) : [];
  const failedReasons = runExperienceEnabled ? countFailedStopsByReason(routeStops) : [];
  const daySummary = summarizeDriverDay(routeStops, completedCustomerIds, stopPhotos.length, needsCheckCustomerIds);

  return (
    <main className="min-h-screen bg-slate-100 text-slate-950">
      <MobileThemeShell>
      <section className="mobile-app-frame mx-auto min-h-screen w-full max-w-[480px] shadow-[0_20px_80px_rgba(0,0,0,0.28)]">
        <MobileLegacyHashRedirect enabled={mobileShellV2} />
        <MobileDriverRouteWorkspace
          canAccessSales
          rolePermissions={session.rolePermissionGroup ? session.rolePermissions : undefined}
          driverName={driverName}
          selectedStopId={selectedStop?.id}
          stops={todayStops.map((stop) => ({ address: stop.navigationAddress, completed: completedCustomerIds.has(stop.id), id: stop.id, name: stop.name, order: stop.order, point: stop.navigationPoint, region: stop.region }))}
          fieldRecordsEnabled={isFeatureEnabled("FIELD_RECORDS", session.companyId)}
          shellV2={mobileShellV2}
          vehicleLabel={selectedStop?.deliveryVehicle}
        >
        <div className="space-y-3 pb-3">
          {staffOrderScope ? <StaffOrderAlerts scope={staffOrderScope} /> : null}
          {mobileShellV2 ? null : <MobileDriverSalesStops enabled={isFeatureEnabled("DRIVER_SALES_STOPS", session.companyId)} undoEnabled={runExperienceEnabled} />}
          {runExperienceEnabled && !mobileShellV2 ? <MobileDriverRunExtras {...daySummary} /> : null}
          {failedReasons.length > 0 ? (
            <section aria-label="미완료 사유" className="mobile-card p-3">
              <h2 className="text-[15px] font-bold">미완료 사유 {daySummary.failed}건</h2>
              <ul className="mt-2 flex flex-wrap gap-2">
                {failedReasons.map(({ label, count }) => (
                  <li key={label}><Badge>{label} {count}건</Badge></li>
                ))}
              </ul>
            </section>
          ) : null}
          <div className={mobileShellV2 ? "hidden" : "flex items-center justify-between gap-2"}>
            <div className="min-w-0"><p className="truncate text-sm font-bold">{driverName}</p><p className="truncate text-xs font-semibold text-slate-500">{session.companyName}</p></div>
            <Badge className="whitespace-nowrap bg-teal-50 text-teal-800 ring-1 ring-inset ring-teal-100">{roleLabel}</Badge>
          </div>
          <MobileLocationReporter {...(mobileShellV2 ? { delivering: todayStops.some((stop) => !completedCustomerIds.has(stop.id)) } : { autoStart: todayStops.length > 0 })} currentCustomerId={selectedStop?.id} currentCustomerName={selectedStop?.name} deliveryVehicle={selectedStop?.deliveryVehicle} />
          {!sourceReady ? (
            <MobileOperationalEmptyState />
          ) : null}

          {sourceReady && !isPersonalized && normalizedDriverName ? (
            <div className="rounded-lg bg-amber-50 px-3 py-3 text-amber-800 ring-1 ring-inset ring-amber-100">
              <p className="text-sm font-bold">오늘 배정된 코스가 없습니다.</p>
              <p className="mt-1 text-xs font-semibold leading-5">새 배정이 필요한 경우 관리자에게 확인하세요. 이미 완료한 코스는 배송 기록에서 확인할 수 있습니다.</p>
            </div>
          ) : null}

          {sourceReady && orderProjection.status === "unavailable" ? (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800" role="status">주문 연결 정보를 확인하지 못했습니다. 기존 수동 코스는 그대로 표시합니다.</p>
          ) : null}

          {/* 12/26 Stitch 점검: 새 틀은 지금 매장 카드가 먼저, 전체 코스는 아래 "다음 정류장"으로. */}
          {mobileShellV2 ? null : <MobileRouteList atomicOrderEnabled={runExperienceEnabled} completedCustomerIds={Array.from(completedCustomerIds)} driverName={driverName} initialStops={todayStops} routeArea={routeArea} selectedStopId={selectedStop?.id} />}

          {selectedStop ? (
            <section className="mobile-card scroll-mt-24 overflow-hidden rounded-lg border" id="selected-customer">
              {mobileShellV2 ? (
                <NextStopCardHeader
                  address={selectedStop.address || selectedStop.region || ""}
                  badge={<Badge className="shrink-0 bg-white text-teal-800 ring-1 ring-inset ring-teal-200">{selectedStop.industry || "업종"}</Badge>}
                  distanceKm={selectedStop.distanceKm}
                  itemCount={selectedStop.orderLines?.length}
                  loadingPosition={selectedStop.loadingPosition}
                  name={selectedStop.name}
                  orderCount={selectedStop.orderIds?.length}
                  state={nextStopState({ completed: selectedStopCompleted, needsCheck: needsCheckCustomerIds.has(selectedStop.id) })}
                />
              ) : (
              <div className="border-b border-[var(--mobile-border)] px-3 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
            <p className={`text-xs font-semibold ${selectedStopCompleted ? "text-teal-400" : "mobile-warning"}`}>
              {selectedStopCompleted ? "배송완료 · 기록 확인 가능" : "다음 배송 · 처리 대기"}
            </p>
                    <h2 className="mt-1 truncate text-xl font-bold">{selectedStop.name}</h2>
                    {selectedStop.orderIds?.length ? <p className="mt-1 text-xs font-semibold text-teal-300">주문 {selectedStop.orderIds.length}건{mobileShellV2 ? "" : ` · revision ${Math.max(...Object.values(selectedStop.orderRevisions || {}))}`}</p> : null}
                    <p className="mobile-muted mt-1 text-xs font-bold">{selectedStop.address || selectedStop.region} · {selectedStop.distanceKm || 0}km</p>
                  </div>
                  <Badge className="shrink-0 bg-white text-teal-800 ring-1 ring-inset ring-teal-200">{selectedStop.industry || "업종"}</Badge>
                </div>
              </div>
              )}
              <div className="p-3">
                {mobileShellV2 ? null : <p className="mb-2 text-xs font-bold tracking-tight text-slate-400" aria-label="현장 실행 순서">
                  코스 선택 <span aria-hidden="true">→</span> 지도·전화 <span aria-hidden="true">→</span> 적재 확인 <span aria-hidden="true">→</span> 완료 저장
                </p>}
                <MobileRouteActionPanel
                  address={selectedStop.address || selectedStop.region || selectedStop.name}
                  customerId={selectedStop.id}
                  customerName={selectedStop.name}
                  distanceKm={selectedStop.distanceKm}
                  durationMinutes={selectedStop.durationMinutes}
                  hidePhoneNumber={Boolean(session.rolePermissionGroup && !session.rolePermissions?.includes("customer_contacts"))}
                  point={selectedStop.navigationPoint}
                  receiptWorkflowEnabled={receiptWorkflowEnabled}
                  stopId={routeStopByCustomer.get(selectedStop.id)}
                  quickComplete={mobileShellV2}
                />
                <dl className="mt-3 grid gap-2 rounded-lg bg-slate-50 p-3 text-sm">
                  {/* 12/26: 새 틀은 위 카드 머리에 적치 위치가 이미 있고 전화는 위 버튼 — 같은 말을 두 번 쓰지 않는다. */}
                  {mobileShellV2 ? null : <>
                  <div className="flex justify-between gap-3"><dt className="font-bold text-slate-500">배송 연락처</dt><dd className="text-right font-semibold">위 전화 버튼에서 권한 확인</dd></div>
                  <div className="flex justify-between gap-3"><dt className="font-bold text-slate-500">적치 위치</dt><dd className="text-right font-semibold">{selectedStop.loadingPosition || "없음"}</dd></div>
                  </>}
                  <div className="flex items-start justify-between gap-3"><dt className="font-bold text-slate-500">출입 비밀번호</dt><dd className="text-right font-semibold"><MobileStoreAccessPassword enabled={isStoreAccessPasswordReadEnabled(session.companyId)} stopId={routeStopByCustomer.get(selectedStop.id)} /></dd></div>
                  {stopCardDetailsEnabled && (!mobileShellV2 || selectedStop.orderRequestMemos?.length) ? <div className="flex items-start justify-between gap-3"><dt className="font-bold text-slate-500">요청사항</dt><dd className="max-w-[65%] text-right font-semibold">{selectedStop.orderRequestMemos?.join(" · ") || "없음"}</dd></div> : null}
                </dl>
                <StopDetailSheet key={selectedStop.id} activities={completionEvents.filter(event => event.customerId === selectedStop.id)}>
                  {selectedStop.orderLines?.length ? (
                    <StopOrderItems key={JSON.stringify([selectedStop.id, selectedStop.orderLines])} lines={selectedStop.orderLines} />
                  ) : selectedStop.orderIds?.length ? <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800">주문 품목을 불러오지 못했습니다.</p> : null}
                </StopDetailSheet>
                {stopCardDetailsEnabled ? nextPendingStop ? <Link className="mobile-primary-action mt-3 flex min-h-12 items-center justify-center rounded-lg px-3 text-sm font-bold shadow-sm" href={`/mobile/today?customer=${encodeURIComponent(nextPendingStop.id)}#selected-customer`}>다음 정류장 · {nextPendingStop.name}</Link> : <span aria-disabled="true" className="mt-3 flex min-h-12 items-center justify-center rounded-lg border bg-slate-50 px-3 text-sm font-bold text-slate-400">다음 정류장 없음</span> : null}
              </div>
            </section>
          ) : null}

          {selectedStop ? (
            <>
            <MobileLoadingAttachmentPanel
              customerId={selectedStop.id}
              customerName={selectedStop.name}
              loadingPosition={selectedStop.loadingPosition}
            />
            <section>
              <MobileDeliveryProofPanel
                companyId={session.companyId}
                companyName={companySettings.name || session.companyName}
                customerId={selectedStop.id}
                key={selectedStop.id}
                customerName={selectedStop.name}
                deliveryCompleteMessage={companySettings.deliveryCompleteMessage}
                deliveryIssueMessage={companySettings.deliveryIssueMessage}
                deliveryPartialMessage={companySettings.deliveryPartialMessage}
                deliveryDate={deliveryDate}
                geofenceRadiusM={companySettings.fieldGeofenceRadiusM}
                loadingPosition={selectedStop.loadingPosition}
                nextCustomerId={nextPendingStop?.id}
                nextCustomerName={nextPendingStop?.name}
                notificationPhone={companySettings.notificationPhone}
                notificationSenderName={companySettings.notificationSenderName}
                quickComplete={mobileShellV2} storePoint={selectedStop.navigationPoint} orderCompletionEnabled={isFeatureEnabled("STAGE_D_ORDER_COMPLETION", session.companyId)}
                orderIds={selectedStop.orderIds || []}
                orderLines={selectedStop.orderLines || []}
                orderRevisions={selectedStop.orderRevisions || {}}
                driverName={driverName}
                driverPhone={session.operationalPhone}
                driverReceiptWorkflowEnabled={receiptWorkflowEnabled}
                driverRunExperienceEnabled={runExperienceEnabled}
                driverStopId={routeStopByCustomer.get(selectedStop.id)}
                structuredRecordsEnabled={areStructuredFieldRecordsEnabled(session.companyId)}
              />
            </section>
              <details className="mobile-card group mt-3 rounded-lg border">
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-4 text-sm font-semibold text-slate-600">
                  추가 방문 메모
                  <span className="text-teal-700 group-open:hidden">선택 입력</span>
                  <span className="hidden text-teal-700 group-open:inline">닫기</span>
                </summary>
                <MobileVisitNoteForm customerId={selectedStop.id} customerName={selectedStop.name} />
              </details>
            </>
          ) : null}
          {mobileShellV2 ? <MobileRouteList atomicOrderEnabled={runExperienceEnabled} completedCustomerIds={Array.from(completedCustomerIds)} driverName={driverName} initialStops={todayStops} routeArea={routeArea} selectedStopId={selectedStop?.id} /> : null}
          {/* 12/26: 새 틀은 지금 매장·정류장이 먼저 — "근처 전단 넣을 곳"(배송 중 영업)은 그 아래. */}
          {mobileShellV2 ? <MobileDriverSalesStops enabled={isFeatureEnabled("DRIVER_SALES_STOPS", session.companyId)} undoEnabled={runExperienceEnabled} /> : null}
        </div>
        </MobileDriverRouteWorkspace>
      </section>
      </MobileThemeShell>
    </main>
  );
}
function MobileOperationalEmptyState() {
  return (
    <section className="rounded-lg border border-dashed border-teal-200 bg-teal-50/70 p-4">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-white text-teal-700 shadow-sm ring-1 ring-inset ring-teal-100">
          <Building2 className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="font-semibold text-slate-950">매장 등록 필요</p>
          <p className="mt-1 text-sm font-semibold leading-6 text-slate-600">관리자가 매장과 코스를 배정하면 표시됩니다.</p>
          <Link className="mt-3 inline-flex min-h-11 items-center justify-center rounded-md bg-teal-700 px-4 text-xs font-semibold text-white shadow-sm" href="/?type=customer-master">
            등록 화면
          </Link>
        </div>
      </div>
    </section>
  );
}
