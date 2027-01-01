import { storePartnersEnabled } from "@/lib/partner/store-menu";
import { storeAdsEnabled } from "@/lib/store/07-store-benefits";
import { cookies } from "next/headers";
import { StoreAppShell } from "@/components/store-app-shell";
import Link from "next/link";
import { PublicPricingDocument } from "@/components/public-pricing-document";
import { ErrorState } from "@/components/ui/state";
import { StoreMemberViews } from "@/components/store-member-views";
import { STORE_VIEWS, storeViewFrom } from "@/lib/store-navigation";
import { storeMemberSessionEnabled } from "@/lib/auth";
import type { StoreKakaoLogin } from "@/components/store-kakao-entry";
import { notFound, redirect } from "next/navigation";
import { priceSheetsEnabled } from "@/lib/pricing/feature";
import { storeOrderingEnabled } from "@/lib/pricing/store-order-feature";
import { StorefrontWorkspace } from "@/components/storefront-workspace";
import type { StoreCostAccess } from "@/components/store-cost-panel";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { getStoreMemberContext } from "@/lib/store/07-store-member-context";
import { canAccessStoreCosts } from "@/domains/organization/store-cost-access";
import { isCiLayoutFixturesEnabled } from "@/lib/ci-layout-fixtures";
import { PublicStoreTestBanner } from "@/components/public-store-test-banner";
import { StoreAddressManagementPanel } from "@/components/store-address-management-panel";
import { isStoreAddressCompanyEnabled } from "@/lib/store/07-store-address-management";
import { listStorePortalAccounts, listStorePortalOrders, type StorePortalAccount, type StorePortalOrder } from "@/lib/store/07-store-portal";
import { isStorePaymentStatusEnabled, readStorePaymentStatus } from "@/lib/store/07-store-payment-status";
import { StorePortal } from "@/components/store-portal";
import { readFirstOrderHome } from "@/application/storefront/first-order-home";
import { StoreRelationPreview } from "@/components/store-relation-preview";
import { recordStoreActivity, relationHomeEnabled } from "@/lib/store/07-store-activity";
import { orderCutoffGuidance } from "@/domains/order/order-cutoff-guidance";
import { storeHomeOrderSummary } from "@/domains/order/store-home-order-summary";
import { catalogPriceVisibilityEnabled, readStoreCatalogPriceVisible } from "@/lib/pricing/catalog-price-visibility-feature";
import { storeHistoryDateRange, type StoreHistoryPeriod } from "@/domains/order/store-history-period";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function priceVisible(selected: StorePortalAccount) {
  const selectedCustomerId = catalogPriceVisibilityEnabled(selected.companyId) ? await (await import("@/lib/store")).supabaseRequest<Array<{ customer_id: string }>>(
    `store_accounts?select=customer_id&company_id=eq.${encodeURIComponent(selected.companyId)}&id=eq.${encodeURIComponent(selected.storeAccountId)}&status=eq.active&business_status=in.(active,registration_pending)&limit=1`,
  ).then(rows => rows[0]?.customer_id ?? "").catch(() => "") : "";
  return readStoreCatalogPriceVisible(selected.companyId, selectedCustomerId);
}

export default async function StorePage({ searchParams }: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!priceSheetsEnabled() || !storeOrderingEnabled()) notFound();
  const params = await searchParams ?? {};
  let costAccess: StoreCostAccess = null;
  const companyId = typeof params.companyId === "string" ? params.companyId : "";
  const storeAccountId = typeof params.storeAccountId === "string" ? params.storeAccountId : "";
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (isFeatureEnabled("STORE_COSTS", companyId)) {
    costAccess = { message: "매장 구성원 로그인과 매장 주소를 확인해 주세요." };
    if (uuid.test(companyId) && uuid.test(storeAccountId)) {
      try {
        const member = await getStoreMemberContext({ companyId, storeAccountId });
        if (member && canAccessStoreCosts(member.role, "read")) {
          costAccess = { companyId, storeAccountId, canManage: canAccessStoreCosts(member.role, "manage") };
        }
      } catch { costAccess = { message: "매장 권한을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요." }; }
    }
  }
  // 12/31 대표(R30 S-11): 로그인 전 화면에는 원가관리 안내를 두지 않는다(추후 기능). 로그인 후 '데이터' 메뉴에서만.
  // Synthetic UI-only fixtures: no session, database, or operating feature switch.
  if (isCiLayoutFixturesEnabled() && /^store-cost-(owner|manager|staff)$/.test(String(params.fixture))) {
    costAccess = { companyId: "00000000-0000-4000-8000-000000000001",
      storeAccountId: "20000000-0000-4000-8000-000000000001", canManage: params.fixture !== "store-cost-staff" };
  }
  if (isCiLayoutFixturesEnabled() && params.fixture === "store-cost-access-error") {
    costAccess = { message: "매장 구성원 로그인과 매장 주소를 확인해 주세요." };
  }
  const rawError = typeof params.error === "string" ? params.error : "";
  const knownErrors = ["store_login_unavailable", "store_membership_required", "store_activation_required",
    "store_activation_phone_mismatch", "store_invitation_phone_mismatch", "business_status_verification_required",
    "missing_kakao_code", "kakao_token_failed", "kakao_user_failed", "kakao_callback_failed", "store_login_expired", "store_invitation_required"];
  const errorCode = rawError ? (knownErrors.includes(rawError) ? rawError : "unknown") : undefined;
  const scoped = uuid.test(companyId) && uuid.test(storeAccountId);
  let storeLogin: StoreKakaoLogin | null = (scoped || errorCode) && !(costAccess && "companyId" in costAccess)
    ? { enabled: storeMemberSessionEnabled(), ...(scoped ? { companyId, storeAccountId } : {}), errorCode } : null;
  if (isCiLayoutFixturesEnabled() && params.fixture === "store-kakao-login") {
    storeLogin = { enabled: true, companyId: "00000000-0000-4000-8000-000000000001", storeAccountId: "20000000-0000-4000-8000-000000000001", errorCode };
  }
  let addressAccess = false;
  if (scoped && isStoreAddressCompanyEnabled(companyId)) {
    try { const member = await getStoreMemberContext({ companyId, storeAccountId });
      addressAccess = member?.role === "owner" || member?.role === "manager"; } catch { addressAccess = false; }
  }
  if (scoped && isCiLayoutFixturesEnabled() && params.fixture === "store-address-management") addressAccess = true;
  let accounts: Awaited<ReturnType<typeof listStorePortalAccounts>> = null;
  let portalError = false;
  try { accounts = await listStorePortalAccounts(); } catch { portalError = true; }
  if (isCiLayoutFixturesEnabled() && params.fixture === "store-portal-source-document") {
    portalError = false; addressAccess = Boolean(scoped);
    accounts = [{companyId:"00000000-0000-4000-8000-000000000001",storeAccountId:"20000000-0000-4000-8000-000000000001",
      customerName:"합성 공개 가입 매장",hasCostAccess:false,canManageMembers:true,canManageAddress:true,
      documents:[{title:"합성 가입 단가표",kind:"sheet",href:"/pricing-document#synthetic-source",canOrder:false,validUntil:"2099-12-31"}]}];
  }
  // CX-11 직접 가입 화면 픽스처(CI 전용, 세션·DB 없음): guest=로그인 전, new=로그인했고 매장 없음(입력 폼), profile=가입 직후 홈.
  const directFixture = isCiLayoutFixturesEnabled() && /^store-direct-signup-(guest|new|profile|connected)$/.test(String(params.fixture)) ? String(params.fixture) : undefined;
  if (directFixture) { portalError = false; accounts = directFixture === "store-direct-signup-guest" ? null : directFixture === "store-direct-signup-connected"? [{ companyId: "00000000-0000-4000-8000-000000000001", storeAccountId: "20000000-0000-4000-8000-0000000000c1", customerName: "합성 연결 유통 매장", hasCostAccess: false, canManageMembers: false, canManageAddress: false, documents: [] }] : []; }
  const fixture = isCiLayoutFixturesEnabled() && (params.fixture === "s1-single" || params.fixture === "fo3-address" || params.fixture === "fo3-order" || params.fixture === "s1-multi" || params.fixture === "s6-history" || params.fixture === "s23-payment" || params.fixture === "s4-documents" || params.fixture === "cx63-price-search" || params.fixture === "cx145-catalog-only" || params.fixture === "cx149-received-home" || params.fixture === "x8-order" || params.fixture === "x8-empty") ? params.fixture : null;
  const fixtureTomorrow = new Date(Date.now() + 86_400_000).toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" });
  const legacyFixture = isCiLayoutFixturesEnabled() && params.fixture === "store-portal-source-document";
  const fixtureAccounts = fixture ? Array.from({ length: fixture === "s1-multi" ? 2 : 1 }, (_, index) => ({
    // cx149-received-home만 별도 회사(플래그 allowlist 대상). 다른 fixture는 기존 회사 그대로.
    companyId: fixture === "cx149-received-home" ? "00000000-0000-4000-8000-0000000000e1" : "00000000-0000-4000-8000-000000000001",
    storeAccountId: `20000000-0000-4000-8000-00000000000${index + 1}`,
    ...(fixture === "s4-documents" || fixture === "cx145-catalog-only" || fixture === "cx149-received-home" ? { businessType: "농산", companyName: "합성 유통", catalogHref: "/store?view=order#synthetic-catalog" } : {}),
    ...(fixture === "s1-multi" ? { companyName: index ? "합성 나 유통" : "합성 가 유통" } : {}),
    customerName: index === 0 || (fixture === "s1-multi" && params.sameName === "1") ? "합성 가 매장" : "합성 나 매장",
    settlementAccount: { bank: "합성은행", number: "123-456-7890", holder: "합성 유통" },
    hasCostAccess: index === 0, canManageMembers: index === 0,
    canManageAddress: fixture === "fo3-address",
    documents: fixture === "cx145-catalog-only" || fixture === "cx149-received-home" ? [] : fixture === "cx63-price-search" ? [
      { title: "합성 받은 단가표", kind: "sheet" as const, href: "/store#synthetic-cx63-sheet", canOrder: true, validUntil: "2099-12-31" },
      { title: "합성 받은 견적서", kind: "quote" as const, href: "/pricing-document#synthetic-cx63-quote", canOrder: false, validUntil: "2099-12-31" },
    ] : fixture === "s4-documents" ? [
      { title: "합성 농산 단가표", industry: "농산", kind: "sheet" as const, href: "/store#synthetic-s4-valid", canOrder: true, validUntil: fixtureTomorrow, itemCount: 8 },
      { title: "합성 기간 지난 단가표", industry: "주류", kind: "sheet" as const, href: "/store#synthetic-s4-expired", canOrder: false, validUntil: "2000-01-01", itemCount: 3 },
    ] : index === 0 ? [
      { title: "합성 주문 문서", kind: "sheet" as const, href: "/store#synthetic-s1-order", canOrder: true, validUntil: "2099-12-31" },
      { title: "합성 공유 문서", kind: "sheet" as const, href: "/pricing-document#synthetic-s3-share", canOrder: false, validUntil: "2099-12-31" },
    ] : [],
  })) : null;
  const memberAccounts = fixtureAccounts ?? (directFixture || legacyFixture ? [] : accounts ?? []);
  const keyOf = (account: { companyId: string; storeAccountId: string }) => `${account.companyId}:${account.storeAccountId}`;
  const cookie = (await cookies()).get("maju_store_choice")?.value;
  const preferred = scoped ? `${companyId}:${storeAccountId}` : cookie;
  const selected = memberAccounts.find(account => keyOf(account) === preferred) ??
    (memberAccounts.length === 1 || (!scoped && !params.document) ? memberAccounts[0] : undefined);
  const view = storeViewFrom(typeof params.view === "string" ? params.view : scoped && costAccess && "companyId" in costAccess ? "data" : undefined);
  const unifiedMobileShell = Boolean(selected && (fixture || isFeatureEnabled("STORE_MOBILE_ORDER_PAGES", selected.companyId)));
  const mobileShellV2 = Boolean(selected && isFeatureEnabled("MOBILE_SHELL_V2", selected.companyId));
  // CX-149: 플래그를 켠 회사의 매장 홈은 "받은 단가표 품목 목록 + 담기"로 바로 연다(하단 카드·문서 2열 화면 대신).
  // 주문 화면(전체 상품 링크 토큰)은 해시에 있어 서버가 보지 못하므로 catalogHref로 이동한다. 가격은 주문 화면이 self_order_price_v2로만 받는다.
  if (selected && typeof params.view !== "string" && view === "home" && !params.document && selected.catalogHref && isFeatureEnabled("STORE_RECEIVED_ORDER_HOME", selected.companyId))
    redirect(selected.catalogHref.replace("view=order", "view=order&received=1"));
  const storeHref = (nextView: string, account?: typeof selected) => {
    const next = new URLSearchParams({ view: nextView });
    if (account && memberAccounts.length > 1) {
      next.set("companyId", account.companyId);
      next.set("storeAccountId", account.storeAccountId);
    }
    if (fixture) next.set("fixture", fixture);
    if (fixture === "s1-multi" && params.sameName === "1") next.set("sameName", "1");
    return `/store?${next}`;
  };
  const stores = memberAccounts.map(account => ({ key: keyOf(account), name: account.customerName, company: account.companyName, href: storeHref(view, account) }));
  const paymentEnabled = Boolean(selected && isStorePaymentStatusEnabled(selected.companyId));
  const homeV2 = Boolean(selected && (fixture === "s23-payment" || isFeatureEnabled("STORE_HOME_V2", selected.companyId)));
  const today = fixture === "s23-payment" ? "2099-01-21" : new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" });
  const historyPeriod = (["month", "previous", "three", "custom"].includes(String(params.historyPeriod)) ? params.historyPeriod : "month") as StoreHistoryPeriod;
  const historyFrom = typeof params.historyFrom === "string" ? params.historyFrom : "";
  const historyTo = typeof params.historyTo === "string" ? params.historyTo : "";
  const historyRange = view === "history" && homeV2 ? storeHistoryDateRange(historyPeriod, today, historyFrom, historyTo) : null;
  const historyDetails = fixture === "s6-history" || fixture === "s23-payment" || paymentEnabled || Boolean(selected && isFeatureEnabled("STORE_ORDER_HISTORY", selected.companyId));
  const homeSummaryEnabled = Boolean(selected && view === "home" && !params.document &&
    ((fixture === "x8-order" || fixture === "x8-empty") || isFeatureEnabled("STORE_ORDER_HISTORY", selected.companyId)));
  const requestedDocument = view === "home" && typeof params.document === "string" ? params.document : null;
  const receivedDocuments = Boolean(selected && view === "home" && !requestedDocument &&
    (fixture === "s4-documents" || isFeatureEnabled("STORE_RECEIVED_DOCUMENTS_HOME", selected.companyId) || relationHomeEnabled(selected.companyId)));
  const orderHref = selected?.documents.find(document => document.canOrder && document.href.startsWith("/store#"))?.href;
  const scheduleHref = orderHref ?? selected?.catalogHref;
  // 같은 요청의 주문 마감과 첫 주문 안내에서만 공유한다. 다른 매장·요청으로 넘기지 않는다.
  const scheduleToken = scheduleHref?.split("#")[1];
  const schedule = (receivedDocuments || homeSummaryEnabled) && scheduleToken &&
    fixture !== "s4-documents" && fixture !== "x8-order" && fixture !== "x8-empty"
    ? import("@/lib/pricing/storefront").then(m => m.readStorefront(scheduleToken)).catch(() => null)
    : undefined;
  const visible = selected ? priceVisible(selected).catch(() => false) : true;
  let orders: StorePortalOrder[] = [], historyError = false;
  let paymentSummary: Awaited<ReturnType<typeof readStorePaymentStatus>> = null, paymentError = false;
  const loadHistory = view === "history" || homeSummaryEnabled || (view === "home" && homeV2 && paymentEnabled);
  if (loadHistory && selected) {
    if (fixture === "x8-order") orders = [{ id: "synthetic-tomorrow", delivery_date: fixtureTomorrow, status: "submitted", known_total: 23100,
      submitted_at: new Date().toISOString(), has_market_price: false, lines: [
        { id: "x8-line-1", product_name: "합성 양파", specification: "10kg", sales_unit: "박스", quantity: 1, unit_price: 11000, total_amount: 11000 },
        { id: "x8-line-2", product_name: "합성 대파", specification: "1kg", sales_unit: "단", quantity: 2, unit_price: 6050, total_amount: 12100 },
      ] }];
    else if (fixture === "x8-empty") orders = [];
    else if (fixture === "s6-history") orders = [{
      id: "synthetic-delivered", delivery_date: "2099-01-02", status: "delivered", known_total: 11100,
      submitted_at: "2099-01-01T00:00:00Z", updated_at: "2026-11-18T10:00:00.000Z", has_market_price: true, request_memo: "오전 배송 후 입구 안쪽에 놓아 주세요.", lines: [
        { id: "synthetic-line-1", product_name: "합성 친환경 국내산 햇양파 아주 긴 상품 이름", specification: "10 kg", sales_unit: "박스", quantity: 1, unit_price: 11100, total_amount: 11100 },
        { id: "synthetic-line-2", product_name: "합성 대파", specification: "1 kg", sales_unit: "단", quantity: 2, unit_price: null, total_amount: null },
      ],
      deliveryStatus: { completedAt: "2026-11-18T10:00:00.000Z", confirmedVehicle: "1호차" },
      document: { id: "30000000-0000-4000-8000-000000000001", revision: 2, documentNumber: "합성-명세서-001", totalAmount: 11100,
        lines: [{ id: "line-1", name: "합성 양파", specification: "10kg", unit: "망", quantity: 1, unitPrice: 10000, lineAmount: 10000 }, { id: "line-2", name: "배송비", unit: "건", quantity: 1, unitPrice: 1100, lineAmount: 1100 }] },
    }];
    else if (fixture === "s23-payment") {
      orders = [
        { id: "synthetic-payment-pending", delivery_date: "2099-01-02", status: "delivered", known_total: 11000, submitted_at: "2099-01-01T00:00:00Z", has_market_price: false,
          document: { id: "30000000-0000-4000-8000-000000000011", revision: 1, documentNumber: "합성-전표-대기", totalAmount: 11000,
            lines: [{ id: "synthetic-payment-line-1", name: "합성 양파", unit: "망", quantity: 1, unitPrice: 11000, lineAmount: 11000 }] } },
        { id: "synthetic-payment-confirmed", delivery_date: "2099-01-03", status: "delivered", known_total: 22000, submitted_at: "2099-01-02T00:00:00Z", has_market_price: false,
          document: { id: "30000000-0000-4000-8000-000000000022", revision: 1, documentNumber: "합성-전표-입금", totalAmount: 22000,
            lines: [{ id: "synthetic-payment-line-2", name: "합성 대파", unit: "단", quantity: 2, unitPrice: 11000, lineAmount: 22000 }] } },
      ];
      paymentSummary = { month: "2099-01", orderTotal: 33000, unpaidTotal: 11000, amountIncomplete: false, paymentDueDate: "2099-01-31", orders: [
        { orderId: "synthetic-payment-pending", amount: 11000, unpaid: 11000, status: "pending", documentNumber: "합성-전표-대기", paymentDueDate: "2099-01-31", amountIncomplete: false },
        { orderId: "synthetic-payment-confirmed", amount: 22000, unpaid: 0, status: "confirmed", documentNumber: "합성-전표-입금", paymentDueDate: "2099-01-31", amountIncomplete: false },
      ] };
      if (params.payment === "error") { paymentSummary = null; paymentError = true; }
      if (params.payment === "empty") { orders = []; paymentSummary = { month: "2099-01", orderTotal: 0, unpaidTotal: 0, amountIncomplete: false, paymentDueDate: "", orders: [] }; }
    }
    else if (fixture) orders = [{ id: "synthetic-order", delivery_date: "2099-01-02", status: "submitted", known_total: selected === memberAccounts[0] ? 11100 : 22200, submitted_at: "2099-01-01T00:00:00Z", has_market_price: false }];
    else {
      try { orders = await listStorePortalOrders(selected, historyDetails, historyRange ?? undefined); } catch { historyError = true; }
      if ((view === "history" || (view === "home" && homeV2)) && paymentEnabled && !historyError) {
        try { paymentSummary = await readStorePaymentStatus(selected, orders as Array<StorePortalOrder & { known_total: number }>, new Date(), homeV2); } catch { paymentError = true; }
      }
    }
  }
  const catalogPriceVisible = await visible;
  if (!catalogPriceVisible) {
    orders = orders.map(order => ({ ...order, known_total: null,
      lines: order.lines?.map(line => ({ ...line, unit_price: null, total_amount: null })),
      ...(order.document ? { document: { ...order.document, totalAmount: null,
        lines: order.document.lines.map(line => ({ ...line, unitPrice: null, lineAmount: null })) } } : {}) }));
    paymentSummary = null;
  }
  // Only documents already visible to the selected member can be embedded.
  const documentKey = (href: string) => {
    const [path, token] = href.split("#");
    return `${path === "/pricing-document" ? "shared" : "issued"}-${token?.split(".")[0] ?? ""}`;
  };
  const openedDocument = requestedDocument && selected?.documents.find(document => documentKey(document.href) === requestedDocument);
  // CX-141: 로그인한 매장의 활동 기록(플래그를 켠 회사만, 실패해도 화면은 그대로). 홈 열기 = 마지막 접속.
  const relation = (selected as StorePortalAccount | undefined)?.relation;
  if (selected && relation) await recordStoreActivity(selected.companyId, selected.storeAccountId, requestedDocument ? "document" : view === "order" ? "catalog" : "home");
  const homeHref = storeHref("home", selected);
  const documentView = requestedDocument ? <div className="space-y-3">
    <Link className="inline-flex min-h-11 items-center underline" href={homeHref}>받은 문서 목록</Link>
    {openedDocument ? openedDocument.href.startsWith("/pricing-document#")
      ? <PublicPricingDocument key={requestedDocument} embedded={{ token: openedDocument.href.split("#")[1], orderHref: storeHref("order", selected) }} />
      : <StorefrontWorkspace key={requestedDocument} previewToken={openedDocument.href.split("#")[1]} />
      : <ErrorState message="받은 문서를 사용할 수 없습니다." description="선택한 매장과 링크의 열람기간을 확인해 주세요." />}
  </div> : null;
  const currentDate = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" });
  const latestPriceSheet = selected?.documents.find(document => document.kind === "sheet" && document.validUntil >= currentDate);
  let cutoff: string | undefined, cutoffRemaining: string | undefined;
  if (receivedDocuments && fixture === "s4-documents") cutoff = "2099-01-01 22:00";
  else if (homeSummaryEnabled && (fixture === "x8-order" || fixture === "x8-empty")) cutoffRemaining = "5시간";
  else if (schedule) {
    try {
      const storefront = await schedule;
      if (storefront?.canOrder && storefront.nextDeliveryDate) {
        const day = new Date(`${storefront.nextDeliveryDate}T00:00:00Z`);
        day.setUTCDate(day.getUTCDate() - storefront.policy.cutoffDaysBefore);
        cutoff = `${day.toISOString().slice(0, 10)} ${storefront.policy.cutoffTime.slice(0, 5)}`;
        const guidance = orderCutoffGuidance(storefront.nextDeliveryDate, storefront.policy, new Date());
        if (guidance.open) cutoffRemaining = guidance.message.split(" 남음")[0];
      }
    } catch { /* Documents remain available when delivery policy cannot be read. */ }
  }
  const documentHref = (document: { href: string }) =>
    `${homeHref}&document=${encodeURIComponent(documentKey(document.href))}`;
  // R32 FO-3: 플래그가 켜진 회사의 첫 주문 전 매장만 체크리스트 홈(주문한 적이 있으면 null → 기존 홈).
  const firstOrder = !selected || view !== "home" || requestedDocument ? null
    : fixture === "fo3-address" || fixture === "fo3-order" ? { stage: fixture === "fo3-address" ? "address" as const : "order" as const, companyName: "합성 유통", confirmed: false, phone: "0200000000", cutoffLine: "오늘 밤 11시까지 주문하면 내일 도착", catalogHref: null,
      document: fixture === "fo3-order" ? { title: "합성 단가표", itemCount: 24, validUntil: "2099-12-31", canOrder: true, orderHref: "/store?view=order#synthetic-fo3" } : null }
    : isFeatureEnabled("FIRST_ORDER_V2", selected.companyId) ? await readFirstOrderHome(selected, today, {
        orders: loadHistory && !historyError && !fixture ? orders : undefined, schedule,
      }) : null;
  // 12/28 대표 "주문하기로 넘어가면 한 번 더 들어가는 게 이상": 주문되는 단가표는 문서 화면을 거치지 않고 바로 주문(분류 칩 있는 주문 화면)으로.
  const orderOrDocumentHref = (document: { href: string; canOrder?: boolean }) =>
    document.canOrder ? document.href.replace("/store#", "/store?view=order#") : documentHref(document);
  const latestOrderable = latestPriceSheet && selected?.documents.some(document => document.href === latestPriceSheet.href && document.canOrder);
  const home = selected ? <StorePortal accounts={[selected]} loginEnabled memberView documentHref={orderOrDocumentHref} firstOrder={firstOrder}
    hideSingleDocumentOnMobile={Boolean(latestPriceSheet && !firstOrder)} /> : null;
  const ReceivedDocuments = receivedDocuments ? (await import("@/components/store-received-documents")).StoreReceivedDocuments : null;
  const PriceSearch = selected && view === "home" && !requestedDocument &&
    (fixture === "cx63-price-search" || isFeatureEnabled("STORE_PRICE_SEARCH", selected.companyId))
    ? (await import("@/components/store-price-search")).StorePriceSearch : null;
  const memberView = memberAccounts.length ? <StoreMemberViews
    autoOrderEnabled={Boolean(selected && isFeatureEnabled("STORE_AUTO_ORDER", selected.companyId))}
    homeV2={homeV2} infoV2={homeV2} today={today} historyPeriod={historyPeriod} historyFrom={historyFrom} historyTo={historyTo}
    key={selected ? keyOf(selected) : "choose"} account={selected} view={view} stores={stores}
    deliveryPhotosEnabled={fixture === "s6-history" || Boolean(selected && isFeatureEnabled("DELIVERY_ORDER_PHOTOS", selected.companyId))}
    menu={STORE_VIEWS.map(value => storeHref(value, selected))}
    orders={orders} historyError={historyError} historyDetails={historyDetails} paymentSummary={paymentSummary} paymentError={paymentError} documentView={documentView}
    latestPriceSheet={latestPriceSheet && !firstOrder ? { href: documentHref(latestPriceSheet), orderHref: latestOrderable ? latestPriceSheet.href.replace("/store#", "/store?view=order#") : undefined, title: latestPriceSheet.title, validUntil: latestPriceSheet.validUntil } : undefined}
    homeOrder={homeSummaryEnabled && scheduleHref && !firstOrder ? { error: historyError, href: scheduleHref.replace("/store#", "/store?view=order#"), cutoffRemaining,
      summary: storeHomeOrderSummary(orders, fixtureTomorrow) } : undefined}
    unifiedMobileShell={unifiedMobileShell} home={<>
      {/* 12/28: 첫 주문 전에는 [첫 주문 보내기] 체크리스트를 맨 위에 — 단가 목록 끝까지 내려야 보이던 문제 */}
      {firstOrder && <div className="md:hidden">{home}</div>}
      {/* 12/28: 받은 단가표로 주문할 수 있으면 "확인 전 미리보기" 목록은 홈에서 뺀다(같은 품목이 두 번 보이고 안내가 서로 달랐다). */}
      {selected && relation && !relation.confirmed && !selected.documents.some(document => document.canOrder) && <StoreRelationPreview companyName={(selected as StorePortalAccount).companyName} products={relation.products ?? []} />}
      {/* 12/28: 휴대폰 홈은 주문·단가표·입금만 — 품목 단가 목록은 PC 홈과 [주문] 화면에서. */}
      {selected && PriceSearch && <div className="hidden md:block"><PriceSearch companyId={selected.companyId} storeAccountId={selected.storeAccountId}
        documents={selected.documents.map(document => ({ key: documentKey(document.href), title: document.title, kind: document.kind }))} /></div>}
      {selected && ReceivedDocuments ? <>
      {!firstOrder && <div className="md:hidden">{home}</div>}
      <div className="hidden md:block">
        <ReceivedDocuments account={selected} today={today}
          industry={typeof params.industry === "string" ? params.industry : undefined} cutoff={cutoff}
          cartHref={orderHref?.replace("/store#", "/store?view=order#") ?? selected.catalogHref}
          industryHref={industry => industry ? `${homeHref}&industry=${encodeURIComponent(industry)}` : homeHref}
          documentHref={documentHref}
          orderHref={document => document.href.replace("/store#", "/store?view=order#")} />
      </div>
      </> : firstOrder ? <div className="hidden md:block">{home}</div> : home}
    </>}
  /> : null;
  const benefitsHref = selected && (storeAdsEnabled(selected.companyId) || storePartnersEnabled(selected.companyId))
    ? "/store/benefits?" + new URLSearchParams({ companyId: selected.companyId, storeAccountId: selected.storeAccountId })
    : undefined;
  return <><meta name="referrer" content="no-referrer" /><PublicStoreTestBanner /><StoreAppShell benefitsHref={benefitsHref} signedIn={memberAccounts.length > 0} stores={stores} selectedStore={selected && memberAccounts.length > 1 ? keyOf(selected) : undefined}
    mobile={selected && (unifiedMobileShell || mobileShellV2) ? { storeName: selected.customerName } : undefined} mobileShellV2={mobileShellV2}>
    {!memberView && addressAccess && <div className="mx-auto max-w-6xl px-5 pt-5"><a className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg border border-teal-700 bg-white px-4 font-medium text-teal-800 sm:w-auto" href="#store-address-management">배송지 주소 확인·수정</a></div>}
    <StorefrontWorkspace key={costAccess && "companyId" in costAccess ? `${costAccess.companyId}:${costAccess.storeAccountId}` : "public"} costAccess={costAccess} storeLogin={storeLogin} memberView={memberView} portal={<StorePortal accounts={accounts} fixture={directFixture} error={portalError} loginEnabled={directFixture ? true : storeMemberSessionEnabled()} view={view} />} />
    {!memberView && addressAccess && <main id="store-address-management" className="mx-auto max-w-6xl scroll-mt-4 p-5"><StoreAddressManagementPanel companyId={companyId} storeAccountId={storeAccountId} /></main>}</StoreAppShell></>;
}
