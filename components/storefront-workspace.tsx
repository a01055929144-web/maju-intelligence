"use client";

import { IconActionButton } from "@/components/ui/icon-action-button";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatWon } from "@/domains/shared/money";
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { storeViewFrom, type StoreView } from "@/lib/store-navigation";
import { canOrderForDelivery, DELIVERY_REASON_LABEL, deliveryDayState, deliveryGuide, kstDateTime, monthDayLabel, summarizeOrder, weekdayLabel, type DeliveryPolicy } from "@/domains/order/order-rules";
import { DateCalendar } from "./ui/date-calendar";
import { nextCartDeliveryDate, orderCutoffGuidance } from "@/domains/order/order-cutoff-guidance";
import { nextOrderableDate, productCutoffText } from "@/domains/order/product-cutoff-label";
import type { PromotionAvailability } from "@/domains/order/promotion-availability";
import { StorefrontPromotionAvailability } from "./storefront-promotion-availability";
import { StorefrontOrderDetail } from "./storefront-order-detail";
import { Notice, Toast } from "./ui/notice";
import { StoreCostPanel, type StoreCostAccess } from "./store-cost-panel";
import { StoreDeliveryInfoSheet } from "./store-delivery-info-sheet";
import { StoreKakaoLoginPanel, type StoreKakaoLogin } from "./store-kakao-entry";
import { Badge } from "./ui/badge";
import { Chip } from "./ui/chip";
import { CommonDataTable, type CommonTableColumn } from "./common-data-table";
import { BottomActionBar } from "./ui/mobile/bottom-action-bar";
import { StoreOrderReview, StoreOrderSteps } from "./storefront/store-order-review";
import { StoreOrderReceipt } from "./storefront/store-order-receipt";
import { StoreOrderDock } from "./store-order-dock";
import { storeLineInclusive, storePriceView } from "../domains/order/store-price-display";
import { BottomSheet } from "./ui/mobile/bottom-sheet";
import { MobileListRow } from "./ui/mobile/mobile-list-row";
import { MoneyText } from "./ui/mobile/money-text";
import { Button } from "./ui/button";
import { TabButton, tabSegmentGroupClass } from "./ui/tab-button";
import { SearchInput } from "./ui/search-input";
import { storeCardClass, StoreButton, StoreChip } from "./ui/store/store-button";
import { DropdownMenu } from "./ui/dropdown-menu";
import { EmptyState, LoadingState } from "./ui/state";
import { QuantityStepButton } from "./ui/quantity-step-button";
import { hasOrderQuantityPrecision } from "@/domains/order/quantity-step";
import { publicSalesPriceDirection, type SalesPriceDirection } from "@/domains/pricing/storefront-price-direction";
import { DELIVERY_CONFIRMATION_NOTICE } from "../domains/order/delivery-confirmation";
import { deliveryBlockGuide, deliveryEligibilityMessage } from "../domains/order/delivery-eligibility";
import { storeOrderStatusLabel } from "../domains/order/store-order-status";
import { StoreBenefitSlot, type StoreBenefitPlacement } from "./store/store-benefit-slot";
import { StoreOrderSummary } from "./storefront/store-order-summary";
import { StoreHomeV2 } from "./storefront/store-home-v2";
import type { StoreSettlementAccount } from "@/lib/store/07-store-settlement-account";
import { fetchCatalogPage, SourceToggle, type StoreBadgeFilter, StorefrontCatalogPanel, type CatalogPage } from "./storefront-catalog-panel";
import type { CatalogLine } from "@/domains/pricing/storefront-catalog";
import { StoreOrderTable } from "./storefront/store-order-table";
import { StoreOrderGridCard, StoreOrderQuantityInput } from "./storefront/store-order-grid-card";
import { StorefrontCartLines, StorefrontCartPanel } from "./storefront/storefront-cart-panel";
import { StoreOrderBoard, StoreOrderPosTile } from "./storefront/store-order-pos-grid";
import { StoreOrderBundleEditor } from "./storefront/store-order-bundle-editor";
import { StoreRecipeEditor, StoreRecipeSection } from "./storefront/store-order-recipes";
import { StoreHistoryV2 } from "./storefront/store-history-v2";
import type { StoreOrderRecipe } from "@/domains/order/store-order-recipes";
import { linesForBundle, type StoreOrderBundle } from "@/domains/order/store-order-bundles";
import { buildRecentOrderIndex, recentOrderBadgeLabel, sortForOrderBoard } from "@/domains/order/store-recent-order";
import { useConfirm } from "./ui/confirm-dialog";
import { ClipboardList, Eye, EyeOff, LayoutGrid, Move, Plus, Star, Table2, Trash2 } from "lucide-react";
import { StorefrontOrderHeader } from "./storefront/storefront-order-header";
import { LineRequestField } from "./storefront/line-request-field";
import { composeOrderMemo, recentDeliveryRequests, recentLineRequests, splitOrderMemo } from "../domains/order/line-request-presets";
import { StoreFixedBoardOrderList } from "./storefront/store-fixed-board-order-list";
import { StoreCategoryFilter, storeCategoryMatches } from "./storefront/store-category-filter";
import { splitCategory } from "@/domains/pricing/product-category";
import { FirstOrderPicker } from "./storefront/first-order/first-order-picker";
import { CartSheet } from "./storefront/first-order/cart-sheet";
import { ExpiredPriceCard, OfflineCard } from "./storefront/first-order/state-cards";
import { cutoffFailureText, dayWord, nextDeliveryDay, priceListExpired } from "../domains/order/first-order-rules";

type Product = { key: string; productId: string; promotionId: string | null;
  name: string; category: string; brand: string; spec: string; unit: string;
  salesPriceDirection?: SalesPriceDirection;
  priceEffectiveDate?: string;
  endsOn?: string | null;
  badge: string; taxType: "taxable" | "exempt"; unitPrice: number | null;
  priceIncludesTax: boolean; isMarketPrice: boolean; remaining: number | null;
  maximumQuantity: number | null;
  recentDispatchPrice: number | null; recentDispatchDate: string | null;
  productCutoff?: { cutoffAtKst: string; daysBefore: number; time: string };
  soldOut?: boolean };
type Store = { source?: "document" | "catalog"; title: string; companyName: string; customerName: string;
  deliveryAddress: string | null; version: number; validUntil: string;
  priceAvailable: boolean; canOrder: boolean; nextDeliveryDate: string | null;
  selectedDeliveryDate: string;
  deliveryDays?: Array<{ date: string; ok: boolean; reason?: "weekday" | "holiday" | "cutoff" | "range" }>;
  deliveryGuide?: string;
  companyPhone?: string | null;
  /** CX-152: 점주가 넣어야 배송되는 배송 정보 중 빠진 항목(값 없음). */
  deliveryInfo?:{missing:Array<{key:string;label:string}>};
  deliveryEligibility?:{eligible:boolean;reason:string;territoryName?:string;weekdays:number[]};
  notice: string; marketPriceNotice: string; policy: DeliveryPolicy; lines: Product[] };
type Order = { id: string; deliveryDate: string | null; status: string; knownTotal: number | null;
  authorLabel?: string; needsReconfirm?: boolean;
  routeProgress?: { etaMinutes: number; stopsBefore: number; vehicleName: string };
  requestMemo: string; marketPricePending: boolean; submittedAt: string; revision: number;
  lines: { product_id: string; promotion_id: string | null; product_name: string; quantity: number;
    specification?: string; sales_unit?: string; tax_type?: string;
    unit_price: number | null; total_amount: number | null; line_memo?: string | null }[] };
type Preference = { productId: string; isFavorite: boolean;
  isHidden: boolean; willNotOrder: boolean; sortOrder?: number | null; defaultQuantity?: number | null };
type SharedCartLine = { productId: string; promotionId: string | null; quantity: number;
  updatedAt: string | null; updatedByName: string | null };
type Response = { store: Store; orders: Order[]; preferences: Preference[]; oneOrderPerDay?: boolean;
  catalogPriceVisible?: boolean;
  orderDetailsEnabled?: boolean;
  promotionAvailability?: Record<string, PromotionAvailability>;
  orderCutoffGuidance?: { serverNow: string };
  memberLogin?: StoreKakaoLogin;
  memberManagement?: { href: string } | { message: string };
  deliveryEdit?: { companyId: string; storeAccountId: string };
  mobileCommon?: boolean;
  mobileOrderPages?: boolean;
  mobileShellV2?: boolean;
  /** 12/20 매장 홈 새 모양(STORE_HOME_V2, 대표 회사만). */
  homeV2?: boolean;
  companyId?: string;
  storeAccountId?: string;
  benefits?: StoreBenefitPlacement["benefits"];
  settlementAccount?: StoreSettlementAccount | null;
  sharedCartEnabled?: boolean;
  bundlesEnabled?: boolean;
  recipesEnabled?: boolean;
  quantityStepperEnabled?: boolean;
  lineRequestsEnabled?: boolean;
  fixedOrderBoardEnabled?: boolean;
  firstOrderV2Enabled?: boolean;
  historyPage: number; historyHasMore: boolean; message?: string };
const won = formatWon;
/** CX-157: 같은 배송일 열린 주문에 합쳐진 결과. */
type MergeInfo = { before: number; after: number; reopened: boolean };
const mergeMessage = (info: MergeInfo) => `기존 주문에 추가됐습니다(${info.before}품목 → ${info.after}품목).${info.reopened ? " 유통사가 이미 확인한 주문이라 재확인을 요청했습니다." : ""}`;
const kstDay = (value: string) => new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit",
}).format(new Date(value));
const relativeCartTime = (value: string | null) => {
  const minutes = value ? Math.max(0, Math.floor((Date.now() - Date.parse(value)) / 60000)) : 0;
  return minutes < 1 ? "방금" : minutes < 60 ? `${minutes}분 전` : `${Math.floor(minutes / 60)}시간 전`;
};

export function StorefrontWorkspace({ costAccess = null, storeLogin = null, portal = null, memberView, previewToken }: { costAccess?: StoreCostAccess; storeLogin?: StoreKakaoLogin | null; portal?: ReactNode; memberView?: ReactNode; previewToken?: string }) {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    const setFromHash = (value: string) => setToken(value === "store-address-management" ? "" : value.length <= 200 ? value : "invalid-link");
    const read = () => setFromHash(window.location.hash.slice(1));
    const followStoreLink = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || link.target === "_blank" || link.hasAttribute("download")) return;
      const next = new URL(link.href, window.location.href);
      if (next.origin === window.location.origin && next.pathname === window.location.pathname && next.hash !== window.location.hash)
        setFromHash(next.hash.slice(1));
    };
    read(); window.addEventListener("hashchange", read); document.addEventListener("click", followStoreLink, true);
    return () => { window.removeEventListener("hashchange", read); document.removeEventListener("click", followStoreLink, true); };
  }, []);
  if (previewToken) return <StorefrontSession key={previewToken} token={previewToken} costAccess={null} storeLogin={null} portal={null} preview />;
  if (token === null) return <p role="status">매장 주소를 확인 중입니다.</p>;
  if (!token && memberView) return memberView;
  // A bearer link does not prove that its customer matches the signed-in store account.
  return <StorefrontSession key={token} token={token} costAccess={token ? null : costAccess} storeLogin={token ? null : storeLogin} portal={token ? null : portal} />;
}

function StorefrontSession({ token, costAccess, storeLogin, portal, preview = false }: { token: string; costAccess: StoreCostAccess; storeLogin: StoreKakaoLogin | null; portal: ReactNode; preview?: boolean }) {
  const [data, setData] = useState<Response | null>(null);
  // 12/20 스티치 시안(store-order): 새 매장 화면은 품목 카드(격자형)가 기본. 점주가 표형을 고르면 그대로 둔다.
  const homeV2 = data?.homeV2 === true;
  const guidanceClock = useRef<{ serverNow: number; receivedAt: number } | null>(null);
  const [guidanceNow, setGuidanceNow] = useState<number | null>(null);
  useEffect(() => {
    if (!data?.orderCutoffGuidance || !guidanceClock.current) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const update = () => {
      clearTimeout(timer);
      const clock = guidanceClock.current;
      if (!clock) return;
      const now = clock.serverNow + performance.now() - clock.receivedAt;
      setGuidanceNow(now);
      timer = setTimeout(update, 60000 - now % 60000);
    };
    update();
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    return () => { clearTimeout(timer); window.removeEventListener("focus", update); document.removeEventListener("visibilitychange", update); };
  }, [data?.orderCutoffGuidance]);
  const [tab, setTabState] = useState<StoreView>("home");
  // PC 사이드바(?view=)와 화면 탭을 맞춘다.
  const searchParams = useSearchParams();
  const viewParam = searchParams.get("view");
  // CX-149: ?received=1 이면 전체 상품 링크에서 "받은 단가표에 있는 품목"만 보여 준다(서버가 조회 단계에서 거른다).
  const reorderKey = searchParams.get("reorder");
  const [reorderId, setReorderId] = useState<string | null>(null);
  useEffect(() => {
    if (viewParam !== "history" || !reorderKey) return;
    try {
      const key = "store:reorder:" + reorderKey;
      const id = sessionStorage.getItem(key);
      if (id) {
        setReorderId(id);
        sessionStorage.removeItem(key);
      }
    } catch { setReorderId(null); }
    const url = new URL(window.location.href);
    url.searchParams.delete("reorder");
    window.history.replaceState(window.history.state, "", url);
  }, [viewParam, reorderKey]);
  const receivedParam = searchParams.get("received") === "1";
  useEffect(() => { setTabState(storeViewFrom(viewParam)); }, [viewParam]);
  const setTab = (next: StoreView) => {
    setTabState(next);
    // 주소는 그대로 두고(#토큰·기존 쿼리 보호) 사이드바 강조만 알린다. 주소의 ?view=는 사이드바로 이동할 때만 바뀐다.
    window.dispatchEvent(new CustomEvent("store:tab", { detail: next }));
  };
  const navigateTab = (next: StoreView) => {
    const url = new URL(window.location.href);
    url.searchParams.set("view", next);
    window.history.pushState(null, "", url);
    setTab(next);
  };
  const [cart, setCart] = useState<Record<string, number>>({});
  const [sharedLines, setSharedLines] = useState<Record<string, SharedCartLine>>({});
  const [sharedReady, setSharedReady] = useState(false);
  const [sharedConflict, setSharedConflict] = useState<{ key: string; desired: number; remote: SharedCartLine } | null>(null);
  const sharedConflictRef = useRef(sharedConflict);
  sharedConflictRef.current = sharedConflict;
  const sharedSaving = useRef(new Set<string>());
  const dataRef = useRef<Response | null>(null);
  dataRef.current = data;
  const restoredCartKey = useRef<string | null>(null);
  const skipCartSave = useRef(false);
  const [deliveryDate, setDeliveryDate] = useState("");
  const [memo, setMemo] = useState("");
  const [productInquiry, setProductInquiry] = useState("");   // 12/15: 장바구니 "신규 상품 문의"(주문 요청 메모에 함께 담김)
  // CC29-05 ②: 품목 요청사항(50자). 주문이 저장된 직후 서버가 저장하고, 실패하면 [요청사항만 다시 저장]으로 다시 시도한다.
  const [lineMemos, setLineMemos] = useState<Record<string, string>>({});
  const [pendingRequests, setPendingRequests] = useState<{ orderId: string; revision: number; requests: Array<{ productId: string; promotionId: string | null; memo: string }> } | null>(null);
  const [editing, setEditing] = useState<{ id: string; revision: number } | null>(null);
  const [productView, setProductView] = useState<"all" | "favorites" | "frequent" | "hidden" | "recent" | "complete">("all");
  const [fixedBoardIds, setFixedBoardIds] = useState<string[]>([]);
  const [fixedBoardCandidate, setFixedBoardCandidate] = useState("");
  const [fixedBoardSaving, setFixedBoardSaving] = useState(false);
  const fixedBoardRequest = useRef(0);
  const [category, setCategory] = useState("전체");
  const categoryRef = useRef(category);
  categoryRef.current = category;
  // 12/15: 전체 상품(카탈로그)은 50개씩 불러오므로 분류 목록은 서버가 준 전체 분류 개수로 만든다.
  const [catalogCategories, setCatalogCategories] = useState<Array<[string, number]> | null>(null);
  const [orderView, setOrderViewState] = useState<"grid" | "table" | "board">("table");
  const orderViewChosen = useRef(false);
  const setOrderView = (next: "grid" | "table" | "board") => { orderViewChosen.current = true; setOrderViewState(next); };
  useEffect(() => { if (homeV2 && !orderViewChosen.current) setOrderViewState("grid"); }, [homeV2]);
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(min-width: 768px)");
    const sync = () => setDesktop(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  const [checkoutStep, setCheckoutStep] = useState<"order" | "cart" | "confirm" | "complete">("order");
  const [completedOrder, setCompletedOrder] = useState<{ id: string; deliveryDate: string; merged?: MergeInfo } | null>(null);
  const [deliveryOrderId, setDeliveryOrderId] = useState<string | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [firstOrderSheet, setFirstOrderSheet] = useState(false);
  const [deliverySheet, setDeliverySheet] = useState(false);
  const tableView = desktop && orderView === "table";
  // 12/21 대표: 주문판(숫자만 입력)은 새 매장 화면(STORE_HOME_V2)에서만.
  const boardView = desktop && homeV2 && orderView === "board";
  // 스티치 store-order-v2: "단가 보기" 끄면 격자·주문판에서 단가를 숨기고 주문판을 3단으로. 이 기기에만 기억한다.
  const [showUnitPrice, setShowUnitPriceState] = useState(true);
  useEffect(() => { try { if (window.localStorage.getItem("maju.store.showUnitPrice") === "0") setShowUnitPriceState(false); } catch { /* 저장 불가 브라우저는 기본값 */ } }, []);
  const setShowUnitPrice = (next: boolean) => {
    setShowUnitPriceState(next);
    try { window.localStorage.setItem("maju.store.showUnitPrice", next ? "1" : "0"); } catch { /* 저장 불가 브라우저는 이번 화면에서만 */ }
  };
  // 12/21 스티치 store-order-v2 "내 묶음"(STORE_ORDER_BUNDLES, 매장 구성원 로그인): 카테고리 | 내 묶음 탭, 묶음만 보며 담기, 위치 편집.
  const bundlesEnabled = homeV2 && data?.bundlesEnabled === true;
  const [orderSource, setOrderSource] = useState<"category" | "mine" | "recipe">("category");
  // 12/21 레시피(STORE_ORDER_RECIPES, 매장 구성원 로그인): 메뉴 단위로 재료를 1배·배수로 한 번에 담기.
  const recipesEnabled = homeV2 && data?.recipesEnabled === true;
  const [recipes, setRecipes] = useState<StoreOrderRecipe[]>([]);
  const [recipeEditor, setRecipeEditor] = useState<{ focus: string | null } | null>(null);
  const [recipeSaving, setRecipeSaving] = useState(false);
  useEffect(() => {
    if (!recipesEnabled || preview) return;
    let alive = true;
    fetch("/api/storefront/recipes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) })
      .then(response => response.ok ? response.json() as Promise<{ recipes?: StoreOrderRecipe[] }> : null)
      .then(result => { if (alive && result?.recipes) setRecipes(result.recipes); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [recipesEnabled, preview, token]);
  const [bundles, setBundles] = useState<StoreOrderBundle[]>([]);
  const [bundleName, setBundleName] = useState<string | null>(null);
  const [bundleEditor, setBundleEditor] = useState<null | "edit" | "new">(null);
  const [bundleSaving, setBundleSaving] = useState(false);
  useEffect(() => {
    if (!bundlesEnabled || preview) return;
    let alive = true;
    fetch("/api/storefront/bundles", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) })
      .then(response => response.ok ? response.json() as Promise<{ bundles?: StoreOrderBundle[] }> : null)
      .then(result => { if (alive && result?.bundles) setBundles(result.bundles); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [bundlesEnabled, preview, token]);
  const { confirm, confirmDialog } = useConfirm();
  // CC-36a: "받은 단가표 | 전체 상품"(전체 상품이 열려 있는 매장만). 마지막에 쓴 쪽을 기억한다.
  const [catalog, setCatalog] = useState<CatalogPage | null>(null);
  // CC-36c-2b: 전체 상품 링크는 문서가 없어 품목을 /api/storefront/catalog 에서 받아 기존 주문 탭에 그대로 올린다.
  // 검색하면 목록이 바뀌므로, 담은 품목이 사라지지 않게 본 적 있는 품목은 모두 기억한다(catalogAll).
  const [catalogAll, setCatalogAll] = useState<Record<string, CatalogLine>>({});
  const [shownIds, setShownIds] = useState<string[]>([]);
  const [dateOpen, setDateOpen] = useState(false);   // U4: 배송일 달력은 접어 두고 "12/1(화) [변경]" 한 줄만
  const [catalogQuery, setCatalogQuery] = useState("");
  const [catalogDay, setCatalogDay] = useState("");   // 지금 목록 가격이 매겨진 배송일
  const cartRef = useRef<Record<string, number>>({});
  cartRef.current = cart;
  const [documentQuery, setDocumentQuery] = useState("");
  const catalogSeq = useRef(0);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // U1: 배송일이 바뀌면 값이 다시 매겨진 목록·장바구니 품목으로 통째로 바꾼다(extra가 있으면 교체, 없으면 합침).
  function applyCatalog(result: CatalogPage, append: boolean, extra: CatalogLine[] | null = null) {
    setCatalog(result);
    if (result.categories) setCatalogCategories(result.categories);
    setCatalogAll((old) => { const next = extra ? {} as Record<string, CatalogLine> : { ...old }; for (const line of [...result.lines, ...(extra ?? [])]) next[line.productId] = line; return next; });
    setShownIds((old) => append ? [...old, ...result.lines.map((line) => line.productId)] : result.lines.map((line) => line.productId));
  }
  function searchCatalog(value: string) {
    setCatalogQuery(value);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    const sequence = ++catalogSeq.current;
    searchTimer.current = setTimeout(() => {
      void fetchCatalogPage(token, 1, value, receivedFetch, deliveryDate || undefined, undefined, categoryRef.current).then((result) => {
        if (sequence !== catalogSeq.current) return;
        if (result) applyCatalog(result, false); else setMessage("전체 상품을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.");
      });
    }, 300);
  }
  async function moreCatalog() {
    if (!catalog) return;
    const sequence = ++catalogSeq.current;
    const result = await fetchCatalogPage(token, catalog.page + 1, catalogQuery, receivedFetch, deliveryDate || undefined, undefined, categoryRef.current);
    if (sequence !== catalogSeq.current) return;
    if (result) applyCatalog(result, true); else setMessage("전체 상품을 더 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.");
  }
  const [source, setSourceState] = useState<"doc" | "all">("doc");
  const [badgeFilter, setBadgeFilter] = useState<StoreBadgeFilter>("");
  const catalogMode = data?.store.source === "catalog";
  // CX-145 P1-4: 전체 상품 링크의 주문 탭은 기본이 "받은 단가표"(서버가 received_document_products_v1로 거른 품목만).
  // 긴급(11/30): received=1 링크도 [전체 상품]으로 바꿀 수 있어야 한다(토글이 정한다). 받은 단가표가 0건이면 자동으로 전체 상품.
  const receivedOnly = source === "doc" && (receivedParam || catalogMode);
  const [receivedEmpty, setReceivedEmpty] = useState(false);
  const receivedFetch = receivedOnly && !receivedEmpty;
  const dataReady = Boolean(data);
  const cartStorageKey = data?.mobileOrderPages && token
    ? `maju:store-cart:${data.deliveryEdit ? `${data.deliveryEdit.companyId}:${data.deliveryEdit.storeAccountId}` : token}` : null;
  useEffect(() => {
    if (!cartStorageKey || restoredCartKey.current === cartStorageKey) return;
    restoredCartKey.current = cartStorageKey; skipCartSave.current = true;
    try {
      const saved = JSON.parse(localStorage.getItem(cartStorageKey) || "{}") as Record<string, unknown>;
      setCart(Object.fromEntries(Object.entries(saved).filter((entry): entry is [string, number] =>
        typeof entry[1] === "number" && entry[1] > 0 && entry[1] <= 100000)));
    } catch { setCart({}); }
  }, [cartStorageKey]);
  useEffect(() => {
    if (!cartStorageKey || restoredCartKey.current !== cartStorageKey) return;
    if (skipCartSave.current) { skipCartSave.current = false; return; }
    try { localStorage.setItem(cartStorageKey, JSON.stringify(cart)); } catch { /* 저장소가 막히면 현재 화면 메모리만 사용 */ }
  }, [cart, cartStorageKey]);
  useEffect(() => {
    try { if (localStorage.getItem("maju:store:source") === "all") setSourceState("all"); } catch { /* 저장소 없음 */ }
  }, []);
  useEffect(() => {
    if (!token || !dataReady) return;
    const sequence = ++catalogSeq.current;
    setCatalogQuery("");
    const day = deliveryDate || undefined;
    const cartIds = catalogMode ? Array.from(new Set(Object.keys(cartRef.current).map((key) => key.split(":")[0]))).slice(0, 100) : [];
    void Promise.all([fetchCatalogPage(token, 1, "", receivedOnly, day, undefined, categoryRef.current), cartIds.length && day ? fetchCatalogPage(token, 1, "", false, day, cartIds) : Promise.resolve(null)]).then(async ([first, cartPage]) => {
      if (sequence !== catalogSeq.current) return;
      let page = first, empty = false;
      if (receivedOnly && first && first.lines.length === 0) {   // 받은 단가표가 0건 → 전체 상품으로
        const all = await fetchCatalogPage(token, 1, "", false, day, undefined, categoryRef.current);
        if (sequence !== catalogSeq.current) return;
        if (all) { page = all; empty = true; }
      }
      setReceivedEmpty(empty);
      if (!page || (cartIds.length && day && !cartPage)) { if (catalogMode) setMessage("선택한 배송일의 가격을 불러오지 못했습니다. 배송일을 다시 눌러 주세요."); return; }
      applyCatalog(page, false, day ? (cartPage?.lines ?? []) : null);
      setCatalogDay(day ?? "");
    });
  }, [token, receivedOnly, dataReady, deliveryDate, catalogMode]);
  // 12/15: 전체 상품에서 분류를 누르면 그 분류로 첫 쪽부터 다시 불러온다(불러온 50개 안에서만 거르지 않게).
  const categoryLoaded = useRef(category);
  useEffect(() => {
    if (!catalogMode || !token || !dataReady || categoryLoaded.current === category) return;
    categoryLoaded.current = category;
    const sequence = ++catalogSeq.current;
    void fetchCatalogPage(token, 1, catalogQuery, receivedFetch, deliveryDate || undefined, undefined, category).then((result) => {
      if (sequence !== catalogSeq.current) return;
      if (result) applyCatalog(result, false); else setMessage("전체 상품을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 분류가 바뀔 때만 다시 불러온다.
  }, [category]);
  const setSource = (next: "doc" | "all") => { setSourceState(next); setBadgeFilter(""); setCategory("전체"); try { localStorage.setItem("maju:store:source", next); } catch { /* 저장소 없음 */ } };
  const showCatalog = !catalogMode && Boolean(catalog) && source === "all";
  const [sortBy, setSortBy] = useState<"name" | "price">("name");
  const [ascending, setAscending] = useState(true);
  const [priceChangesOnly, setPriceChangesOnly] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [recipeToast, setRecipeToast] = useState("");
  const [message, setMessage] = useState("");
  const [memberAccessChanged, setMemberAccessChanged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const retryKey = useRef<string | null>(null);
  const submitting = useRef(false);
  const loadSequence = useRef(0);
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has("view") && new URLSearchParams(window.location.search).get("products") === "all") {
      setTab("order"); setProductView("complete"); setCategory("전체"); setPriceChangesOnly(false);
      setMessage("이 발행 문서의 주문 가능 품목 전체입니다. 다른 문서의 품목은 포함하지 않습니다.");
    }
  }, []);
  const endpoint = "/api/storefront";
  const sharedEndpoint = "/api/storefront/cart";
  const readSharedCart = useCallback(async (initial = false) => {
    const current = dataRef.current;
    if (!token || !current?.sharedCartEnabled) return;
    const response = await fetch(sharedEndpoint, { method: "POST", cache: "no-store",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
    const result = await response.json() as { lines?: SharedCartLine[]; message?: string };
    if (!response.ok || !result.lines) throw new Error(result.message || "공용 장바구니를 불러오지 못했습니다.");
    const allowed = new Set(current.store.lines.map(line => line.key));
    const next = Object.fromEntries(result.lines.filter(line => allowed.has(`${line.productId}:${line.promotionId ?? ""}`))
      .map(line => [`${line.productId}:${line.promotionId ?? ""}`, line]));
    setSharedLines(next);
    setCart(old => initial
      ? Object.fromEntries(Array.from(new Set([...Object.keys(old), ...Object.keys(next)])).map(key => [key, Math.max(old[key] ?? 0, next[key]?.quantity ?? 0)]).filter(([, quantity]) => Number(quantity) > 0))
      : Object.fromEntries(Array.from(new Set([...Object.keys(next), ...Array.from(sharedSaving.current)])).map(key => [key, sharedSaving.current.has(key) ? old[key] ?? 0 : next[key]?.quantity ?? 0]).filter(([, quantity]) => Number(quantity) > 0)));
    setSharedReady(true);
  }, [token]);
  const [dateNotice, setDateNotice] = useState("");
  const load = useCallback(async (day?: string, historyPage = 1, movedFrom?: string) => {
    if (!token) return;
    const sequence = ++loadSequence.current;
    setLoading(true); setLoadError("");
    try {
      let response = await fetch(endpoint, { method: "POST", cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, deliveryDate: day, historyPage }) });
      let result = await response.json() as Response;
      // A missing/invalid default never makes tomorrow orderable: reload the first server-approved date for its prices.
      const firstAllowed = result.store?.deliveryDays?.filter(item => item.ok).sort((a, b) => a.date.localeCompare(b.date))[0]?.date;
      if (response.ok && (result.mobileOrderPages || result.orderCutoffGuidance) && !day && firstAllowed &&
        !result.store.deliveryDays?.some(item => item.ok && item.date === result.store.selectedDeliveryDate)) {
        if (result.store.deliveryDays?.some(item => item.date === result.store.selectedDeliveryDate && item.reason === "cutoff")) movedFrom = result.store.selectedDeliveryDate;
        response = await fetch(endpoint, { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token, deliveryDate: firstAllowed, historyPage }) });
        result = await response.json() as Response;
      }
      if (sequence !== loadSequence.current) return;
      if (!response.ok) {
        if (response.status === 404 || response.status === 403) { setData(null); setCart({}); setEditing(null); setMemo(""); retryKey.current = null; }
        throw new Error(result.message || "매장 링크를 열 수 없습니다.");
      }
      const serverNow = Date.parse(result.orderCutoffGuidance?.serverNow ?? "");
      guidanceClock.current = Number.isFinite(serverNow) ? { serverNow, receivedAt: performance.now() } : null;
      setGuidanceNow(Number.isFinite(serverNow) ? serverNow : null);
      setData(result);
      setMemberAccessChanged(false);
      setDeliveryDate(result.store.selectedDeliveryDate);
      setDateNotice(movedFrom && movedFrom < result.store.selectedDeliveryDate
        ? `주문 마감이 지나 배송일을 ${movedFrom}에서 ${result.store.selectedDeliveryDate}로 변경했습니다. 수량과 금액을 다시 확인해 주세요.` : "");
    } catch (error) {
      if (sequence === loadSequence.current) setLoadError(error instanceof Error ? error.message : "매장 정보를 불러오지 못했습니다.");
      throw error;
    } finally {
      if (sequence === loadSequence.current) setLoading(false);
    }
  }, [endpoint, token]);
  useEffect(() => { if (token) void load().catch(() => undefined); }, [load, token]);
  // Never restore the previous member's offers from the browser back/forward cache.
  useEffect(() => {
    const clearBenefits = () => setData(old => old?.benefits ? { ...old, benefits: undefined } : old);
    window.addEventListener("pagehide", clearBenefits);
    return () => window.removeEventListener("pagehide", clearBenefits);
  }, []);
  useEffect(() => {
    if (!data?.sharedCartEnabled) { setSharedReady(false); setSharedLines({}); return; }
    let active = true;
    const read = (initial = false) => void readSharedCart(initial).catch(error => {
      if (active) setMessage(error instanceof Error ? error.message : "공용 장바구니를 불러오지 못했습니다.");
    });
    const timer = setTimeout(() => read(true), 0);
    const interval = setInterval(() => { if (!sharedConflictRef.current) read(); }, 15000);
    return () => { active = false; clearTimeout(timer); clearInterval(interval); };
  }, [data?.sharedCartEnabled, readSharedCart]);
  const saveSharedLine = useCallback(async (line: Product, quantity: number, expectedUpdatedAt?: string | null) => {
    const key = line.key;
    if (!token || !dataRef.current?.sharedCartEnabled || sharedSaving.current.has(key)) return;
    sharedSaving.current.add(key);
    try {
      const expected = expectedUpdatedAt === undefined ? sharedLines[key]?.updatedAt ?? null : expectedUpdatedAt;
      const response = await fetch(sharedEndpoint, { method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, productId: line.productId, promotionId: line.promotionId, quantity, expectedUpdatedAt: expected }) });
      const result = await response.json() as { conflict?: boolean; quantity?: number; updatedAt?: string | null; updatedByName?: string | null; message?: string };
      if (!response.ok) throw new Error(result.message || "공용 장바구니를 저장하지 못했습니다.");
      if (result.conflict) {
        setSharedConflict({ key, desired: quantity, remote: { productId: line.productId, promotionId: line.promotionId,
          quantity: Number(result.quantity ?? 0), updatedAt: result.updatedAt ?? null, updatedByName: result.updatedByName ?? null } });
        return;
      }
      setSharedLines(old => ({ ...old, [key]: { productId: line.productId, promotionId: line.promotionId,
        quantity, updatedAt: result.updatedAt ?? null, updatedByName: "나" } }));
    } catch (error) { setMessage(error instanceof Error ? error.message : "공용 장바구니를 저장하지 못했습니다."); }
    finally { sharedSaving.current.delete(key); }
  }, [sharedLines, token]);
  useEffect(() => {
    if (!sharedReady || !data?.sharedCartEnabled) return;
    for (const line of data.store.lines) {
      const quantity = cart[line.key] ?? 0;
      if (quantity !== (sharedLines[line.key]?.quantity ?? 0)) void saveSharedLine(line, quantity);
    }
  }, [cart, data?.sharedCartEnabled, data?.store.lines, saveSharedLine, sharedLines, sharedReady]);
  const baseStore = data?.store;
  const rawStore = baseStore && catalogMode ? { ...baseStore, lines: Object.values(catalogAll).flatMap((line): Product[] =>
    // 가격이 없는 일반 품목은 주문할 수 없으니 올리지 않는다(시세 품목은 가격 미정으로 주문 가능).
    line.isMarket || line.price !== null ? [{ key: `${line.productId}:`, productId: line.productId, promotionId: null, name: line.name,
      category: line.category, brand: line.brand, spec: line.spec, unit: line.unit, badge: line.badge ? `${line.badge}${line.endsOn ? ` ~${line.endsOn.slice(5).replace("-", "/")}` : ""}` : "", taxType: line.taxType,
      unitPrice: line.isMarket ? null : line.price, priceIncludesTax: line.priceIncludesTax === true, isMarketPrice: line.isMarket, remaining: null,
      maximumQuantity: null, recentDispatchPrice: line.lastDispatch?.price ?? null, recentDispatchDate: line.lastDispatch?.date ?? null,
      ...(line.soldOut ? { soldOut: true } : {}) }] : []) } : baseStore;
  // 12/15: 품절 품목은 배지 맨 앞에 "품절"을 붙여 휴대폰 카드·PC 표·격자 모두에 보이게 한다.
  const store = rawStore && rawStore.lines.some((line) => line.soldOut)
    ? { ...rawStore, lines: rawStore.lines.map((line) => line.soldOut ? { ...line, badge: ["품절", line.badge].filter(Boolean).join(" · ") } : line) } : rawStore;
  // CX-145 P1-3: 막힌 사유는 주소 확인 결과가 있으면 그 사유, 없으면 배송 요일 미설정. 사유별 제목과 다음 행동을 같은 곳에서 만든다.
  const blockReason = store?.deliveryEligibility && !store.deliveryEligibility.eligible ? store.deliveryEligibility.reason : "weekdays_unconfigured";
  const blockGuide = deliveryBlockGuide(blockReason);
  const infoMissing = store?.deliveryInfo?.missing ?? [];
  const memberScope = data?.deliveryEdit ?? null;
  const deliveryReady=Boolean(store&&(store.deliveryEligibility?.eligible??true)&&store.policy.weekdays.length>0);
  const pricesReady = !loading && !loadError && Boolean(deliveryDate) && deliveryDate === store?.selectedDeliveryDate && (!catalogMode || catalogDay === deliveryDate);
  const pricesVisible = pricesReady && Boolean(store?.priceAvailable) && data?.catalogPriceVisible !== false;
  // CX-157: 같은 배송일에 열린 주문이 있으면 새로 만들지 않고 합쳐진다는 것을 먼저 알린다(내역 첫 페이지 기준).
  const openOrder = data?.oneOrderPerDay && !editing && deliveryDate ? data.orders.find(order => order.deliveryDate === deliveryDate && (order.status === "submitted" || order.status === "received")) : undefined;
  // U5: 같은 날 열린 주문이 있으면 장바구니 위에 이미 주문된 품목을 보여 주고, 새로 담는 품목과 구분한다.
  const existingLines = openOrder ? <section aria-label="이미 주문된 품목" className="space-y-1 rounded border border-slate-200 bg-slate-50 p-2 text-sm" data-testid="open-order-lines">
    <p className="font-semibold">이미 주문된 {openOrder.lines.length}품목 <span className="font-normal text-slate-600">· {monthDayLabel(deliveryDate)} 배송{openOrder.status === "received" ? " · 유통사 확인됨" : ""}</span></p>
    <ul className="max-h-40 divide-y overflow-y-auto">{openOrder.lines.map((line, index) => <li className="flex justify-between gap-2 py-1" key={`${line.product_id}:${line.promotion_id ?? ""}:${index}`}>
      <span className="min-w-0 break-words">{line.product_name} · {line.quantity}{line.sales_unit ?? ""}</span>
      <span className="shrink-0 text-slate-600">{!pricesVisible ? "가격 비공개" : line.total_amount === null ? "시가" : won(line.total_amount ?? 0)}</span></li>)}</ul>
    <p className="text-xs text-slate-600">아래에 새로 담는 품목은 이 주문에 합쳐집니다.</p>
  </section> : null;
  const openOrderNotice = openOrder ? <section aria-label="기존 주문에 합쳐짐" data-testid="open-order-notice"><Notice kind="success">
    {monthDayLabel(deliveryDate)} 배송 주문이 이미 있습니다({openOrder.lines.length}품목{openOrder.authorLabel ? ` · ${openOrder.authorLabel}` : ""}). 담은 품목은 이 주문에 합쳐집니다.
    {openOrder.status === "received" && " 유통사가 이미 확인한 주문이라 추가하면 재확인을 요청합니다."}
  </Notice></section> : null;
  const cutoff = data?.orderCutoffGuidance && store?.canOrder && deliveryReady && pricesVisible && guidanceNow !== null
    ? orderCutoffGuidance(deliveryDate, store.policy, new Date(guidanceNow)) : null;
  const confirmingAfterCutoff = cutoff?.open === false && Boolean(retryKey.current);
  const productCutoffPassed = (line: Product) => Boolean(line.productCutoff && guidanceNow !== null && Date.parse(line.productCutoff.cutoffAtKst) <= guidanceNow);
  const productCutoffLabel = (line: Product) => {
    if (!line.productCutoff) return "";
    if (!productCutoffPassed(line)) return productCutoffText(line.productCutoff);
    const next = guidanceNow !== null && store?.deliveryDays ? nextOrderableDate(line.productCutoff, store.deliveryDays, guidanceNow) : null;
    return next ? `마감 지남 — 다음 배송일로 · 다음 가능 배송일 ${monthDayLabel(next)}` : "마감 지남 — 다음 배송일로";
  };
  const preferences = new Map(data?.preferences.map((item) => [item.productId, item]) ?? []);
  // 12/15 대표: 최근 남긴 품목·배송 요청사항을 뱃지로 다시 고른다.
  const recentDelivery = recentDeliveryRequests(data?.orders ?? []);
  const recentLineFor = recentLineRequests(data?.orders ?? []);
  const recentDeliveryChips = recentDelivery.length ? <div aria-label="최근 배송 요청사항" className="flex flex-wrap items-center gap-2" role="group">
    <span className="text-xs font-semibold text-slate-600">최근</span>
    {recentDelivery.map((text) => <Chip disabled={busy} key={text} selected={memo.trim() === text}
      onClick={() => { setMemo(memo.trim() === text ? "" : text.slice(0, 400)); retryKey.current = null; }}>{text.length > 24 ? `${text.slice(0, 24)}…` : text}</Chip>)}
  </div> : null;
  const fixedBoardProducts = Array.from(new Map((store?.lines ?? []).map(line => [line.productId, line])).values());
  const serverFixedBoardIds = data?.fixedOrderBoardEnabled ? data.preferences
    .filter((item) => item.sortOrder !== null && item.sortOrder !== undefined)
    .sort((a, b) => a.sortOrder! - b.sortOrder!)
    .map((item) => item.productId) : [];
  const fixedBoardItems = fixedBoardIds.flatMap(productId => {
    const line = fixedBoardProducts.find(item => item.productId === productId);
    const preference = preferences.get(productId);
    return line ? [{ line, defaultQuantity: preference?.defaultQuantity ?? null, hidden: preference?.isHidden === true }] : [];
  });
  const visibleFixedBoardItems = fixedBoardItems.filter(item => !item.hidden);
  const fixedDefaults = visibleFixedBoardItems.filter((item): item is typeof item & { defaultQuantity: number } => item.defaultQuantity !== null);
  const serverFixedBoardKey = serverFixedBoardIds.join(",");
  useEffect(() => {
    setFixedBoardIds(serverFixedBoardIds);
    setFixedBoardCandidate("");
    fixedBoardRequest.current += 1;
    setFixedBoardSaving(false);
  }, [token, data?.fixedOrderBoardEnabled, serverFixedBoardKey]);
  const recentOrders = data?.orders.slice(0, 5) ?? [];
  const orderFrequency = new Map<string, number>();
  const recentOrderAt = new Map<string, string>();
  for (const order of data?.orders ?? []) for (const line of order.lines)
    if (order.status !== "cancelled") {
      orderFrequency.set(line.product_id, (orderFrequency.get(line.product_id) ?? 0) + line.quantity);
      const previous = recentOrderAt.get(line.product_id);
      if (!previous || Date.parse(order.submittedAt) > Date.parse(previous)) recentOrderAt.set(line.product_id, order.submittedAt);
    }
  const recentOrderDate = (line: Product) => {
    const submittedAt = recentOrderAt.get(line.productId);
    return submittedAt ? kstDay(submittedAt) : null;
  };
  // 12/21 대표: "최근 12/18 · 3박스" — 언제 얼마나 주문했는지 품목마다 보인다(새 매장 화면).
  const recentOrderMarks = buildRecentOrderIndex(data?.orders ?? []);
  const recentOrderOf = (line: Product) => {
    const mark = homeV2 ? recentOrderMarks.get(line.productId) : undefined;
    return mark ? { label: recentOrderBadgeLabel(mark, line.unit), quantity: mark.quantity } : null;
  };
  const recentOrderLabel = (line: Product) => recentOrderOf(line)?.label ?? null;
  const categoryPaths = catalogMode && catalogCategories
    ? catalogCategories.flatMap(([path, count]) => Array.from({ length: count }, () => path))
    : store?.lines.map((line) => line.category ?? "") ?? [];
  const hasPriceDirections = pricesReady && Boolean(store?.priceAvailable && store.lines.some(line => publicSalesPriceDirection(line.salesPriceDirection)));
  const changedPrices = hasPriceDirections ? store?.lines.filter((line) => !preferences.get(line.productId)?.isHidden &&
    (line.salesPriceDirection === "up" || line.salesPriceDirection === "down")) ?? [] : [];
  const query = documentQuery.trim().toLocaleLowerCase("ko-KR");
  const mineView = bundlesEnabled && orderSource === "mine" && !catalogMode;
  const recipeView = recipesEnabled && orderSource === "recipe" && !catalogMode;
  // 같은 품목에 행사 줄이 있으면 일반 줄을 우선(행사 줄만 있으면 그 줄).
  const recipeProducts = Array.from(new Map([...(store?.lines ?? [])].sort((a, b) => Number(!a.promotionId) - Number(!b.promotionId)).map(line => [line.productId,
    { productId: line.productId, name: line.name, spec: line.spec, unit: line.unit,
      unitPrice: line.isMarketPrice || line.unitPrice === null ? null : storeLineInclusive({ unitPrice: line.unitPrice, taxType: line.taxType, priceIncludesTax: line.priceIncludesTax }, 1) }])).values());
  const categoryProducts = (store?.lines.filter((line) => {
    const preference = preferences.get(line.productId);
    const matchesView = productView === "recent" ? false : productView === "complete" ? true : productView === "hidden" ? preference?.isHidden === true :
      productView === "favorites" ? preference?.isFavorite === true && !preference.isHidden :
      productView === "frequent" ? orderFrequency.has(line.productId) && !preference?.isHidden :
        !preference?.isHidden || (cart[line.key] ?? 0) > 0;
    const matchesQuery = catalogMode || !query || [line.name, line.brand, line.spec, line.unit].some(value => value.toLocaleLowerCase("ko-KR").includes(query));
    return matchesView && matchesQuery && (!catalogMode || shownIds.includes(line.productId)) && storeCategoryMatches(line.category, category) &&
      (!badgeFilter || (line.badge ?? "").includes(badgeFilter)) &&
      (!priceChangesOnly || line.salesPriceDirection === "up" || line.salesPriceDirection === "down");
  }) ?? []).sort((a, b) => {
    if (productView === "frequent") {
      const frequency = (orderFrequency.get(b.productId) ?? 0) - (orderFrequency.get(a.productId) ?? 0);
      if (frequency) return frequency;
    }
    if (sortBy === "price" && (a.unitPrice === null || b.unitPrice === null)) {
      return Number(a.unitPrice === null) - Number(b.unitPrice === null);
    }
    const order = sortBy === "price" ? a.unitPrice! - b.unitPrice! : a.name.localeCompare(b.name, "ko");
    return ascending ? order : -order;
  });
  // 내 묶음: 점주가 정한 순서 그대로(정렬·분류 칩 대신). 검색어는 그대로 적용.
  const visibleProducts = mineView
    ? linesForBundle((store?.lines ?? []).filter(line => !query || [line.name, line.brand, line.spec, line.unit].some(value => value.toLocaleLowerCase("ko-KR").includes(query))), bundles, bundleName)
    : categoryProducts;
  useEffect(() => {
    if (query && category !== "전체" && visibleProducts.length === 0) setCategory("전체");
  }, [category, query, visibleProducts.length]);
  const selected = store?.lines.filter((line) => (cart[line.key] ?? 0) > 0) ?? [];
  const productCutoffBlocked = selected.some(productCutoffPassed);
  // OPS-31: 가격은 새 배송일 응답으로만 갱신한다. 수정·응답 유실 재시도는 원주문 날짜를 유지한다.
  const nextCartDay = tab === "order" && checkoutStep !== "complete" && !editing && !busy && !pendingRequests &&
    cutoff && guidanceNow !== null && store?.deliveryDays && (!cutoff.open || productCutoffBlocked)
    ? nextCartDeliveryDate(deliveryDate, store.deliveryDays, store.policy, selected, guidanceNow) : null;
  useEffect(() => {
    if (!nextCartDay || retryKey.current) return;
    void load(nextCartDay, 1, deliveryDate).catch(() => undefined);
  }, [deliveryDate, load, nextCartDay]);
  let summary: ReturnType<typeof summarizeOrder> | null = null;
  try {
    if (store && selected.length) summary = summarizeOrder(selected.map((line) => ({
      productId: line.productId, quantity: cart[line.key],
      unitPrice: line.unitPrice, taxType: line.taxType,
      priceIncludesTax: line.priceIncludesTax,
    })), store.policy.weekdays.length ? store.policy : { ...store.policy, weekdays: [0, 1, 2, 3, 4, 5, 6] });
  } catch { /* The server returns a field-level order error on submission. */ }
  // CX-145 P1-1: 날짜 상태는 서버가 준 deliveryDays를 쓴다. 서버가 안 준 경우(예전 응답·시험 데이터)만 같은 도메인 함수로 계산한다.
  const dayRule = (day: string): { ok: true } | { ok: false; reason: "weekday" | "holiday" | "cutoff" | "range" } => {
    if (store?.deliveryDays) {
      const found = store.deliveryDays.find(item => item.date === day);
      return !found ? { ok: false, reason: "range" } : found.ok ? { ok: true } : { ok: false, reason: found.reason ?? "cutoff" };
    }
    return store && store.policy.weekdays.length ? deliveryDayState(day, store.policy, new Date(0), 1e6) : { ok: false, reason: "weekday" };
  };
  const confirmationDayState = deliveryDate ? dayRule(deliveryDate) : null;
  const nearbyDeliveryDays = store?.deliveryDays?.filter(item => item.ok).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4) ?? [];
  const dayStateFor = (day: string) => { const state = dayRule(day); return state.ok ? state : { ok: false as const, reason: DELIVERY_REASON_LABEL[state.reason] }; };
  const promotionState = (line: Product): PromotionAvailability | null => data?.promotionAvailability && line.promotionId
    ? data.promotionAvailability[line.promotionId] ?? { state: "unavailable" } : null;
  const maxQuantity = (line: Product) => {
    const state = promotionState(line);
    if (state && !editing) return state.state === "known" ? Math.min(100000, state.remaining ?? 100000, state.storeLimit ?? 100000) : 0;
    return Math.max(0, Math.min(100000, line.maximumQuantity ?? 100000, line.remaining ?? 100000));
  };
  const promotionBlocked = !editing && !retryKey.current && selected.some(line => promotionState(line) && (cart[line.key] ?? 0) > maxQuantity(line));
  const confirmingPromotion = Boolean(retryKey.current && selected.some(line => promotionState(line)));
  const soldOutMessage = "품절된 품목입니다. 유통사가 판매를 다시 열면 담을 수 있습니다.";
  function changeQuantity(line: Product, delta: number) {
    if (delta > 0 && line.soldOut) { setMessage(soldOutMessage); return; }
    if (delta > 0 && productCutoffPassed(line)) { setMessage("마감이 지난 품목입니다. 다음 배송일을 선택해 주세요."); return; }
    if (promotionState(line)) {
      const current = cart[line.key] ?? 0;
      if (delta > 0 && current >= maxQuantity(line)) return;
      setQuantity(line, Math.max(0, current + delta));
      return;
    }
    retryKey.current = null;
    setCart(old => ({ ...old, [line.key]: Math.max(0, Math.min(maxQuantity(line), (old[line.key] || 0) + delta)) }));
  }
  function setQuantity(line: Product, value: number | null) {
    if (busy) return;
    if ((value ?? 0) > (cart[line.key] ?? 0) && line.soldOut) { setMessage(soldOutMessage); return; }
    if ((value ?? 0) > (cart[line.key] ?? 0) && productCutoffPassed(line)) { setMessage("마감이 지난 품목입니다. 다음 배송일을 선택해 주세요."); return; }
    if (value !== null && !hasOrderQuantityPrecision(value)) {
      setMessage("수량은 소수 셋째 자리까지 입력해 주세요.");
      return;
    }
    if (promotionState(line)) {
      const current = cart[line.key] ?? 0, next = Math.max(0, value ?? 0);
      if (next === current) return;
      if (next > current && next > maxQuantity(line)) { setMessage("행사 잔량과 매장당 총 한도를 확인해 주세요. 기존 주문도 한도에 포함됩니다."); return; }
      retryKey.current = null;
      setCart(old => ({ ...old, [line.key]: next }));
      return;
    }
    retryKey.current = null;
    setCart(old => ({ ...old, [line.key]: Math.max(0, Math.min(maxQuantity(line), value ?? 0)) }));
  }
  async function saveBundles(next: StoreOrderBundle[]) {
    setBundleSaving(true);
    try {
      const response = await fetch("/api/storefront/bundles", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, bundles: next }) });
      const result = await response.json().catch(() => null) as { bundles?: StoreOrderBundle[]; message?: string } | null;
      if (!response.ok || !result?.bundles) { setMessage(result?.message ?? "내 묶음을 저장하지 못했습니다."); return false; }
      setBundles(result.bundles);
      if (bundleName !== null && !result.bundles.some(bundle => bundle.name === bundleName)) setBundleName(null);
      setMessage("내 묶음을 저장했습니다.");
      return true;
    } catch { setMessage("내 묶음을 저장하지 못했습니다."); return false; }
    finally { setBundleSaving(false); }
  }
  async function saveRecipes(next: StoreOrderRecipe[]) {
    setRecipeSaving(true);
    try {
      const response = await fetch("/api/storefront/recipes", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, recipes: next }) });
      const result = await response.json().catch(() => null) as { recipes?: StoreOrderRecipe[]; message?: string } | null;
      if (!response.ok || !result?.recipes) { setMessage(result?.message ?? "레시피를 저장하지 못했습니다."); return false; }
      setRecipes(result.recipes);
      setMessage("레시피를 저장했습니다.");
      return true;
    } catch { setMessage("레시피를 저장하지 못했습니다."); return false; }
    finally { setRecipeSaving(false); }
  }
  // 레시피 담기: 이미 담은 수량에 더한다. 같은 품목의 행사 줄이 있어도 일반 줄에 담는다.
  function addRecipeLines(lines: Array<{ productId: string; quantity: number }>) {
    let added = 0;
    for (const item of lines) {
      const line = store?.lines.find(candidate => candidate.productId === item.productId && !candidate.promotionId) ?? store?.lines.find(candidate => candidate.productId === item.productId);
      if (!line || line.soldOut) continue;
      setQuantity(line, Math.round(((cart[line.key] ?? 0) + item.quantity) * 1000) / 1000);
      added += 1;
    }
    setRecipeToast(added ? `레시피 재료 ${added}품목을 장바구니에 담았습니다.` : "");
    setMessage(added ? "" : "지금 담을 수 있는 재료가 없습니다.");
  }
  // 12/21 대표: 장바구니 비우기. 이미 접수된 주문(같은 배송일 열린 주문)은 건드리지 않고 새로 담은 품목만 뺀다.
  async function clearCart(count: number) {
    if (busy || !count) return;
    if (!(await confirm({ title: "장바구니 비우기", body: `담은 품목 ${count}개를 모두 뺍니다. 품목별 요청 메모도 함께 지워집니다.`, confirmLabel: "비우기" }))) return;
    retryKey.current = null;
    setCart({});
    setLineMemos({});
  }
  function addFixedDefaults() {
    for (const item of fixedDefaults) setQuantity(item.line, item.defaultQuantity);
    setCategory("전체");
    setProductView("all");
    setTab("order");
  }
  async function changePreference(productId: string, key: "isFavorite" | "isHidden") {
    const current = preferences.get(productId) ?? {
      productId, isFavorite: false, isHidden: false, willNotOrder: false,
    };
    const updated = { ...current, [key]: !current[key] };
    setBusy(true); setMessage("");
    try {
      const response = await fetch(endpoint, { method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, ...updated }) });
      const result = await response.json() as { message?: string; orderDocumentStatus?: "confirmed" | "failed" };
      if (!response.ok) throw new Error(result.message || "품목 설정을 저장하지 못했습니다.");
      setData((old) => old ? { ...old, preferences: [
        ...old.preferences.filter((item) => item.productId !== productId), updated,
      ] } : old);
      if (updated.isHidden) {
        setCart((old) => Object.fromEntries(Object.entries(old).filter(([key]) =>
          !key.startsWith(`${productId}:`))));
        retryKey.current = null;
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : "품목 설정을 저장하지 못했습니다."); }
    finally { setBusy(false); }
  }
  async function saveFixedBoard(nextIds: string[]) {
    if (!data?.fixedOrderBoardEnabled || fixedBoardSaving) return;
    const previous = fixedBoardIds;
    const request = ++fixedBoardRequest.current;
    setFixedBoardIds(nextIds);
    setFixedBoardCandidate("");
    setFixedBoardSaving(true);
    setMessage("");
    try {
      const response = await fetch("/api/storefront/fixed-board", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, productIds: nextIds }) });
      const result = await response.json() as { productIds?: string[]; message?: string };
      if (!response.ok) throw new Error(result.message?.replaceAll("고정 발주판", "주문판") || "주문판을 저장하지 못했습니다.");
      if (request === fixedBoardRequest.current) setFixedBoardIds(result.productIds ?? nextIds);
    } catch (error) {
      if (request === fixedBoardRequest.current) {
        setFixedBoardIds(previous);
        setMessage(error instanceof Error ? error.message : "주문판을 저장하지 못했습니다.");
      }
    } finally {
      if (request === fixedBoardRequest.current) setFixedBoardSaving(false);
    }
  }
  function fromOrder(order: Order, edit: boolean) {
    if (!pricesReady || !store?.priceAvailable || !store.canOrder || busy) return;
    const available = new Set(store?.lines.filter(line => !productCutoffPassed(line)).map((line) => line.key) ?? []);
    const copied = order.lines.filter((line) => available.has(`${line.product_id}:${line.promotion_id ?? ""}`));
    const missing = order.lines.length - copied.length;
    if (edit && missing) {
      setMessage(`현재 문서에서 ${missing}개 품목을 찾을 수 없어 이 주문을 수정할 수 없습니다. 담당자에게 문의해 주세요.`);
      return;
    }
    if (!copied.length) {
      setMessage("지금 다시 담을 수 있는 품목이 없습니다.");
      return;
    }
    setReorderId(null);
    setCart(Object.fromEntries(copied.map((line) => [
      `${line.product_id}:${line.promotion_id ?? ""}`, Number(line.quantity),
    ])));
    setCheckoutStep("order");
    setCartOpen(false);
    const day = edit ? order.deliveryDate || undefined : store?.nextDeliveryDate || undefined;
    setDeliveryDate(day || store?.selectedDeliveryDate || "");
    void load(day).catch(() => setMessage("현재 주문 가격을 불러오지 못했습니다."));
    const split = splitOrderMemo(edit ? order.requestMemo : "");
    setMemo(split.delivery); setProductInquiry(split.inquiry);
    setEditing(edit ? { id: order.id, revision: order.revision } : null);
    retryKey.current = null;
    navigateTab("order");
    setCategory("전체"); setProductView("all"); setPriceChangesOnly(false);
    setMessage(`${edit ? "마감 전 주문을 수정합니다." : "지난 품목을 담았습니다."} 현재 가격을 다시 확인해 주세요.${
      missing ? ` 현재 문서에 없는 품목 ${missing}개는 담지 않았습니다.` : ""}`);
  }
  function lineRequestsOf(lines: Product[]) {
    return lines.flatMap((line) => (lineMemos[line.key]?.trim() ? [{ productId: line.productId, promotionId: line.promotionId, memo: lineMemos[line.key].trim() }] : []));
  }
  async function retryLineRequests() {
    if (!pendingRequests || busy) return;
    setBusy(true);
    try {
      const response = await fetch("/api/storefront/line-requests", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, orderId: pendingRequests.orderId, expectedRevision: pendingRequests.revision, lineRequests: pendingRequests.requests }) });
      const result = await response.json().catch(() => null) as { message?: string } | null;
      if (!response.ok) throw new Error(result?.message || "요청사항을 저장하지 못했습니다.");
      setPendingRequests(null);
      setMessage("품목 요청사항을 저장했습니다.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "요청사항을 저장하지 못했습니다."); }
    finally { setBusy(false); }
  }
  async function submit() {
    if (submitting.current || !store || !deliveryReady || !pricesReady || !summary?.canSubmit || !deliveryDate || !store.canOrder) return;
    if (promotionBlocked) { setMessage("행사 잔량을 다시 확인하고 담은 수량을 조정해 주세요."); return; }
    if (productCutoffBlocked) { setMessage("마감이 지난 품목이 있습니다. 빼거나 다음 배송일을 선택해 주세요."); return; }
    if (data?.orderCutoffGuidance && !retryKey.current) {
      const clock = guidanceClock.current;
      if (!clock) { setMessage("마감 정보를 다시 불러온 뒤 주문해 주세요."); return; }
      const current = orderCutoffGuidance(deliveryDate, store.policy, new Date(clock.serverNow + performance.now() - clock.receivedAt));
      if (!current.open) { setGuidanceNow(clock.serverNow + performance.now() - clock.receivedAt); setMessage(current.message); return; }
    }
    submitting.current = true;
    setBusy(true); setMessage("");
    if (!retryKey.current) retryKey.current = crypto.randomUUID();
    try {
      const response = await fetch(endpoint, { method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, deliveryDate, memo: composeOrderMemo(memo, productInquiry), idempotencyKey: retryKey.current,
          orderId: editing?.id ?? null, expectedRevision: editing?.revision ?? null,
          lines: selected.map((line) => ({ productId: line.productId,
            promotionId: line.promotionId, quantity: cart[line.key] })),
          ...(data?.lineRequestsEnabled ? { lineRequests: lineRequestsOf(selected) } : {}) }) });
      const result = await response.json() as { message?: string; orderDocumentStatus?: "confirmed" | "failed"; sharedCartClear?: "cleared" | "failed"; result?: { id?: string; merged?: boolean; previousLineCount?: number; lineCount?: number; reopened?: boolean } };
      const merged: MergeInfo | undefined = result.result?.merged ? { before: result.result.previousLineCount ?? 0, after: result.result.lineCount ?? 0, reopened: result.result.reopened === true } : undefined;
      if (!response.ok) {
        if (response.status === 403 && /권한.*변경/.test(result.message || "")) setMemberAccessChanged(true);
        throw new Error(result.message || "주문을 저장하지 못했습니다.");
      }
      if (data?.mobileOrderPages && !desktop) {
        setCompletedOrder({ id: result.result?.id ?? "", deliveryDate, merged });
        setCheckoutStep("complete");
      } else setTab("history");
      const placedAs = result as { lineRequests?: "saved" | "failed"; result?: { id?: string; revision?: number } };
      if (data?.lineRequestsEnabled && placedAs.lineRequests === "failed" && placedAs.result?.id && Number.isSafeInteger(placedAs.result.revision))
        setPendingRequests({ orderId: placedAs.result.id, revision: Number(placedAs.result.revision), requests: lineRequestsOf(selected) });
      setLineMemos({});
      retryKey.current = null; setCart({}); setEditing(null); setMemo(""); setProductInquiry("");
      setCartOpen(false);
      try {
        await load(undefined, 1);
        setMessage(result.sharedCartClear === "failed"
          ? "주문은 저장됐지만 공용 장바구니를 비우지 못했습니다. 이미 주문된 품목을 확인해 주세요."
          : result.orderDocumentStatus === "failed"
          ? "주문은 저장됐습니다. 전표 연결은 유통사에 확인해 주세요."
          : merged ? mergeMessage(merged) : "주문을 받았습니다. 주문 내역에서 확인해 주세요.");
      } catch {
        setMessage("주문은 저장됐습니다. 내역을 불러오지 못했으니 화면을 새로고침해 확인해 주세요.");
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : "주문을 저장하지 못했습니다."); }
    finally { submitting.current = false; setBusy(false); }
  }
  const retryLoad = <div className="space-y-2 rounded border p-3 text-sm" aria-live="polite">
    <p>{loading ? "선택한 배송일의 가격을 확인 중입니다." : loadError || "배송일을 선택해 주세요."}</p>
    {loadError && token ? <Button disabled={loading || busy} size="touch" variant="outline" onClick={() => void load(deliveryDate || undefined).catch(() => undefined)}>다시 불러오기</Button> : null}
  </div>;
  if (preview) {
    if (loadError) return retryLoad;
    if (!store || loading) return <LoadingState bare label="받은 문서를 불러오는 중입니다." />;
    return <section aria-label="받은 문서" className="space-y-3 rounded border bg-white p-4">
      <h3 className="text-lg font-semibold">{store.title}</h3>
      <p className="text-sm text-slate-600">{store.companyName} · 게시 버전 {store.version} · {store.validUntil}까지</p>
      {!pricesVisible && <p role="status">현재 판매가를 확인할 수 없습니다. 발행 회사에 문의해 주세요.</p>}
      {store.lines.length ? <ul className="divide-y">{store.lines.map(line =>
        <li className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-3 text-sm" key={line.key}>
          <div className="min-w-0 break-words"><strong>{line.name}</strong><p>{[line.spec, line.unit].filter(Boolean).join(" · ")}</p></div>
          {pricesVisible && <span>{line.isMarketPrice ? "시가" : line.unitPrice === null ? "—" : won(storePriceView({ unitPrice: line.unitPrice, taxType: line.taxType, priceIncludesTax: line.priceIncludesTax }).inclusive)}</span>}
        </li>)}</ul> : <EmptyState bare message="표시할 품목이 없습니다." />}
      {store.canOrder && <Link className="maju-button-primary inline-flex min-h-11 items-center" href={`/store?view=order#${token}`}>이 단가표로 주문하기</Link>}
    </section>;
  }
  if (!store) return <main className="mx-auto max-w-6xl space-y-4 p-5">{portal}{storeLogin && <StoreKakaoLoginPanel access={storeLogin} />}{costAccess && <div id="store-costs"><h2 className="text-lg font-semibold">매장 원가관리</h2><StoreCostPanel access={costAccess} /></div>}{token ? retryLoad : !portal ? <p role="status">주문 링크 또는 담당자에게 받은 매장 전용 주소를 열어 주세요.</p> : null}</main>;
  const receiptOrder = completedOrder?.id ? data?.orders.find(order => order.id === completedOrder.id) : undefined;
  const mobileOrder = data?.mobileOrderPages === true && !desktop && tab === "order" && !showCatalog;
  const today = kstDateTime(new Date()).date;
  // R32 FO-1: 모바일 주문 페이지에서만 새 첫 주문 화면을 쓴다(플래그 꺼짐·PC는 기존 화면 그대로).
  const firstOrderV2 = mobileOrder && data?.firstOrderV2Enabled === true && checkoutStep === "order" && !catalogMode;
  const fixedBoardCard = visibleFixedBoardItems.length > 0 && <section aria-label="고정 품목" className="space-y-3 rounded border border-teal-200 bg-teal-50 p-3">
          <div><h2 className="font-semibold">고정 품목</h2><p className="text-sm text-slate-600">이 매장에 지정된 품목입니다. 기본 수량은 담기 전까지 장바구니에 반영되지 않습니다.</p></div>
          <ol className="space-y-1 text-sm">{visibleFixedBoardItems.slice(0, 5).map(({ line, defaultQuantity }) => <li className="flex justify-between gap-3" key={line.productId}>
            <span className="min-w-0 break-words">{line.name} · {[line.spec, line.unit].filter(Boolean).join(" · ")}</span>
            <span className="shrink-0 text-slate-600">{defaultQuantity === null ? "수량 직접 입력" : `기본 ${defaultQuantity}${line.unit}`}</span>
          </li>)}</ol>
          {visibleFixedBoardItems.length > 5 && <p className="text-xs text-slate-600">외 {visibleFixedBoardItems.length - 5}품목</p>}
          {fixedDefaults.length > 0 ? <Button disabled={busy || !pricesReady || !store.canOrder} onClick={addFixedDefaults} type="button">기본 수량 담기</Button>
            : <Button onClick={() => { setCategory("전체"); setProductView("all"); setTab("order"); }} type="button">고정 품목 주문하기</Button>}
        </section>;
  const todayDelivery = data?.orders.find((order) => order.deliveryDate === today && order.status !== "cancelled");
  // 현재 주문 링크에 허용된 주문만 사용한다. 누락된 경우 최근 주문으로 대체하지 않는다.
  const reorderTarget = reorderId ? data?.orders.find(order => order.id === reorderId) : null;
  const lastOrder = data?.orders.find((order) => order.status === "delivered") ?? data?.orders.find((order) => order.status !== "cancelled");
  const quantityStepperEnabled = data?.quantityStepperEnabled === true;
  const legacyMobileOrder = data?.mobileCommon === true && !data.mobileOrderPages && !desktop && tab === "order" && !showCatalog;
  const promotionInfo = (line: Product, retry = true) => {
    const state = pricesVisible && promotionState(line);
    return state ? <StorefrontPromotionAvailability availability={state} unit={line.unit} busy={busy || loading}
      onRetry={retry ? () => void load(deliveryDate || undefined).catch(() => undefined) : undefined} /> : null;
  };
  const messagePanel = (message || pendingRequests || (dateNotice && tab === "order")) && <div role="status" className="mx-4 mt-3 space-y-2 rounded border p-3 text-sm">
        {dateNotice && tab === "order" && <p>{dateNotice}</p>}
        {message && <p>{message}</p>}
        {pendingRequests && <><p className="text-amber-800">주문은 저장됐지만 품목 요청사항은 저장하지 못했습니다.</p><Button variant="outline" className="min-h-[44px]" disabled={busy} onClick={() => void retryLineRequests()}>요청사항만 다시 저장</Button></>}
        {memberAccessChanged && <Button variant="outline" className="min-h-[44px]" disabled={busy || loading}
          onClick={() => void load(deliveryDate || undefined).catch(() => undefined)}>로그인 상태 다시 확인</Button>}
      </div>;
  const cutoffNotice = cutoff && <section aria-label="주문 마감 안내"><Notice kind={cutoff.open ? "success" : "error"}>
    <span className="block">{store.companyName} · {cutoff.label}</span>
    <span className="block">{confirmingAfterCutoff ? "새 주문은 마감됐습니다. 이미 보낸 주문의 결과를 확인해 주세요." : cutoff.message}</span>
  </Notice></section>;
  const submitBlocked = infoMissing.length > 0 || !deliveryReady || !pricesReady || !store.canOrder || busy || !summary?.canSubmit || promotionBlocked || productCutoffBlocked || (cutoff?.open === false && !confirmingAfterCutoff);
  const sharedCartNotice = data?.sharedCartEnabled && <section className="rounded border border-teal-200 bg-teal-50 p-2 text-sm" aria-label="공용 장바구니 안내">
      <p className="font-semibold">매장 구성원이 함께 쓰는 장바구니</p>
      <p className="text-xs text-slate-600">다른 구성원의 변경 사항을 15초마다 확인합니다.</p>
      {selected.some(line => sharedLines[line.key]?.updatedByName) && <ul className="mt-1 space-y-1">{selected.flatMap(line => {
        const shared = sharedLines[line.key];
        return shared?.updatedByName ? [<li className="text-xs" key={line.key}>{line.name} · {shared.updatedByName} · {relativeCartTime(shared.updatedAt)}</li>] : [];
      })}</ul>}
    </section>;
  // OPS-41: 권한·배송일이 확인된 이번 매장 목록 안에서만 찾는다. 공유 장바구니는 두 품목을 원자적으로 교체할 수 없다.
  const alternatives = store.canOrder && pricesReady && deliveryReady && cutoff?.open !== false && !editing && !data?.sharedCartEnabled && !pendingRequests
    ? selected.filter(line => line.soldOut && line.category.trim() && line.unit.trim()).map(line => {
      const quantity = cart[line.key];
      const candidates = store.lines.filter(item => item.productId !== line.productId && !item.promotionId &&
        !item.soldOut && !productCutoffPassed(item) && (!item.endsOn || item.endsOn >= deliveryDate) &&
        item.category === line.category && item.unit === line.unit && !preferences.get(item.productId)?.isHidden &&
        !cart[item.key] && !lineMemos[item.key] && (item.isMarketPrice || item.unitPrice !== null) &&
        maxQuantity(item) >= quantity).slice(0, 2);
      if (!candidates.length) return null;
      return <section key={line.key} aria-label={line.name + " 대체 후보"} className={storeCardClass}>
        <h3 className="break-words text-[15px] font-bold">{line.name} 품절 · 대체 품목</h3>
        <p className="mb-2 text-[13px] text-slate-600">규격을 확인하세요. 선택한 품목으로 {quantity}{line.unit}을 옮깁니다.</p>
        {candidates.map(item => <div key={item.key} className="flex items-center justify-between gap-2 border-t py-2">
          <div className="min-w-0 break-words text-[15px]">
            <p className="font-semibold">{item.name}</p>
            <p className="text-[13px] text-slate-600">{[item.brand, item.spec, item.unit].filter(Boolean).join(" · ")}</p>
            {pricesVisible && <strong>{item.isMarketPrice || item.unitPrice === null ? "시가" : won(storeLineInclusive({ unitPrice: item.unitPrice, taxType: item.taxType, priceIncludesTax: item.priceIncludesTax }, quantity))}</strong>}
          </div>
          <StoreButton className="shrink-0 px-3" variant="outline" aria-label={item.name + "로 바꾸기"} disabled={busy || Boolean(lineMemos[line.key]?.trim())}
            onClick={() => {
              retryKey.current = null;
              setCart(old => ({ ...old, [line.key]: 0, [item.key]: quantity }));
              setMessage(item.name + " 품목으로 바꿨습니다. 주문 전 수량과 금액을 확인해 주세요.");
            }}>바꾸기</StoreButton>
        </div>)}
        {lineMemos[line.key]?.trim() && <p className="text-sm">기존 품목 요청을 먼저 지워 주세요.</p>}
      </section>;
    }) : null;
  const cartContent = <>
    {sharedCartNotice}
      <p className="text-sm text-slate-600">{store.companyName}{!deliveryReady ? ` · ${blockGuide.headline}` : deliveryDate ? ` · 배송 ${deliveryDate}` : ""}</p>
      {((mobileOrder && checkoutStep === "confirm") || (legacyMobileOrder && cartOpen)) && cutoffNotice}
      {pricesVisible && selected.some(line => promotionState(line)) && <Button variant="outline" className="min-h-[52px]" disabled={busy || loading}
        onClick={() => void load(deliveryDate || undefined).catch(() => undefined)}>행사 잔량 다시 확인</Button>}
      {existingLines}
      {existingLines && selected.length > 0 && <p className="text-xs font-semibold text-slate-600">새로 담는 품목</p>}
      {alternatives}
      <StorefrontCartLines lines={selected} quantities={cart} pricesVisible={pricesVisible} busy={busy} stepperEnabled={quantityStepperEnabled} cutoffPassed={productCutoffPassed} onStep={changeQuantity} onRemove={line => setQuantity(line, 0)}
        extra={line => <>{line.endsOn && deliveryDate && line.endsOn < deliveryDate && <span className="block text-xs text-amber-800">행사는 {monthDayLabel(line.endsOn)}까지라 이 배송일에는 행사가가 적용되지 않을 수 있습니다.</span>}
          {line.productCutoff && <span className="block text-xs text-amber-800">{productCutoffLabel(line)}</span>}{promotionInfo(line)}
          {data?.lineRequestsEnabled && !editing ? <LineRequestField disabled={busy} name={line.name} onChange={(next) => setLineMemos((current) => ({ ...current, [line.key]: next }))} recent={recentLineFor(line.productId)} value={lineMemos[line.key] ?? ""} /> : null}</>} />
      {homeV2 && !editing && selected.length > 0 && <Button className="min-h-11 w-full text-rose-700" disabled={busy} onClick={() => void clearCart(selected.length)} type="button" variant="outline">
        <Trash2 aria-hidden="true" className="h-4 w-4" />장바구니 비우기</Button>}
      {recentDeliveryChips}
      <label className="block text-sm">배송 요청사항<textarea disabled={busy} className="mt-1 w-full rounded border p-2 text-base md:text-sm" maxLength={500}
        value={memo} onChange={(event) => { setMemo(event.target.value); retryKey.current = null; }} /></label>
      {pricesVisible && summary && <div className="rounded bg-slate-50 p-3 text-sm" data-testid="cart-summary">
        <p>과세 공급가액 {won(summary.taxableSupply)} · 면세 공급가액 {won(summary.exemptSupply)}</p>
        <p>부가세 {won(summary.tax)} · 배송비 {won(summary.deliveryFee)}</p>
        <p className="font-semibold">확정된 품목 합계 {mobileOrder || legacyMobileOrder ? <MoneyText value={summary.knownTotal} /> : won(summary.knownTotal)}</p>
        {summary.marketCount > 0 && <p className="text-amber-800">시세 품목 {summary.marketCount}개는 가격 확정 후 합계가 달라집니다.</p>}
        {summary.belowMinimum && <p className="text-amber-800">최소 주문금액 {won(store.policy.minimumAmount)} 미달</p>}
      </div>}
      {promotionBlocked && <p role="status">행사 잔량을 다시 확인하고 담은 수량을 조정해 주세요. 담은 수량은 유지됩니다.</p>}
      {productCutoffBlocked && <p role="status">마감 지남 — 품목을 빼거나 다음 배송일로 바꿔 주세요.</p>}
      {editing && selected.some(line => promotionState(line)) && <p>주문 수정은 기존 예약분을 포함해 서버에서 다시 확인합니다.</p>}
      {(() => {
        const dayState = deliveryReady && deliveryDate ? dayRule(deliveryDate) : null;
        const why = busy ? "" : infoMissing.length ? `배송 정보를 먼저 입력해 주세요 — 빠진 항목: ${infoMissing.map(item => item.label).join(", ")}` : !deliveryReady ? `${blockGuide.headline} — ${blockGuide.action === "address" ? "내 정보에서 배송지를 입력해 주세요." : "고객사에 문의해 주세요."}`
          : !deliveryDate ? "배송일을 골라 주세요."
          : dayState && !dayState.ok ? `선택한 배송일은 ${DELIVERY_REASON_LABEL[dayState.reason]}이라 주문할 수 없습니다. 다른 날을 골라 주세요.`
          : !pricesReady ? (loadError ? "배송일 가격을 확인하지 못해 주문할 수 없습니다. 위의 다시 불러오기를 눌러 주세요." : "선택한 배송일의 가격을 확인하는 중입니다.")
          : !store.canOrder ? "지금은 주문할 수 없습니다. 배송일이나 단가표 유효기간을 확인해 주세요."
          : !selected.length ? "품목을 담아 주세요."
          : !summary?.canSubmit ? (summary?.belowMinimum ? `최소 주문금액 ${won(store.policy.minimumAmount)} 이상 담아 주세요.` : "주문 금액을 확인해 주세요.")
          : promotionBlocked ? "행사 잔량이 부족합니다. 수량을 조정해 주세요." : productCutoffBlocked ? "마감이 지난 품목을 빼 주세요." : "";
        return why ? <p aria-live="polite" className={`text-sm ${!selected.length && why === "품목을 담아 주세요." ? "text-slate-600" : "text-amber-800"}`} data-testid="submit-disabled-reason">{why}</p> : null;
      })()}
      {infoMissing.length > 0 && memberScope && <Button className="min-h-[48px] w-full" onClick={() => setDeliverySheet(true)} type="button">배송 정보 먼저 입력</Button>}
      <Button disabled={submitBlocked} className="min-h-[48px] w-full"
        onClick={() => data?.mobileOrderPages && desktop ? setCheckoutStep("confirm") : void submit()}>{data?.mobileOrderPages && desktop ? "주문 확인으로" : busy ? "저장 중" : confirmingAfterCutoff || confirmingPromotion ? "이전 주문 결과 확인" : editing ? "수정 저장" : "후결제로 주문 신청"}</Button>
  </>;
  // 12/15 대표: 휴대폰(새 화면)에서는 장바구니가 아래에서 올라오는 주문서 — 품목·요청·배송일·배송지를 보고 그 자리에서 [주문 접수].
  const sheetOrder = mobileOrder && data?.mobileShellV2 === true;
  const sheetOpen = sheetOrder && checkoutStep === "cart";
  const orderSubmitBlocked = infoMissing.length > 0 || !deliveryReady || !confirmationDayState?.ok || !pricesReady || !summary?.canSubmit || busy || promotionBlocked || productCutoffBlocked;
  const sheetDelivery = sheetOrder && selected.length > 0 && store ? <section aria-label="배송" className="space-y-3 rounded border bg-white p-3 text-sm">
    {!deliveryReady ? <Notice kind="error">{deliveryEligibilityMessage(blockReason)}</Notice> : <>
      <p className="font-semibold">배송일 <strong className="text-base">{deliveryDate && dayRule(deliveryDate).ok ? `${monthDayLabel(deliveryDate)}(${weekdayLabel(deliveryDate)})` : "배송 가능일 확인 필요"}</strong></p>
      <p className="text-slate-600">{store.deliveryGuide ?? deliveryGuide(store.policy).text}</p>
      <div aria-label="가까운 배송 가능일" className="flex flex-wrap gap-2" role="group">
        {nearbyDeliveryDays.map(item => <Chip disabled={busy || loading} key={item.date} selected={deliveryDate === item.date}
          onClick={() => { setDeliveryDate(item.date); retryKey.current = null; void load(item.date).catch(() => undefined); }}>
          {monthDayLabel(item.date)}({weekdayLabel(item.date)})
        </Chip>)}
      </div>
      {store.deliveryDays && nearbyDeliveryDays.length === 0 && <Notice kind="error">지금은 주문할 수 있는 배송일이 없습니다. 배송 설정을 담당자에게 확인해 주세요.</Notice>}
      {confirmationDayState && !confirmationDayState.ok && <Notice kind="error">선택한 배송일은 {DELIVERY_REASON_LABEL[confirmationDayState.reason]}입니다. 다른 가능일을 골라 주세요.</Notice>}
    </>}
    <p><span className="font-semibold">배송지</span> {store.deliveryAddress || "배송지 입력이 필요합니다."}</p>
    {infoMissing.length > 0 && <Notice kind="error">배송 정보를 먼저 입력해 주세요 — 빠진 항목: {infoMissing.map(item => item.label).join(", ")}</Notice>}
    {infoMissing.length > 0 && memberScope && <Button className="min-h-12 w-full" onClick={() => setDeliverySheet(true)} type="button">배송 정보 입력</Button>}
    {cutoff && !cutoff.open ? <Notice kind="error">{cutoff.message}</Notice> : null}
  </section> : null;
  const placement = !preview && !memberAccessChanged && !loading && !loadError && data?.benefits?.length && data.companyId && data.storeAccountId
    ? { companyId: data.companyId, storeAccountId: data.storeAccountId, benefits: data.benefits }
    : undefined;
  const mobileCart = <>
    {sharedCartNotice}
    {existingLines}
    {existingLines && selected.length > 0 && <p className="text-sm font-semibold text-slate-600">새로 담는 품목</p>}
    {alternatives}
    {selected.length ? <ul className="divide-y rounded border bg-white px-3">{selected.map(line => <li className="space-y-2 py-3" key={line.key}>
      <div className="flex justify-between gap-3"><span>{line.name} · {line.unit}</span><strong>{!pricesVisible ? "가격 확인 필요" : line.isMarketPrice || line.unitPrice === null ? "시가" : won(storeLineInclusive({ unitPrice: line.unitPrice, taxType: line.taxType, priceIncludesTax: line.priceIncludesTax }, cart[line.key]))}</strong></div>
      <div className="flex items-center justify-end gap-2"><QuantityStepButton aria-label={`${line.name} 수량 줄이기`} className="rounded" onStep={() => changeQuantity(line, -1)} repeatEnabled={quantityStepperEnabled} variant="outline">−</QuantityStepButton>
        <span aria-label={`${line.name} 수량`} className="min-w-8 text-center">{cart[line.key]}</span>
        <QuantityStepButton aria-label={`${line.name} 수량 늘리기`} className="rounded" onStep={() => changeQuantity(line, 1)} repeatEnabled={quantityStepperEnabled} variant="outline">＋</QuantityStepButton>
        <IconActionButton action="delete" label={`${line.name} 빼기`} onClick={() => setQuantity(line, 0)} /></div>
      {data?.lineRequestsEnabled && !editing ? <LineRequestField disabled={busy} name={line.name} onChange={(next) => setLineMemos((current) => ({ ...current, [line.key]: next }))} recent={recentLineFor(line.productId)} value={lineMemos[line.key] ?? ""} /> : null}
    </li>)}</ul> : <EmptyState message="담은 품목이 없습니다." />}
    {homeV2 && !editing && selected.length > 0 && <Button className="min-h-11 w-full text-rose-700" disabled={busy} onClick={() => void clearCart(selected.length)} type="button" variant="outline">
      <Trash2 aria-hidden="true" className="h-4 w-4" />장바구니 비우기</Button>}
    {selected.length > 0 && <section aria-label="주문 요청" className="space-y-3 rounded border bg-white p-3">
      {recentDeliveryChips}
      <label className="block text-sm font-semibold">배송 요청사항
        <textarea className="maju-input mt-1 min-h-20 w-full py-2 font-normal" disabled={busy} maxLength={400} placeholder="예: 뒷문에 두세요, 7시 전 도착 부탁드려요"
          value={memo} onChange={(event) => { setMemo(event.target.value); retryKey.current = null; }} /></label>
      <label className="block text-sm font-semibold">신규 상품 문의
        <textarea className="maju-input mt-1 min-h-20 w-full py-2 font-normal" disabled={busy} maxLength={80} placeholder="찾는 상품이 없으면 적어 주세요 (예: 생크림 1L)"
          value={productInquiry} onChange={(event) => { setProductInquiry(event.target.value); retryKey.current = null; }} /></label>
    </section>}
    {sheetDelivery}
    {/* 12/15 대표: 장바구니가 길어도 품목 수·합계와 주문 버튼이 항상 보이게 아래에 붙인다. */}
    <div className="sticky bottom-0 -mx-4 space-y-2 border-t bg-white px-4 pb-1 pt-3" data-testid="cart-sticky-footer">
      <p className="flex items-baseline justify-between text-sm"><span>{selected.length}품목{summary?.marketCount ? ` · 시세 ${summary.marketCount}개 별도` : ""}</span>
        {pricesVisible && summary ? <strong className="text-lg">합계 <MoneyText value={summary.knownTotal} /></strong> : null}</p>
      {sheetOrder
        ? <Button className="min-h-12 w-full" disabled={!selected.length || orderSubmitBlocked} onClick={() => void submit()} type="button">{busy ? "접수 중" : "주문 접수"}</Button>
        : <Button className="min-h-12 w-full" disabled={!selected.length} onClick={() => setCheckoutStep("confirm")} type="button">주문 확인으로</Button>}
    </div>
  </>;
  const compactHeader = data?.homeV2 && !(mobileOrder || legacyMobileOrder);
  const hideOrderTitle = compactHeader && tab === "order";
  return <main className={`mx-auto min-h-dvh w-full bg-white pb-24 text-slate-900 md:bg-slate-50 md:pb-28 ${tab === "order" ? "max-w-[1600px]" : "max-w-6xl"}`}>
    {tab === "order" && recipeToast && <Toast onDismiss={() => setRecipeToast("")}>{recipeToast}</Toast>}
    {!firstOrderV2 && (!hideOrderTitle || store.notice || !store.priceAvailable || data?.catalogPriceVisible === false) && <header className="sticky top-0 z-10 border-b bg-white p-4 md:relative md:mx-4 md:mt-4 md:rounded-lg md:border md:px-6">
      {(mobileOrder || legacyMobileOrder) && <Button className="min-h-11 text-sm" size="inline" variant="link" type="button"
        onClick={() => legacyMobileOrder ? (setCartOpen(false), navigateTab("home")) : checkoutStep === "order" ? navigateTab("home") : setCheckoutStep(checkoutStep === "confirm" ? "cart" : "order")}>
        {legacyMobileOrder || checkoutStep === "order" ? "매장 홈으로" : "이전 단계"}</Button>}
      {compactHeader ? !hideOrderTitle && <>
        <h1 className="text-lg font-semibold">{store.customerName}</h1>
        <p className="text-xs text-slate-600">{store.companyName}에서 주문</p>
      </> : <>
      <p className="text-xs text-slate-600">{store.companyName}<span className="md:hidden"> · {store.customerName}</span></p>
      <h1 className="text-lg font-semibold"><span className="hidden md:inline">{store.title}</span><span className="md:hidden">{mobileOrder
        ? { order: "주문", cart: data?.mobileShellV2 ? "주문" : "장바구니", confirm: "주문 확인", complete: "접수 완료" }[checkoutStep]
        : store.title}</span></h1>
      <h2 className="hidden text-lg font-semibold text-slate-900 md:block">{store.customerName}</h2>
      <p className="hidden text-sm text-slate-600 md:block" data-testid="store-screen-name">{{ home: "홈", order: "주문", history: "주문 내역", data: "데이터", info: "매장 정보" }[tab]}</p>
      </>}
      {store.notice && <p className="mt-2 rounded bg-teal-50 p-2 text-sm">{store.notice}</p>}
      {!store.priceAvailable && <p className="mt-2 rounded bg-amber-50 p-2 text-sm">문서 유효기간이 지났습니다. 품목은 볼 수 있지만 가격과 주문은 잠시 숨겼습니다.</p>}
      {store.priceAvailable && data?.catalogPriceVisible === false && <p className="mt-2 rounded bg-amber-50 p-2 text-sm">이 매장은 상품 단가와 주문 금액을 표시하지 않습니다. 주문 금액은 유통사가 확인합니다.</p>}
    </header>}
    {placement && ((tab === "home" && !homeV2) || (tab === "order" && (!legacyMobileOrder || !cartOpen) && !editing && checkoutStep === "order")) &&
      <StoreBenefitSlot placement={placement} />}
    {!mobileOrder && !legacyMobileOrder && <nav aria-label="매장 메뉴" className={`fixed bottom-0 left-1/2 z-20 grid w-full max-w-xl -translate-x-1/2 ${data?.homeV2 ? "grid-cols-4" : "grid-cols-5"} border-t bg-white text-sm sm:hidden`}>
      {(["home", "order", "history", "data", "info"] as const).filter((item) => !(data?.homeV2 && item === "data")).map((item) =>
        <button key={item} className={`min-h-14 ${tab === item ? "font-semibold text-teal-700" : "text-slate-600"}`}
          onClick={() => navigateTab(item)}>{{ home: "홈", order: "주문", history: "내역", data: "데이터", info: "내 정보" }[item]}</button>)}</nav>}
      {!(legacyMobileOrder && cartOpen) && !sheetOpen && messagePanel}
      {!loading && !loadError && data?.memberLogin && !firstOrderV2 && <section className="mx-4 mt-3 flex flex-wrap items-center gap-2 md:mx-6" aria-label="주문 구성원 로그인">
        <StoreKakaoLoginPanel access={data.memberLogin} compact newWindow />
        <Button variant="outline" className="min-h-[44px]" disabled={busy} onClick={() => void load(deliveryDate || undefined).catch(() => undefined)}>로그인 상태 다시 확인</Button>
        {infoMissing.length > 0 ? <p className="w-full text-xs text-amber-800">로그인 후 배송 정보 입력: {infoMissing.map(item => item.label).join(", ")}</p> : null}
      </section>}
    {(tab === "home" || tab === "order") && infoMissing.length > 0 && !data?.memberLogin && <section aria-label="배송 정보 입력 안내" className="m-4 space-y-2 rounded border border-amber-300 bg-amber-50 p-3 text-sm md:mx-6">
      <p className="font-semibold" data-testid="delivery-info-card">배송 정보를 넣어야 배송됩니다</p>
      <p>빠진 항목: {infoMissing.map(item => item.label).join(", ")}</p>
      {memberScope ? <Button className="min-h-[44px]" onClick={() => setDeliverySheet(true)} type="button">배송 정보 입력</Button> : <p>점주 로그인 후 입력할 수 있습니다.</p>}
    </section>}
    {tab === "home" && data?.homeV2 && (() => {
      const homeDate = deliveryDate || store.nextDeliveryDate || "";
      const open = data.orders.find((order) => ["submitted", "received", "in_delivery"].includes(order.status));
      return <StoreHomeV2
        benefitPlacement={placement}
        canOrder={store.canOrder}
        changedPricesCount={pricesVisible ? changedPrices.length : 0}
        cutoff={cutoff ? { open: cutoff.open, minutes: cutoff.minutes, remaining: cutoff.remaining } : null}
        deliveryAddress={store.deliveryAddress || ""}
        deliveryBlocked={deliveryReady ? null : "매장 주소·배송 권역 확인이 필요합니다"}
        deliveryLabel={homeDate ? `${monthDayLabel(homeDate)}(${weekdayLabel(homeDate)})` : null}
        extra={fixedBoardCard || null}
        favoritesCount={data.preferences.filter((item) => item.isFavorite && !item.isHidden).length}
        onAll={() => { setCategory("전체"); setProductView("all"); setPriceChangesOnly(false); setTab("order"); }}
        onFavorites={() => { setCategory("전체"); setPriceChangesOnly(false); setProductView("favorites"); setTab("order"); }}
        onHistory={() => navigateTab("history")}
        onInfo={() => navigateTab("info")}
        onPriceChanges={() => { setCategory("전체"); setProductView("all"); setPriceChangesOnly(true); setTab("order"); }}
        openOrder={open ? {
          dateLabel: open.deliveryDate ? `${monthDayLabel(open.deliveryDate)}(${weekdayLabel(open.deliveryDate)})` : "",
          status: open.status,
          lineNames: open.lines.slice(0, 2).map((line) => `${line.product_name} ${line.quantity}${line.sales_unit ?? ""}`),
          moreCount: Math.max(0, open.lines.length - 2),
          total: pricesVisible && open.knownTotal !== null ? `${won(open.knownTotal)}${open.marketPricePending ? " + 시가" : ""}` : null,
          progressText: open.routeProgress ? `${open.routeProgress.vehicleName} · ${open.routeProgress.stopsBefore}곳 전 · 약 ${open.routeProgress.etaMinutes}분` : null,
        } : null}
        policyNote="주문은 후결제로 접수됩니다. 시세 품목은 출고 전 단가가 확정됩니다."
        settlementAccount={data.settlementAccount ?? undefined} />;
    })()}
    {tab === "home" && !data?.homeV2 && <section className="space-y-4 p-4 md:mx-4 md:my-4 md:rounded-lg md:border md:bg-white md:p-6">
      {fixedBoardCard}
      {data?.mobileOrderPages && <section aria-label="오늘 배송" className="rounded border p-3">
        <h2 className="font-semibold">오늘 배송</h2>
        <p className="text-sm">{todayDelivery ? [todayDelivery.routeProgress?.vehicleName,
          todayDelivery.routeProgress ? `${todayDelivery.routeProgress.stopsBefore}곳 전 · 약 ${todayDelivery.routeProgress.etaMinutes}분` : null,
          storeOrderStatusLabel(todayDelivery.status), `${todayDelivery.lines.length}품목`].filter(Boolean).join(" · ") : "오늘 배송 예정이 없습니다."}</p>
      </section>}
      <p>다음 배송일: <strong>{deliveryReady ? store.nextDeliveryDate || "배송 가능일 확인 필요" : "매장 주소·배송 권역 확인 필요"}</strong></p>
      {changedPrices.length > 0 && <div className="rounded border p-3">
        <h2 className="font-semibold">판매가 변동</h2>
        <p className="text-sm">인상 {changedPrices.filter((line) => line.salesPriceDirection === "up").length}품목 · 인하 {changedPrices.filter((line) => line.salesPriceDirection === "down").length}품목</p>
        <p className="text-xs text-slate-600">같은 유통사의 직전 게시 판매가와 비교합니다.</p>
        <Button className="mt-2" size="touch" variant="outline" onClick={() => { setCategory("전체"); setProductView("all"); setPriceChangesOnly(true); setTab("order"); }}>변동 품목 주문하기</Button>
      </div>}
      <div className="grid gap-2 sm:grid-cols-2">
        <StoreButton className="w-full sm:order-2" size="lg" onClick={() => { setCategory("전체"); setProductView("all"); setPriceChangesOnly(false); setTab("order"); }}>주문하기</StoreButton>
        <StoreButton className="w-full whitespace-nowrap sm:order-1" variant="outline" onClick={() => { setCategory("전체"); setDocumentQuery(""); setProductView("complete"); setPriceChangesOnly(false); setTab("order"); setMessage("이 발행 문서의 주문 가능 품목 전체입니다. 숨김·즐겨찾기·분류·가격 변동 필터를 해제했습니다."); }} type="button">주문 품목 전체 보기</StoreButton>
        <StoreButton className="w-full whitespace-nowrap sm:order-3" variant="outline" disabled={!lastOrder || busy || !store.canOrder || !pricesReady} onClick={() => {
          if (!lastOrder) return;
          fromOrder(lastOrder, false);
          setTab("order");
        }}>지난번이랑 똑같이 주문</StoreButton>
        <StoreButton className="w-full whitespace-nowrap sm:order-4" variant="outline" onClick={() => { setCategory("전체"); setPriceChangesOnly(false); setProductView("favorites"); setTab("order"); }}>
          즐겨찾기 품목 보기</StoreButton>
      </div>
      <p className="text-sm text-slate-600">주문은 후결제로 접수됩니다. 시세 품목은 출고 전 단가가 확정됩니다.</p>
      <p className="text-sm">배송지: {store.deliveryAddress || "등록된 주소가 없습니다. 거래처 담당자에게 확인해 주세요."}</p>
    </section>}
    {tab === "order" && showCatalog && catalog && <section className="space-y-4 p-4 md:p-6">
      <SourceToggle onChange={setSource} source={source} />
      <StorefrontCatalogPanel deliveryDate={deliveryDate || undefined} initial={catalog} token={token} />
    </section>}
    {firstOrderV2 && priceListExpired(store.validUntil, today) && <div className="px-5 pt-5"><ExpiredPriceCard title={store.title} validUntil={store.validUntil} onOrder={catalog ? () => setSource("all") : undefined} /></div>}
    {firstOrderV2 && !firstOrderSheet && <div className="px-5 pt-3 empty:hidden"><OfflineCard /></div>}
    {firstOrderV2 && <FirstOrderPicker companyName={store.companyName} title={store.title} phone={store.companyPhone} lines={store.lines.filter(line => !preferences.get(line.productId)?.isHidden || (cart[line.key] ?? 0) > 0)} cart={cart}
      busy={busy} pricesVisible={pricesVisible} quantityEnabled={pricesReady && store.canOrder} subtotal={summary?.knownSubtotal ?? 0} total={summary?.knownTotal ?? 0} estimate={(summary?.marketCount ?? 0) > 0} count={selected.reduce((sum, line) => sum + (cart[line.key] ?? 0), 0)}
      policy={store.policy} deliveryDate={deliveryDate} today={today} onChange={changeQuantity} onConfirm={() => setFirstOrderSheet(true)} step={firstOrderSheet ? 1 : 0} />}
    {firstOrderV2 && firstOrderSheet && selected.length > 0 && <CartSheet alternatives={alternatives} failure={(cutoff ? cutoff.open === false && !confirmingAfterCutoff : /마감/.test(message)) ? (() => {
        const nextDay = nextDeliveryDay(store.deliveryDays, deliveryDate);
        return { text: cutoffFailureText({ policy: store.policy, deliveryDate, nextDay, today }), phone: store.companyPhone,
          ...(nextDay ? { nextLabel: dayWord(nextDay, today), onNext: () => { setDeliveryDate(nextDay); setMessage(""); retryKey.current = null; void load(nextDay).catch(() => undefined); } } : {}) };
      })() : undefined} busy={busy} canSend={data?.memberLogin ? store.canOrder && Boolean(summary?.canSubmit) : !submitBlocked} error={message} estimate={(summary?.marketCount ?? 0) > 0}
      lines={selected.map(line => ({ key: line.key, name: line.name, quantity: cart[line.key], sum: !pricesVisible ? "가격 확인 필요" : line.isMarketPrice || line.unitPrice === null ? "시가" : `${won(storeLineInclusive({ unitPrice: line.unitPrice, taxType: line.taxType, priceIncludesTax: line.priceIncludesTax }, cart[line.key]))}` }))}
      login={data?.memberLogin ?? null} total={pricesVisible ? won(summary?.knownTotal ?? 0).replace(/원$/, "") : null} onClose={() => setFirstOrderSheet(false)} onSend={() => void submit()}
      requests={data?.lineRequestsEnabled && !editing ? { values: lineMemos, onChange: (key, next) => setLineMemos(current => ({ ...current, [key]: next })) } : undefined}
      // 로그인하면 장바구니 보관 키가 매장 계정 기준으로 바뀌므로, 같은 값을 그 키에도 저장해 담은 것을 이어 간다.
      onBeforeLogin={() => { const login = data?.memberLogin; if (login?.companyId && login.storeAccountId) try { localStorage.setItem(`maju:store-cart:${login.companyId}:${login.storeAccountId}`, JSON.stringify(cart)); } catch { /* 저장소 없음 */ } }} />}
    {tab === "order" && !showCatalog && !firstOrderV2 && ((!mobileOrder && !(data?.mobileOrderPages && desktop)) || checkoutStep === "order" || (checkoutStep === "cart" && data?.mobileShellV2)) && <section className="grid gap-5 p-4 md:mx-4 md:my-4 md:rounded-lg md:border md:bg-white md:p-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-4">
      {receivedEmpty && !catalogQuery ? <p className="rounded border border-amber-300 bg-amber-50 p-3 text-sm" data-testid="received-empty-notice" role="status">받은 단가표가 {deliveryDate ? monthDayLabel(deliveryDate) : "이 배송일"}에는 없습니다 — 전체 상품을 보여 드립니다. 받은 단가표 품목만 보려면 [받은 단가표]를 눌러 주세요.</p> : null}
      {catalogMode && receivedFetch && catalog && !catalog.lines.length && !catalogQuery ? <p className="rounded border p-3 text-sm" role="status">받은 단가표에 올라온 품목이 아직 없습니다. 위에서 [전체 상품]을 눌러 고르세요.</p> : null}
      {!data?.homeV2 || editing ? <><h2 className="font-semibold">{editing ? "주문 수정" : "주문하기"}</h2>
      <p className="hidden text-sm text-slate-600 md:block">{store.title}</p></> : null}
      {openOrderNotice}
      {!mobileOrder && !(legacyMobileOrder && cartOpen) && cutoffNotice}
      {!mobileOrder && !deliveryReady && <section className="flex flex-wrap items-center justify-between gap-2 rounded border p-2 text-sm" aria-label="배송 요일 설정 안내">
        <p><strong data-testid="delivery-block-headline">{blockGuide.headline}</strong> · <span role="status">{deliveryEligibilityMessage(blockReason)}</span></p>
        <div className="flex flex-wrap gap-2">
          {blockGuide.action === "address"
            ? <Button className="min-h-[44px]" onClick={() => memberScope ? setDeliverySheet(true) : setTab("info")} type="button">{memberScope ? "배송 정보 입력" : "내 정보에서 배송지 입력"}</Button>
            : store.companyPhone ? <a className="maju-button-primary inline-flex min-h-[44px] items-center px-4" href={`tel:${store.companyPhone}`}>고객사에 전화하기</a>
              : <span className="inline-flex min-h-[44px] items-center">고객사 담당자에게 문의해 주세요.</span>}
          <Button variant="outline" className="min-h-[44px]" disabled={busy || loading} onClick={() => void load(deliveryDate || undefined).catch(() => undefined)}>배송 설정 다시 확인</Button>
        </div>
      </section>}
      {!mobileOrder && !pricesReady ? retryLoad : null}
      {!mobileOrder && deliveryReady && <section aria-label="배송일 선택" className="space-y-2">
        <StorefrontOrderHeader tabs={<p aria-live="polite" className="text-sm">배송 가능 요일: {store.policy.weekdays.map(day=>["일","월","화","수","목","금","토"][day]).join("·")}요일</p>}
          delivery={<>
            <p className="text-sm font-semibold" data-testid="delivery-guide">{store.deliveryGuide ?? deliveryGuide(store.policy).text}</p>
            <p className="flex flex-wrap items-center gap-2 text-sm">배송 요청일: <strong data-testid="delivery-date">{deliveryDate ? `${monthDayLabel(deliveryDate)}(${weekdayLabel(deliveryDate)})` : "선택 안 함"}</strong>
              {!data?.mobileOrderPages && <Button aria-expanded={dateOpen} aria-label="배송일 변경" size="touch" variant="outline" disabled={busy} onClick={() => setDateOpen(open => !open)} type="button">{dateOpen ? "접기" : "변경"}</Button>}</p></>} />
        {!data?.mobileOrderPages && (dateOpen || !deliveryDate) ? <DateCalendar disabled={busy} label="배송일 달력" today={kstDateTime(new Date()).date} value={deliveryDate}
          stateOf={dayStateFor}
          onChange={day => { setDeliveryDate(day); setDateOpen(false); retryKey.current = null; void load(day).catch(() => undefined); }} /> : null}
      </section>}
      {catalog || store.lines.some(line => line.badge) ? <SourceToggle badge={badgeFilter} onBadge={setBadgeFilter} onChange={setSource} showAll={Boolean(catalog)} source={source} /> : null}
      {catalogMode ? <SearchInput aria-label="상품 검색" className="w-full min-h-[44px] md:min-h-[40px] [&_input]:text-[15px]" onChange={searchCatalog}
        placeholder="품목명 검색" value={catalogQuery} /> :
      <SearchInput aria-label="상품 검색" className="w-full min-h-[44px] md:min-h-[40px] [&_input]:text-[15px]" onChange={setDocumentQuery} placeholder="품목명 또는 규격 검색" value={documentQuery} />}
      {(bundlesEnabled || recipesEnabled) && !catalogMode && <div role="tablist" aria-label="주문 품목 고르기" className="flex border-b">
        <TabButton aria-selected={orderSource === "category"} role="tab" selected={orderSource === "category"} onClick={() => setOrderSource("category")}>카테고리</TabButton>
        {recipesEnabled && <TabButton aria-selected={orderSource === "recipe"} role="tab" selected={orderSource === "recipe"} onClick={() => { setOrderSource("recipe"); setProductView("all"); }}>레시피{recipes.length ? ` ${recipes.length}` : ""}</TabButton>}
        {bundlesEnabled && <TabButton aria-selected={orderSource === "mine"} role="tab" selected={orderSource === "mine"} onClick={() => { setOrderSource("mine"); setProductView("all"); }}>내 묶음{bundles.length ? ` ${bundles.length}` : ""}</TabButton>}
      </div>}
      {mineView ? <div role="group" aria-label="내 묶음" className="flex items-center gap-2 overflow-x-auto pb-1 text-sm md:flex-wrap md:overflow-visible md:pb-0">
        {bundles.length > 0 && <StoreChip selected={bundleName === null} onClick={() => setBundleName(null)}>전체</StoreChip>}
        {bundles.map(bundle => <StoreChip key={bundle.name} selected={bundleName === bundle.name} onClick={() => setBundleName(bundle.name)}>{bundle.name} {bundle.productIds.length}</StoreChip>)}
        <Button className="shrink-0" disabled={bundleSaving} onClick={() => setBundleEditor("new")} size="touch" type="button" variant="outline"><Plus aria-hidden="true" className="h-4 w-4" />묶음 만들기</Button>
        {bundles.length > 0 && <Button className="shrink-0" disabled={bundleSaving} onClick={() => setBundleEditor("edit")} size="touch" type="button" variant="outline"><Move aria-hidden="true" className="h-4 w-4" />위치 편집</Button>}
      </div> : recipeView ? null : <div role="group" aria-label="품목 보기" className="flex gap-2 overflow-x-auto pb-1 text-sm md:flex-wrap md:overflow-visible md:pb-0">
        {(catalogMode ? ["all", "favorites", "frequent", "recent"] as const : ["all", "favorites", "frequent", "recent", "hidden"] as const).map((view) =>
          <StoreChip key={view} selected={productView === view} className="md:hidden"
            onClick={() => { setProductView(view); if (view === "frequent") setCategory("전체"); }}>{view === "all" ? "전체" : view === "favorites" ? "즐겨찾기" : view === "frequent" ? "자주 주문한 품목" : view === "recent" ? "최근 주문" : "숨긴 품목"}</StoreChip>)}
        {(catalogMode ? ["all", "favorites", "frequent", "recent"] as const : ["all", "favorites", "frequent", "recent", "hidden"] as const).map((view) =>
          <StoreChip key={view} selected={productView === view} className="hidden md:inline-flex md:min-h-10"
            onClick={() => { setProductView(view); if (view === "frequent") setCategory("전체"); }}>{view === "all" ? "전체" : view === "favorites" ? "즐겨찾기" : view === "frequent" ? "자주 주문한 품목" : view === "recent" ? "최근 주문" : "숨긴 품목"}</StoreChip>)}
      </div>}
      {recipeView ? <StoreRecipeSection busy={busy || recipeSaving} onAdd={addRecipeLines} onEdit={focus => setRecipeEditor({ focus })} pricesVisible={pricesVisible}
        products={recipeProducts} recipes={recipes} /> : productView === "recent" ? <section aria-label="최근 주문 다시 담기" className="space-y-2">
        {recentOrders.length ? recentOrders.map((order) => <div className="flex min-h-16 items-center justify-between gap-3 rounded border p-3" key={order.id}>
          <span className="min-w-0 text-sm"><strong className="block">{order.deliveryDate ? `${monthDayLabel(order.deliveryDate)} 배송` : "배송일 확인 대기"}</strong>{order.lines.length}품목</span>
          <Button variant="outline" className="min-h-11 shrink-0" disabled={busy || !store.canOrder || !pricesReady} onClick={() => fromOrder(order, false)}>다시 담기</Button>
        </div>) : <EmptyState message="최근 주문이 없습니다." description="첫 주문을 보내면 여기서 다시 담을 수 있습니다." action={<Button variant="outline" onClick={() => setProductView("all")}>전체 품목 보기</Button>} />}
      </section> : <>
      {data?.fixedOrderBoardEnabled && !catalogMode && !mineView && <section aria-label="주문판" className="space-y-3 rounded-lg border bg-slate-50 p-3">
        <div><h2 className="font-semibold">주문판</h2><p className="text-sm text-slate-600">이 매장에서 자주 쓰는 품목 순서를 저장합니다. 저장된 기본 수량은 직접 담을 때만 장바구니에 반영됩니다.</p></div>
        {fixedDefaults.length > 0 && <Button disabled={busy || !pricesReady || !store.canOrder} onClick={addFixedDefaults} type="button">기본 수량 담기</Button>}
        <div className="flex flex-col gap-2 sm:flex-row"><select aria-label="주문판에 추가할 품목" className="min-h-11 min-w-0 flex-1 rounded border bg-white px-3" disabled={fixedBoardSaving} value={fixedBoardCandidate}
          onChange={(event) => setFixedBoardCandidate(event.target.value)}><option value="">품목 선택</option>{fixedBoardProducts.filter(line => !fixedBoardIds.includes(line.productId)).map(line => <option key={line.productId} value={line.productId}>{line.name} · {[line.spec, line.unit].filter(Boolean).join(" · ")}</option>)}</select>
          <Button disabled={fixedBoardSaving || !fixedBoardCandidate} onClick={() => void saveFixedBoard([...fixedBoardIds, fixedBoardCandidate])} type="button">주문판에 추가</Button></div>
        <StoreFixedBoardOrderList disabled={fixedBoardSaving} items={fixedBoardItems.map(({ line, defaultQuantity }) => {
          const detail = [line.spec, line.unit, defaultQuantity === null ? null : `기본 ${defaultQuantity}${line.unit}`].filter(Boolean).join(" · ");
          return { productId: line.productId, name: line.name, detail };
        })} onOrderChange={(productIds) => void saveFixedBoard(productIds)} onRemove={(productId) => void saveFixedBoard(fixedBoardIds.filter(id => id !== productId))} />
      </section>}
      {!mineView && <StoreCategoryFilter categories={categoryPaths} onSelect={setCategory} selected={category} />}
      {mineView && bundles.length === 0 && <EmptyState message="아직 만든 묶음이 없습니다." description="냉장고·냉동고처럼 이름을 붙여 자주 주문하는 품목을 모아 두면 그 묶음만 보며 주문할 수 있습니다."
        action={<Button onClick={() => setBundleEditor("new")} type="button"><Plus aria-hidden="true" className="h-4 w-4" />묶음 만들기</Button>} />}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 text-sm md:flex-wrap md:overflow-visible md:pb-0">
        {!catalogMode && !mineView && <Button aria-pressed={priceChangesOnly} className="shrink-0" size="touch" variant="outline"
          onClick={() => setPriceChangesOnly((value) => !value)}>판매가 변동만</Button>}
        {!mineView && <><label className="shrink-0">정렬 <select aria-label="정렬" disabled={busy || !pricesVisible} className="min-h-[44px] rounded border px-2" value={sortBy}
          onChange={(event) => setSortBy(event.target.value as "name" | "price")}>
          <option value="name">상품명</option><option value="price">판매가</option>
        </select></label>
        <Button className="shrink-0" disabled={busy || !pricesVisible} size="touch" variant="outline" onClick={() => setAscending((value) => !value)}
          aria-label={ascending ? "내림차순으로 변경" : "오름차순으로 변경"}>{ascending ? "오름차순 ↑" : "내림차순 ↓"}</Button></>}
        {homeV2 && pricesVisible && <Button aria-pressed={showUnitPrice} className="ml-auto hidden shrink-0 md:inline-flex" onClick={() => setShowUnitPrice(!showUnitPrice)} type="button" variant="outline">
          {showUnitPrice ? <Eye aria-hidden="true" className="h-4 w-4" /> : <EyeOff aria-hidden="true" className="h-4 w-4" />}단가 보기 {showUnitPrice ? "켬" : "끔"}</Button>}
        {homeV2 ? <div role="group" aria-label="품목 배열" className={`${pricesVisible ? "" : "ml-auto "}hidden shrink-0 md:flex ${tabSegmentGroupClass}`}>
          {/* 12/21 대표: 버튼 글자가 두 줄로 꺾이지 않게 아이콘 + 짧은 이름, 줄바꿈 금지. */}
          {([["grid", "격자형", LayoutGrid], ["table", "표형", Table2], ["board", "주문판", ClipboardList]] as const).map(([view, label, Icon]) =>
            <TabButton className="whitespace-nowrap" key={view} role="button" selected={orderView === view} variant="segment" onClick={() => setOrderView(view)}>
              <Icon aria-hidden="true" className="h-4 w-4" />{label}</TabButton>)}
        </div> : <div role="group" aria-label="품목 배열" className="ml-auto hidden overflow-hidden rounded-lg border md:flex">
          <TabButton className="whitespace-nowrap" role="button" selected={orderView === "grid"} variant="segment" onClick={() => setOrderView("grid")}>격자형</TabButton>
          <TabButton className="whitespace-nowrap" role="button" selected={orderView === "table"} variant="segment" onClick={() => setOrderView("table")}>표형</TabButton>
        </div>}
      </div>
      {visibleProducts.length === 0 && <EmptyState message={badgeFilter ? `받은 단가표에 ${badgeFilter} 품목이 없습니다.` : "해당 조건의 품목이 없습니다."} description={badgeFilter ? "유통사가 행사·임박 품목을 보내면 여기에 모입니다." : "분류나 필터를 바꿔 주세요."} action={<Button variant="outline" onClick={() => { setBadgeFilter(""); setCategory("전체"); setProductView("all"); setPriceChangesOnly(false); if (catalogMode) searchCatalog(""); else setDocumentQuery(""); }}>필터 초기화</Button>} />}
      {data?.promotionAvailability && pricesVisible && !catalogMode && <section aria-label="행사 잔량 확인" className="space-y-2 text-sm">
        <p>행사 잔량은 기존 주문의 예약분을 뺀 수량입니다. 담기만으로는 예약되지 않으며 주문할 때 다시 확인합니다.</p>
        <Button variant="outline" className="min-h-[52px]" disabled={busy || loading} onClick={() => void load(deliveryDate || undefined).catch(() => undefined)}>행사 잔량 다시 확인</Button>
      </section>}
      {tableView && visibleProducts.length > 0 && <div>
        <StoreOrderTable rows={visibleProducts} companyName={store.companyName} cart={cart} busy={busy}
          promotionInfo={data?.promotionAvailability && pricesVisible && !catalogMode ? line => promotionInfo(line, false) : undefined}
          pricesVisible={pricesVisible} catalogMode={catalogMode} preferences={preferences}
          marketNotice={store.marketPriceNotice} onQuantity={setQuantity} onPreference={changePreference}
          quantityStepperEnabled={quantityStepperEnabled}
          productCutoffLabel={productCutoffLabel}
          recentOrderDate={recentOrderDate}
          settingsKey={`store-order:${store.companyName}:${store.customerName}`} />
      </div>}
      {boardView && visibleProducts.length > 0 && <StoreOrderBoard busy={busy} isFavorite={line => preferences.get(line.productId)?.isFavorite === true}
        lines={mineView ? visibleProducts : sortForOrderBoard(visibleProducts, id => preferences.get(id)?.isFavorite === true, id => orderFrequency.get(id) ?? 0)}
        pricesVisible={pricesVisible} quantities={cart} recentOf={recentOrderOf} showPrice={showUnitPrice} stepperEnabled={quantityStepperEnabled}
        onFavorite={line => void changePreference(line.productId, "isFavorite")} onQuantity={setQuantity} onStep={changeQuantity} />}
      {homeV2 && !tableView && !boardView && !mobileOrder && <ul aria-label="주문 품목" className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">{visibleProducts.map(line =>
        <StoreOrderPosTile busy={busy} favorite={preferences.get(line.productId)?.isFavorite === true} key={line.key} line={line}
          note={line.productCutoff ? productCutoffLabel(line) : undefined} pricesVisible={pricesVisible} quantity={cart[line.key] ?? 0}
          recent={recentOrderOf(line)} showPrice={showUnitPrice} stepperEnabled={quantityStepperEnabled}
          onAdd={item => changeQuantity(item, 1)} onSet={setQuantity} onFavorite={item => void changePreference(item.productId, "isFavorite")} onRemoveOne={item => changeQuantity(item, -1)} />)}</ul>}
      {!tableView && !boardView && !(homeV2 && !mobileOrder) && <ul aria-label="주문 품목" className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{visibleProducts.map((line) => !mobileOrder ? <StoreOrderGridCard key={line.key}
        line={line} quantity={cart[line.key] ?? 0} busy={busy} pricesVisible={pricesVisible} catalogMode={catalogMode}
        marketNotice={store.marketPriceNotice} preference={preferences.get(line.productId)} stepperEnabled={quantityStepperEnabled}
        cutoffPassed={productCutoffPassed(line)} promotionLimitReached={Boolean(promotionState(line) && (cart[line.key] ?? 0) >= maxQuantity(line))}
        cutoffLabel={productCutoffLabel(line)} promotionInfo={promotionInfo(line)} recentOrderDate={recentOrderDate(line)}
        onQuantity={setQuantity} onPreference={changePreference} /> : <li key={line.key} className={`min-w-0 rounded-lg border p-3 text-[15px] ${(cart[line.key] ?? 0) > 0 ? "border-teal-600 bg-teal-50" : "border-slate-200 bg-white"}`}>
        {/* 12/15 매장 휴대폰: 담은 품목은 청록 테두리, 분류(마지막 단계)를 앞에 붙여 어느 분류인지 바로 보이게. */}
        <MobileListRow title={line.name}
          subtitle={[(splitCategory(line.category ?? "").at(-1) ?? "").replace(/^미분류$/, ""), line.brand, line.spec, line.unit, line.badge, productCutoffLabel(line)].filter(Boolean).join(" · ")}
          trailing={!pricesVisible ? "가격 확인 필요" : line.isMarketPrice ? "시가" :
            line.unitPrice === null ? "가격 문의" : <span><MoneyText value={storePriceView({ unitPrice: line.unitPrice, taxType: line.taxType, priceIncludesTax: line.priceIncludesTax }).inclusive} />
              {line.priceEffectiveDate && <span className="block text-[13px] font-normal text-slate-500">적용일 {line.priceEffectiveDate.replaceAll("-", ".")}</span>}</span>} />
        {line.isMarketPrice && <p className="mt-1 text-xs text-amber-800">{store.marketPriceNotice}
          {pricesVisible && line.recentDispatchPrice !== null && line.recentDispatchDate &&
            <> 최근 출고 {line.recentDispatchDate.slice(5)} {won(line.recentDispatchPrice)} (참고)</>}
        </p>}
        {promotionInfo(line)}
          <p className="mt-1 break-words text-[13px] text-slate-600">{recentOrderLabel(line) ?? "최근 주문 정보 없음"}</p>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2" aria-label={`${line.name} 동작`} role="group">
          <div className="flex shrink-0 items-center gap-1">
            <Button disabled={busy} aria-label={preferences.get(line.productId)?.isFavorite ? `${line.name} 즐겨찾기 해제` : `${line.name} 즐겨찾기`} aria-pressed={preferences.get(line.productId)?.isFavorite === true}
              className={`min-h-11 min-w-11 px-2 ${preferences.get(line.productId)?.isFavorite ? "text-teal-700" : "text-slate-600"}`} size="inline" variant="ghost" onClick={() => void changePreference(line.productId, "isFavorite")}>
              <Star aria-hidden="true" className="h-5 w-5" fill={preferences.get(line.productId)?.isFavorite ? "currentColor" : "none"} /></Button>
            {!catalogMode && <DropdownMenu label="더보기" items={[{ label: preferences.get(line.productId)?.isHidden ? "다시 표시" : "품목 숨기기", disabled: busy, onSelect: () => void changePreference(line.productId, "isHidden") }]} />}
          </div>
          <div className="ml-auto w-44 max-w-full min-w-0"><StoreOrderQuantityInput name={line.name} quantity={cart[line.key] ?? 0} busy={busy}
            stepperEnabled={quantityStepperEnabled} increaseDisabled={productCutoffPassed(line) || Boolean(promotionState(line) && (cart[line.key] ?? 0) >= maxQuantity(line))}
            onQuantity={value => setQuantity(line, value)} /></div>
        </div>
      </li>)}</ul>}
      {catalogMode && catalog?.hasMore && <Button className="w-full" size="touch" variant="outline" disabled={busy} onClick={() => void moreCatalog()} type="button">상품 더 보기</Button>}
      {/* 12/15: 아래 고정 주문 줄에 마지막 품목이 가려지지 않게 빈 칸. */}
      {mobileOrder ? <div aria-hidden="true" className={`${cutoff ? "h-44" : "h-32"} md:hidden`} /> : null}
      </>}
      </div>
      {mobileOrder ? <>
        {/* 12/15 대표: 주문 줄은 화면 맨 아래(12/28: 매장 앱 틀의 고정 메뉴가 있으면 그 바로 위 — --store-bottom-nav).
            (예전에는 첫 화면의 메뉴 유무를 기억해 4.5rem 위에 떠 있었고, 그 아래로 품목이 비쳤다.) */}
        <div className="fixed inset-x-0 bottom-[var(--store-bottom-nav,0px)] z-20 bg-white pb-[env(safe-area-inset-bottom)]">
          {/* 12/15 대표: 마감까지 남은 시간을 주문 줄 위 띠로 고정(1분마다 갱신). */}
          {cutoff && !confirmingAfterCutoff ? <p aria-live="polite" data-testid="order-deadline-strip" role="status"
            className={`border-t px-4 py-2 text-center text-sm font-semibold ${!cutoff.open ? "border-rose-200 bg-rose-50 text-rose-700" : cutoff.minutes < 60 ? "border-amber-200 bg-amber-50 text-amber-900" : "border-teal-200 bg-teal-50 text-teal-900"}`}>
            {cutoff.open ? `주문 마감까지 ${cutoff.remaining} 남음${deliveryDate ? ` · ${monthDayLabel(deliveryDate)}(${weekdayLabel(deliveryDate)}) 배송` : ""}` : "주문 마감 — 다른 배송일을 골라 주세요"}
          </p> : null}
          <StoreOrderDock showOrderAction={false} showCartCount count={selected.length} marketCount={summary?.marketCount} onCart={() => setCheckoutStep("cart")} onOrder={() => setCheckoutStep("confirm")} orderDisabled={!selected.length} total={pricesVisible && summary ? summary.knownTotal : null} />
        </div>
      </> : legacyMobileOrder ? <>
        <div className="fixed inset-x-0 bottom-[var(--store-bottom-nav,0px)] z-20">
          <BottomActionBar onClick={() => setCartOpen(true)}>장바구니 확인 · {selected.length}개 품목</BottomActionBar>
        </div>
        {cartOpen && <BottomSheet title="장바구니" onClose={() => setCartOpen(false)}>
          <div className="space-y-3">{messagePanel}{cartContent}</div>
        </BottomSheet>}
      </> : <>
        <StorefrontCartPanel storeName={store.customerName} deliveryLabel={deliveryReady && deliveryDate ? `배송 ${monthDayLabel(deliveryDate)}(${weekdayLabel(deliveryDate)})` : ""}>{cartContent}</StorefrontCartPanel>
        <StoreOrderDock className="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] md:hidden" count={selected.length} marketCount={summary?.marketCount}
          onCart={() => document.getElementById("store-cart")?.scrollIntoView({ behavior: "smooth", block: "start" })} onOrder={() => data?.mobileOrderPages && desktop ? setCheckoutStep("confirm") : void submit()}
          orderDisabled={submitBlocked || !selected.length} showOrderAction={!desktop && !data?.memberLogin} total={pricesVisible && summary ? summary.knownTotal : null} />
      </>}
    </section>}
    {mobileOrder && checkoutStep === "cart" && data.mobileShellV2 ? <BottomSheet height="large" mode={sharedConflict || deliverySheet ? "docked" : "modal"} onClose={() => setCheckoutStep("order")} title="장바구니">
      <section aria-label="주문 확인" className="space-y-4">{messagePanel}{mobileCart}</section>
    </BottomSheet> : mobileOrder && checkoutStep === "cart" && <section aria-label="장바구니" className="space-y-4 p-4">
      <h2 className="text-lg font-semibold">장바구니</h2>
      {mobileCart}
    </section>}
    {deliverySheet && memberScope && <StoreDeliveryInfoSheet companyId={memberScope.companyId} storeAccountId={memberScope.storeAccountId} onClose={() => setDeliverySheet(false)}
      onSaved={() => { setDeliverySheet(false); void load(deliveryDate || undefined).catch(() => undefined); }} />}
    {/* 12/15: 장바구니 창 위에 떠야 하므로 장바구니 뒤에 그린다(장바구니는 그동안 잠금 없는 창). */}
    {sharedConflict && store && <BottomSheet title="장바구니 변경 확인" onClose={() => setSharedConflict(null)}>
      <div className="space-y-3 p-1">
        <p>다른 구성원이 먼저 수량을 바꿨습니다.</p>
        <p className="text-sm">{sharedConflict.remote.updatedByName || "다른 구성원"} · {relativeCartTime(sharedConflict.remote.updatedAt)} · 현재 {sharedConflict.remote.quantity}</p>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={() => {
            setCart(old => ({ ...old, [sharedConflict.key]: sharedConflict.remote.quantity }));
            setSharedLines(old => ({ ...old, [sharedConflict.key]: sharedConflict.remote }));
            setSharedConflict(null);
          }}>현재 수량 사용</Button>
          <Button onClick={() => {
            const conflict = sharedConflict;
            const line = store.lines.find(item => item.key === conflict.key);
            setSharedConflict(null);
            if (line) void saveSharedLine(line, conflict.desired, conflict.remote.updatedAt);
          }}>내 수량으로 저장</Button>
        </div>
      </div>
    </BottomSheet>}
    {tab === "order" && (mobileOrder || (data?.mobileOrderPages && desktop)) && checkoutStep === "confirm" && <section aria-label="주문 확인" className="mx-auto max-w-2xl space-y-4 bg-slate-50 p-4 text-[15px] md:p-6">
      <h2 className="text-xl font-bold">주문 확인</h2>
      <StoreOrderSteps />
      {!pricesReady ? retryLoad : null}
      {desktop && <Button variant="outline" onClick={() => setCheckoutStep("order")} type="button">품목 목록으로</Button>}
      {!deliveryReady ? <Notice kind="error">{deliveryEligibilityMessage(blockReason)}</Notice> : <>
        <p className="text-sm font-semibold" data-testid="delivery-guide">{store.deliveryGuide ?? deliveryGuide(store.policy).text}</p>
        <p className="text-sm">배송 요청일: <strong>{deliveryDate && dayRule(deliveryDate).ok ? `${monthDayLabel(deliveryDate)}(${weekdayLabel(deliveryDate)})` : "배송 가능일 확인 필요"}</strong></p>
        <div aria-label="가까운 배송 가능일" className="flex flex-wrap gap-2" role="group">
          {nearbyDeliveryDays.map(item => <Chip disabled={busy || loading} key={item.date} selected={deliveryDate === item.date}
            onClick={() => { setDeliveryDate(item.date); setDateOpen(false); retryKey.current = null; void load(item.date).catch(() => undefined); }}>
            {monthDayLabel(item.date)}({weekdayLabel(item.date)})
          </Chip>)}
        </div>
        {store.deliveryDays && nearbyDeliveryDays.length === 0 && <Notice kind="error">지금은 주문할 수 있는 배송일이 없습니다. 배송 설정을 담당자에게 확인해 주세요.</Notice>}
        {confirmationDayState && !confirmationDayState.ok && <Notice kind="error">선택한 배송일은 {DELIVERY_REASON_LABEL[confirmationDayState.reason]}입니다. 다른 가능일을 골라 주세요.</Notice>}
        <Button aria-expanded={dateOpen} aria-label="배송일 변경" size="touch" variant="outline" disabled={busy || loading} onClick={() => setDateOpen(open => !open)} type="button">{dateOpen ? "달력 접기" : "달력에서 찾기"}</Button>
        {dateOpen ? <DateCalendar disabled={busy || loading} label="배송일 달력" today={kstDateTime(new Date()).date} value={deliveryDate} stateOf={dayStateFor}
          onChange={day => { setDeliveryDate(day); setDateOpen(false); retryKey.current = null; void load(day).catch(() => undefined); }} /> : null}
      </>}
      {openOrderNotice}
      {alternatives}
      <StoreOrderReview pricesVisible={pricesVisible} lines={selected.map(line => ({
        key: line.key, name: line.name, quantity: cart[line.key], unit: line.unit,
        amount: !pricesVisible ? "가격 확인 필요" : line.isMarketPrice || line.unitPrice === null ? "시가" : won(storeLineInclusive({ unitPrice: line.unitPrice, taxType: line.taxType, priceIncludesTax: line.priceIncludesTax }, cart[line.key])),
      }))} />
      <div className={storeCardClass}><p className="mb-1 font-semibold">배송지</p><p className="break-words">{store.deliveryAddress || "배송지 입력이 필요합니다."}</p></div>
      <label className="block text-sm">배송 요청사항<textarea disabled={busy} className="maju-input mt-1 min-h-12 w-full py-2 text-base" maxLength={400} value={memo} onChange={event => setMemo(event.target.value)} /></label>
      {productInquiry.trim() ? <p className="rounded border bg-white p-3 text-sm"><span className="font-semibold">신규 상품 문의</span> {productInquiry.trim()}</p> : null}
      {pricesVisible && summary && <div className={`${storeCardClass} space-y-1 text-sm text-slate-600`}><p>공급가 {won(summary.taxableSupply + summary.exemptSupply)}</p><p>부가세 {won(summary.tax)}</p><p className="flex flex-wrap items-baseline justify-between gap-1 pt-1 text-base font-semibold text-slate-900">합계 <span className="text-xl font-bold text-teal-700"><MoneyText value={summary.knownTotal} /></span></p>{summary.marketCount > 0 && <p>시가 {summary.marketCount}개 별도</p>}</div>}
      {infoMissing.length > 0 && <Notice kind="error">배송 정보를 먼저 입력해 주세요 — 빠진 항목: {infoMissing.map(item => item.label).join(", ")}</Notice>}
      {infoMissing.length > 0 && memberScope && <Button className="min-h-12 w-full" onClick={() => setDeliverySheet(true)} type="button">배송 정보 입력</Button>}
      <StoreButton className="w-full" disabled={infoMissing.length > 0 || !deliveryReady || !confirmationDayState?.ok || !pricesReady || !summary?.canSubmit || busy || promotionBlocked || productCutoffBlocked} onClick={() => void submit()} type="button">{busy ? "접수 중" : "주문 접수"}</StoreButton>
    </section>}
    {mobileOrder && checkoutStep === "complete" && completedOrder && <StoreOrderReceipt
      title={completedOrder.merged ? "기존 주문에 추가됐습니다" : "주문이 접수됐습니다"}
      deliveryDate={completedOrder.deliveryDate}
      total={data?.catalogPriceVisible === false || !store.priceAvailable ? "주문 금액 비공개"
        : !pricesVisible || receiptOrder?.knownTotal == null ? "주문 내역에서 확인"
        : `${won(receiptOrder.knownTotal)}${receiptOrder.marketPricePending ? " + 시가" : ""}`}
      account={homeV2 && pricesVisible ? data?.settlementAccount ?? undefined : undefined}
      onHome={() => { setCompletedOrder(null); setFirstOrderSheet(false); setCheckoutStep("order"); navigateTab("home"); }}
      onHistory={() => { setDeliveryOrderId(completedOrder.id); setTab("history"); }}
      onContinue={() => { setCompletedOrder(null); setFirstOrderSheet(false); setCheckoutStep("order"); }}>
      {completedOrder.merged && <p role="status" data-testid="merge-result">{mergeMessage(completedOrder.merged)}</p>}
    </StoreOrderReceipt>}
    {tab === "history" && <section aria-label={!homeV2 ? "주문 내역" : undefined} className="space-y-3 p-4 md:mx-4 md:my-4 md:rounded-lg md:border md:bg-white md:p-6"><h2 className="font-semibold">주문 내역</h2>
      {deliveryOrderId && (() => {
        const order = data?.orders.find((item) => item.id === deliveryOrderId);
        if (!order) return <Notice kind="error">선택한 주문을 현재 내역에서 찾지 못했습니다.</Notice>;
        const steps = ["submitted", "received", "in_delivery", "delivered"] as const;
        const current = steps.indexOf(order.status as typeof steps[number]);
        return <section aria-label="배송 확인" className="space-y-3 rounded-lg border bg-white p-4">
          <div className="flex items-center justify-between gap-3"><h3 className="font-semibold">배송 확인</h3><Button className="min-h-11" size="inline" variant="link" onClick={() => setDeliveryOrderId(null)} type="button">목록으로</Button></div>
          {/* 12/21 스티치 store-history-v2: 긴 주문번호 대신 앞 8자리, 지금 단계를 글로. */}
          <p className="text-sm">주문번호 {homeV2 ? order.id.slice(0, 8).toUpperCase() : order.id} · 배송일 {order.deliveryDate || DELIVERY_CONFIRMATION_NOTICE}
            {homeV2 && order.status !== "cancelled" ? ` · 지금은 ${storeOrderStatusLabel(order.status)} 단계입니다.` : ""}</p>
          {order.status === "cancelled" ? <Notice kind="error">취소된 주문입니다.</Notice> : <ol className="grid grid-cols-4 gap-2" aria-label="배송 상태 단계">
            {steps.map((step, index) => <li className={`rounded border p-2 text-center text-xs ${index <= current ? "border-teal-600 bg-teal-50 font-semibold text-teal-800" : "text-slate-500"}`} key={step} aria-current={index === current ? "step" : undefined}>{storeOrderStatusLabel(step)}</li>)}
          </ol>}
        </section>;
      })()}
      {!store.priceAvailable ? <p className="text-sm text-slate-600">문서 유효기간이 지나 주문 금액과 내역을 숨겼습니다. 담당자에게 새 링크를 요청해 주세요.</p> :
        !pricesReady ? retryLoad : !data?.orders.length && (mobileOrder ? <EmptyState message="아직 주문이 없습니다." description="주문할 품목을 골라 첫 주문을 시작해 보세요." action={<StoreButton onClick={() => setTab("order")}>주문하기</StoreButton>} /> : <p className="text-sm text-slate-600">아직 주문이 없습니다.</p>)}
      {pricesReady && store.priceAvailable && reorderId && <section aria-label="선택한 주문 다시 담기" className="space-y-2 rounded-lg border border-teal-200 bg-teal-50 p-3 text-sm">
        {reorderTarget ? <>
          <h3 className="font-bold">{reorderTarget.deliveryDate || "배송일 미정"} · {reorderTarget.lines.length}품목</h3>
          <p className="break-words">{reorderTarget.lines.map(line => `${line.product_name} ${line.quantity}${line.sales_unit || "개"}`).join(", ")}</p>
          <p>현재 주문서에 없거나 마감된 품목은 제외합니다. 담은 뒤 현재 가격과 수량을 확인해 주세요.</p>
          <Button size="touch" disabled={busy || !store.canOrder || Boolean(editing) || (data?.sharedCartEnabled && !sharedReady)}
            onClick={async () => {
              if (selected.length && !(await confirm({ title: "기존 장바구니를 바꿀까요?", body: "지금 담긴 품목을 선택한 주문의 품목으로 교체합니다.", confirmLabel: "교체하기" }))) return;
              fromOrder(reorderTarget, false);
            }}>선택한 품목 다시 담기</Button>
        </> : <p role="status">현재 주문 내역에서 선택한 주문을 찾지 못했습니다. 아래에서 다시 선택해 주세요.</p>}
        <Button size="touch" variant="outline" onClick={() => setReorderId(null)}>목록 보기</Button>
      </section>}
      {pricesReady && store.priceAvailable && data && Boolean(data.orders.length) && homeV2 && <StoreHistoryV2 busy={busy} canOrder={store.canOrder}
        canEdit={order => (order.status === "submitted" || (data.oneOrderPerDay === true && order.status === "received")) && Boolean(order.deliveryDate) && store.priceAvailable &&
          store.policy.weekdays.length > 0 && canOrderForDelivery(order.deliveryDate!, store.policy)}
        onDelivery={order => { setDeliveryOrderId(order.id); window.scrollTo({ top: 0, behavior: "smooth" }); }} onEdit={order => fromOrder(order, true)} onReorder={order => fromOrder(order, false)}
        orders={data.orders} pricesVisible={pricesVisible}
        renderDetail={order => data.orderDetailsEnabled === true && order.knownTotal !== null ? <StorefrontOrderDetail key={`${token}:${order.id}:${order.revision}:true`}
          token={token} order={{ ...order, knownTotal: order.knownTotal }} documentReadEnabled /> : null} />}
      {pricesReady && store.priceAvailable && Boolean(data?.orders.length) && !homeV2 && <table className="w-full border-collapse text-sm"><thead className="hidden bg-slate-50 md:table-header-group"><tr>
        <th scope="col" className="p-3 text-left">주문일 · 배송일</th><th scope="col" className="p-3 text-left">상태</th>
        <th scope="col" className="p-3 text-left">품목</th><th scope="col" className="p-3 text-left">합계</th><th scope="col" className="p-3 text-left">동작</th>
      </tr></thead><tbody className="block space-y-3 md:table-row-group md:space-y-0">{data?.orders.map((order) => <Fragment key={order.id}><tr data-store-order-id={order.id} className="block rounded-lg border border-slate-200 bg-white px-1 py-1 md:table-row md:rounded-none md:border-0 md:border-b md:px-0">
        {/* 12/15 매장 휴대폰 주문 내역: 표 칸 이름·값 나열 → 카드(배송일 크게 + 상태 배지, 품목 요약, 합계 오른쪽). PC 표는 그대로. */}
        <td className="flex items-center justify-between gap-2 p-2 md:hidden"><span className="text-base font-semibold text-slate-950">배송 {order.deliveryDate ? `${monthDayLabel(order.deliveryDate)}(${weekdayLabel(order.deliveryDate)})` : "날짜 확인 대기"}</span>
          <StatusBadge tone={order.status === "cancelled" ? "danger" : order.status === "delivered" ? "success" : order.status === "submitted" ? "warning" : "active"}>{order.deliveryDate === null ? order.status === "cancelled" ? "취소됨" : "배송일 확인 대기" : storeOrderStatusLabel(order.status)}</StatusBadge></td>
        <td className="block px-2 pb-1 text-xs text-slate-500 md:table-cell md:p-3 md:text-sm md:text-inherit"><span className="hidden">주문일 · 배송 요청일</span><span><span className="md:hidden">주문 </span>{kstDay(order.submittedAt)} · {order.deliveryDate || DELIVERY_CONFIRMATION_NOTICE}{order.authorLabel && <span className="block break-words">작성자: {order.authorLabel}</span>}</span></td>
        <td className="hidden justify-between gap-2 p-2 md:table-cell md:p-3"><span className="text-slate-500 md:hidden">상태</span><span>{order.deliveryDate === null ? order.status === "cancelled" ? "취소됨" : "접수됨 · 배송일 확인 대기" : storeOrderStatusLabel(order.status)}{order.needsReconfirm && <span className="block text-amber-800" data-testid="reconfirm-badge">추가됨 · 유통사 재확인 대기</span>}</span></td>
        <td className="block p-2 md:table-cell md:p-3"><strong className="block text-sm tabular-nums">{order.lines.length}개 품목</strong></td>
        <td className="flex items-baseline justify-between gap-2 border-t border-slate-100 p-2 md:table-cell md:border-0 md:p-3"><span className="text-sm text-slate-500 md:hidden">합계</span><span className="text-base font-semibold text-slate-950 md:text-sm md:font-normal">{!pricesVisible || order.knownTotal === null ? "가격 비공개" : `${won(order.knownTotal)}${order.marketPricePending ? " + 시세 품목 가격 미정" : ""}`}</span></td>
        <td className="block p-2 md:table-cell md:p-3"><div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap"><Button size="touch" variant="outline" onClick={() => setDeliveryOrderId(order.id)} type="button">배송 현황</Button><Button size="touch" variant="outline" disabled={busy || !store.canOrder} onClick={() => fromOrder(order, false)}>다시 담기</Button>
          {(order.status === "submitted" || (data.oneOrderPerDay && order.status === "received")) && order.deliveryDate && store.priceAvailable && store.policy.weekdays.length > 0 &&
            canOrderForDelivery(order.deliveryDate, store.policy) &&
            <Button size="touch" variant="outline" disabled={busy || !store.canOrder} onClick={() => fromOrder(order, true)}>마감 전 수정</Button>}</div></td>
      </tr><tr className="block md:table-row"><td colSpan={5} className="block min-w-0 py-2 md:table-cell">
        <StorefrontOrderDetail key={`${token}:${order.id}:${order.revision}:${data.orderDetailsEnabled === true}`}
          token={token} order={{ ...order, knownTotal: order.knownTotal }} documentReadEnabled={data.orderDetailsEnabled === true} />
      </td></tr></Fragment>)}</tbody></table>}
      {pricesReady && store.priceAvailable && Boolean(data?.orders.length) && <div className="flex items-center justify-between gap-2 text-sm">
        <Button disabled={data?.historyPage === 1 || busy} size="touch" variant="outline"
          onClick={() => void load(deliveryDate, (data?.historyPage ?? 1) - 1).catch(() => setMessage("이전 내역을 불러오지 못했습니다."))}>이전</Button>
        <span>{data?.historyPage ?? 1}페이지</span>
        <Button disabled={!data?.historyHasMore || busy} size="touch" variant="outline"
          onClick={() => void load(deliveryDate, (data?.historyPage ?? 1) + 1).catch(() => setMessage("다음 내역을 불러오지 못했습니다."))}>다음</Button>
      </div>}</section>}
    {tab === "data" && <section className="space-y-4 p-4 md:mx-4 md:my-4 md:rounded-lg md:border md:bg-white md:p-6"><h2 className="font-semibold">매장 데이터</h2>
      <p className="text-sm text-slate-600">이 매장의 현재 주문 링크에서 확인할 수 있는 자료입니다.</p>
      {data && <StoreOrderSummary pricesVisible={pricesVisible} orders={data.orders} page={data.historyPage} hasMore={data.historyHasMore} />}
      <div className="grid gap-3 md:grid-cols-3">
        <div className="rounded border p-4"><h3 className="font-semibold">최근 주문</h3>
          <p className="mt-2 text-2xl">{data?.orders.length ?? 0}건</p><p className="text-xs text-slate-600">현재 불러온 내역 페이지 기준</p>
          <Button className="mt-3" size="touch" variant="outline" onClick={() => setTab("history")}>주문 내역 보기</Button></div>
        <div className="rounded border p-4"><h3 className="font-semibold">판매가 변동</h3>
          <p className="mt-2 text-2xl">{!pricesReady ? "배송일 가격 확인 필요" : hasPriceDirections ? `${changedPrices.length}품목` : "비교 정보 없음"}</p>
          <p className="text-xs text-slate-600">현재 게시본과 직전 게시본 비교</p>
          <Button disabled={changedPrices.length === 0} className="mt-3" size="touch" variant="outline" onClick={() => { setCategory("전체"); setProductView("all"); setPriceChangesOnly(true); setTab("order"); }}>변동 품목 보기</Button></div>
        <div className="rounded border p-4"><h3 className="font-semibold">즐겨찾기</h3>
          <p className="mt-2 text-2xl">{data?.preferences.filter((item) => item.isFavorite && !item.isHidden).length ?? 0}품목</p>
          <Button className="mt-3" size="touch" variant="outline" onClick={() => { setPriceChangesOnly(false); setCategory("전체"); setProductView("favorites"); setTab("order"); }}>즐겨찾기 보기</Button></div>
      </div>
      {storeLogin && <StoreKakaoLoginPanel access={storeLogin} />}
      {costAccess ? <StoreCostPanel access={costAccess} /> : <div className="rounded border p-4"><h3 className="font-semibold">매장 자체 원가관리</h3>
        <p role="status" className="mt-2 text-sm text-slate-600">현재 주문 링크에서는 원가 자료를 제공하지 않습니다. 원가관리는 로그인한 매장의 전용 주소에서 확인해 주세요.</p></div>}
    </section>}
    {tab === "info" && <section className="space-y-3 p-4 md:mx-4 md:my-4 md:rounded-lg md:border md:bg-white md:p-6"><div className="flex items-center justify-between gap-3"><h2 className="font-semibold">매장 정보</h2>
      <Button size="touch" variant="outline" aria-expanded={showSettings} onClick={() => setShowSettings((value) => !value)}>설정</Button></div>
      {showSettings && <div className="rounded border p-3 text-sm"><p>즐겨찾기와 숨긴 품목은 주문 탭에서 변경할 수 있습니다.</p>
        <Button className="mt-2" size="touch" variant="outline" onClick={() => { setCategory("전체"); setPriceChangesOnly(false); setProductView("hidden"); setTab("order"); }}>숨긴 품목 보기</Button></div>}
      <p>매장: {store.customerName}</p><p>배송지: {store.deliveryAddress || "등록되지 않음"}</p>
      {loadError ? retryLoad : null}
      {!loading && !loadError && data?.memberManagement && <div className="space-y-2 rounded border p-3 text-sm" aria-label="구성원 관리 안내">
        {"href" in data.memberManagement
          ? <Link className="inline-flex min-h-[44px] items-center underline" href={data.memberManagement.href}>구성원 관리</Link>
          : <><p role="status">{data.memberManagement.message}</p><Button variant="outline" className="min-h-[44px]" onClick={() => void load(deliveryDate || undefined).catch(() => undefined)}>권한 다시 확인</Button></>}
      </div>}
      <p className="text-sm text-slate-600">배송지와 출입 정보 변경은 담당자에게 요청해 주세요.</p>
    </section>}
    {recipeEditor && store && <StoreRecipeEditor busy={recipeSaving} focusName={recipeEditor.focus} onClose={() => setRecipeEditor(null)} onSave={saveRecipes}
      products={recipeProducts} recipes={recipes} />}
    {bundleEditor && store && <StoreOrderBundleEditor busy={bundleSaving} bundles={bundles} onClose={() => setBundleEditor(null)} onSave={saveBundles}
      products={Array.from(new Map(store.lines.map(line => [line.productId, { productId: line.productId, name: line.name, spec: line.spec, unit: line.unit }])).values())}
      startWithNew={bundleEditor === "new"} />}
    {confirmDialog}
  </main>;
}
