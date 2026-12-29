"use client";

import { storeBadgePresentation, type MapLeadBadgeState } from "@/components/store-signup-badge";
import { MAJU_STATUS_COLORS } from "@/lib/design/colors";
import { Button } from "@/components/ui/button";
import { MAP_GRADE_COLORS, MAP_LAYER_COLORS } from "@/domains/route/map-layer-colors";
import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, MapPin } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { MapCornerControls } from "@/components/map-corner-controls";
import { shouldShowMarkerGeocodingFailure } from "@/lib/map-empty-state";
import { markerZIndex, overlayZIndex } from "@/components/map/marker-z-index";
import { haversineMeters } from "@/domains/route/distance";
import { planMarkers } from "@/domains/route/markers";
import { loadGeocodeCache, saveGeocodeCache, type GeocodePoint } from "@/components/map/geocode-cache";
import { approximateRoadAddress, isSameDistrict, placeKeywordForAddress } from "@/components/map/address-variants";
import { customerMarkerLabel, isCompactCustomerLevel } from "@/components/map/customer-marker-label";
import { markerIndustryIcon, markerNameLines, markerStatus } from "@/components/map/marker-html";
import { APPROXIMATE_LOCATION_TITLE } from "@/domains/route/map-customer-notice";
import type { MapListPosition, ViewportBounds } from "@/domains/route/map-viewport";
import { isValidKoreanCoordinate } from "@/domains/shared/korean-coordinate";

export type KakaoMapMarker = {
  readonly leadBadge?: MapLeadBadgeState;
  readonly address: string;
  // 2026-09-07 피드백("배송이완료되면 완료가 표시되었으면 해") 대응: 오늘 배송완료 기록(customer_notes
  // note_type=delivery)이 있는 거래처 마커에 작은 완료 배지를 그리기 위한 플래그입니다. tone: "customer"
  // 마커에만 의미가 있습니다.
  readonly completed?: boolean;
  /** 배송 메모는 있는데 그날 주문이 배송 완료가 아님: 주황 "확인 필요" 배지. */
  readonly needsCheck?: boolean;
  // 2026-09-12 버그 수정("리드 선택하면 지도가 안 보이다가 목록에서 클릭하면 그제서야 보임"): "전체
  // 리드 보기"(반경 제한 없음)를 켜면 활성 리드가 여러 시군구/전국에 걸쳐 있을 수 있어, 이 마커들까지
  // 초기 화면 맞추기(map.setBounds)에 포함되면 거래처가 실제로 몰려 있는 배송권역이 아니라 리드가
  // 흩어진 훨씬 넓은 범위에 맞춰 지도가 극단적으로 축소돼(마커가 다 점으로만 보여 사실상 빈 화면처럼
  // 보임) 버립니다. 이 플래그가 있는 마커는 지도에는 계속 그려지지만(클릭하면 focusedMarkerId로 그
  // 위치까지 정상 이동), 마커가 하나 이상일 때의 기본 화면 맞추기 계산에서는 제외됩니다 — 반경이
  // 제한된 "반경 리드" 마커에는 이 플래그를 붙이지 않아 그쪽 동작은 그대로입니다.
  readonly excludeFromAutoBounds?: boolean;
  /** 48-5: 거래처 id. 이 마커를 지도가 주소로 정확히 찾았을 때 그 좌표를 거래처에 저장한다(이미 lat/lng가 있으면 저장하지 않는다). */
  readonly coordinateSaveId?: string;
  readonly grade?: "A" | "B" | "C";
  readonly id?: string;
  readonly industry?: string;
  readonly label: string;
  /** 리드 마커의 업무 구분. 색상에만 의존하지 않고 모양·보조 라벨도 함께 구분할 때 사용합니다. */
  readonly leadType?: "new" | "sales";
  readonly lat?: number;
  readonly lng?: number;
  readonly markerColor?: string;
  /** Vehicle markers without an assigned vehicle represent an on-duty person. */
  readonly vehicleIcon?: "person";
  // 기거래처 근접 리드 표시(2026-08-24 피드백: "기거래처 주변의 리드들은 별도의 뱃지가 있으면
  // 가독성이 좋을 것 같네") — tone: "lead" 마커에만 의미가 있습니다.
  readonly nearAnchor?: boolean;
  /** 12/26: ★ 리드(주요 세일즈 팔로업). 마커 오른쪽 위에 ★ 배지. */
  readonly starred?: boolean;
  readonly name: string;
  /** 지도 화면의 거래처 마커만 true: 원 대신 `[배지] 상호` 알약(축소 시 배지만). 코스 화면 등은 주지 않아 숫자 원 그대로. */
  readonly showName?: boolean;
  /** 알약에 찍을 상호(차량 보기에서 name은 `배송차 · 상호`라 title 용). */
  readonly displayName?: string;
  readonly tone: "customer" | "lead" | "origin" | "unregistered" | "vehicle";
  readonly x: number;
  readonly y: number;
};

export type KakaoRoutePoint = {
  readonly lat: number;
  readonly lng: number;
};

// "신규 리드 서치"처럼 특정 중심점 주위 반경을 지도 위에 원으로 시각화하고, 원 가장자리의 손잡이를
// 네이버·카카오 지도처럼 드래그해서 반경을 직접 조절할 수 있게 합니다. centerPoint를 주면 그 좌표를,
// centerMarkerId를 주면 이미 지오코딩된 마커 좌표(markerPositionsRef)를 중심으로 쓰고, 둘 다 없으면
// (예: "전체 거래처" 기준) 현재 지도 중심을 기준으로 씁니다. onClear가 있으면 손잡이 옆 말풍선에
// 네이버 지도 반경 도구처럼 "지우기" 버튼이 함께 뜹니다.
export type KakaoRadiusOverlay = {
  readonly centerMarkerId?: string;
  readonly centerPoint?: { lat: number; lng: number };
  readonly onClear?: () => void;
  readonly onRadiusChange?: (radiusMeters: number) => void;
  readonly radiusMeters: number;
};

// "신규 리드 서치"의 지도 클릭 인터랙션입니다(네이버 지도 반경 도구 참고). active가 true인 동안
// 지도를 왼쪽 클릭하면 그 지점에 고정 기본값(0.5km) 반경으로 즉시 원을 만들고 onLocked로 알립니다 —
// 이후 크기 조절은 radiusOverlay의 드래그 손잡이가 맡습니다. 지도를 오른쪽 클릭하면 현재 표시 중인
// radiusOverlay를 지웁니다(onClear).
export type KakaoLeadSearchInteraction = {
  readonly active: boolean;
  readonly defaultRadiusMeters?: number;
  readonly onLocked: (point: { lat: number; lng: number }, radiusMeters: number) => void;
};

export type KakaoSalesAreaStat = {
  readonly administrativeArea: string;
  readonly customerCount: number;
  readonly recentLeadCount: number;
  readonly salesCount?: number;
  readonly territoryCount?: number;
  readonly totalLeadCount: number;
};

export type KakaoSalesAreaBoundarySelection = {
  readonly canManage: boolean;
  readonly inspectOnly?: boolean;
  readonly metric: "customers" | "recentLeads" | "sales" | "territory";
  readonly onLoadTiming?: (milliseconds: number) => void;
  readonly onToggle: (administrativeArea: string) => void;
  readonly province: string;
  readonly selectedAreas: ReadonlyArray<string>;
  readonly stats: ReadonlyArray<KakaoSalesAreaStat>;
};

type KakaoAddressMapProps = {
  readonly appKey?: string;
  readonly controlsOffsetClassName?: string;
  readonly controlsOffsetPx?: number;
  readonly fallbackReason?: string;
  readonly focusedMarkerId?: string;
  /** 12/27: 값이 바뀔 때마다 지도를 이 좌표로 옮긴다(휴대폰 [내 위치]). seq만 바뀌어도 다시 옮긴다. */
  readonly recenterRequest?: { lat: number; lng: number; seq: number };
  /** M2b 검색 결과 번호 핀(marker.id → 번호). 마커를 다시 그리지 않고 이미 그린 마커에 배지만 붙인다. */
  readonly pinNumbers?: ReadonlyMap<string, number>;
  /** M2b 검색 결과 줄에 마우스를 올린 마커. 지도는 움직이지 않고 테두리만 강조한다. */
  readonly hoveredMarkerId?: string;
  /** M2b `결과 전체 보기`: token이 바뀔 때만 ids 마커들에 화면을 맞춘다(검색만으로는 화면이 안 튄다). */
  readonly fitMarkersRequest?: { readonly token: number; readonly ids: readonly string[] };
  /** M2b 검색 중(true)인 동안의 시작 위치·확대를 기억했다가 false가 되면(Esc/×) 그 위치로 돌아간다. */
  readonly restoreViewWhenDone?: boolean;
  readonly leadSearch?: KakaoLeadSearchInteraction;
  readonly mapClassName?: string;
  readonly markers: ReadonlyArray<KakaoMapMarker>;
  readonly onCenterChange?: (point: { lat: number; lng: number }) => void;
  /** 12/26: 지도가 멈출 때(idle)마다 보이는 범위. 부모가 그 범위 안 리드만 받아 온다. */
  readonly onBoundsChange?: (bounds: MapViewportBounds | null) => void;
  readonly onGeocodedPositions?: (positions: ReadonlyMap<string, MapListPosition>) => void;
  /** 주소를 좌표로 바꾸지 못한 거래처(tone="customer") 수. 마커를 그릴 때마다 한 번 알린다. */
  /** 두 번째 값: 좌표를 못 찾은 거래처 id(안내에서 "주소 확인"으로 바로 열 때). */
  readonly onCustomerGeocodeFailed?: (count: number, unplacedIds: string[], approximateIds: string[]) => void;
  readonly onMarkerClick?: (marker: KakaoMapMarker) => void;
  readonly radiusOverlay?: KakaoRadiusOverlay;
  readonly routePath?: ReadonlyArray<KakaoRoutePoint>;
  readonly salesAreaBoundary?: KakaoSalesAreaBoundarySelection;
  readonly showList?: boolean;
};

type FullscreenMapPayload = {
  focusedMarkerId?: string;
  markers: ReadonlyArray<KakaoMapMarker>;
  routePath: ReadonlyArray<KakaoRoutePoint>;
};

const KAKAO_MAP_USER_FALLBACK_MESSAGE = "지도를 불러오지 못했습니다. 잠시 후 다시 시도해주세요. 문제가 계속되면 관리자에게 문의해주세요.";

type KakaoLatLng = {
  getLat: () => number;
  getLng: () => number;
};

export type MapViewportBounds = ViewportBounds;

type KakaoLatLngBounds = {
  extend: (position: KakaoLatLng) => void;
  getNorthEast?: () => KakaoLatLng;
  getSouthWest: () => KakaoLatLng;
};

type KakaoMap = {
  getBounds?: () => KakaoLatLngBounds;
  getCenter: () => KakaoLatLng;
  getLevel: () => number;
  relayout?: () => void;
  setBounds: (bounds: KakaoLatLngBounds, ...padding: number[]) => void;
  setCenter: (position: KakaoLatLng) => void;
  setLevel: (level: number, options?: { anchor?: KakaoLatLng; animate?: boolean }) => void;
};

type KakaoCustomOverlay = {
  setContent: (content: HTMLElement) => void;
  setZIndex: (zIndex: number) => void;
  setMap: (map: KakaoMap | null) => void;
  setPosition: (position: KakaoLatLng) => void;
};

type KakaoCircle = {
  getBounds: () => KakaoLatLngBounds;
  setMap: (map: KakaoMap | null) => void;
  setRadius: (radius: number) => void;
};

type KakaoMarker = {
  getPosition: () => KakaoLatLng;
  setMap: (map: KakaoMap | null) => void;
};

type KakaoMarkerImage = object;
type KakaoSize = object;
type KakaoPoint = object;
type KakaoPolyline = { setMap: (map: KakaoMap | null) => void };
type KakaoPolygon = {
  setMap: (map: KakaoMap | null) => void;
  setOptions: (options: { fillColor?: string; fillOpacity?: number; strokeColor?: string; strokeOpacity?: number; strokeWeight?: number }) => void;
};

type KakaoMapMouseEvent = {
  latLng?: KakaoLatLng;
};

type KakaoGeocodeResult = {
  x: number | string;
  y: number | string;
};

type KakaoMapsApi = {
  Circle: new (options: {
    center: KakaoLatLng;
    fillColor: string;
    fillOpacity: number;
    radius: number;
    strokeColor: string;
    strokeOpacity: number;
    strokeStyle: string;
    strokeWeight: number;
  }) => KakaoCircle;
  CustomOverlay: new (options: {
    content: HTMLElement | string;
    map?: KakaoMap;
    position: KakaoLatLng;
    yAnchor?: number;
    zIndex?: number;
  }) => KakaoCustomOverlay;
  LatLng: new (lat: number, lng: number) => KakaoLatLng;
  LatLngBounds: new () => KakaoLatLngBounds;
  Map: new (container: HTMLElement, options: { center: KakaoLatLng; level: number }) => KakaoMap;
  Marker: new (options: {
    draggable?: boolean;
    image?: KakaoMarkerImage;
    position: KakaoLatLng;
    title?: string;
    zIndex?: number;
  }) => KakaoMarker;
  MarkerImage: new (src: string, size: KakaoSize, options?: { offset?: KakaoPoint }) => KakaoMarkerImage;
  Point: new (x: number, y: number) => KakaoPoint;
  Polyline: new (options: {
    endArrow?: boolean;
    map: KakaoMap;
    path: KakaoLatLng[];
    strokeColor: string;
    strokeOpacity: number;
    strokeStyle: string;
    strokeWeight: number;
  }) => KakaoPolyline;
  Polygon: new (options: {
    fillColor: string;
    fillOpacity: number;
    map: KakaoMap;
    path: KakaoLatLng[] | KakaoLatLng[][];
    strokeColor: string;
    strokeOpacity: number;
    strokeWeight: number;
    zIndex?: number;
  }) => KakaoPolygon;
  Size: new (width: number, height: number) => KakaoSize;
  event: {
    removeListener(target: object, eventName: string, handler: () => void): void;
    addListener(target: KakaoMap, eventName: "click", handler: (event: KakaoMapMouseEvent) => void): void;
    addListener(target: object, eventName: string, handler: (event: KakaoMapMouseEvent) => void): void;
    preventMap: () => void;
  };
  load: (callback: () => void) => void;
  services: {
    Geocoder: new () => {
      addressSearch: (address: string, callback: (result: KakaoGeocodeResult[], status: string) => void) => void;
    };
    /** libraries=services에 포함. 주소로 못 찾은 거래처를 상호로 한 번 더 찾을 때만 쓴다. */
    Places?: new () => {
      keywordSearch: (keyword: string, callback: (result: Array<{ x: string; y: string; address_name?: string; road_address_name?: string }>, status: string) => void, options?: { size?: number }) => void;
    };
    Status: { OK: string };
  };
};

type KakaoSdk = {
  maps: KakaoMapsApi;
};

declare global {
  interface Window {
    kakao?: KakaoSdk;
  }
}

let kakaoScriptPromise: Promise<void> | null = null;
const emptyRoutePath: ReadonlyArray<KakaoRoutePoint> = [];
const defaultMapClassName = "h-[360px]";
// 12/15 대표 "지도가 가끔 안 된다": 새벽 휴대폰 통신에서 5초는 짧았다. 늘리고, 실패하면 처음부터 다시 받는다.
const kakaoSdkTimeoutMs = 12000;
const kakaoGeocodeTimeoutMs = 4500;
const SALES_AREA_BOUNDARY_BASE = "/maps/sales-areas/2025";
const SALES_AREA_BOUNDARY_FILES: Record<string, string> = {
  "서울특별시": "seoul.geojson", "부산광역시": "busan.geojson", "대구광역시": "daegu.geojson", "인천광역시": "incheon.geojson",
  "광주광역시": "gwangju.geojson", "대전광역시": "daejeon.geojson", "울산광역시": "ulsan.geojson", "세종특별자치시": "sejong.geojson",
  "경기도": "gyeonggi.geojson", "강원특별자치도": "gangwon.geojson", "충청북도": "chungbuk.geojson", "충청남도": "chungnam.geojson",
  "전북특별자치도": "jeonbuk.geojson", "전라남도": "jeonnam.geojson", "경상북도": "gyeongbuk.geojson", "경상남도": "gyeongnam.geojson",
  "제주특별자치도": "jeju.geojson"
};

type SalesAreaBoundaryFeature = {
  geometry: { coordinates: number[][][] | number[][][][]; type: "Polygon" | "MultiPolygon" };
  properties: { administrativeArea: string; district: string; parentAdministrativeArea: string; province: string };
};

type SalesAreaBoundaryCollection = { features: SalesAreaBoundaryFeature[]; type: "FeatureCollection" };

// 2026-08-24 피드백: "전반적으로 속도가 더뎌, 빠른 속도가 중요할 것 같아". 지도를 열 때마다 모든
// 거래처·리드 주소를 매번 카카오 API로 다시 지오코딩하고 있었는데, 주소가 늘어날수록(거래처가
// 늘어날수록) 이게 가장 큰 병목이었습니다. 주소의 좌표는 사실상 바뀌지 않으므로, 한 번 조회한
// 결과는 메모리(같은 탭에서 재사용)와 localStorage(새로고침·재방문에도 유지)에 남겨두고, 다음부터는
// API를 다시 호출하지 않고 캐시에서 바로 꺼내 씁니다.
const geocodeMemoryCache = new Map<string, GeocodePoint>();
let geocodeStorageLoaded = false;

function loadGeocodeCacheFromStorage() {
  if (geocodeStorageLoaded || typeof window === "undefined") return;
  geocodeStorageLoaded = true;
  loadGeocodeCache(geocodeMemoryCache, window.localStorage);
}

function saveGeocodeCacheToStorage() {
  if (typeof window === "undefined") return;
  saveGeocodeCache(geocodeMemoryCache, window.localStorage);
}

export function KakaoAddressMap({
  appKey: appKeyOverride,
  controlsOffsetClassName,
  controlsOffsetPx,
  focusedMarkerId,
  recenterRequest,
  pinNumbers,
  hoveredMarkerId,
  fitMarkersRequest,
  restoreViewWhenDone,
  leadSearch,
  mapClassName = defaultMapClassName,
  markers,
  onCenterChange,
  onBoundsChange,
  onGeocodedPositions,
  onCustomerGeocodeFailed,
  onMarkerClick,
  radiusOverlay,
  routePath = emptyRoutePath,
  salesAreaBoundary,
  showList = true
}: KakaoAddressMapProps) {
  // 오류 화면·탭 전환으로 지도 칸이 빠지면 이전 부팅을 취소하고, 다시 붙은 칸에서만 시작한다.
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<KakaoMap | null>(null);
  const mapViewportReadyRef = useRef(false);
  const boundsRef = useRef<KakaoLatLngBounds | null>(null);
  // marker.id -> 지오코딩된 LatLng 캐시. 마커를 선택(focusedMarkerId 변경)할 때마다 지도를
  // 통째로 다시 만들고 모든 주소를 재지오코딩하면(과거 버그) 마커가 많을수록 브라우저가 몇 초씩
  // 멈추는 현상이 생깁니다. 최초 로드 때 한 번만 계산해 여기 저장해두고, 이후 포커스 이동은
  // 이 캐시를 읽어 지도만 살짝 이동시키는 훨씬 가벼운 두 번째 effect에서 처리합니다.
  const markerPositionsRef = useRef<Map<string, KakaoLatLng>>(new Map());
  // 신규 리드 마커만 확대/축소 수준에 따라 "이름표 있는 알약" ↔ "작은 점"으로 다시 그립니다(2026-08-24
  // 피드백: "신규 거래처명 이렇게 뜨게 끔 만들어" — 예전 겹침 문제 때문에 항상 점으로 축약했던 걸,
  // 지도를 확대(level 낮음)했을 때는 화면에 보이는 개수가 자연히 줄어드니 이름표를 다시 보여주도록
  // 절충). CustomOverlay.setContent()로 좌표 재지오코딩 없이 내용만 바꿔 가볍게 유지합니다.
  const leadOverlayEntriesRef = useRef<Array<{ element: HTMLElement; marker: KakaoMapMarker; overlay: KakaoCustomOverlay }>>([]);
  // 거래처 알약 ↔ 배지 전환용(줌 때 setContent만 하므로 재지오코딩 없음). approx = #770 위치 추정.
  const customerOverlayEntriesRef = useRef<Array<{ element: HTMLElement; marker: KakaoMapMarker; overlay: KakaoCustomOverlay; approx: boolean }>>([]);
  // marker.id -> 현재 화면에 붙어 있는 마커 DOM(button) 엘리먼트. 선택된 거래처/리드가 지도에서도
  // 눈에 띄도록(2026-08-30 피드백: "선택한 거래처 지도에서도 하이라이트 되면 좋을듯") focusedMarkerId가
  // 바뀔 때 이 엘리먼트에 직접 outline/scale을 입혔다 지웠다 합니다 — 재지오코딩 없이 가벼운 DOM 조작만.
  const markerElementsRef = useRef<Map<string, HTMLElement>>(new Map());
  // id → 오버레이(+종류). 선택·호버 마커를 오버레이째 위로 올리고 풀 때 종류별 기본 순서로 되돌린다.
  const markerOverlaysRef = useRef<Map<string, { overlay: KakaoCustomOverlay; tone: KakaoMapMarker["tone"] }>>(new Map());
  const raisedZIdsRef = useRef<Set<string>>(new Set());
  // 방금까지 하이라이트해 둔 엘리먼트를 기억해뒀다가, focusedMarkerId가 바뀌면 그 엘리먼트에서만
  // 하이라이트 스타일을 지웁니다(전체를 순회할 필요 없이 O(1)).
  const highlightedElementRef = useRef<HTMLElement | null>(null);
  // M2b: 번호 핀은 마커를 새로 그릴 때(배치·확대 축소로 리드 마커 교체)도 바로 붙도록 최신 값을 ref로 둔다.
  const pinNumbersRef = useRef<ReadonlyMap<string, number> | undefined>(pinNumbers);
  const hoveredElementRef = useRef<HTMLElement | null>(null);
  const savedViewRef = useRef<{ center: KakaoLatLng; level: number } | null>(null);
  // onMarkerClick은 부모(sales-route-map-workspace.tsx)에서 매 렌더마다 새로 만들어지는 인라인
  // 함수일 수 있습니다. 이 값을 boot effect의 의존성 배열에 그대로 두면 부모가 리렌더될 때마다
  // (마커 클릭과 무관하게) 지도가 통째로 재생성됩니다. ref로 최신 콜백만 따로 추적해 boot effect가
  // 이 값 변화에 반응하지 않도록 분리합니다.
  const onMarkerClickRef = useRef(onMarkerClick);
  const onCustomerGeocodeFailedRef = useRef(onCustomerGeocodeFailed);
  const radiusCircleRef = useRef<KakaoCircle | null>(null);
  const radiusHandleMarkerRef = useRef<KakaoMarker | null>(null);
  const radiusLabelOverlayRef = useRef<KakaoCustomOverlay | null>(null);
  const radiusOnChangeRef = useRef(radiusOverlay?.onRadiusChange);
  const radiusOnClearRef = useRef(radiusOverlay?.onClear);
  // radiusOverlay가 지금 화면에 떠 있는지(centerPoint/centerMarkerId가 있는지)를 ref로도 들고 있어,
  // 지도 우클릭(clear) 핸들러가 리렌더를 기다리지 않고 항상 최신 상태를 읽을 수 있게 합니다.
  const radiusActiveRef = useRef(Boolean(radiusOverlay?.centerPoint || radiusOverlay?.centerMarkerId));
  // "신규 리드 서치" 클릭 인터랙션(네이버 지도 반경 도구 참고) — active/onLocked 콜백만 ref로
  // 최신값을 추적합니다. 부모가 매 렌더마다 새 함수를 넘겨도 boot effect를 다시 돌리지 않기 위함입니다.
  const leadSearchRef = useRef(leadSearch);
  const onCenterChangeRef = useRef(onCenterChange);
  const onBoundsChangeRef = useRef(onBoundsChange);
  // 좌표가 새로 결정될 때만 전달한다. idle 때마다 전체 마커를 복제하지 않는다.
  const onGeocodedPositionsRef = useRef(onGeocodedPositions);
  const [status, setStatus] = useState<"loading" | "ready" | "fallback">("loading");
  const [fallbackReason, setFallbackReason] = useState("");
  const [layersPending, setLayersPending] = useState(false);
  const layerRunsRef = useRef(createMapLayerRunTracker());
  // 2026-09-07 피드백("자동차가 스르륵 미끄러지듯 이동하는 진짜 부드러운 애니메이션"): 아래 boot
  // effect는 markersSignature가 바뀔 때마다 지도 인스턴스 자체를 통째로 새로 만듭니다(GPS 폴링처럼
  // 잦은 변화에는 너무 무겁고, 오버레이도 매번 새로 만들어 이전 위치와 이어붙일 방법이 없어 항상
  // "순간이동"으로만 보였습니다). 그래서 라이브 차량(tone: "vehicle") 마커는 boot effect가 다루는
  // "정적" 마커 집합에서 완전히 빼내, 아래 별도의 가벼운 effect에서 기존 오버레이 객체를 유지한 채
  // requestAnimationFrame으로 좌표만 부드럽게 보간(setPosition 반복 호출)하도록 분리했습니다.
  const staticMarkers = useMemo(() => markers.filter((marker) => marker.tone !== "vehicle"), [markers]);
  const vehicleMarkers = useMemo(() => markers.filter((marker) => marker.tone === "vehicle"), [markers]);
  // 차량마다: 지금 지도에 붙어 있는 CustomOverlay와, 그 오버레이가 마지막으로 가 있던 좌표를
  // 함께 들고 있어야 "이전 위치 -> 새 위치"를 보간할 기준점이 생깁니다.
  const vehicleOverlaysRef = useRef<Map<string, { contentSignature: string; overlay: KakaoCustomOverlay; lat: number; lng: number }>>(new Map());
  // 차량마다 진행 중인 requestAnimationFrame id — 다음 GPS 갱신이 이전 애니메이션이 끝나기 전에
  // 도착하면(폴링 주기가 애니메이션 시간보다 짧으면) 이전 애니메이션을 취소하고 "지금 위치"에서
  // 새 목표로 다시 보간을 시작합니다.
  const vehicleAnimFrameRef = useRef<Map<string, number>>(new Map());
  // boot effect가 지도 인스턴스를 다시 만들 때마다(정적 마커 구성이 바뀔 때) 늘어나는 카운터입니다.
  // 이전 지도 인스턴스에 붙어 있던 차량 오버레이는 그 인스턴스와 함께 사라지므로, 이 값이 바뀌면
  // 아래 차량 effect가 자기 상태를 비우고 새 지도 위에 차량 오버레이를 처음부터 다시 그립니다.
  const [mapBootId, setMapBootId] = useState(0);
  // 마커·길 레이어를 새로 깔 때마다 늘어나는 카운터 — 강조·반경 effect가 새 마커 좌표 기준으로 다시 돈다.
  const [layerId, setLayerId] = useState(0);
  const layerOverlaysRef = useRef<KakaoCustomOverlay[]>([]);
  const layerPolylinesRef = useRef<KakaoPolyline[]>([]);
  const zoomHandlerRef = useRef<(() => void) | null>(null);
  // M5 리드 묶음: idle 때 다시 계산하는 함수·그 리스너·지금 떠 있는 묶음 풍선. placeLayers가 매번 걷어낸다.
  const clusterApplyRef = useRef<(() => void) | null>(null);
  const clusterOverlaysRef = useRef<KakaoCustomOverlay[]>([]);
  const fittedOnceRef = useRef(false);
  // 차량 effect가 "마지막으로 처리한" mapBootId를 기억해뒀다가, 이 값과 최신 mapBootId가 다르면
  // (지도가 그 사이에 다시 만들어졌으면) 이전 오버레이 참조를 비웁니다.
  const vehicleAnimBootIdRef = useRef(0);
  const salesAreaPolygonsRef = useRef<KakaoPolygon[]>([]);
  const salesAreaInfoOverlayRef = useRef<KakaoCustomOverlay | null>(null);
  const salesAreaInfoPinnedRef = useRef(false);
  const salesAreaBoundaryRef = useRef(salesAreaBoundary);
  const appKey = appKeyOverride || process.env.NEXT_PUBLIC_KAKAO_MAP_APP_KEY;
  const canUseKakao = useMemo(() => Boolean(appKey && appKey !== "replace-with-kakao-javascript-key"), [appKey]);
  const salesAreaSelectedSignature = salesAreaBoundary?.selectedAreas.join("|") || "";
  const salesAreaStatsSignature = JSON.stringify(salesAreaBoundary?.stats || []);
  // 부모(sales-route-map-workspace.tsx)는 markers를 렌더마다 새 배열/새 객체로 다시 만듭니다.
  // 이 원본 배열을 boot effect·반경 effect의 의존성으로 그대로 쓰면, 실제 마커 구성은 그대로인데
  // 배열 참조만 바뀐 리렌더(다른 화면의 주기적 새로고침 등)마다 지도 전체가 다시 만들어지고 모든
  // 주소가 재지오코딩되며, 그 끝에 항상 실행되는 "전체 마커에 맞추기(map.setBounds)"가 사용자가
  // 막 확대했던 화면이나 반경 원 화면을 계속 원래대로 되돌리는 문제가 있었습니다. 실제 내용이
  // 같으면 같은 값을 내는 문자열 키로 바꿔, 마커 구성이 진짜로 바뀔 때만 재생성되게 합니다.
  // staticMarkers 기준입니다 — 라이브 차량은 위에서 이미 빼냈으니, 차량이 몇 초마다 움직여도 이
  // 서명은 그대로라 지도가 다시 만들어지지 않습니다(그 대신 차량 좌표가 실제로 바뀌면 아래 차량
  // effect가 알아서 부드럽게 이동시킵니다).
  const markersSignature = useMemo(
    () => staticMarkers.map((marker) => `${marker.id || ""}|${marker.name || ""}|${marker.address || ""}|${marker.tone || ""}|${marker.industry || ""}|${marker.leadBadge || ""}`).join(";;"),
    [staticMarkers]
  );

  useEffect(() => {
    onMarkerClickRef.current = onMarkerClick;
  }, [onMarkerClick]);

  useEffect(() => {
    onCustomerGeocodeFailedRef.current = onCustomerGeocodeFailed;
  }, [onCustomerGeocodeFailed]);

  useEffect(() => {
    leadSearchRef.current = leadSearch;
  }, [leadSearch]);

  useEffect(() => {
    onCenterChangeRef.current = onCenterChange;
  }, [onCenterChange]);
  useEffect(() => {
    onBoundsChangeRef.current = onBoundsChange;
    if (status === "fallback") onBoundsChange?.(null);
    onGeocodedPositionsRef.current = onGeocodedPositions;
  }, [onBoundsChange, onGeocodedPositions, status]);

  useEffect(() => {
    salesAreaBoundaryRef.current = salesAreaBoundary;
  }, [salesAreaBoundary]);

  useEffect(() => {
    radiusOnClearRef.current = radiusOverlay?.onClear;
    radiusActiveRef.current = Boolean(radiusOverlay?.centerPoint || radiusOverlay?.centerMarkerId);
  }, [radiusOverlay?.onClear, radiusOverlay?.centerPoint, radiusOverlay?.centerMarkerId]);

  useEffect(() => {
    if (!container) return;
    const element = container;
    let ignore = false;
    // 11/17 핫픽스: 운영에서 SDK는 불러왔는데 지도 객체가 만들어지지 않고 "불러오는 중"에 계속 머무는 일이 있었다.
    // SDK 부팅은 7초 간격으로 최대 4번 다시 시도한다.
    let currentRun = 0;
    let runStartedAt = 0;
    let booted = false;
    let retries = 0;
    let stage = "start";

    async function bootMap(run: number) {
      const stale = () => ignore || run !== currentRun;
      runStartedAt = performance.now();
      stage = "start";
      mapViewportReadyRef.current = false;
      fittedOnceRef.current = false;
      setStatus("loading");
      setFallbackReason("");

      if (!canUseKakao) {
        booted = true;
        console.error(`[KakaoAddressMap] 카카오맵 JavaScript 키가 현재 배포 런타임에 없습니다. Vercel Production에 NEXT_PUBLIC_KAKAO_MAP_APP_KEY를 다시 등록하고 재배포하세요.${getKakaoDomainHint()}`);
        setFallbackReason(KAKAO_MAP_USER_FALLBACK_MESSAGE);
        setStatus("fallback");
        return;
      }

      try {
        stage = "sdk";
        await withTimeout(loadKakaoMapSdk(appKey!), kakaoSdkTimeoutMs, "Kakao map SDK load timed out");
        if (stale()) return;
        if (!window.kakao?.maps) {
          runStartedAt = Number.NEGATIVE_INFINITY;
          return;
        }
        // 접힌 패널·탭 전환 중에는 컨테이너가 잠시 0×0이 될 수 있습니다. 이때 Kakao Map을
        // 생성하면 타일 캔버스가 빈 크기로 고정되므로 실제 크기가 생길 때까지 초기화를 미룹니다.
        stage = "container";
        await waitForVisibleMapContainer(element, stale);
        if (stale()) return;
        if (!window.kakao?.maps) {
          stage = "sdk";
          runStartedAt = Number.NEGATIVE_INFINITY;
          return;
        }
        stage = "create";
        element.innerHTML = "";

        const kakao = window.kakao;
        // 출발지·영업 지역·거래처가 모두 없는 첫 고객사도 빈 지도를 정상적으로 볼 수 있게
        // 최종 기본 중심은 서울시청으로 둡니다. 출발지나 경계가 있으면 아래 fitViewport가 덮어씁니다.
        const initialCenter = new kakao.maps.LatLng(37.5665, 126.9780);
        const map = new kakao.maps.Map(element, {
          center: initialCenter,
          level: 8
        });
        mapInstanceRef.current = map;
        booted = true;
        stage = "ready";
        window.setTimeout(() => map.relayout?.(), 0);
        setStatus("ready");
        // 새 지도 인스턴스가 생겼으니, 아래 차량 애니메이션 effect가 이전 인스턴스에 붙어 있던
        // 차량 오버레이 참조를 버리고 새 지도 위에 다시 그리도록 신호를 보냅니다.
        setMapBootId((value) => value + 1);

        // "신규 리드 서치"(네이버 지도 반경 도구 참고): active일 때 지도를 왼쪽 클릭하면 그 지점에
        // 고정 기본 반경(기본 500m)으로 즉시 원을 만들고 onLocked로 부모에 알립니다. 이후 크기
        // 조절은 아래 radiusOverlay effect의 드래그 손잡이가 맡습니다.
        kakao.maps.event.addListener(map, "click", (mouseEvent: KakaoMapMouseEvent) => {
          if (!leadSearchRef.current?.active) return;
          const clickLatLng = mouseEvent.latLng;
          if (!clickLatLng) return;
          leadSearchRef.current.onLocked(
            { lat: clickLatLng.getLat(), lng: clickLatLng.getLng() },
            leadSearchRef.current.defaultRadiusMeters || 500
          );
        });

        // 오른쪽 클릭으로 현재 표시 중인 반경 원을 지웁니다(네이버 지도 반경 도구의 "지우기"와 동일한
        // 동작을 오른쪽 클릭에도 매핑) — radiusActiveRef가 true일 때만(원이 떠 있을 때만) 반응합니다.
        kakao.maps.event.addListener(map, "rightclick", () => {
          if (radiusActiveRef.current) radiusOnClearRef.current?.();
        });

        // 지도 중심이 바뀔 때(초기 로드·드래그·확대축소 끝)마다 알려, 부모가 "현재 지도 중심에서
        // 검색" 같은 빠른 선택(프리셋 반경 칩)에 쓸 수 있게 합니다. 드래그 도중 매 프레임이 아니라
        // idle(움직임이 끝났을 때)에만 쏘아 가볍게 유지합니다.
        kakao.maps.event.addListener(map, "idle", () => {
          if (stale()) return;
          const center = map.getCenter?.();
          if (center) onCenterChangeRef.current?.({ lat: center.getLat(), lng: center.getLng() });
          const view = map.getBounds?.();
          const sw = view?.getSouthWest();
          const ne = view?.getNorthEast?.();
          if (sw && ne) onBoundsChangeRef.current?.({ neLat: ne.getLat(), neLng: ne.getLng(), swLat: sw.getLat(), swLng: sw.getLng() });
        });

      } catch (error) {
        if (!stale() && stage === "sdk" && retries < 2) {
          // SDK를 못 받았으면 걸린 스크립트를 치우고 아래 감시가 처음부터 다시 받게 한다.
          resetKakaoMapSdk();
          console.warn(`[KakaoAddressMap] 지도 SDK를 다시 받습니다(${retries + 1}/2).`);
          runStartedAt = Number.NEGATIVE_INFINITY;
          return;
        }
        if (!stale()) {
          booted = true; // 오류 화면으로 넘어갔으면 다시 시도하지 않는다.
          const message = error instanceof Error ? error.message : "카카오맵 로딩에 실패했습니다.";
          console.error(`[KakaoAddressMap] ${message}${getKakaoDomainHint()}`, error);
          setFallbackReason(KAKAO_MAP_USER_FALLBACK_MESSAGE);
          setStatus("fallback");
        }
      }
    }

    void bootMap(currentRun);
    const watchdog = window.setInterval(() => {
      if (ignore || booted) { window.clearInterval(watchdog); return; }
      // 숨긴 탭은 크기가 돌아올 때 기존 관찰자가 깨운다. SDK 재시도 횟수를 소진하지 않는다.
      if (stage === "container") return;
      if (performance.now() - runStartedAt < 7000) return;
      if (retries >= 4) {
        currentRun += 1;
        window.clearInterval(watchdog);
        console.error(`[KakaoAddressMap] 지도 준비가 ${stage} 단계에서 멈췄습니다(다시 시도 4번 실패).${getKakaoDomainHint()}`);
        setFallbackReason(KAKAO_MAP_USER_FALLBACK_MESSAGE);
        setStatus("fallback");
        return;
      }
      retries += 1;
      console.warn(`[KakaoAddressMap] 지도 준비가 ${stage} 단계에서 멈춰 다시 시도합니다(${retries}/4).`);
      currentRun += 1;
      void bootMap(currentRun);
    }, 1000);

    return () => {
      ignore = true;
      window.clearInterval(watchdog);
      mapInstanceRef.current = null;
      mapViewportReadyRef.current = false;
    };
    // focusedMarkerId·onMarkerClick은 의도적으로 제외합니다 — 마커 선택/부모 리렌더마다 지도를 다시 만들면 안 됩니다.
    // 마커·길 선이 바뀌어도 지도는 다시 만들지 않고 아래 배치 effect가 레이어만 교체합니다(CC-42a).
  }, [appKey, canUseKakao, salesAreaBoundary?.province, container]);

  // 마커·길 선 배치: 지도가 준비된 뒤, 마커 구성(markersSignature)이나 길(routePath)이 바뀔 때마다 레이어만 교체한다.
  useEffect(() => {
    const map = mapInstanceRef.current;
    const kakao = window.kakao;
    if (status !== "ready" || !map || !kakao?.maps) return;
    let ignore = false;
    let cancelViewportRefresh: (() => void) | undefined;
    const layerRun = layerRunsRef.current.begin();
    setLayersPending(true);

    async function placeLayers(map: KakaoMap, kakao: KakaoSdk) {
      try {
        // 이전 배치(마커·길 선·줌 리스너)를 걷어내고 새로 깐다 — 지도 인스턴스와 보던 위치는 그대로(CC-42a, R1).
        layerOverlaysRef.current.forEach((overlay) => overlay.setMap(null));
        layerOverlaysRef.current = [];
        clusterOverlaysRef.current.forEach((overlay) => overlay.setMap(null));
        clusterOverlaysRef.current = [];
        if (clusterApplyRef.current) {
          kakao.maps.event.removeListener(map, "idle", clusterApplyRef.current);
          clusterApplyRef.current = null;
        }
        layerPolylinesRef.current.forEach((line) => line.setMap(null));
        layerPolylinesRef.current = [];
        if (zoomHandlerRef.current) {
          kakao.maps.event.removeListener(map, "zoom_changed", zoomHandlerRef.current);
          zoomHandlerRef.current = null;
        }
        const geocoder = new kakao.maps.services.Geocoder();
        const bounds = new kakao.maps.LatLngBounds();
        boundsRef.current = bounds;
        // 2026-09-12 버그 수정: excludeFromAutoBounds 마커(전체 리드 보기)를 제외한, 기본 화면
        // 맞추기에 실제로 써야 할 마커만 담는 별도 bounds. KakaoMapMarker 타입 정의 쪽 주석 참고.
        const primaryBounds = new kakao.maps.LatLngBounds();
        markerPositionsRef.current = new Map();
        markerElementsRef.current = new Map();
        markerOverlaysRef.current = new Map();
        raisedZIdsRef.current = new Set();
        highlightedElementRef.current = null;
        leadOverlayEntriesRef.current = [];
        customerOverlayEntriesRef.current = [];
        let focusedPosition: KakaoLatLng | null = null;
        let found = 0;
        let primaryFound = 0;
        const roadPathSegments = splitRoutePath(routePath).map((segment) => segment.map((point) => new kakao.maps.LatLng(point.lat, point.lng)));
        const hasRoadPath = roadPathSegments.some((segment) => segment.length >= 2);

        // 신규 리드 마커가 한 번에 많이 뜨면 상호명이 적힌 넓은 알약형 라벨끼리 서로 겹쳐 지도가
        // 읽기 어려워집니다(2026-08-24 피드백: "카드가 겹쳐지고 있어서 가독성이 떨어지는 게 있어").
        // 하지만 항상 점으로만 축약하면 반대로 "신규 거래처명이 안 보인다"는 피드백이 나옵니다.
        // 그래서 확대/축소 수준(level, 낮을수록 확대)에 따라 동적으로 전환합니다 — 지도를 확대하면
        // 같은 화면에 보이는 마커 수가 자연히 줄어드니 그때는 이름표를 보여주고, 축소해서 한 화면에
        // 많이 몰릴 때만 점으로 축약합니다. 리드 전체 개수(leadMarkerCount)는 전국 기준이라 몇백
        // 건이어도 화면에 다 보이는 게 아니므로 줌 판단에 그대로 쓰면 안 됩니다 — 아주 극단적으로
        // 많을 때만(800개 초과) 확대해도 항상 점으로 유지하는 안전장치로 두고, 평소에는 줌 레벨만
        // 봅니다.
        const leadMarkerCount = staticMarkers.filter((marker) => marker.tone === "lead").length;
        const computeCompactLeadMarkers = (level: number) => leadMarkerCount > 800 || level >= 7;
        let compactLeadMarkers = computeCompactLeadMarkers(map.getLevel());
        let compactCustomerMarkers = isCompactCustomerLevel(map.getLevel());

        const attachLeadOverlayEntry = (overlay: KakaoCustomOverlay, marker: KakaoMapMarker, element: HTMLElement) => {
          leadOverlayEntriesRef.current.push({ element, marker, overlay });
        };

        // 2026-08-24 피드백: "전반적으로 속도가 더뎌, 빠른 속도가 중요할 것 같아" — 캐시에 이미 있는
        // 주소는 API 호출 없이 바로 마커를 그리고, 처음 보는 주소만 실제로 지오코딩합니다.
        loadGeocodeCacheFromStorage();
        let geocodeCacheMissCount = 0;

        const approximateCustomerIds: string[] = [];
        const resolvedAddresses = new Map<string, MapListPosition>();
        const placeMarkerAtPosition = (marker: KakaoMapMarker, lat: number, lng: number, approx = false) => {
          if (!isValidKoreanCoordinate(lat, lng)) return false;
          const position = new kakao.maps.LatLng(lat, lng);
          const overlayContent = createMarkerOverlay(marker, marker.tone === "lead" && compactLeadMarkers, compactCustomerMarkers);
          if (approx && marker.tone === "customer") {
            applyApproxBadge(overlayContent);
            if (marker.id) approximateCustomerIds.push(marker.id);
          }
          overlayContent.addEventListener("click", () => onMarkerClickRef.current?.(marker));
          const overlay = new kakao.maps.CustomOverlay({
            content: overlayContent,
            map,
            position,
            yAnchor: 1.75,
            zIndex: markerZIndex(marker.tone)
          });
          layerOverlaysRef.current.push(overlay);
          if (marker.tone === "lead") attachLeadOverlayEntry(overlay, marker, overlayContent);
          if (marker.tone === "customer" && marker.showName) customerOverlayEntriesRef.current.push({ approx, element: overlayContent, marker, overlay });

          bounds.extend(position);
          found += 1;
          if (!marker.excludeFromAutoBounds) {
            primaryBounds.extend(position);
            primaryFound += 1;
          }
          if (marker.id) {
            markerPositionsRef.current.set(marker.id, position);
            if (!isValidKoreanCoordinate(marker.lat, marker.lng)) resolvedAddresses.set(marker.address, { lat, lng });
            markerElementsRef.current.set(marker.id, overlayContent);
            markerOverlaysRef.current.set(marker.id, { overlay, tone: marker.tone });
            applyPinBadge(overlayContent, pinNumbersRef.current?.get(marker.id));
          }
          if (focusedMarkerId && marker.id === focusedMarkerId) {
            focusedPosition = position;
          }
          return true;
        };

        let unplacedCustomerCount = 0;
        const unplacedCustomerIds: string[] = [];
        // 48-5: 이번에 주소로 정확히 찾은 거래처 좌표(근사는 제외). 끝에 한 번 저장한다.
        const coordinatesToSave = new Map<string, { address: string; customerId: string; lat: number; lng: number }>();
        await mapWithConcurrency(staticMarkers, 5, async (marker) => {
            // 2026-09-07 피드백("실시간 라이브 차량의 마커가 안보여") 대응: 아래 지오코딩 경로는
            // marker.address를 실제 도로명 주소로 간주해 카카오 지오코더에 넘깁니다. 라이브 차량은
            // 이제 staticMarkers에서 완전히 빠져 이 경로를 타지 않지만(별도의 차량 effect가 좌표를
            // 직접 씀), 앞으로 좌표를 이미 알고 있는 다른 마커 유형이 추가될 경우를 대비해 lat/lng가
            // 이미 유효하면 지오코딩을 건너뛰고 그 좌표로 바로 배치하는 이 안전장치는 남겨둡니다.
            if (isValidKoreanCoordinate(marker.lat, marker.lng)) {
              if (!ignore) placeMarkerAtPosition(marker, marker.lat as number, marker.lng as number);
              return;
            }

            const cachedPoint = geocodeMemoryCache.get(marker.address);
            if (cachedPoint && isValidKoreanCoordinate(cachedPoint.lat, cachedPoint.lng)) {
              if (!ignore) placeMarkerAtPosition(marker, cachedPoint.lat, cachedPoint.lng, cachedPoint.approx === true);
              return;
            }
            if (cachedPoint) geocodeMemoryCache.delete(marker.address);

            geocodeCacheMissCount += 1;
            let placed = false;
            await withTimeout(
              new Promise<void>((resolve) => {
                geocoder.addressSearch(marker.address, (result: KakaoGeocodeResult[], geocodeStatus: string) => {
                  if (ignore) {
                    resolve();
                    return;
                  }

                  if (geocodeStatus === kakao.maps.services.Status.OK && result[0]) {
                    const lat = Number(result[0].y);
                    const lng = Number(result[0].x);
                    if (isValidKoreanCoordinate(lat, lng)) {
                      geocodeMemoryCache.set(marker.address, { lat, lng });
                      placed = placeMarkerAtPosition(marker, lat, lng);
                      if (placed && marker.coordinateSaveId) coordinatesToSave.set(marker.coordinateSaveId, { address: marker.address, customerId: marker.coordinateSaveId, lat, lng });
                    }
                  }

                  resolve();
                });
              }),
              kakaoGeocodeTimeoutMs,
              "Kakao address search timed out"
            ).catch(() => undefined);
            if (!ignore && !placed) {
              const fallbackPoint = await fetchAddressCoordinate(marker.address);
              if (fallbackPoint && !ignore && isValidKoreanCoordinate(fallbackPoint.lat, fallbackPoint.lng)) {
                geocodeMemoryCache.set(marker.address, fallbackPoint);
                const fallbackPlaced = placeMarkerAtPosition(marker, fallbackPoint.lat, fallbackPoint.lng);
                if (fallbackPlaced && marker.coordinateSaveId) coordinatesToSave.set(marker.coordinateSaveId, { address: marker.address, customerId: marker.coordinateSaveId, lat: fallbackPoint.lat, lng: fallbackPoint.lng });
              } else if (!ignore && marker.tone === "customer") {
                // 거래처만: 근사 주소(부번·층 떼기) → 상호+시군구 장소 검색으로 한 번 더 찾는다(11/14 명물길 50-4).
                const approxPoint = await findCustomerFallbackPoint(kakao, geocoder, marker, kakaoGeocodeTimeoutMs);
                if (approxPoint && !ignore && isValidKoreanCoordinate(approxPoint.lat, approxPoint.lng)) {
                  geocodeMemoryCache.set(marker.address, { ...approxPoint, approx: true });
                  placeMarkerAtPosition(marker, approxPoint.lat, approxPoint.lng, true);
                } else if (!ignore) {
                  unplacedCustomerCount += 1;
                  if (marker.id) unplacedCustomerIds.push(marker.id);
                }
              }
            }
          });

        if (geocodeCacheMissCount > 0) saveGeocodeCacheToStorage();
        // 저장은 지도 그리기와 무관한 보조 작업이라 실패해도 조용히 넘기고(다음에 다시 찾는다) 기다리지 않는다.
        if (!ignore && coordinatesToSave.size) {
          void fetch("/api/customers/coordinates", { body: JSON.stringify({ entries: Array.from(coordinatesToSave.values()).slice(0, 200) }), headers: { "Content-Type": "application/json" }, method: "POST" }).catch(() => undefined);
        }
        // 주소를 좌표로 못 바꾼 거래처 수(M1 안내용). 주소가 아예 없는 거래처는 이 수에 들지 않는다(주소 보완 필요 쪽).
        if (!ignore) onGeocodedPositionsRef.current?.(resolvedAddresses);
        if (!ignore) onCustomerGeocodeFailedRef.current?.(unplacedCustomerCount, unplacedCustomerIds, approximateCustomerIds);

        // 확대/축소가 끝날 때마다(idle) 리드 마커만 다시 그립니다 — 좌표는 이미 지오코딩해 캐시된
        // CustomOverlay 그대로 두고 setContent()로 내용만 바꾸므로 재지오코딩 없이 가볍습니다.
        const onZoomChanged = () => {
          const nextCustomerCompact = isCompactCustomerLevel(map.getLevel());
          if (nextCustomerCompact !== compactCustomerMarkers) {
            compactCustomerMarkers = nextCustomerCompact;
            customerOverlayEntriesRef.current = customerOverlayEntriesRef.current.map((entry) => {
              const nextElement = createMarkerOverlay(entry.marker, false, nextCustomerCompact);
              nextElement.addEventListener("click", () => onMarkerClickRef.current?.(entry.marker));
              if (entry.approx) applyApproxBadge(nextElement);
              entry.overlay.setContent(nextElement);
              if (entry.marker.id) {
                markerElementsRef.current.set(entry.marker.id, nextElement);
                applyPinBadge(nextElement, pinNumbersRef.current?.get(entry.marker.id));
              }
              // 새 요소로 바뀌어도 선택·호버 강조는 그대로 이어 준다.
              if (highlightedElementRef.current === entry.element) {
                const old = entry.element.style;
                Object.assign(nextElement.style, { outline: old.outline, outlineOffset: old.outlineOffset, transform: old.transform, zIndex: old.zIndex });
                highlightedElementRef.current = nextElement;
              }
              if (hoveredElementRef.current === entry.element) {
                setHoverStyle(nextElement, true, false);
                hoveredElementRef.current = nextElement;
              }
              return { ...entry, element: nextElement };
            });
          }
          const nextCompact = computeCompactLeadMarkers(map.getLevel());
          if (nextCompact === compactLeadMarkers) return;
          compactLeadMarkers = nextCompact;
          leadOverlayEntriesRef.current = leadOverlayEntriesRef.current.map((entry) => {
            const nextElement = createMarkerOverlay(entry.marker, compactLeadMarkers);
            nextElement.addEventListener("click", () => onMarkerClickRef.current?.(entry.marker));
            entry.overlay.setContent(nextElement);
            if (entry.marker.id) {
              markerElementsRef.current.set(entry.marker.id, nextElement);
              applyPinBadge(nextElement, pinNumbersRef.current?.get(entry.marker.id));
            }
            return { ...entry, element: nextElement };
          });
        };

        // M5: 리드가 많으면 멀리서는 칸별 묶음 풍선 하나로, 화면 밖 리드는 그리지 않는다. 거래처는 그대로. 선택·강조한 리드는 항상 낱개.
        const applyLeadClusters = () => {
          const view = map.getBounds?.();
          const sw = view?.getSouthWest();
          const ne = view?.getNorthEast?.();
          if (!sw || !ne) return;
          const points = leadOverlayEntriesRef.current.flatMap((entry) => {
            const position = entry.marker.id ? markerPositionsRef.current.get(entry.marker.id) : undefined;
            return entry.marker.id && position ? [{ id: entry.marker.id, lat: position.getLat(), lng: position.getLng() }] : [];
          });
          const plan = planMarkers(points, map.getLevel(), { east: ne.getLng(), north: ne.getLat(), south: sw.getLat(), west: sw.getLng() }, raisedZIdsRef.current);
          clusterOverlaysRef.current.forEach((overlay) => overlay.setMap(null));
          clusterOverlaysRef.current = [];
          leadOverlayEntriesRef.current.forEach((entry) => {
            if (entry.marker.id) entry.overlay.setMap(plan.single.has(entry.marker.id) ? map : null);
          });
          plan.clusters.forEach((cluster) => {
            const position = new kakao.maps.LatLng(cluster.lat, cluster.lng);
            const bubble = createClusterElement(cluster.ids.length);
            bubble.addEventListener("click", () => map.setLevel(Math.max(1, map.getLevel() - 2), { anchor: position }));
            clusterOverlaysRef.current.push(new kakao.maps.CustomOverlay({ content: bubble, map, position, yAnchor: 0.5, zIndex: markerZIndex("lead") }));
          });
        };

        if (ignore) return;
        kakao.maps.event.addListener(map, "zoom_changed", onZoomChanged);
        zoomHandlerRef.current = onZoomChanged;
        kakao.maps.event.addListener(map, "idle", applyLeadClusters);
        clusterApplyRef.current = applyLeadClusters;

        if (shouldShowMarkerGeocodingFailure({
          found,
          hasRoadPath,
          hasSalesAreaBoundary: Boolean(salesAreaBoundaryRef.current),
          markers: staticMarkers
        })) {
          console.error(`[KakaoAddressMap] 카카오 주소 좌표 변환에 성공한 매장이 없습니다. 주소 형식 또는 Kakao JavaScript 도메인 등록을 확인하세요.${getKakaoDomainHint()}`);
          setFallbackReason(KAKAO_MAP_USER_FALLBACK_MESSAGE);
          setStatus("fallback");
          return;
        }

        if (hasRoadPath) {
          layerPolylinesRef.current = drawRoadRoutePolylines(kakao, map, roadPathSegments);
          roadPathSegments.flat().forEach((point) => bounds.extend(point));
        }
        const fitViewport = () => {
          if (hasRoadPath) map.setBounds(bounds);
          else if (focusedPosition) {
            map.setCenter(focusedPosition);
            map.setLevel(5);
          } else if (found === 1) {
            map.setCenter(bounds.getSouthWest());
            map.setLevel(5);
          } else if (found > 1) {
            // 전체 리드는 자동 범위에서 제외하고 거래처·반경 리드를 운영 중심으로 맞춥니다.
            map.setBounds(primaryFound > 0 ? primaryBounds : bounds);
          }
        };
        setLayerId((value) => value + 1);
        cancelViewportRefresh = scheduleMapViewportRefresh({
          applyLeadClusters,
          fitViewport: () => {
            // 화면 맞춤은 첫 배치 때만 — 이후 필터·마커 변경은 사용자가 보던 위치·확대를 그대로 둔다(R1).
            // 검색 이동(focusedMarkerId)은 따로 맞춘다.
            if (!fittedOnceRef.current && (found > 0 || hasRoadPath)) {
              fitViewport();
              fittedOnceRef.current = true;
            }
          },
          isCancelled: () => ignore,
          markReady: () => {
            mapViewportReadyRef.current = true;
          },
          relayout: () => map.relayout?.()
        });
      } catch (error) {
        if (!ignore) {
          const message = error instanceof Error ? error.message : "카카오맵 로딩에 실패했습니다.";
          console.error(`[KakaoAddressMap] ${message}${getKakaoDomainHint()}`, error);
          setFallbackReason(KAKAO_MAP_USER_FALLBACK_MESSAGE);
          setStatus("fallback");
        }
      } finally {
        if (layerRunsRef.current.canFinish(layerRun, ignore)) setLayersPending(false);
      }
    }

    void placeLayers(map, kakao);

    return () => {
      ignore = true;
      cancelViewportRefresh?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, mapBootId, markersSignature, routePath]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    const kakao = window.kakao;
    const boundary = salesAreaBoundaryRef.current;
    if (status !== "ready" || !map || !kakao?.maps || !boundary) return;
    const filename = SALES_AREA_BOUNDARY_FILES[boundary.province];
    if (!filename) return;
    let cancelled = false;
    const controller = new AbortController();
    salesAreaPolygonsRef.current.forEach((polygon) => polygon.setMap(null));
    salesAreaPolygonsRef.current = [];
    salesAreaInfoOverlayRef.current?.setMap(null);
    salesAreaInfoOverlayRef.current = null;
    salesAreaInfoPinnedRef.current = false;

    const selectedAreas = new Set(boundary.selectedAreas);
    const stats = new Map(boundary.stats.map((item) => [item.administrativeArea, item]));
    const metricValue = (item?: KakaoSalesAreaStat) => boundary.metric === "customers" ? item?.customerCount || 0
      : boundary.metric === "recentLeads" ? item?.recentLeadCount || 0
      : boundary.metric === "sales" ? item?.salesCount || 0
      : item?.territoryCount || 0;
    const maximum = Math.max(1, ...boundary.stats.map(metricValue));
    const isSelected = (feature: SalesAreaBoundaryFeature) => selectedAreas.has(feature.properties.province)
      || selectedAreas.has(feature.properties.administrativeArea)
      || selectedAreas.has(feature.properties.parentAdministrativeArea);
    const colorFor = (feature: SalesAreaBoundaryFeature) => {
      const administrativeArea = feature.properties.administrativeArea;
      if (isSelected(feature)) return { fill: "#0f766e", opacity: 0.5, stroke: "#0f766e", weight: 3 };
      const stat = stats.get(administrativeArea);
      const value = metricValue(stat);
      const ratio = value / maximum;
      if (ratio >= 0.66) return { fill: "#14b8a6", opacity: 0.34, stroke: "#64748b", weight: 1 };
      if (ratio >= 0.33) return { fill: "#5eead4", opacity: 0.28, stroke: "#94a3b8", weight: 1 };
      return { fill: "#ccfbf1", opacity: 0.22, stroke: "#94a3b8", weight: 1 };
    };
    const showInfo = (feature: SalesAreaBoundaryFeature, position: KakaoLatLng, interactive: boolean) => {
      salesAreaInfoOverlayRef.current?.setMap(null);
      salesAreaInfoPinnedRef.current = interactive;
      const stat = stats.get(feature.properties.administrativeArea);
      const parentStat = stats.get(feature.properties.parentAdministrativeArea);
      const selected = selectedAreas.has(feature.properties.administrativeArea);
      const parentSelected = selectedAreas.has(feature.properties.parentAdministrativeArea);
      const provinceSelected = selectedAreas.has(feature.properties.province);
      const content = document.createElement("div");
      content.className = "min-w-[220px] rounded-lg border border-slate-200 bg-white p-3 text-xs shadow-xl";
      const preventOverlayMapEvent = (event: Event) => {
        event.stopPropagation();
        kakao.maps.event.preventMap();
      };
      content.addEventListener("mousedown", preventOverlayMapEvent);
      content.addEventListener("touchstart", preventOverlayMapEvent, { passive: true });
      content.addEventListener("click", preventOverlayMapEvent);
      const title = document.createElement("p");
      title.className = "font-black text-slate-950";
      title.textContent = feature.properties.administrativeArea;
      const detail = document.createElement("p");
      detail.className = "mt-1 font-semibold text-slate-600";
      detail.textContent = `거래처 ${(stat?.customerCount || 0).toLocaleString()}곳 · 최근 30일 신규 ${(stat?.recentLeadCount || 0).toLocaleString()}건 · 전체 리드 ${(stat?.totalLeadCount || 0).toLocaleString()}건`;
      content.append(title, detail);
      if (feature.properties.parentAdministrativeArea !== feature.properties.administrativeArea) {
        const parentDetail = document.createElement("p");
        parentDetail.className = "mt-1 text-xs font-semibold text-slate-500";
        parentDetail.textContent = `${feature.properties.parentAdministrativeArea} 전체 · 거래처 ${(parentStat?.customerCount || 0).toLocaleString()}곳 · 신규 ${(parentStat?.recentLeadCount || 0).toLocaleString()}건`;
        content.append(parentDetail);
      }
      if (interactive) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "mt-2 h-8 w-full rounded-lg bg-teal-700 px-3 font-black text-white disabled:bg-slate-200 disabled:text-slate-500";
        button.disabled = !boundary.inspectOnly && (!boundary.canManage || boundary.province === "세종특별자치시" || parentSelected || provinceSelected);
        button.textContent = boundary.inspectOnly
          ? "이 지역 요약 보기"
          : boundary.province === "세종특별자치시"
          ? "세종은 현재 선택 대상이 아닙니다"
          : !boundary.canManage
            ? "조회 권한만 있습니다"
            : provinceSelected ? "시·도 전체가 적용 중입니다"
              : parentSelected ? "시 전체가 적용 중입니다"
              : selected
                ? `${feature.properties.administrativeArea.split(" ").length >= 3 ? "이 구" : "이 지역"} 해제`
                : `${feature.properties.administrativeArea.split(" ").length >= 3 ? "이 구" : "이 지역"} 추가`;
        button.addEventListener("click", (event) => {
          event.stopPropagation();
          salesAreaBoundaryRef.current?.onToggle(feature.properties.administrativeArea);
        });
        content.append(button);
        if (feature.properties.parentAdministrativeArea !== feature.properties.administrativeArea) {
          const parentButton = document.createElement("button");
          parentButton.type = "button";
          parentButton.className = "mt-1.5 h-8 w-full rounded-lg border border-teal-200 bg-white px-3 font-black text-teal-800 disabled:border-slate-200 disabled:text-slate-400";
          parentButton.disabled = !boundary.canManage || provinceSelected;
          parentButton.textContent = !boundary.canManage
            ? "조회 권한만 있습니다"
            : provinceSelected ? "시·도 전체가 적용 중입니다"
            : parentSelected ? `${feature.properties.parentAdministrativeArea.split(" ").at(-1)} 전체 해제` : `${feature.properties.parentAdministrativeArea.split(" ").at(-1)} 전체 추가`;
          parentButton.addEventListener("click", (event) => {
            event.stopPropagation();
            salesAreaBoundaryRef.current?.onToggle(feature.properties.parentAdministrativeArea);
          });
          content.append(parentButton);
        }
      }
      const overlay = new kakao.maps.CustomOverlay({ content, map, position, yAnchor: 1.12, zIndex: 20 });
      salesAreaInfoOverlayRef.current = overlay;
    };

    const startedAt = performance.now();
    fetch(`${SALES_AREA_BOUNDARY_BASE}/${filename}`, { cache: "force-cache", signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`행정경계 파일을 불러오지 못했습니다: ${response.status}`);
        return response.json() as Promise<SalesAreaBoundaryCollection>;
      })
      .then((collection) => {
        if (cancelled) return;
        const bounds = new kakao.maps.LatLngBounds();
        for (const feature of collection.features) {
          const polygonSets = feature.geometry.type === "MultiPolygon"
            ? feature.geometry.coordinates as number[][][][]
            : [feature.geometry.coordinates as number[][][]];
          for (const polygonCoordinates of polygonSets) {
            const paths = polygonCoordinates.map((ring) => ring.map(([lng, lat]) => {
              const point = new kakao.maps.LatLng(lat, lng);
              bounds.extend(point);
              return point;
            }));
            const colors = colorFor(feature);
            const polygon = new kakao.maps.Polygon({
              fillColor: colors.fill, fillOpacity: colors.opacity, map, path: paths,
              strokeColor: colors.stroke, strokeOpacity: 0.9, strokeWeight: colors.weight, zIndex: 3
            });
            kakao.maps.event.addListener(polygon, "mouseover", (event) => {
              polygon.setOptions({ fillOpacity: Math.max(colors.opacity, 0.45), strokeWeight: Math.max(colors.weight, 2) });
              // 11/3: 클릭으로 연 추가·해제 창이, 버튼으로 마우스를 옮기는 사이 옆 구역 hover에 덮여 사라지던 문제.
              if (event.latLng && !salesAreaInfoPinnedRef.current) showInfo(feature, event.latLng, false);
            });
            kakao.maps.event.addListener(polygon, "mouseout", () => {
              polygon.setOptions({ fillOpacity: colors.opacity, strokeWeight: colors.weight });
              if (!salesAreaInfoPinnedRef.current) salesAreaInfoOverlayRef.current?.setMap(null);
            });
            kakao.maps.event.addListener(polygon, "click", (event) => {
              if (event.latLng) showInfo(feature, event.latLng, true);
            });
            salesAreaPolygonsRef.current.push(polygon);
          }
        }
        const fitBoundary = () => map.setBounds(bounds, 48, 48, 48, 48);
        map.relayout?.();
        window.requestAnimationFrame(fitBoundary);
        const elapsed = performance.now() - startedAt;
        salesAreaBoundaryRef.current?.onLoadTiming?.(elapsed);
        console.info(`[SalesAreaBoundary] ${boundary.province} 경계+렌더 ${Math.round(elapsed)}ms`);
      })
      .catch((error) => {
        if (!cancelled && !(error instanceof DOMException && error.name === "AbortError")) {
          console.error("[SalesAreaBoundary] 경계 로딩 실패", error);
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
      salesAreaPolygonsRef.current.forEach((polygon) => polygon.setMap(null));
      salesAreaPolygonsRef.current = [];
      salesAreaInfoOverlayRef.current?.setMap(null);
      salesAreaInfoOverlayRef.current = null;
      salesAreaInfoPinnedRef.current = false;
    };
  }, [
    mapBootId,
    salesAreaBoundary?.canManage,
    salesAreaBoundary?.inspectOnly,
    salesAreaBoundary?.metric,
    salesAreaBoundary?.province,
    salesAreaSelectedSignature,
    salesAreaStatsSignature,
    status
  ]);

  // 2026-09-07 피드백("자동차가 스르륵 미끄러지듯 이동하는 진짜 부드러운 애니메이션") 대응.
  // 위 boot effect와 별개로, 라이브 차량 마커만 여기서 직접 그리고 위치를 갱신합니다. 핵심은
  // 같은 차량이면 CustomOverlay 객체를 절대 새로 만들지 않고 재사용한다는 점입니다 — 그래야
  // "이전 위치"가 남아 있어 새 좌표까지 requestAnimationFrame으로 여러 프레임에 걸쳐 나눠
  // setPosition()을 호출하며 이어붙일 수 있습니다(매번 새로 만들면 이전 위치 정보가 없어
  // 순간이동으로만 보입니다).
  useEffect(() => {
    const map = mapInstanceRef.current;
    const kakao = window.kakao;
    if (status !== "ready" || !map || !kakao?.maps) return;

    // boot effect가 지도를 새로 만들었으면(mapBootId 변경) 이전 지도에 붙어 있던 차량 오버레이는
    // 이미 사라진 상태이므로, 참조만 비우고 아래에서 전부 새로 그립니다.
    if (vehicleAnimBootIdRef.current !== mapBootId) {
      vehicleAnimFrameRef.current.forEach((frameId) => cancelAnimationFrame(frameId));
      vehicleAnimFrameRef.current.clear();
      vehicleOverlaysRef.current.clear();
      vehicleAnimBootIdRef.current = mapBootId;
    }

    const currentIds = new Set(vehicleMarkers.map((marker) => marker.id).filter(Boolean) as string[]);

    // 더 이상 목록에 없는 차량(직원이 로그아웃했거나 필터에서 빠짐)의 오버레이는 지도에서 치웁니다.
    vehicleOverlaysRef.current.forEach((entry, id) => {
      if (currentIds.has(id)) return;
      entry.overlay.setMap(null);
      vehicleOverlaysRef.current.delete(id);
      markerPositionsRef.current.delete(id);
      markerElementsRef.current.delete(id);
      const frameId = vehicleAnimFrameRef.current.get(id);
      if (frameId) cancelAnimationFrame(frameId);
      vehicleAnimFrameRef.current.delete(id);
    });

    vehicleMarkers.forEach((marker) => {
      if (!marker.id || !Number.isFinite(marker.lat) || !Number.isFinite(marker.lng)) return;
      const targetLat = marker.lat as number;
      const targetLng = marker.lng as number;
      const existing = vehicleOverlaysRef.current.get(marker.id);

      if (!existing) {
        // 처음 보는 차량입니다 — 애니메이션 없이 바로 그 자리에 그립니다.
        const content = createMarkerOverlay(marker);
        content.addEventListener("click", () => onMarkerClickRef.current?.(marker));
        const position = new kakao.maps.LatLng(targetLat, targetLng);
        const overlay = new kakao.maps.CustomOverlay({ content, map, position, yAnchor: 1.75, zIndex: markerZIndex("vehicle") });
        vehicleOverlaysRef.current.set(marker.id, { contentSignature: vehicleMarkerContentSignature(marker), lat: targetLat, lng: targetLng, overlay });
        markerPositionsRef.current.set(marker.id, position);
        markerElementsRef.current.set(marker.id, content);
        return;
      }

      // 이미 떠 있는 차량입니다 — 상태 텍스트·색상이 바뀔 수 있으니 내용만 setContent로 갱신하고
      // (선택 하이라이트가 지워지지 않도록 focusedMarkerId 재적용은 아래 focus effect가 맡습니다),
      // 오버레이 객체 자체와 지도 위 DOM은 그대로 유지합니다.
      const nextContentSignature = vehicleMarkerContentSignature(marker);
      if (existing.contentSignature !== nextContentSignature) {
        const nextContent = createMarkerOverlay(marker);
        nextContent.addEventListener("click", () => onMarkerClickRef.current?.(marker));
        existing.overlay.setContent(nextContent);
        existing.contentSignature = nextContentSignature;
        markerElementsRef.current.set(marker.id, nextContent);
      }

      const samePosition = Math.abs(existing.lat - targetLat) < 1e-9 && Math.abs(existing.lng - targetLng) < 1e-9;
      if (samePosition) return;

      // 진행 중이던 이전 보간이 있으면 취소하고, "지금 실제로 보이는 위치"에서 새 목표로 다시
      // 시작합니다(폴링 주기가 애니메이션 시간보다 짧게 들어와도 어색하게 튀지 않도록).
      const previousFrameId = vehicleAnimFrameRef.current.get(marker.id);
      if (previousFrameId) cancelAnimationFrame(previousFrameId);

      const vehicleId = marker.id;
      const visiblePosition = markerPositionsRef.current.get(marker.id);
      const fromLat = visiblePosition?.getLat() ?? existing.lat;
      const fromLng = visiblePosition?.getLng() ?? existing.lng;
      const startedAt = performance.now();
      const durationMs = 900;

      const step = (now: number) => {
        const elapsed = now - startedAt;
        const progress = Math.min(1, elapsed / durationMs);
        // ease-out cubic — 출발은 빠르게, 도착 직전엔 감속해 자연스럽게 멈춥니다.
        const eased = 1 - (1 - progress) ** 3;
        const lat = fromLat + (targetLat - fromLat) * eased;
        const lng = fromLng + (targetLng - fromLng) * eased;
        const position = new kakao.maps.LatLng(lat, lng);
        existing.overlay.setPosition(position);
        markerPositionsRef.current.set(vehicleId, position);

        if (progress < 1) {
          vehicleAnimFrameRef.current.set(vehicleId, requestAnimationFrame(step));
          return;
        }
        existing.lat = targetLat;
        existing.lng = targetLng;
        vehicleAnimFrameRef.current.delete(vehicleId);
      };
      vehicleAnimFrameRef.current.set(marker.id, requestAnimationFrame(step));
    });
  }, [status, mapBootId, vehicleMarkers]);

  // 컴포넌트가 사라질 때 진행 중이던 차량 애니메이션 프레임을 전부 취소해, 이미 제거된 지도
  // 위에 setPosition을 계속 호출하는 일이 없게 합니다.
  useEffect(() => {
    const animationFrames = vehicleAnimFrameRef.current;

    return () => {
      animationFrames.forEach((frameId) => cancelAnimationFrame(frameId));
      animationFrames.clear();
    };
  }, []);

  // 마커 선택(focusedMarkerId 변경)은 지도를 다시 만들지 않고, 최초 로드 때 이미 지오코딩해
  // 캐시해둔 좌표로 지도만 살짝 이동시킵니다 — 이게 없으면 마커 클릭마다 위 boot effect 전체가
  // 다시 돌면서 모든 마커를 재지오코딩해 브라우저가 멈추는 원인이 됩니다.
  useEffect(() => {
    if (status !== "ready" || !recenterRequest) return;
    const kakao = window.kakao;
    const map = mapInstanceRef.current;
    if (!kakao?.maps || !map || !isValidKoreanCoordinate(recenterRequest.lat, recenterRequest.lng)) return;
    const center = () => { map.setCenter(new kakao.maps.LatLng(recenterRequest.lat, recenterRequest.lng)); map.setLevel(4); };
    center();
    // 내 위치 마커가 새로 그려지면서 화면 맞추기(setBounds)가 뒤따라 덮어쓰므로, 그 뒤에 한 번 더 맞춘다.
    const timer = window.setTimeout(center, 900);
    return () => window.clearTimeout(timer);
  }, [recenterRequest, status]);

  useEffect(() => {
    if (status !== "ready") return;
    if (highlightedElementRef.current) {
      highlightedElementRef.current.style.outline = "";
      highlightedElementRef.current.style.outlineOffset = "";
      highlightedElementRef.current.style.transform = "";
      highlightedElementRef.current.style.zIndex = "";
      highlightedElementRef.current = null;
    }
    if (!focusedMarkerId) return;
    const map = mapInstanceRef.current;
    const position = markerPositionsRef.current.get(focusedMarkerId);
    if (map && position) {
      map.setCenter(position);
      map.setLevel(5);
    }
    const focusedElement = markerElementsRef.current.get(focusedMarkerId);
    if (focusedElement) {
      focusedElement.style.outline = "3px solid #f43f5e";
      focusedElement.style.outlineOffset = "2px";
      focusedElement.style.transform = "scale(1.15)";
      focusedElement.style.zIndex = "30";
      highlightedElementRef.current = focusedElement;
    }
  }, [focusedMarkerId, status, layerId]);

  // 선택·호버 마커를 오버레이째 위로(같은 자리 거래처·리드가 겹쳐도 보이게). 풀면 종류별 기본 순서로 되돌린다.
  // 확대·축소로 리드 마커 내용이 바뀌어도 오버레이는 그대로(setContent)라 순서가 유지된다.
  useEffect(() => {
    if (status !== "ready") return;
    const want = new Set([focusedMarkerId, hoveredMarkerId].filter((id): id is string => Boolean(id)));
    const setRaised = (id: string, raised: boolean) => {
      const entry = markerOverlaysRef.current.get(id);
      if (entry) entry.overlay.setZIndex(overlayZIndex(entry.tone ?? "lead", raised));
    };
    raisedZIdsRef.current.forEach((id) => { if (!want.has(id)) setRaised(id, false); });
    want.forEach((id) => setRaised(id, true));
    raisedZIdsRef.current = want;
    clusterApplyRef.current?.(); // 선택·호버한 리드가 묶음 안에 있었다면 낱개로 꺼낸다.
  }, [focusedMarkerId, hoveredMarkerId, status, layerId]);

  // M2b 번호 핀: 번호가 바뀌면 이미 그린 마커 DOM에 배지만 붙였다 뗀다(지도·마커 재배치 없음).
  useEffect(() => {
    pinNumbersRef.current = pinNumbers;
    if (status !== "ready") return;
    markerElementsRef.current.forEach((element, id) => applyPinBadge(element, pinNumbersRef.current?.get(id)));
  }, [pinNumbers, status, layerId]);

  // M2b 마우스 올림 강조: 지도는 움직이지 않는다. 선택 강조(outline)와 겹치지 않게 box-shadow만 쓴다.
  useEffect(() => {
    if (hoveredElementRef.current) {
      setHoverStyle(hoveredElementRef.current, false, hoveredElementRef.current === highlightedElementRef.current);
      hoveredElementRef.current = null;
    }
    if (status !== "ready" || !hoveredMarkerId) return;
    const element = markerElementsRef.current.get(hoveredMarkerId);
    if (!element) return;
    setHoverStyle(element, true, false);
    hoveredElementRef.current = element;
  }, [hoveredMarkerId, status, layerId]);

  // M2b `결과 전체 보기`: 버튼을 눌렀을 때(token 변경)만 결과 마커들에 맞춘다.
  useEffect(() => {
    const map = mapInstanceRef.current;
    const kakao = window.kakao;
    if (status !== "ready" || !map || !kakao?.maps || !fitMarkersRequest) return;
    const positions = fitMarkersRequest.ids
      .map((id) => markerPositionsRef.current.get(id))
      .filter((position): position is KakaoLatLng => Boolean(position));
    if (!positions.length) return;
    if (positions.length === 1) {
      map.setCenter(positions[0]);
      map.setLevel(5);
      return;
    }
    const bounds = new kakao.maps.LatLngBounds();
    positions.forEach((position) => bounds.extend(position));
    map.setBounds(bounds, 60, 60, 60, 60);
    // 요청 객체는 버튼을 누를 때만 새로 만들어지므로(token) 검색어 입력만으로는 화면이 움직이지 않는다.
  }, [fitMarkersRequest, status]);

  // M2b 이전 위치 복귀: 검색을 시작할 때 위치·확대를 기억했다가, 검색을 닫으면(Esc/×) 그대로 되돌린다.
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (status !== "ready" || !map) return;
    if (restoreViewWhenDone) {
      if (!savedViewRef.current) savedViewRef.current = { center: map.getCenter(), level: map.getLevel() };
      return;
    }
    const saved = savedViewRef.current;
    if (!saved) return;
    savedViewRef.current = null;
    map.setLevel(saved.level);
    map.setCenter(saved.center);
  }, [restoreViewWhenDone, status]);

  useEffect(() => {
    radiusOnChangeRef.current = radiusOverlay?.onRadiusChange;
  }, [radiusOverlay?.onRadiusChange]);

  // "신규 리드 반경" 원 시각화 + 드래그 손잡이. 매번 지도를 다시 만들지 않고(위 boot effect와
  // 분리) 원과 손잡이 마커만 독립적으로 그리고 지웁니다. centerMarkerId가 있으면 이미
  // 지오코딩된 좌표를, 없으면(전체 거래처 기준) 현재 지도 중심을 원의 중심으로 씁니다.
  useEffect(() => {
    radiusCircleRef.current?.setMap(null);
    radiusHandleMarkerRef.current?.setMap(null);
    radiusLabelOverlayRef.current?.setMap(null);
    radiusCircleRef.current = null;
    radiusHandleMarkerRef.current = null;
    radiusLabelOverlayRef.current = null;

    const kakao = window.kakao;
    const map = mapInstanceRef.current;
    if (status !== "ready" || !radiusOverlay || !kakao?.maps || !map) return;

    const centerPosition = radiusOverlay.centerPoint
      ? new kakao.maps.LatLng(radiusOverlay.centerPoint.lat, radiusOverlay.centerPoint.lng)
      : radiusOverlay.centerMarkerId
        ? markerPositionsRef.current.get(radiusOverlay.centerMarkerId)
        : map.getCenter();
    if (!centerPosition) return;

    const centerLat = centerPosition.getLat();
    const centerLng = centerPosition.getLng();

    const circle = new kakao.maps.Circle({
      center: centerPosition,
      fillColor: "#14b8a6",
      fillOpacity: 0.12,
      radius: radiusOverlay.radiusMeters,
      strokeColor: "#0f766e",
      strokeOpacity: 0.85,
      strokeStyle: "solid",
      strokeWeight: 2
    });
    circle.setMap(map);
    radiusCircleRef.current = circle;

    // 반경이 넓으면(기본 5km) 지도가 이미 그 반경보다 훨씬 좁게 확대돼 있어 원과 손잡이가 화면
    // 밖으로 나가 "드래그할 게 안 보인다"는 문제가 있었습니다. 원이 처음 나타나거나 반경 값이
    // 바뀔 때마다 원 전체가 화면에 들어오도록 지도를 자동으로 맞춥니다.
    if (typeof circle.getBounds === "function") {
      map.setBounds(circle.getBounds(), 40, 40, 40, 40);
    }

    const handlePoint = destinationPoint(centerLat, centerLng, radiusOverlay.radiusMeters, 90);
    // 기본 마커 이미지(가는 핀 모양)는 원 가장자리에 있어도 "드래그 가능한 손잡이"로 보이지
    // 않아 사용자가 마우스로 반경을 조절할 수 있다는 걸 알아채지 못했습니다. 눈에 띄는 흰색
    // 원형 손잡이 아이콘으로 바꿔 드래그 가능한 컨트롤임을 시각적으로 분명히 합니다.
    const handleImage = new kakao.maps.MarkerImage(
      "data:image/svg+xml;charset=UTF-8," +
        encodeURIComponent(
          '<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26"><circle cx="13" cy="13" r="10" fill="#ffffff" stroke="#0f766e" stroke-width="3"/><circle cx="13" cy="13" r="3.5" fill="#0f766e"/></svg>'
        ),
      new kakao.maps.Size(26, 26),
      { offset: new kakao.maps.Point(13, 13) }
    );
    const handleMarker = new kakao.maps.Marker({
      draggable: true,
      image: handleImage,
      position: new kakao.maps.LatLng(handlePoint.lat, handlePoint.lng),
      title: "드래그해서 반경 조절",
      zIndex: 10
    });
    handleMarker.setMap(map);
    radiusHandleMarkerRef.current = handleMarker;

    // 손잡이를 드래그하는 동안 반경 숫자를 바로 옆에 띄워, 놓기 전에 지금 얼마나 늘렸는지 바로
    // 볼 수 있게 합니다(네이버 지도 반경 도구의 "총반경 X.Xm" 말풍선 참고). "지우기" 버튼도 같은
    // 말풍선에 넣어 DOM 엘리먼트로 만들고, 드래그 중에는 텍스트 노드만 갱신해(재생성 없이) 버튼의
    // 클릭 리스너가 끊기지 않게 합니다.
    const { element: labelElement, textNode: labelTextNode } = createRadiusLabelElement(radiusOverlay.radiusMeters, radiusOverlay.onClear);
    const labelOverlay = new kakao.maps.CustomOverlay({
      content: labelElement,
      map,
      position: new kakao.maps.LatLng(handlePoint.lat, handlePoint.lng),
      yAnchor: 1.6,
      zIndex: 11
    });
    radiusLabelOverlayRef.current = labelOverlay;

    kakao.maps.event.addListener(handleMarker, "drag", () => {
      const pos = handleMarker.getPosition();
      const meters = Math.max(haversineMeters(centerLat, centerLng, pos.getLat(), pos.getLng()), 100);
      circle.setRadius(meters);
      labelOverlay.setPosition(pos);
      labelTextNode.textContent = radiusLabelText(meters);
    });
    kakao.maps.event.addListener(handleMarker, "dragend", () => {
      const pos = handleMarker.getPosition();
      const meters = Math.max(haversineMeters(centerLat, centerLng, pos.getLat(), pos.getLng()), 100);
      radiusOnChangeRef.current?.(meters);
    });

    return () => {
      circle.setMap(null);
      handleMarker.setMap(null);
      labelOverlay.setMap(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, radiusOverlay?.centerMarkerId, radiusOverlay?.centerPoint?.lat, radiusOverlay?.centerPoint?.lng, radiusOverlay?.radiusMeters, markersSignature, layerId]);

  // 카카오맵은 초기화 시점의 컨테이너 크기를 기준으로 캔버스를 그리기 때문에, 사이드 패널 접힘/펼침,
  // 팝업 표시, 반응형 브레이크포인트 전환처럼 지도 영역 자체의 높이·너비가 나중에 바뀌면 위쪽에 빈
  // 여백이 남는 등 타일이 실제 컨테이너 크기에 맞춰 다시 그려지지 않습니다. 컨테이너 크기 변화를 계속
  // 감시하다가 바뀔 때마다 relayout()을 호출해 이 문제를 근본적으로 막습니다.
  useEffect(() => {
    if (!container || typeof ResizeObserver === "undefined") return;
    let animationFrame = 0;
    const relayoutPreservingViewport = () => {
      window.cancelAnimationFrame(animationFrame);
      animationFrame = window.requestAnimationFrame(() => {
        const map = mapInstanceRef.current;
        if (!map || !mapViewportReadyRef.current || container.clientWidth === 0 || container.clientHeight === 0) return;
        map.relayout?.();
      });
    };
    const observer = new ResizeObserver(relayoutPreservingViewport);
    observer.observe(container);
    window.addEventListener("resize", relayoutPreservingViewport);
    document.addEventListener("fullscreenchange", relayoutPreservingViewport);
    document.addEventListener("visibilitychange", relayoutPreservingViewport);

    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(animationFrame);
      window.removeEventListener("resize", relayoutPreservingViewport);
      document.removeEventListener("fullscreenchange", relayoutPreservingViewport);
      document.removeEventListener("visibilitychange", relayoutPreservingViewport);
    };
  }, [container]);

  if (status === "fallback") {
    return (
      <FallbackAddressMap
        controlsOffsetClassName={controlsOffsetClassName}
        controlsOffsetPx={controlsOffsetPx}
        fallbackReason={fallbackReason}
        focusedMarkerId={focusedMarkerId}
        onRetry={() => { resetKakaoMapSdk(); setFallbackReason(""); setStatus("loading"); }}
        mapClassName={mapClassName}
        markers={markers}
        onMarkerClick={onMarkerClick}
        routePath={routePath}
        showList={showList}
      />
    );
  }

  const moveToCurrentLocation = () => {
    if (!navigator.geolocation) {
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const kakao = window.kakao;
        const map = mapInstanceRef.current;
        if (!kakao?.maps || !map) return;
        const current = new kakao.maps.LatLng(position.coords.latitude, position.coords.longitude);
        map.setCenter(current);
        map.setLevel(4);
        new kakao.maps.CustomOverlay({
          content: '<div title="내 위치" style="position:relative;width:22px;height:22px;border-radius:999px;background:rgba(37,99,235,.14);display:flex;align-items:center;justify-content:center;"><span style="width:12px;height:12px;border-radius:999px;background:#2563eb;border:3px solid #fff;box-shadow:0 4px 12px rgba(37,99,235,.45);display:block;"></span></div>',
          map,
          position: current,
          yAnchor: 0.5,
          zIndex: 10
        });
      },
      () => undefined,
      { enableHighAccuracy: true, maximumAge: 60000, timeout: 8000 }
    );
  };

  const wrapperClassName = showList ? "space-y-4" : "h-full w-full";

  return (
    <div className={wrapperClassName}>
      <div className={`relative ${mapClassName} overflow-hidden rounded-md border border-border bg-muted`}>
        <div ref={setContainer} className="h-full w-full" />
        <MapCornerControls
          offsetClassName={controlsOffsetClassName}
          onLocation={moveToCurrentLocation}
          onZoomIn={() => {
            const map = mapInstanceRef.current;
            if (map) map.setLevel(Math.max(1, map.getLevel() - 1));
          }}
          onZoomOut={() => {
            const map = mapInstanceRef.current;
            if (map) map.setLevel(Math.min(14, map.getLevel() + 1));
          }}
        />
        {(status === "loading" || layersPending) && (
          <div className="absolute inset-0 grid place-items-center bg-white/80 text-sm font-bold text-muted-foreground backdrop-blur-sm">
            카카오맵 주소 좌표를 불러오는 중입니다.
          </div>
        )}
      </div>
      {showList && <MarkerList markers={markers} />}
    </div>
  );
}

function openPopup(url: string, name: string) {
  window.open(url, name, "popup=yes,width=1440,height=920,left=80,top=40,noopener,noreferrer");
}

function openInternalLargeMap(payload: FullscreenMapPayload) {
  const mapId = `maju-map-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  try {
    window.localStorage.setItem(mapId, JSON.stringify(payload));
  } catch {
    // If browser storage is blocked, the fullscreen page will show an empty-state message.
  }
  openPopup(`/map/fullscreen?mapId=${encodeURIComponent(mapId)}`, "maju-internal-large-map");
}

function getKakaoDomainHint() {
  if (typeof window === "undefined") return "";
  const origin = window.location.origin;
  const host = window.location.hostname;
  if (host === "maju-intelligence.vercel.app" || host === "localhost") return "";
  if (host.endsWith(".vercel.app")) {
    return ` Kakao Developers > 플랫폼 > Web 사이트 도메인에 ${origin}도 함께 등록해야 합니다.`;
  }
  return "";
}

function drawRoadRoutePolylines(kakao: KakaoSdk, map: KakaoMap, roadPathSegments: KakaoLatLng[][]): KakaoPolyline[] {
  return roadPathSegments.flatMap((roadPath) => {
    if (roadPath.length < 2) return [];
    return [new kakao.maps.Polyline({
      endArrow: true,
      map,
      path: roadPath,
      strokeColor: "#0f766e",
      strokeOpacity: 0.9,
      strokeStyle: "solid",
      strokeWeight: 5
    })];
  });
}

const EARTH_RADIUS_METERS = 6371000;

// 중심 좌표에서 특정 방위각(도, 0=북쪽·90=동쪽)으로 distanceMeters만큼 떨어진 좌표를 계산합니다 —
// 반경 원의 가장자리에 드래그 손잡이를 배치하는 데 씁니다.
function destinationPoint(lat: number, lng: number, distanceMeters: number, bearingDeg: number) {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;
  const angularDistance = distanceMeters / EARTH_RADIUS_METERS;
  const bearing = toRad(bearingDeg);
  const lat1 = toRad(lat);
  const lng1 = toRad(lng);

  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(angularDistance) + Math.cos(lat1) * Math.sin(angularDistance) * Math.cos(bearing));
  const lng2 =
    lng1 +
    Math.atan2(
      Math.sin(bearing) * Math.sin(angularDistance) * Math.cos(lat1),
      Math.cos(angularDistance) - Math.sin(lat1) * Math.sin(lat2)
    );

  return { lat: toDeg(lat2), lng: toDeg(lng2) };
}

// 반경 손잡이 옆 말풍선에 쓰는 "총반경 X.Xm/X.Xkm" 텍스트입니다(네이버 지도 반경 도구 문구 참고).
function radiusLabelText(radiusMeters: number) {
  if (radiusMeters < 1000) return `총반경 ${Math.round(radiusMeters).toLocaleString()}m`;
  const km = radiusMeters / 1000;
  const formatted = km >= 10 ? Math.round(km).toString() : (Math.round(km * 10) / 10).toString();
  return `총반경 ${formatted}km`;
}

// 반경 손잡이 옆에 띄우는 말풍선 DOM 엘리먼트를 만듭니다 — 네이버 지도 반경 도구처럼 현재 반경
// 값과 "지우기" 버튼을 한 말풍선에 담습니다. 드래그 중에는 반환된 textNode.textContent만 갱신해
// 버튼 리스너가 끊기지 않게 합니다(CustomOverlay.setContent()로 통째로 교체하면 리스너가 사라짐).
function createRadiusLabelElement(radiusMeters: number, onClear?: () => void) {
  const wrapper = document.createElement("div");
  wrapper.style.cssText =
    "display:flex;align-items:center;gap:6px;background:#0f766e;color:#ffffff;border-radius:999px;padding:4px 6px 4px 10px;font-size:12px;font-weight:900;white-space:nowrap;box-shadow:0 6px 14px rgba(15,23,42,.25);";

  const textNode = document.createElement("span");
  textNode.textContent = radiusLabelText(radiusMeters);
  wrapper.appendChild(textNode);

  if (onClear) {
    const clearButton = document.createElement("button");
    clearButton.type = "button";
    clearButton.setAttribute("aria-label", "반경 지우기");
    clearButton.textContent = "✕";
    clearButton.style.cssText =
      "display:grid;place-items:center;width:18px;height:18px;border-radius:999px;background:rgba(255,255,255,.22);border:none;color:#ffffff;font-size:10px;cursor:pointer;line-height:1;padding:0;";
    clearButton.addEventListener("click", (event) => {
      event.stopPropagation();
      onClear();
    });
    wrapper.appendChild(clearButton);
  }

  return { element: wrapper, textNode };
}

function splitRoutePath(routePath: ReadonlyArray<KakaoRoutePoint>) {
  const segments: KakaoRoutePoint[][] = [];
  let current: KakaoRoutePoint[] = [];

  routePath.forEach((point) => {
    if (!Number.isFinite(point.lat) || !Number.isFinite(point.lng)) {
      if (current.length) segments.push(current);
      current = [];
      return;
    }
    current.push(point);
  });

  if (current.length) segments.push(current);
  return segments;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string) {
  return new Promise<T>((resolve, reject) => {
    const timeout = window.setTimeout(() => reject(new Error(message)), timeoutMs);
    promise.then(
      (value) => {
        window.clearTimeout(timeout);
        resolve(value);
      },
      (error) => {
        window.clearTimeout(timeout);
        reject(error);
      }
    );
  });
}

async function mapWithConcurrency<T>(items: readonly T[], concurrency: number, worker: (item: T) => Promise<void>) {
  let nextIndex = 0;
  const run = async () => {
    while (nextIndex < items.length) {
      const currentIndex = nextIndex;
      nextIndex += 1;
      await worker(items[currentIndex]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, concurrency), items.length) }, () => run()));
}

export function createMapLayerRunTracker() {
  let currentRun = 0;
  return {
    begin: () => ++currentRun,
    canFinish: (run: number, cancelled: boolean) => !cancelled && run === currentRun
  };
}

type MapViewportRefreshClock = {
  cancelAnimationFrame: (id: number) => void;
  clearTimeout: (id: number) => void;
  requestAnimationFrame: (callback: () => void) => number;
  setTimeout: (callback: () => void, delay: number) => number;
};

export function scheduleMapViewportRefresh(tasks: {
  applyLeadClusters: () => void;
  fitViewport: () => void;
  isCancelled: () => boolean;
  markReady: () => void;
  relayout: () => void;
}, clock: MapViewportRefreshClock = window) {
  let fitFrame = 0;
  let clusterFrame = 0;
  const timer = clock.setTimeout(() => {
    if (tasks.isCancelled()) return;
    tasks.relayout();
    fitFrame = clock.requestAnimationFrame(() => {
      if (tasks.isCancelled()) return;
      tasks.fitViewport();
      clusterFrame = clock.requestAnimationFrame(() => {
        if (tasks.isCancelled()) return;
        tasks.applyLeadClusters();
        tasks.markReady();
      });
    });
  }, 120);
  return () => {
    clock.clearTimeout(timer);
    if (fitFrame) clock.cancelAnimationFrame(fitFrame);
    if (clusterFrame) clock.cancelAnimationFrame(clusterFrame);
  };
}

type KakaoGeocoderInstance = InstanceType<KakaoMapsApi["services"]["Geocoder"]>;

// 주소 검색(JS·REST)이 둘 다 실패한 거래처의 마지막 시도: ① 근사 주소(도로명+본번) ② 상호+시군구 장소 검색(같은 시군구만).
async function findCustomerFallbackPoint(kakao: KakaoSdk, geocoder: KakaoGeocoderInstance, marker: KakaoMapMarker, timeoutMs: number) {
  const approx = approximateRoadAddress(marker.address);
  if (approx) {
    const point = await withTimeout(
      new Promise<{ lat: number; lng: number } | null>((resolve) => {
        geocoder.addressSearch(approx, (result, status) => {
          resolve(status === kakao.maps.services.Status.OK && result[0] ? { lat: Number(result[0].y), lng: Number(result[0].x) } : null);
        });
      }),
      timeoutMs,
      "Kakao approximate address search timed out"
    ).catch(() => null);
    if (point && isValidKoreanCoordinate(point.lat, point.lng)) return point;
  }
  const Places = kakao.maps.services.Places;
  if (!Places || !marker.name.trim()) return null;
  const places = new Places();
  return withTimeout(
    new Promise<{ lat: number; lng: number } | null>((resolve) => {
      places.keywordSearch(placeKeywordForAddress(marker.name, marker.address), (result, status) => {
        const hit = status === kakao.maps.services.Status.OK
          ? result.find((item) => isSameDistrict(marker.address, item.road_address_name || item.address_name || ""))
          : undefined;
        const point = hit ? { lat: Number(hit.y), lng: Number(hit.x) } : null;
        resolve(point && isValidKoreanCoordinate(point.lat, point.lng) ? point : null);
      }, { size: 5 });
    }),
    timeoutMs,
    "Kakao place keyword search timed out"
  ).catch(() => null);
}

async function fetchAddressCoordinate(address: string) {
  try {
    const response = await fetch(`/api/address-search?query=${encodeURIComponent(address)}`, { cache: "no-store" });
    if (!response.ok) return null;
    const payload = await response.json() as { results?: Array<{ latitude?: number; longitude?: number }> };
    const result = payload.results?.[0];
    const lat = Number(result?.latitude);
    const lng = Number(result?.longitude);
    if (!isValidKoreanCoordinate(lat, lng)) return null;
    return { lat, lng };
  } catch {
    return null;
  }
}

function waitForVisibleMapContainer(element: HTMLElement, isCancelled: () => boolean) {
  if (element.clientWidth > 0 && element.clientHeight > 0) return Promise.resolve();
  // ResizeObserver 알림만 기다리면 한 번 놓쳤을 때 영원히 멈춘다(11/17 운영). 250ms 확인을 함께 둔다.
  return new Promise<void>((resolve) => {
    let observer: ResizeObserver | null = null;
    const done = () => {
      window.clearInterval(poll);
      observer?.disconnect();
      resolve();
    };
    const check = () => {
      if (isCancelled() || (element.clientWidth > 0 && element.clientHeight > 0)) done();
    };
    const poll = window.setInterval(check, 250);
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(check);
      observer.observe(element);
    }
  });
}

function resetKakaoMapSdk() {
  kakaoScriptPromise = null;
  if (window.kakao?.maps?.services) return;
  document.getElementById("kakao-map-sdk")?.remove();
  delete window.kakao;
}

function loadKakaoMapSdk(appKey: string) {
  const loadedKakao = window.kakao;
  if (loadedKakao?.maps?.services) {
    return new Promise<void>((resolve) => loadedKakao.maps.load(resolve));
  }

  if (kakaoScriptPromise) return kakaoScriptPromise;

  kakaoScriptPromise = new Promise<void>((resolve, reject) => {
    const existingScript = document.getElementById("kakao-map-sdk") as HTMLScriptElement | null;

    if (existingScript) {
      if (window.kakao?.maps && !window.kakao.maps.services) {
        existingScript.remove();
        delete window.kakao;
      } else if (window.kakao?.maps) {
        waitForKakaoServices(resolve, reject);
        return;
      } else {
        // 앞 시도에서 실패했거나 이미 끝난 스크립트면 load/error가 다시 오지 않아 영원히 기다린다 → 새로 받는다.
        existingScript.remove();
      }
    }

    const script = document.createElement("script");
    script.id = "kakao-map-sdk";
    script.async = true;
    script.defer = true;
    script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(appKey)}&autoload=false&libraries=services`;
    script.onload = () => waitForKakaoServices(resolve, reject);
    script.onerror = () => { script.remove(); reject(new Error("Kakao map SDK load failed")); };
    document.head.appendChild(script);
  }).catch((error) => {
    kakaoScriptPromise = null;
    throw error;
  });

  return kakaoScriptPromise;
}

function waitForKakaoServices(resolve: () => void, reject: (error: Error) => void) {
  if (!window.kakao?.maps) {
    reject(new Error("Kakao map SDK object is unavailable"));
    return;
  }

  window.kakao.maps.load(() => {
    if (!window.kakao?.maps?.services) {
      kakaoScriptPromise = null;
      reject(new Error("Kakao map services library is unavailable"));
      return;
    }
    resolve();
  });
}

function vehicleMarkerContentSignature(marker: KakaoMapMarker) {
  return JSON.stringify({
    completed: marker.completed,
    needsCheck: marker.needsCheck,
    grade: marker.grade,
    label: marker.label,
    markerColor: marker.markerColor,
    name: marker.name,
    tone: marker.tone
  });
}

const APPROX_BADGE_ATTR = "data-maju-approx-location";

// 근사 위치로 놓은 거래처 마커 표시: 오른쪽 아래 "≈" 배지 + 점선 테두리. 정확한 위치로 오해하지 않게 한다.
function applyApproxBadge(element: HTMLElement) {
  if (element.querySelector(`[${APPROX_BADGE_ATTR}]`)) return;
  if (!element.style.position) element.style.position = "relative";
  element.title = APPROXIMATE_LOCATION_TITLE;
  element.style.outline = "2px dashed #b45309";
  element.style.outlineOffset = "1px";
  const badge = document.createElement("span");
  badge.setAttribute(APPROX_BADGE_ATTR, "");
  badge.setAttribute("aria-hidden", "true");
  badge.textContent = "≈";
  badge.style.cssText =
    "position:absolute;bottom:-9px;right:-9px;min-width:18px;height:18px;border-radius:999px;background:#b45309;color:#ffffff;border:2px solid #ffffff;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:900;line-height:1;pointer-events:none;";
  element.appendChild(badge);
}

const PIN_BADGE_ATTR = "data-maju-search-pin";

// M2b: 마커 왼쪽 위 번호 배지. pin이 없으면 떼기만 한다.
function applyPinBadge(element: HTMLElement, pin: number | undefined) {
  element.querySelector(`[${PIN_BADGE_ATTR}]`)?.remove();
  if (!pin) return;
  if (!element.style.position) element.style.position = "relative";
  const badge = document.createElement("span");
  badge.setAttribute(PIN_BADGE_ATTR, String(pin));
  badge.setAttribute("aria-hidden", "true");
  badge.textContent = String(pin);
  badge.style.cssText =
    "position:absolute;top:-9px;left:-9px;min-width:20px;height:20px;padding:0 4px;border-radius:999px;background:#0f172a;color:#ffffff;border:2px solid #ffffff;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:900;line-height:1;box-shadow:0 2px 6px rgba(15,23,42,.35);z-index:2;pointer-events:none;";
  element.appendChild(badge);
}

// M2b: 마우스 올림 강조. 선택된(focused) 마커면 선택 강조의 z-index(30)는 남긴다.
function setHoverStyle(element: HTMLElement, hovered: boolean, keepFocusZIndex: boolean) {
  element.style.boxShadow = hovered ? "0 0 0 4px rgba(13,148,136,.6)" : "";
  element.style.zIndex = hovered ? "40" : keepFocusZIndex ? "30" : "";
}

function createMarkerOverlay(marker: KakaoMapMarker, compactLead = false, compactCustomer = false) {
  const toneClass = marker.tone === "origin"
      ? "background:#111827;color:#ffffff;"
      : marker.markerColor
        ? `background:${marker.markerColor};color:#ffffff;`
      : marker.grade
        ? gradeStyle(marker.grade)
        : marker.tone === "lead"
          ? "background:#059669;color:#ffffff;"
          : `background:${MAP_LAYER_COLORS.customer};color:#ffffff;`;
  const label = escapeHtml(marker.label);
  const name = escapeHtml(marker.name);
  // 2026-09-07 피드백("배송이완료되면 완료가 표시되었으면 해") 대응: 오늘 배송완료 기록이 있는
  // 거래처 마커 오른쪽 위에 작은 초록 체크 배지를 얹습니다. 마커 자체의 등급 색/모양은 그대로 두고
  // 배지만 덧붙여, "이 매장은 이미 오늘 방문·완료됐다"를 지도에서 바로 구분할 수 있게 합니다.
  const status = markerStatus(marker.needsCheck, marker.completed);
  const completedBadge = status === "needs-check"
    ? `<span style="position:absolute;top:-4px;right:-4px;width:10px;height:10px;border-radius:999px;background:#d97706;border:1px solid #ffffff;display:flex;align-items:center;justify-content:center;font-size:7px;line-height:1;color:#ffffff;font-weight:900;">!</span>`
    : status === "complete"
    ? `<span style="position:absolute;top:-4px;right:-4px;width:10px;height:10px;border-radius:999px;background:#047857;border:1px solid #ffffff;display:flex;align-items:center;justify-content:center;font-size:7px;line-height:1;color:#ffffff;font-weight:900;">✓</span>`
    : "";
  const completedTitleSuffix = marker.needsCheck ? " · 확인 필요(사진·메모는 저장됨, 주문 완료 안 됨)" : marker.completed ? " · 오늘 배송완료" : "";
  const displayName = marker.displayName ?? marker.name;
  const nameLines = markerNameLines(displayName).map(escapeHtml);
  const nameHtml = nameLines.length ? `<span aria-hidden="true" style="position:absolute;top:26px;left:50%;transform:translateX(-50%);width:9ch;text-align:center;font-size:11px;font-weight:700;line-height:1.15;color:#0f172a;text-shadow:-1px -1px 0 #fff,1px -1px 0 #fff,-1px 1px 0 #fff,1px 1px 0 #fff;">${nameLines.join("<br>")}</span>` : "";

  if (marker.tone === "origin") {
    return htmlToElement(`
      <button type="button" title="${name}" style="cursor:pointer;background:#0f172a;color:#ffffff;border:1px solid rgba(255,255,255,.92);border-radius:999px;display:flex;align-items:center;gap:6px;padding:6px 10px;box-shadow:0 10px 22px rgba(15,23,42,.30);font-size:12px;font-weight:900;letter-spacing:0;">
        <span style="width:7px;height:7px;border-radius:999px;background:#34d399;box-shadow:0 0 0 3px rgba(52,211,153,.18);display:block;"></span>
        ${label || "출발"}
      </button>
    `);
  }

  // 아직 거래처로 등록하지 않은, 검색으로 찾은 매장입니다. 클릭하면 그 자리에서 바로 등록할 수 있도록
  // 점선 테두리의 "+" 배지로 눈에 띄게 구분해, 확정된 거래처 마커와 헷갈리지 않게 합니다.
  if (marker.tone === "unregistered") {
    return htmlToElement(`
      <button type="button" title="${name} · 미등록 매장 (클릭해서 등록)" style="cursor:pointer;background:#ffffff;color:#b45309;border:2px dashed #f59e0b;border-radius:999px;display:flex;align-items:center;gap:5px;padding:5px 9px;box-shadow:0 8px 18px rgba(245,158,11,.30);font-size:11px;font-weight:900;white-space:nowrap;">
        <span style="width:14px;height:14px;shrink:0;border-radius:999px;background:#f59e0b;color:#ffffff;display:flex;align-items:center;justify-content:center;font-size:11px;line-height:1;">+</span>
        ${name}
      </button>
    `);
  }

  if (marker.tone === "vehicle") {
    // 2026-09-07 피드백("직원들이 많아질수록 보기 쉽게 구현해") 대응으로 라이브 차량마다 서로 다른
    // 고정 색(vehicleColorForId)을 markerColor로 내려주기 시작했는데, 이 함수가 그 값을 무시하고
    // 항상 같은 청록색을 그려 지도 위에서는 여전히 구분이 안 됐습니다. 지연 상태만 회색으로 통일하고,
    // 그 외에는 markerColor를 그대로 씁니다.
    const isDelayed = marker.markerColor === "#64748b";
    const activeColor = marker.markerColor || "#0f766e";
    const borderColor = isDelayed ? "#cbd5e1" : activeColor;
    const haloColor = isDelayed ? "rgba(100,116,139,.24)" : hexToRgba(activeColor, 0.28);
    const chipColor = isDelayed ? "#475569" : activeColor;
    // 2026-09-07 피드백("진짜 움직이는 것처럼 보고싶음") 대응: 실제 지도상 매끄러운 슬라이딩
    // 애니메이션은 별도 effect(위 vehicleMarkers 애니메이션)에서 처리하고, 여기서는 마커 자체의
    // 생김새만 다룹니다. "배송차량 이모티콘으로 만들어서 이동중인거 볼 수 있게, 접속하면 불
    // 들어온것처럼 가독성 좋게" 피드백 대응: "차"라는 글자 대신 실제 배송트럭 이모지를 쓰고,
    // 지연되지 않은(정상 수신 중인) 차량은 원 전체가 은은하게 밝아졌다 어두워지길 반복하는
    // pulse 효과를 줘 "지금 살아서 접속돼 있다"는 느낌을 한눈에 알아볼 수 있게 합니다. 지연된
    // 차량은 애니메이션 없이 무채색으로 가라앉혀 "지금 안 잡히는 차량"임을 대비시킵니다.
    // 2026-09-07 추가 피드백("간략한 이모티콘이면 좋을 것 같고"): 처음엔 이름·주소까지 항상
    // 펼쳐진 카드로 그렸는데, 차량이 늘어나면 지도가 텍스트로 뒤덮여 오히려 복잡해 보였습니다.
    // 이제는 이모지 원 하나만 남기고, 이름·상태·작업 매장 같은 상세 정보는 title(hover 툴팁)과
    // 클릭 시 열리는 카드(부모의 onMarkerClick)로만 보여줍니다.
    const pulseClass = isDelayed ? "" : "animate-pulse";
    return htmlToElement(`
      <button type="button" title="${name}" style="cursor:pointer;position:relative;width:36px;height:36px;border-radius:999px;background:#ffffff;border:2px solid ${borderColor};display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 5px ${haloColor},0 10px 22px rgba(15,23,42,.28);padding:0;">
        <span class="${pulseClass}" style="width:28px;height:28px;border-radius:999px;background:${chipColor};color:#ffffff;display:flex;align-items:center;justify-content:center;font-size:15px;line-height:1;">
          ${marker.vehicleIcon === "person" ? "🧍" : "🚚"}
        </span>
      </button>
    `);
  }

  // CC29-18: 거래처는 24px 핀과 맨 글자 상호만. 축소(level ≥ 7)면 상호를 숨긴다.
  if (marker.tone === "customer" && marker.showName) {
    const { badge, title } = customerMarkerLabel(marker);
    const titleHtml = `${escapeHtml(title)}${completedTitleSuffix}`;
    return htmlToElement(`
      <button type="button" aria-label="${titleHtml}" title="${titleHtml}" style="cursor:pointer;position:relative;${toneClass}width:24px;height:24px;border:2px solid #ffffff;border-radius:999px;padding:0;display:flex;align-items:center;justify-content:center;box-shadow:0 3px 8px rgba(15,23,42,.24);font-size:10px;color:#ffffff;">
        ${escapeHtml(badge)}${completedBadge}${compactCustomer ? "" : nameHtml}
      </button>
    `);
  }

  if ((marker.tone === "customer" || marker.markerColor) && /^\d+$/.test(marker.label)) {
    return htmlToElement(`
      <button type="button" aria-label="${name}${completedTitleSuffix}" title="${name}${completedTitleSuffix}" style="cursor:pointer;position:relative;${toneClass}width:24px;height:24px;border:2px solid #ffffff;border-radius:999px;display:flex;align-items:center;justify-content:center;box-shadow:0 3px 8px rgba(37,99,235,.28);font-size:10px;font-weight:900;">
        ${label}${completedBadge}${nameHtml}
      </button>
    `);
  }

  // 신규 리드 마커는 등급(A/B/C) 배지가 있어도 항상 상호명을 라벨에 함께 표시합니다 — 예전에는
  // 아래 marker.grade 분기를 먼저 타서 등급 배지 안에 "신규" 텍스트만 남고 상호명이 통째로
  // 빠지는 문제가 있었습니다(2026-08-24 피드백: "3번째 사진에 신규라고만 마커가 있어서").
  if (marker.tone === "lead") {
    const industryIcon = markerIndustryIcon(marker.industry);
    // 기거래처 근접 리드는 마커 바깥에 청록(cyan) 헤일로(halo) 링을 둘러 눈에 띄게 합니다
    // (2026-08-24 피드백: "기거래처 주변의 리드들은 별도의 뱃지가 있으면 가독성이 좋을 것 같네").
    // 처음엔 테두리 색을 앰버로 바꾸는 방식이었는데, 마커 채우기 색(등급별 보라/파랑/회색/초록)과
    // 섞여 탁해 보인다는 피드백("색상 조합이 이쁘지 않음")을 받아 — 테두리는 항상 흰색으로 깔끔하게
    // 유지하고, 그 바깥에 별도 링(box-shadow)만 얹는 방식으로 바꿨습니다. 색도 다른 배지들(개업
    // 임박=로즈, 인스타=핑크, A등급=보라)과 안 겹치는 청록으로 골랐습니다.
    const nearAnchorHaloShadow = marker.nearAnchor ? "0 0 0 3px #0891b2," : "";
    const nearAnchorTitleSuffix = marker.nearAnchor ? " · 기거래처 인근" : "";
    const leadShapeStyle = marker.leadType === "new" ? "border-radius:5px;transform:rotate(45deg);" : "border-radius:999px;";
    // ★ 배지는 마커(회전될 수 있음) 밖 형제 요소로 둬서 늘 똑바로 보이게 한다.
    const starBadge = marker.starred ? `<span aria-hidden="true" style="position:absolute;top:-8px;right:-8px;pointer-events:none;width:16px;height:16px;border-radius:999px;background:white;color:${MAJU_STATUS_COLORS.warning.solid};font-size:12px;line-height:16px;text-align:center;box-shadow:0 1px 3px rgba(15,23,42,.3);">★</span>` : "";
    const starTitleSuffix = marker.starred ? " · ★ 팔로업" : "";
    const badge = marker.leadBadge && storeBadgePresentation(marker.leadBadge);
    const wrap = (inner: string) => {
      if (!marker.starred && !badge) return inner;
      const chip = badge ? `<span class="pointer-events-none absolute bottom-full left-1/2 mb-1 -translate-x-1/2 whitespace-nowrap ${badge.className}">${escapeHtml(badge.label)}</span>` : "";
      return `<div style="position:relative;display:inline-block;">${inner}${marker.starred ? starBadge : ""}${chip}</div>`;
    };
    if (compactLead) {
      return htmlToElement(wrap(`
        <button type="button" aria-label="${label} · ${name}${nearAnchorTitleSuffix}${starTitleSuffix}" title="${label} · ${name}${nearAnchorTitleSuffix}${starTitleSuffix}" style="cursor:pointer;${toneClass}width:24px;height:24px;padding:0;border:2px solid #ffffff;${leadShapeStyle}box-shadow:${nearAnchorHaloShadow}0 3px 8px rgba(15,23,42,.28);font-size:12px;line-height:1;display:flex;align-items:center;justify-content:center;">${industryIcon}</button>
      `.trim()));
    }
    return htmlToElement(wrap(`
      <button type="button" aria-label="${label} · ${name}${nearAnchorTitleSuffix}${starTitleSuffix}" title="${label} · ${name}${nearAnchorTitleSuffix}${starTitleSuffix}" style="cursor:pointer;position:relative;${toneClass}width:24px;height:24px;border:2px solid #ffffff;border-radius:${marker.leadType === "new" ? "7px" : "999px"};padding:0;box-shadow:${nearAnchorHaloShadow}0 3px 8px rgba(15,23,42,.24);font-size:10px;color:#ffffff;display:flex;align-items:center;justify-content:center;">
        ${industryIcon}${nameHtml}
      </button>
    `.trim()));
  }

  if (marker.grade) {
    return htmlToElement(`
      <button type="button" title="${name}${completedTitleSuffix}" style="cursor:pointer;position:relative;${toneClass}width:26px;height:26px;border:2px solid #ffffff;border-radius:999px;display:flex;align-items:center;justify-content:center;box-shadow:0 6px 14px rgba(15,23,42,.22);font-size:11px;font-weight:900;">
        ${label}${completedBadge}
      </button>
    `);
  }

  return htmlToElement(`
    <button type="button" title="${name}${completedTitleSuffix}" style="cursor:pointer;position:relative;${toneClass}border:0;border-radius:8px;padding:7px 9px;box-shadow:0 8px 18px rgba(15,23,42,.22);font-size:12px;font-weight:800;white-space:nowrap;">
      ${label} · ${name}${completedBadge}
    </button>
  `);
}

/** 묶음 풍선: 안의 리드 수. 누르면 두 단계 확대(호출하는 쪽에서 click 연결). */
function createClusterElement(count: number) {
  const element = document.createElement("button");
  element.type = "button";
  element.textContent = count > 999 ? "999+" : String(count);
  element.title = `리드 ${count.toLocaleString()}곳 · 누르면 확대`;
  element.setAttribute("aria-label", `리드 ${count.toLocaleString()}곳 묶음, 누르면 확대`);
  Object.assign(element.style, {
    alignItems: "center", background: "#334155", border: "2px solid #fff", borderRadius: "9999px", boxShadow: "0 2px 6px rgba(15,23,42,.35)",
    color: "#fff", cursor: "pointer", display: "flex", font: "800 12px sans-serif", height: "34px", justifyContent: "center", minWidth: "34px", padding: "0 6px"
  });
  return element;
}

function htmlToElement(html: string) {
  const template = document.createElement("template");
  template.innerHTML = html.trim();
  return template.content.firstElementChild as HTMLElement;
}

// 차량마다 다른 markerColor(hex)로 헤일로(box-shadow)를 만들 때 반투명이 필요해 rgba로 바꿉니다.
// 형식이 안 맞으면(만약을 대비) 안전하게 청록색 헤일로로 되돌립니다.
function hexToRgba(hex: string, alpha: number): string {
  const match = /^#?([0-9a-fA-F]{6})$/.exec(hex);
  if (!match) return `rgba(20,184,166,${alpha})`;
  const value = match[1];
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

function gradeStyle(grade: "A" | "B" | "C") {
  return `background:${MAP_GRADE_COLORS[grade]};color:#ffffff;`;
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function FallbackAddressMap({
  controlsOffsetClassName,
  controlsOffsetPx,
  fallbackReason,
  focusedMarkerId,
  mapClassName = defaultMapClassName,
  markers,
  onMarkerClick,
  routePath,
  showList,
  onRetry
}: KakaoAddressMapProps & { onRetry?: () => void }) {
  const focusedMarker = markers.find((marker) => marker.id === focusedMarkerId);
  const displayMarkers = focusedMarker?.id ? prioritizeFocusedMarker(markers, focusedMarker.id) : markers;
  const wrapperClassName = showList ? "space-y-4" : "h-full w-full";

  return (
    <div className={wrapperClassName}>
      <div className={`relative ${mapClassName} overflow-hidden rounded-md border border-border bg-[linear-gradient(135deg,#eef7f2_0%,#eef7f2_34%,#f8fafc_34%,#f8fafc_45%,#edf2ff_45%,#edf2ff_100%)]`}>
        <div className={`absolute right-3 z-30 rounded-lg border border-slate-200 bg-white/95 p-1 shadow-lg backdrop-blur ${controlsOffsetClassName || ""}`} style={{ top: controlsOffsetPx !== undefined ? `${controlsOffsetPx}px` : "0.75rem" }}>
          <button
            aria-label="전체화면 지도"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-teal-700 text-white transition hover:bg-teal-800"
            onClick={() => openInternalLargeMap({ focusedMarkerId, markers, routePath: routePath || emptyRoutePath })}
            title="전체화면 지도"
            type="button"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="absolute bottom-3 left-3 rounded-md bg-white/90 px-3 py-2 text-xs font-bold text-muted-foreground shadow-sm">
          {fallbackReason || (routePath?.length ? "카카오맵 로딩 후 티맵 도로 경로가 표시됩니다." : "지도 좌표를 불러오지 못해 마커 위치만 표시합니다.")}
        </div>
        {fallbackReason ? (
          <div className="absolute left-1/2 top-1/2 z-20 w-[min(520px,calc(100%-32px))] -translate-x-1/2 -translate-y-1/2 rounded-lg border border-amber-200 bg-white/95 p-4 shadow-xl">
            <p className="text-sm font-black text-slate-950">지도 연결 확인 필요</p>
            <p className="mt-2 text-xs font-bold leading-5 text-slate-600">{fallbackReason}</p>
            <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-xs font-bold leading-5 text-amber-900">
              통신이 약하면 생길 수 있습니다. 아래 버튼으로 다시 불러오세요.
            </p>
            {onRetry ? <Button className="mt-3 w-full" onClick={onRetry} size="touch" type="button">지도 다시 불러오기</Button> : null}
          </div>
        ) : null}
        {!displayMarkers.length && status === "ready" ? (
          <div className="pointer-events-none absolute left-3 top-3 z-10 max-w-[min(360px,calc(100%-24px))] text-left">
            <div className="rounded-md border border-slate-200 bg-white/90 p-3 shadow-sm backdrop-blur">
              <p className="text-sm font-black text-slate-900">아직 표시할 매장이 없습니다.</p>
              <p className="mt-1 text-xs font-bold leading-5 text-slate-500">영업 지역을 고르면 리드가 지도에 표시됩니다.</p>
            </div>
          </div>
        ) : null}
        {displayMarkers.map((marker) => {
          const focused = focusedMarkerId && marker.id === focusedMarkerId;
          return (
          <button
            type="button"
            key={`${marker.label}-${marker.address}`}
            className={`group absolute -translate-x-1/2 -translate-y-1/2 text-left ${focused ? "z-20" : "z-10"}`}
            onClick={() => onMarkerClick?.(marker)}
            style={{ left: `${marker.x}%`, top: `${marker.y}%` }}
          >
            <span
              className={`flex items-center justify-center rounded-full border-2 border-white text-xs font-black text-white shadow-lg ${focused ? "h-12 min-w-12 px-2 ring-4 ring-teal-200" : "h-7 min-w-7 px-1"} ${
                marker.markerColor
                  ? ""
                  : marker.grade === "A"
                  ? "bg-rose-700"
                  : marker.grade === "B"
                    ? "bg-slate-800"
                    : marker.grade === "C"
                      ? "bg-slate-500"
                      : marker.tone === "origin"
                        ? "bg-teal-600"
                        : marker.tone === "unregistered"
                          ? "bg-amber-500"
                    : marker.tone === "lead"
                      ? "bg-emerald-600"
                      : marker.tone === "vehicle"
                        ? "bg-teal-700"
                        : "bg-primary"
              }`}
              style={marker.markerColor ? { backgroundColor: marker.markerColor } : undefined}
            >
              {marker.tone === "vehicle" ? (marker.vehicleIcon === "person" ? "사람" : "차") : marker.label}
            </span>
            <div className="pointer-events-none absolute left-1/2 top-10 z-10 hidden w-56 -translate-x-1/2 rounded-md border border-border bg-white p-3 text-xs shadow-lg group-hover:block">
              <p className="font-black">{marker.name}</p>
              <p className="mt-1 leading-5 text-muted-foreground">{marker.address}</p>
            </div>
          </button>
          );
        })}
      </div>
      {showList && <MarkerList markers={markers} />}
    </div>
  );
}

function prioritizeFocusedMarker(markers: ReadonlyArray<KakaoMapMarker>, focusedId: string) {
  return [...markers.filter((marker) => marker.id !== focusedId), ...markers.filter((marker) => marker.id === focusedId)];
}

function MarkerList({ markers }: { readonly markers: ReadonlyArray<KakaoMapMarker> }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {markers.map((marker) => (
        <div key={`${marker.label}-${marker.name}`} className="rounded-md border border-border bg-white p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="min-w-0 truncate text-sm font-black">{marker.name}</p>
            <Badge
              className={
                marker.grade === "A"
                  ? "bg-rose-700 text-white"
                  : marker.grade === "B"
                    ? "bg-slate-800 text-white"
                    : marker.grade === "C"
                      ? "bg-slate-500 text-white"
                      : marker.tone === "origin"
                        ? "bg-teal-700 text-white"
                        : marker.tone === "lead"
                          ? "bg-emerald-600 text-white"
                          : ""
              }
              style={marker.markerColor ? { backgroundColor: marker.markerColor, color: "#fff" } : undefined}
            >
              {marker.grade ? `${marker.grade}등급` : marker.tone === "origin" ? "출발지" : marker.tone === "lead" ? marker.leadType === "sales" ? "영업 리드" : "신규 리드" : "거래처"}
            </Badge>
          </div>
          <p className="mt-2 flex gap-1 text-xs leading-5 text-muted-foreground">
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{marker.address}</span>
          </p>
        </div>
      ))}
    </div>
  );
}
