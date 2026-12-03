import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const workspaceSource = readFileSync("components/sales-route-map-workspace.tsx", "utf8");
// D-6 ②: 탭·레이어 바·범례는 components/map/map-layer-controls.tsx로 옮겼다.
const layerControlsSource = readFileSync("components/map/map-layer-controls.tsx", "utf8");
// M4a: 오른쪽 목록 패널은 components/map/map-side-panel.tsx(정렬 옵션은 lead-list-sort.ts)로 옮겼다.
const sidePanelSource = readFileSync("components/map/map-side-panel.tsx", "utf8");
// M4b: 거래처 상세·빠른 카드는 components/map/map-place-detail.tsx(순수 헬퍼는 map-place-helpers.ts)로 옮겼다.
const placeDetailSource = readFileSync("components/map/map-place-detail.tsx", "utf8");
const leadListSortSource = readFileSync("components/map/lead-list-sort.ts", "utf8");
// M3b: 필터 상태·저장 필터 호출은 훅 파일로 옮겨졌다(화면 문구는 지도 파일에 그대로).
const filterPopoverSource = readFileSync("components/map/map-filter-popover.tsx", "utf8");
const filterHookSource = readFileSync("components/map/use-map-filters.ts", "utf8");
const liveVehicleFeedSource = readFileSync("components/map/use-live-vehicle-feed.ts", "utf8");
const shellSource = readFileSync("components/customer-app-shell.tsx", "utf8");
const sidebarSource = readFileSync("components/app-sidebar.tsx", "utf8");
const deliveryProofSource = readFileSync("components/mobile-delivery-proof-panel.tsx", "utf8");
const dashboardSource = readFileSync("app/dashboard/page.tsx", "utf8");
const mapControlsSource = readFileSync("components/map-corner-controls.tsx", "utf8");
const mapDrawerSource = readFileSync("components/map-store-detail-drawer.tsx", "utf8");
const mapLeadChannelsSource = readFileSync("components/map-lead-channel-icons.tsx", "utf8");
const placeLinkBadgesSource = readFileSync("components/place-link-badges.tsx", "utf8");
const mapVehicleConnectionToastSource = readFileSync("components/map-vehicle-connection-toast.tsx", "utf8");
// 47-6: 접속 토스트는 공통 Toast(components/ui/notice.tsx) 위에 얹혀 있다 — 읽어 주는 속성은 거기서 확인.
const noticeSource = readFileSync("components/ui/notice.tsx", "utf8");

describe("PC map workspace layout", () => {
  it("uses the finalized C3 labels without a duplicate map title", () => {
    expect(workspaceSource).toContain('label: "배송 이력"');
    expect(workspaceSource).not.toContain("오늘의 운영 지도");
  });

  it("keeps settings at the bottom of the sidebar instead of duplicating a footer shortcut", () => {
    expect(sidebarSource).toContain('group.label === "설정" ? "mt-auto');
    expect(shellSource).not.toContain("const settingsHref");
  });

  it("records location confirmation without exposing raw GPS coordinates", () => {
    expect(deliveryProofSource).toContain("위치 확인: 배송 완료 시점에 확인됨");
    expect(deliveryProofSource).not.toContain("www.google.com/maps?q=");
    expect(deliveryProofSource).not.toContain("위치 태그:");
  });

  it("wires saved filter restore controls while the server flag remains authoritative", () => {
    expect(filterHookSource).toContain('fetch("/api/map/filter-presets"');
    expect(filterPopoverSource).toContain("이 조건 저장");
    expect(filterPopoverSource).toContain("저장한 필터");
    expect(workspaceSource).toContain("applyMapFilterPreset");
    expect(workspaceSource).toContain("removeSelectedMapFilterPreset");
    expect(filterHookSource).toContain("setMapLeadAreaRange(preset.filters.areaRange)");
    expect(filterHookSource).toContain("areaRange: mapLeadAreaRange");
    expect(filterHookSource).toContain("parseMapFilterPresetFilters(item?.filters)");
  });

  it("keeps the primary filter bar on one desktop row", () => {
    expect(workspaceSource).toContain("lg:grid-cols-[minmax(180px,280px)_minmax(0,1fr)]");
    expect(workspaceSource).toContain("maju-toolbar-scroll flex min-w-0 flex-1 flex-nowrap");
  });

  it("places working layer controls at the upper-left of the map", () => {
    expect(layerControlsSource).toContain('aria-label="지도 레이어"');
    expect(layerControlsSource).toContain('onSelectLeadLayer("new")');
    expect(layerControlsSource).toContain('onSelectLeadLayer("sales")');
    expect(layerControlsSource).toContain("headerOffsetPx + 12");
  });

  it("collapses the assignment panel without changing its selected filter", () => {
    expect(workspaceSource).toContain("onToggleCollapsed={() => setLeftCollapsed((collapsed) => !collapsed)}");
    expect(workspaceSource).toContain('leftCollapsed ? "lg:w-14"');
    expect(workspaceSource).not.toContain('onToggleCollapsed={() => setMapPanelMode(leftCollapsed ? "driver" : "map")}');
  });

  it("keeps lead card controls fixed-width and exposes guarded bulk stage changes", () => {
    expect(sidePanelSource).toContain('aria-label={`${lead.businessName} 선택`}');
    expect(readFileSync("components/map/map-list-row.tsx", "utf8")).toContain("max-w-16");
    expect(sidePanelSource).toContain("<StageChipSelect");
    expect(sidePanelSource).toContain('aria-label="바꿀 단계"');
    expect(sidePanelSource).toContain("runMapLeadStageBulk(");
    expect(sidePanelSource).toContain("setSelectedLeadIds(new Set(failed.map");
    expect(workspaceSource).toContain('body: JSON.stringify({ actionType: "status", memo, result: status })');
  });

  it("announces a newly connected vehicle without moving TMS state into the toast", () => {
    expect(workspaceSource).toContain("<MapVehicleConnectionToast driverLabel={justConnectedVehicle.label} />");
    expect(mapVehicleConnectionToastSource).toContain('<Toast');
    expect(mapVehicleConnectionToastSource).toContain('kind="success"');
    expect(noticeSource).toContain('"status"');
    expect(noticeSource).toContain('"polite"');
    expect(noticeSource).toContain('aria-atomic="true"');
    expect(mapVehicleConnectionToastSource).not.toContain("fetch(");
    expect(mapVehicleConnectionToastSource).not.toContain("useState(");
  });

  it("polls vehicle locations with the KST TMS service date contract", () => {
    expect(liveVehicleFeedSource).toContain('import { getTmsServiceDateKey } from "@/domains/delivery/service-date"');
    expect(liveVehicleFeedSource).toContain('new URLSearchParams({ completions: "true", date: getTmsServiceDateKey() })');
    expect(workspaceSource).not.toContain("function localDateKey(");
    expect(liveVehicleFeedSource).not.toContain("function localDateKey(");
  });

  it("counts only delivery-role drivers in the live map summary", () => {
    expect(workspaceSource).toContain('location.locationRole === "delivery"');
    expect(workspaceSource).toContain("배송 중 기사 ${liveVehicleSummary.active}명");
    expect(workspaceSource).not.toContain("근무 중 ${liveVehicleSummary.active}명");
  });
});

describe("시안 ⑫ 남은 지도 상호작용", () => {
  it("keeps the store detail in a separate right-side 62 percent drawer", () => {
    expect(mapDrawerSource).toContain("md:w-[62%]");
    expect(mapDrawerSource).toContain('title="문자"');
    expect(mapDrawerSource).toContain('title="DM 문안 준비"');
    expect(mapDrawerSource).toContain('title="길안내"');
    expect(mapDrawerSource).toContain('title="단계"');
    expect(mapDrawerSource).toContain('title="새 창"');
    expect(placeDetailSource).toContain("<MapStoreDetailDrawer");
  });

  it("places current-location and zoom controls at the map bottom-right", () => {
    expect(mapControlsSource).toContain("absolute bottom-16");
    expect(mapControlsSource).toContain("sm:bottom-3");
    expect(mapControlsSource).toContain('aria-label="현재 위치"');
    expect(mapControlsSource).toContain('aria-label="지도 확대"');
    expect(mapControlsSource).toContain('aria-label="지도 축소"');
  });

  it("supports six accessible 26px lead contact channel icons", () => {
    expect(mapLeadChannelsSource).toContain("h-6 w-6");
    for (const label of ["휴대폰", "인스타", "톡톡", "이메일", "팩스", "매장전화"]) {
      expect(mapLeadChannelsSource).toContain(`title="${label}"`);
    }
    expect(sidePanelSource).toContain("<MapLeadChannelIcons lead={lead} places=");
    // CC-57: 지도 링크 배지(K·N·G)는 공용 부품 한 곳 — 채널 아이콘도 그것을 쓴다.
    expect(mapLeadChannelsSource).toContain("<PlaceLinkBadges");
    for (const label of ["네이버 지도", "카카오맵", "구글 지도"]) expect(placeLinkBadgesSource).toContain(`title="${label}"`);
  });

  it("opens customer detail on the core dashboard and preserves phone and email actions", () => {
    expect(placeDetailSource).toContain("/dashboard?routeMode=map&customer=");
    expect(dashboardSource).toContain("initialCustomerId={params.customer}");
    expect(workspaceSource).toContain('const [selectedId, setSelectedId] = useState(initialCustomerId || "")');
    expect(workspaceSource).toContain("const selectedStore = allStores.find((store) => store.id === selectedId)");
    expect(mapDrawerSource).toContain('title={`매장전화 · ${displayedPhone}`}');
    expect(mapDrawerSource).toContain('title="이메일"');
    expect(mapDrawerSource).toContain("const canSms = isMobilePhoneNumber(phone)");
    expect(mapLeadChannelsSource).toContain("isMobilePhoneNumber(lead?.phone)");
  });

  it("keeps an unknown current relationship stage selectable", () => {
    expect(mapDrawerSource).toContain("RELATIONSHIP_STAGE_OPTIONS.some");
    expect(mapDrawerSource).toContain("<option value={currentStage}>{currentStage}</option>");
  });

  it("formats customer contact fields for display while saving digits", () => {
    expect(placeDetailSource).toContain('import { formatPhoneNumber } from "@/lib/phone"');
    expect(placeDetailSource).toContain('연락처 · {formatPhoneNumber(draftPhone) || "미등록"}');
    expect(placeDetailSource).toContain('사업자번호 · {formatBusinessRegistrationNumber(draftBusinessNumber) || "미등록"}');
    expect(placeDetailSource).toContain("phone: normalizePhoneNumber(draftPhone)");
    expect(placeDetailSource).toContain("businessRegistrationNumber: normalizeBusinessRegistrationNumber(draftBusinessNumber)");
    expect(mapDrawerSource).toContain("formatPhoneNumber(phone)");
  });
});

describe("시안 ⑫ 지도 기본 배치", () => {
  it("defaults to the 3-pane split with a lead list on the right", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync("components/sales-route-map-workspace.tsx", "utf8");
    expect(source).toContain('useState<MapPanelMode>("split")');
    expect(source).toContain('const MAP_PANEL_MODE_STORAGE_KEY = "maju:map-panel-mode:v2"');
    expect(layerControlsSource).toContain("function MapExplorerTabs(");
    expect(layerControlsSource).toContain('{ count: counts.drivers, label: "담당자"');
    expect(source).toContain('${store.deliveryDriver || ""}');
    expect(source).toContain('gradeFilter === "all" || lead.grade === gradeFilter');
    expect(source).toContain('label: "코스"');
    expect(source).toContain('workspaceViews.filter((item) => item.value !== "leads")');
  });

  it("preselects the requested lead list on the shared map screen", () => {
    expect(dashboardSource).toContain('initialLeadType={params.type === "keyword" ? "sales" : "new"}');
    expect(filterHookSource).toContain('useState<"all" | PermitLeadType>(initialLeadType)');
  });
});

describe("시안 ⑫ 필터 줄 · 격자", () => {
  it("uses chip popovers, a static full-width filter row and flush side panels", () => {
    expect(workspaceSource).toContain('placeholder="거래처·리드·담당자·주소 검색"');
    expect(workspaceSource).toContain('label: gradeFilter === "all" ? "우선순위" : `${gradeFilter}등급`');
    expect(workspaceSource).toContain("data-map-filter-chip");
    // CC29-17: 면적 칩은 스위치 없이 항상 쓰고, 글자는 현재 범위(예: "20평~", 전체면 "면적")
    expect(workspaceSource).toContain('label: formatStoreAreaFilterLabel(mapLeadAreaRange, areaUnit)');
    expect(workspaceSource).toContain('title: "면적"');
    expect(workspaceSource).not.toContain("LEAD_STORE_AREA_FEATURE_ENABLED");
    expect(workspaceSource).not.toContain("lg:absolute lg:inset-x-2 lg:top-2 lg:z-20");
    expect(workspaceSource).toContain('"lg:right-[250px]"');
    expect(workspaceSource).toContain('"lg:left-[340px] xl:left-[380px]"');
    // 11/15: PC는 목록 패널이 왼쪽, 담당자·차량 패널이 오른쪽(모바일 DOM 순서는 그대로).
    expect(workspaceSource).toContain("lg:bottom-0 lg:right-0 lg:top-0 lg:border-0 lg:border-l");
    expect(workspaceSource.split("lg:bottom-0 lg:left-0 lg:top-0 lg:w-[340px] xl:w-[380px]").length - 1).toBe(3);
    expect(workspaceSource).toContain('aria-label="보기 방식"');
    expect(workspaceSource).toContain('aria-label="현재 필터 조건"');
  });

  it("keeps multi-select filters backward compatible with single saved values", async () => {
    const { areaLabelMatchesSigungu, splitMultiFilter, summarizeMultiFilter, toggleMultiFilter } = await import("../lib/map-filter-multi");
    expect(splitMultiFilter("")).toEqual([]);
    expect(splitMultiFilter("한식")).toEqual(["한식"]);
    expect(toggleMultiFilter("한식", "일식")).toBe("한식|일식");
    expect(toggleMultiFilter("한식|일식", "한식")).toBe("일식");
    expect(summarizeMultiFilter("강남구|서초구|송파구", "영업 지역")).toBe("강남구 +2");
    expect(summarizeMultiFilter("", "영업 지역")).toBe("영업 지역");
    expect(areaLabelMatchesSigungu("서울특별시 강남구", "강남구")).toBe(true);
    expect(areaLabelMatchesSigungu("인천광역시 부평구", "강남구")).toBe(false);
  });
});

describe("10-29 목록 정리", () => {
  it("puts list tabs above the select-all bar and offers sort options", () => {
    const leadPanel = sidePanelSource.slice(sidePanelSource.indexOf("function LeadListPanel("));
    expect(leadPanel.indexOf("{tabs}")).toBeLessThan(leadPanel.indexOf('aria-label="정렬 기준"'));
    expect(leadListSortSource).toContain('{ label: "상호명", value: "name" }');
    expect(leadListSortSource).toContain('{ label: "인허가일", value: "openDate" }');
    expect(sidePanelSource).toContain("openDateBadge");
  });
});
