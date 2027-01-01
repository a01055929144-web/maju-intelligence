import { readSoldOutProductIds, soldOutViolations } from "@/lib/pricing/product-sold-out";
import { recordStoreActivity } from "@/lib/store/07-store-activity";
import { NextRequest, NextResponse } from "next/server";
import { storeOrderDetailEnabled } from "@/lib/pricing/store-order-detail-feature";
import { readStorePromotionAvailability } from "@/lib/pricing/storefront-promotion-availability";
import { storeOrderCutoffGuidanceEnabled } from "@/lib/pricing/store-order-cutoff-feature";
import { dateField, isId } from "@/domains/pricing/document";
import { storeMemberSessionEnabled } from "@/lib/auth";
import { priceSheetsEnabled } from "@/lib/pricing/feature";
import { storeOrderingEnabled } from "@/lib/pricing/store-order-feature";
import { storeOrderDeliverySnapshotEnabled } from "@/lib/pricing/store-order-delivery-feature";
import { orderReceiptDraftEnabled } from "@/lib/erp-order-documents-feature";
import { syncStoreOrderSaleDocument } from "@/lib/pricing/store-order-sale-document";
import { placeStoreOrderWithDelivery } from "@/lib/pricing/store-order-delivery-producer";
import { readStorefront } from "@/lib/pricing/storefront";
import { getStoreOrderActor } from "@/lib/pricing/store-order-member";
import { readStoreBenefits, storeAdsEnabled } from "@/lib/store/07-store-benefits";
import { getStoreOrderMemberContext } from "@/lib/store/07-store-member-context";
import { toPublicStorefront } from "@/lib/pricing/storefront-public";
import { verifyStoreLinkToken } from "@/lib/pricing/store-link-token";
import { isStoreMemberCompanyAllowlisted } from "@/lib/store/07-store-member-feature";
import { supabaseRequest } from "@/lib/store";
import { getStoreDeliveryEligibility,storeAddressVerificationEnabled } from "../../../lib/pricing/store-delivery-eligibility";
import { deliveryEligibilityMessage } from "../../../domains/order/delivery-eligibility";
import { DELIVERY_REASON_LABEL, deliveryDayState } from "../../../domains/order/order-rules";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { parseLineRequests, saveStoreLineRequests } from "@/application/storefront/save-line-requests";
import { storeOrderErrorMessage } from "@/lib/pricing/store-order-error-message";
import { readCustomerDeliveryInfo } from "@/lib/pricing/store-delivery-info-read";
import { orderQuantityStepperEnabled } from "@/lib/order-quantity-stepper-feature";
import { readStoreRouteProgress } from "@/application/delivery/store-route-progress-read";
import { hasOrderQuantityPrecision } from "@/domains/order/quantity-step";
import { storeFixedOrderBoardEnabled } from "@/lib/store/07-store-fixed-board-feature";
import { reviewKey, validateOutsideSheet } from "@/lib/pricing/store-catalog-order-validation";
import { readStoreCatalogPriceVisible } from "@/lib/pricing/catalog-price-visibility-feature";
import { scheduleOrderPushAfterResponse } from "@/lib/order-push-cron";
import { getStoreSettlementAccount } from "@/lib/store/07-store-settlement-account";

export const dynamic = "force-dynamic";

function unavailable() {
  return NextResponse.json(
    { message: "매장 링크를 사용할 수 없습니다." },
    {
      status: 404,
      headers: {
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      },
    },
  );
}

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return (
      new URL(origin).host.toLowerCase() ===
      (request.headers.get("host") || request.nextUrl.host).toLowerCase()
    );
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest) {
  if (!priceSheetsEnabled() || !storeOrderingEnabled()) return unavailable();
  if (!sameOrigin(request))
    return NextResponse.json(
      { message: "같은 화면에서 다시 시도해 주세요." },
      { status: 403 },
    );
  try {
    const body = (await request.json()) as {
      token?: unknown;
      deliveryDate?: unknown;
      historyPage?: unknown;
      orderDetailId?: unknown;
    };
    if (typeof body.token !== "string" || body.token.length > 200)
      return unavailable();
    const token = body.token;
    if (body.orderDetailId !== undefined && !isId(body.orderDetailId))
      return NextResponse.json({ message: "주문을 확인해 주세요." }, { status: 400 });
    const requestedDate =
      body.deliveryDate === undefined ? undefined : body.deliveryDate;
    if (requestedDate !== undefined && typeof requestedDate !== "string")
      return NextResponse.json(
        { message: "배송일을 확인해 주세요." },
        { status: 400 },
      );
    if (requestedDate) {
      try {
        dateField(requestedDate);
      } catch {
        return NextResponse.json(
          { message: "배송일을 확인해 주세요." },
          { status: 400 },
        );
      }
    }
    const historyPage =
      body.historyPage === undefined ? 1 : Number(body.historyPage);
    if (
      !Number.isSafeInteger(historyPage) ||
      historyPage < 1 ||
      historyPage > 1000
    )
      return NextResponse.json(
        { message: "내역 페이지를 확인해 주세요." },
        { status: 400 },
      );
    const store = await readStorefront(token, requestedDate);
    if (!store) return unavailable();
    let memberManagement: { href: string } | { message: string } | undefined;
    let orderMember: Awaited<ReturnType<typeof getStoreOrderMemberContext>> = null;
    let memberLookupFailed = false;
    let memberLogin: { enabled: boolean; companyId?: string; storeAccountId?: string; message?: string } | undefined;
    if (storeMemberSessionEnabled() && isStoreMemberCompanyAllowlisted(store.companyId)) {
      try {
        const member = await getStoreOrderMemberContext({ companyId: store.companyId, customerId: store.customerId });
        if (member && member.status === "active" && member.companyId === store.companyId &&
          member.customerId === store.customerId && isId(member.storeAccountId) &&
          ["owner", "manager", "staff"].includes(member.role)) orderMember = member;
        memberManagement = orderMember && (orderMember.role === "owner" || orderMember.role === "manager")
          ? { href: `/store/members?${new URLSearchParams({ companyId: store.companyId, storeAccountId: orderMember.storeAccountId })}` }
          : { message: "구성원 관리는 이 매장의 점주·관리자로 로그인한 뒤 이용해 주세요." };
      } catch {
        memberLookupFailed = true;
        memberManagement = { message: "구성원 권한을 확인하지 못했습니다. 잠시 후 다시 확인해 주세요." };
      }
      if (!orderMember) {
        memberLogin = { enabled: false, message: "이 매장의 구성원 로그인 주소를 확인할 수 없습니다. 담당자에게 매장 계정 상태를 확인해 주세요." };
        try {
          const accounts = await supabaseRequest<Array<{ id: string }>>(`store_accounts?company_id=eq.${encodeURIComponent(store.companyId)}&customer_id=eq.${encodeURIComponent(store.customerId)}&status=eq.active&business_status=in.(active,registration_pending)&select=id&limit=1`);
          if (accounts[0] && isId(accounts[0].id)) memberLogin = { enabled: true, companyId: store.companyId, storeAccountId: accounts[0].id };
        } catch { memberLogin = { enabled: false, message: "매장 로그인 정보를 불러오지 못했습니다. 로그인 상태를 다시 확인하거나 담당자에게 문의해 주세요." }; }
      }
    }
    const catalogPriceVisible = await readStoreCatalogPriceVisible(store.companyId, store.customerId);
    // 12/20 매장 홈 새 모양: 대표 회사만. 입금 계좌는 로그인한 구성원에게만(기존 계좌 공개 규칙 그대로).
    const homeV2 = isFeatureEnabled("STORE_HOME_V2", store.companyId);
    const settlementAccount = homeV2 && orderMember
      ? await getStoreSettlementAccount({ companyId: orderMember.companyId, storeAccountId: orderMember.storeAccountId }, orderMember).catch(() => null)
      : null;
    const detailEnabled = storeOrderDetailEnabled(store.companyId);
    if (body.orderDetailId !== undefined) {
      if (!detailEnabled || !store.priceAvailable) return unavailable();
      if (!orderMember) return NextResponse.json({ message: "이 매장의 구성원으로 로그인한 뒤 확인해 주세요." }, { status: 403 });
      const { listStorePortalOrders } = await import("@/lib/store/07-store-portal");
      const orderDetail = (await listStorePortalOrders({ companyId: orderMember.companyId,
        storeAccountId: orderMember.storeAccountId }, true)).find(order => order.id === body.orderDetailId);
      if (!orderDetail) return unavailable();
      const visibleDetail = catalogPriceVisible ? orderDetail : {
        ...orderDetail,
        known_total: null,
        lines: orderDetail.lines?.map(line => ({ ...line, unit_price: null, total_amount: null })),
        ...(orderDetail.document ? { document: {
          ...orderDetail.document,
          totalAmount: null,
          lines: orderDetail.document.lines.map(line => ({ ...line, unitPrice: null, lineAmount: null })),
        } } : {}),
      };
      return NextResponse.json({ orderDetail: visibleDetail }, { headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
    }
    // CX-157: 새 열(needs_reconfirm)은 SQL이 적용된 회사에서만 읽는다. 켜지 않은 회사의 조회는 그대로.
    const oneOrderPerDay = isFeatureEnabled("STORE_ONE_ORDER_PER_DAY", store.companyId);
    const orders = store.priceAvailable
      ? await supabaseRequest<
          {
            id: string;
            delivery_date: string | null;
            status: string;
            known_total: number;
            has_market_price: boolean;
            submitted_at: string;
            revision: number;
            request_memo: string;
            store_account_id?: string | null;
            ordered_by_member_id?: string | null;
            needs_reconfirm?: boolean;
          }[]
        >(
          `store_orders?company_id=eq.${encodeURIComponent(store.companyId)}&customer_id=eq.${store.customerId}&select=id,delivery_date,status,known_total,has_market_price,submitted_at,revision,request_memo${orderMember ? ",store_account_id,ordered_by_member_id" : ""}${oneOrderPerDay ? ",needs_reconfirm" : ""}&order=submitted_at.desc,id.desc&limit=11&offset=${(historyPage - 1) * 10}`,
        )
      : [];
    const visibleOrders = orders.slice(0, 10);
    const mobileOrderPages = Boolean(orderMember && isFeatureEnabled("STORE_MOBILE_ORDER_PAGES", store.companyId));
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
    const todayOrder = mobileOrderPages
      ? visibleOrders.find(order => order.delivery_date === today && !["cancelled", "delivered"].includes(order.status))
      : undefined;
    const routeProgress = todayOrder
      ? await readStoreRouteProgress(store.companyId, store.customerId, today)
      : null;
    const authorIds = orderMember ? Array.from(new Set(visibleOrders.filter(order => order.store_account_id === orderMember.storeAccountId && isId(order.ordered_by_member_id)).map(order => order.ordered_by_member_id!))) : [];
    const authors = authorIds.length && orderMember ? await supabaseRequest<Array<{ id: string; role: string; app_users: { name: string | null } | null }>>(
      `store_account_members?company_id=eq.${encodeURIComponent(store.companyId)}&store_account_id=eq.${orderMember.storeAccountId}&id=in.(${authorIds.join(",")})&select=id,role,app_users(name)&limit=10`,
    ) : [];
    const authorLabels = new Map(authors.map(author => [author.id, `${author.app_users?.name?.trim().slice(0, 80) || "이름 미등록"} · ${{ owner: "점주", manager: "관리자", staff: "직원" }[author.role] || "구성원"}`]));
    const orderIds = visibleOrders.map((order) => order.id);
    const lines = orderIds.length
      ? await supabaseRequest<
          {
            order_id: string;
            product_id: string;
            promotion_id: string | null;
            product_name: string;
            specification: string;
            sales_unit: string;
            quantity: number;
            unit_price: number | null;
            tax_type: string;
            supply_amount: number | null;
            tax_amount: number | null;
            total_amount: number | null;
            line_memo?: string | null;
          }[]
        >(
          // 12/15: 최근 품목 요청사항을 다시 고를 수 있게 매장 자신의 주문 줄 메모도 함께 읽는다.
          `store_order_lines?company_id=eq.${encodeURIComponent(store.companyId)}&order_id=in.(${orderIds.join(",")})&select=order_id,product_id,promotion_id,product_name,specification,sales_unit,quantity,unit_price,tax_type,supply_amount,tax_amount,total_amount,line_memo&limit=1000`,
        )
      : [];
    const byOrder = new Map<string, typeof lines>();
    for (const line of lines)
      byOrder.set(line.order_id, [...(byOrder.get(line.order_id) ?? []), line]);
    const productIds = Array.from(
      new Set(store.lines.map((line) => line.productId)),
    );
    const fixedOrderBoardEnabled = Boolean(orderMember && storeFixedOrderBoardEnabled(store.companyId));
    const preferences = productIds.length
      ? await supabaseRequest<
          {
            product_id: string;
            is_favorite: boolean;
            is_hidden: boolean;
            will_not_order: boolean;
            sort_order?: number | null;
            default_quantity?: number | null;
          }[]
        >(
          `store_product_preferences?company_id=eq.${encodeURIComponent(store.companyId)}&customer_id=eq.${store.customerId}&product_id=in.(${productIds.join(",")})&select=product_id,is_favorite,is_hidden,will_not_order${fixedOrderBoardEnabled ? ",sort_order,default_quantity&order=sort_order.asc.nullslast" : ""}&limit=100`,
        )
      : [];
    const verified = verifyStoreLinkToken(token);
    if (verified) {
      const device = /mobile/i.test(request.headers.get("user-agent") || "")
        ? "mobile"
        : "desktop";
      await supabaseRequest("rpc/record_storefront_view", {
        method: "POST",
        body: JSON.stringify({
          p_token_hash: verified.hash,
          p_device_class: device,
        }),
      }).catch(() => null);
    }
    const publicStore = toPublicStorefront(store);
    const visibleStore = catalogPriceVisible ? publicStore : {
      ...publicStore,
      lines: publicStore.lines.map(({ salesPriceDirection: _direction, previousUnitPrice: _previous, priceEffectiveDate: _effectiveDate, ...line }) => {
        void _direction; void _previous; void _effectiveDate;
        return { ...line, unitPrice: null, recentDispatchPrice: null };
      }),
    };
    const promotionAvailability = store.priceAvailable && store.canOrder
      ? await readStorePromotionAvailability(store.companyId, store.lines.flatMap(line => line.promotionId ? [line.promotionId] : [])) : undefined;
    // Only a member matched to this order link can receive a placement. A failed ad read must not block orders.
    const benefits = orderMember && storeAdsEnabled(store.companyId)
      ? await readStoreBenefits(store.companyId, orderMember.storeAccountId).catch(() => [])
      : [];
    return NextResponse.json(
      {
        ...(orderMember && benefits.length ? { companyId: store.companyId, storeAccountId: orderMember.storeAccountId, benefits } : {}),
        store: {
          ...visibleStore,
          ...(orderMember ? { deliveryAddress: store.deliveryAddress } : {}),
        },
        ...(!catalogPriceVisible ? { catalogPriceVisible: false } : {}),
        ...(detailEnabled && orderMember && store.priceAvailable ? { orderDetailsEnabled: true } : {}),
        ...(promotionAvailability ? { promotionAvailability } : {}),
        ...(storeOrderCutoffGuidanceEnabled(store.companyId) ? { orderCutoffGuidance: { serverNow: new Date().toISOString() } } : {}),
        ...(process.env.STORE_MOBILE_COMMON_ENABLED === "true" &&
          (process.env.FEATURE_STORE_MOBILE_COMMON_COMPANY_IDS ?? "").split(",").some(id => id.trim() === store.companyId)
            ? { mobileCommon: true } : {}),
        ...(mobileOrderPages ? { mobileOrderPages: true } : {}),
        ...(orderMember && isFeatureEnabled("STORE_SHARED_CART", store.companyId) ? { sharedCartEnabled: true } : {}),
        ...(orderMember && isFeatureEnabled("STORE_ORDER_BUNDLES", store.companyId) ? { bundlesEnabled: true } : {}),
        ...(orderMember && isFeatureEnabled("STORE_ORDER_RECIPES", store.companyId) ? { recipesEnabled: true } : {}),
        ...(orderMember && isFeatureEnabled("MOBILE_SHELL_V2", store.companyId) ? { mobileShellV2: true } : {}),
        ...(homeV2 ? { homeV2: true, settlementAccount } : {}),
        ...(orderMember && isFeatureEnabled("STORE_LINE_REQUESTS", store.companyId) ? { lineRequestsEnabled: true } : {}),
        ...(orderQuantityStepperEnabled(store.companyId) ? { quantityStepperEnabled: true } : {}),
        ...(isFeatureEnabled("FIRST_ORDER_V2", store.companyId) ? { firstOrderV2Enabled: true } : {}),
        ...(orderMember && oneOrderPerDay ? { oneOrderPerDay: true } : {}),
        ...(fixedOrderBoardEnabled ? { fixedOrderBoardEnabled: true } : {}),
        ...(memberManagement ? { memberManagement } : {}),
        // CX-152: 이 매장의 점주·관리자로 로그인한 경우에만 배송 정보 입력 시트를 연다(같은 범위를 /api/store/delivery-info가 다시 확인한다).
        ...(orderMember && (orderMember.role === "owner" || orderMember.role === "manager") ? { deliveryEdit: { companyId: store.companyId, storeAccountId: orderMember.storeAccountId } } : {}),
        ...(memberLogin ? { memberLogin } : {}),
        preferences: preferences.map((item) => ({
          productId: item.product_id,
          isFavorite: item.is_favorite,
          isHidden: item.is_hidden,
          willNotOrder: item.will_not_order,
          ...(fixedOrderBoardEnabled ? { sortOrder: item.sort_order ?? null } : {}),
          ...(fixedOrderBoardEnabled && item.sort_order !== null && item.sort_order !== undefined && item.default_quantity !== null && item.default_quantity !== undefined
            ? { defaultQuantity: item.default_quantity }
            : {}),
        })),
        historyPage,
        historyHasMore: orders.length > 10,
        orders: visibleOrders.map((order) => ({
          id: order.id,
          deliveryDate: order.delivery_date,
          ...(order.delivery_date === null ? { deliveryConfirmation: "pending" } : {}),
          status: order.status,
          knownTotal: catalogPriceVisible ? order.known_total : null,
          marketPricePending: order.has_market_price,
          submittedAt: order.submitted_at,
          revision: order.revision,
          ...(oneOrderPerDay ? { needsReconfirm: order.needs_reconfirm === true } : {}),
          ...(order.id === todayOrder?.id && routeProgress ? { routeProgress } : {}),
          requestMemo: order.request_memo,
          ...(orderMember ? { authorLabel: !order.ordered_by_member_id ? "기존 링크 주문" : order.store_account_id === orderMember.storeAccountId ? authorLabels.get(order.ordered_by_member_id) || "작성자 확인 필요" : "작성자 확인 필요" } : {}),
          lines: catalogPriceVisible ? byOrder.get(order.id) ?? [] : (byOrder.get(order.id) ?? []).map(({ unit_price: _unitPrice, supply_amount: _supply, tax_amount: _tax, total_amount: _total, ...line }) => {
            void _unitPrice; void _supply; void _tax; void _total;
            return { ...line, unit_price: null, total_amount: null };
          }),
        })),
      },
      {
        headers: {
          "Cache-Control": "no-store",
          "Referrer-Policy": "no-referrer",
        },
      },
    );
  } catch {
    return NextResponse.json(
      { message: "매장 주문을 불러오지 못했습니다." },
      { status: 500 },
    );
  }
}

export async function PATCH(request: NextRequest) {
  if (!priceSheetsEnabled() || !storeOrderingEnabled()) return unavailable();
  if (!sameOrigin(request))
    return NextResponse.json(
      { message: "같은 화면에서 다시 시도해 주세요." },
      { status: 403 },
    );
  try {
    const body = (await request.json()) as Record<string, unknown>;
    if (
      typeof body.token !== "string" ||
      body.token.length > 200 ||
      !isId(body.productId) ||
      typeof body.isFavorite !== "boolean" ||
      typeof body.isHidden !== "boolean" ||
      typeof body.willNotOrder !== "boolean"
    )
      return NextResponse.json(
        { message: "품목 설정을 확인해 주세요." },
        { status: 400 },
      );
    const store = await readStorefront(body.token);
    if (!store) return unavailable();
    // 12/20 대표 화면: '전체 상품' 링크(문서 없음)는 store.lines가 비어 있어 ★·숨김이 항상
    // "매장 링크를 사용할 수 없습니다"로 실패했다. 전체 상품 링크는 그 회사의 판매 중 상품이면 허용한다.
    const productAllowed = store.lines.some((line) => line.productId === body.productId) ||
      (store.source === "catalog" && (await supabaseRequest<Array<{ id: string }>>(
        `product_catalog?select=id&company_id=eq.${encodeURIComponent(store.companyId)}&id=eq.${encodeURIComponent(body.productId as string)}&is_active=is.true&limit=1`,
      )).length > 0);
    if (!productAllowed)
      return NextResponse.json({ message: "이 품목을 찾을 수 없습니다. 화면을 새로 고쳐 주세요." }, { status: 404, headers: { "Cache-Control": "no-store" } });
    await supabaseRequest(
      "store_product_preferences?on_conflict=company_id,customer_id,product_id",
      {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({
          company_id: store.companyId,
          customer_id: store.customerId,
          product_id: body.productId,
          is_favorite: body.isFavorite,
          is_hidden: body.isHidden,
          will_not_order: body.willNotOrder,
          // S4: 주요 품목 = 즐겨찾기(★). ★을 끄면 즐겨찾기 안 순서·기본 수량도 함께 비운다.
          ...(body.isFavorite ? {} : { sort_order: null, default_quantity: null }),
          updated_at: new Date().toISOString(),
        }),
      },
    );
    return NextResponse.json(
      { saved: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      { message: "품목 설정을 저장하지 못했습니다." },
      { status: 500 },
    );
  }
}

// CC29-05 ②: 주문이 저장된 직후 품목 요청사항을 저장한다. 플래그가 꺼져 있거나 로그인한 매장 구성원이 아니면(토큰 링크) 건너뛴다.
// 실패해도 주문은 이미 저장됐으므로 "failed" 로만 알려 화면이 "요청사항만 다시 저장"을 보여 준다.
async function submitLineRequests(companyId: string, storeAccountId: string | undefined, result: unknown, raw: unknown): Promise<"saved" | "failed" | "none"> {
  if (!storeAccountId || !isFeatureEnabled("STORE_LINE_REQUESTS", companyId)) return "none";
  const requests = parseLineRequests(raw);
  if (requests === null) return "failed";
  const placed = result as { id?: unknown; revision?: unknown } | null;
  if (!requests.length) return "none";
  if (typeof placed?.id !== "string" || !Number.isSafeInteger(placed.revision)) return "failed";
  return saveStoreLineRequests({ companyId, storeAccountId, orderId: placed.id, expectedRevision: Number(placed.revision), requests });
}

async function clearSharedCart(companyId: string, member: { storeAccountId: string; authUserId: string } | null,
  lines: Record<string, unknown>[]): Promise<"cleared" | "failed" | "none"> {
  if (!member || !isFeatureEnabled("STORE_SHARED_CART", companyId)) return "none";
  try {
    await supabaseRequest<number>("rpc/clear_store_order_cart_v1", { method: "POST", body: JSON.stringify({
      p_company: companyId, p_account: member.storeAccountId, p_user: member.authUserId,
      p_lines: lines.map(line => ({ productId: line.productId, promotionId: line.promotionId ?? null, quantity: line.quantity })),
    }) });
    return "cleared";
  } catch { return "failed"; }
}

export async function PUT(request: NextRequest) {
  if (!priceSheetsEnabled() || !storeOrderingEnabled()) return unavailable();
  if (!sameOrigin(request))
    return NextResponse.json(
      { message: "같은 화면에서 다시 시도해 주세요." },
      { status: 403 },
    );
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      throw new Error();
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { message: "주문 내용을 확인해 주세요." },
      { status: 400 },
    );
  }
  const verified =
    typeof body.token === "string" && body.token.length <= 200
      ? verifyStoreLinkToken(body.token)
      : null;
  if (!verified) return unavailable();
  if (
    !isId(body.idempotencyKey) ||
    (body.orderId !== null &&
      body.orderId !== undefined &&
      !isId(body.orderId)) ||
    (body.orderId != null &&
      (!Number.isSafeInteger(body.expectedRevision) ||
        Number(body.expectedRevision) < 1)) ||
    typeof body.deliveryDate !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(body.deliveryDate) ||
    typeof body.memo !== "string" ||
    body.memo.length > 500 ||
    !Array.isArray(body.lines) ||
    body.lines.length < 1 ||
    body.lines.length > 100 ||
    !body.lines.every(
      (line) =>
        line &&
        typeof line === "object" &&
        isId((line as Record<string, unknown>).productId) &&
        ((line as Record<string, unknown>).promotionId == null ||
          isId((line as Record<string, unknown>).promotionId)) &&
        typeof (line as Record<string, unknown>).quantity === "number" &&
        Number.isFinite((line as Record<string, unknown>).quantity) &&
        Number((line as Record<string, unknown>).quantity) > 0 &&
        Number((line as Record<string, unknown>).quantity) <= 100000 &&
        hasOrderQuantityPrecision(Number((line as Record<string, unknown>).quantity)),
    )
  )
    return NextResponse.json(
      { message: "배송일과 품목·수량을 확인해 주세요." },
      { status: 400 },
    );
  try {
    dateField(body.deliveryDate);
  } catch {
    return NextResponse.json(
      { message: "배송일을 확인해 주세요." },
      { status: 400 },
    );
  }
  try {
    // Resolve tenant eligibility from the signed link, never from caller scope.
    const store = await readStorefront(String(body.token), body.deliveryDate);
    if (!store) return unavailable();
    const memberOrdering = storeMemberSessionEnabled() && isStoreMemberCompanyAllowlisted(store.companyId);
    const member = memberOrdering
      ? await getStoreOrderActor({ companyId: store.companyId, customerId: store.customerId })
      : null;
    if (memberOrdering && !member) return NextResponse.json({ message: "이 매장의 활성 구성원으로 로그인한 뒤 주문해 주세요." },
      { status: 403, headers: { "Cache-Control": "no-store" } });
    // Re-read the same server-address/company rule immediately before submission.
    // Caller address, territory IDs and snapshots never grant eligibility.
    const eligibility=storeAddressVerificationEnabled(store.companyId)?await getStoreDeliveryEligibility(store.companyId,store.customerId):null;
    if(eligibility&&!eligibility.eligible)return NextResponse.json({message:deliveryEligibilityMessage(eligibility.reason)},{status:422,headers:{"Cache-Control":"no-store"}});
    // U7: 배송 정보(주소·상세 주소, 켜진 회사는 적치 위치·배송 연락처·받는 방법)가 빠지면 화면과 같은 판정으로 서버도 접수하지 않는다.
    if (eligibility) {
      const info = await readCustomerDeliveryInfo(store.companyId, store.customerId).catch(() => null);
      if (info?.missing.length) return NextResponse.json({ code: "delivery_info_missing", missing: info.missing.map((item) => item.key),
        message: `배송 정보를 먼저 입력해 주세요 — 빠진 항목: ${info.missing.map((item) => item.label).join(", ")}` }, { status: 422, headers: { "Cache-Control": "no-store" } });
    }
    // CX-145 P1-1: 화면 달력과 같은 규칙(배송 요일·휴무·마감·14일 이내)을 서버가 다시 확인한다. 화면만 막아서는 안 된다.
    // 배송 요일 규칙이 아직 없는 매장은 기존처럼 주문 함수(RPC)가 판단한다.
    const dayState = store.policy?.weekdays?.length ? deliveryDayState(String(body.deliveryDate), store.policy) : { ok: true as const };
    if (!dayState.ok) return NextResponse.json({ message: `선택한 배송일(${String(body.deliveryDate)})에는 주문할 수 없습니다. (${DELIVERY_REASON_LABEL[dayState.reason]}) 다른 배송일을 골라 주세요.` }, { status: 422, headers: { "Cache-Control": "no-store" } });
    const catalog = store.source === "catalog";
    // 전체 상품 주문에는 배송지 스냅샷 경로가 아직 없다 — 켜진 회사는 조용히 빠뜨리지 않고 거부한다.
    if (catalog && storeOrderDeliverySnapshotEnabled(store.companyId))
      return NextResponse.json({ message: "이 매장은 전체 상품 주문을 아직 사용할 수 없습니다. 받은 단가표로 주문해 주세요." }, { status: 409 });
    // 12/15: 품절 상품은 새로 담거나 늘릴 수 없다(주문 수정이면 원래 수량까지는 유지). 화면만 막지 않고 서버가 다시 확인한다.
    const orderedLines = (body.lines as Record<string, unknown>[]).map((line) => ({ productId: String(line.productId), quantity: Number(line.quantity) }));
    const soldOut = await readSoldOutProductIds(store.companyId, orderedLines.map((line) => line.productId));
    if (soldOut.size) {
      const existing = new Map<string, number>();
      if (body.orderId != null) {
        const rows = await supabaseRequest<Array<{ product_id: string; quantity: number }>>(
          `store_order_lines?company_id=eq.${encodeURIComponent(store.companyId)}&order_id=eq.${encodeURIComponent(String(body.orderId))}&select=product_id,quantity&limit=300`);
        for (const row of rows) existing.set(row.product_id, (existing.get(row.product_id) ?? 0) + Number(row.quantity));
      }
      const blocked = soldOutViolations(orderedLines, soldOut, existing);
      if (blocked.length) {
        const names = blocked.map((id) => store.lines.find((line) => line.productId === id)?.name ?? "품목").slice(0, 5);
        return NextResponse.json({ code: "product_sold_out", productIds: blocked,
          message: `품절된 품목이 있습니다: ${names.join(", ")}${blocked.length > names.length ? " 외" : ""}. 빼거나 수량을 줄인 뒤 다시 주문해 주세요.` },
          { status: 409, headers: { "Cache-Control": "no-store" } });
      }
    }
    // S-2: 명시적인 검토 요청은 저장·알림·공유 장바구니 삭제 전에 종료한다.
    if (body.action === "reviewOutsideSheet") {
      const noStore = { "Cache-Control": "no-store" };
      if (catalog || !isFeatureEnabled("STORE_CATALOG_LINK", store.companyId)) return unavailable();
      const lines = body.lines as Record<string, unknown>[];
      const outside = lines.filter(line => !store.lines.some(item => item.productId === line.productId));
      if (!outside.length || outside.some(line => line.promotionId != null)) {
        return NextResponse.json({ code: "reconfirm", message: "단가표와 행사 조건을 다시 확인해 주세요." }, { status: 409, headers: noStore });
      }
      const review = await validateOutsideSheet(store, String(body.deliveryDate), outside.map(line => ({
        productId: String(line.productId), quantity: Number(line.quantity),
      })));
      if (review.status === "off") return unavailable();
      if (review.status === "validated") {
        const key = reviewKey(store, String(body.deliveryDate), String(body.idempotencyKey), review);
        if (!key) return unavailable();
        const changed = body.reviewKey != null && body.reviewKey !== key;
        return NextResponse.json({
          code: changed ? "reconfirm" : "review_only", reviewKey: key,
          ...(changed ? { message: "가격 또는 세금이 변경되었습니다. 다시 확인해 주세요." } : {}),
          lines: review.lines.map(({ catalogPriceSource: _source, ...line }) => line),
          subtotal: review.total, tax: review.tax,
        }, { status: changed ? 409 : 200, headers: noStore });
      }
      const message = { market: "시가 주문을 이용해 주세요.", inquiry: "가격 문의", invalid: "품목과 수량을 확인해 주세요.", reconfirm: "단가표를 다시 확인해 주세요." };
      return NextResponse.json({ code: review.status, message: message[review.status] }, { status: 409, headers: noStore });
    }
    const payload = {
          p_token_hash: verified.hash,
          ...(member ? {
            p_store_account_id: member.storeAccountId,
            p_member_id: member.memberId,
            p_auth_user_id: member.authUserId,
          } : {}),
          p_delivery_date: String(body.deliveryDate),
          p_lines: (body.lines as Record<string, unknown>[]).map(line => ({
            productId: line.productId, promotionId: line.promotionId, quantity: line.quantity,
          })),
          p_idempotency_key: String(body.idempotencyKey),
          p_order_id: body.orderId == null ? null : String(body.orderId),
          p_expected_revision: body.expectedRevision ?? null,
          p_memo: body.memo,
    };
    if (storeOrderDeliverySnapshotEnabled(store.companyId)) {
      const placed = await placeStoreOrderWithDelivery(eligibility
        ? {scope:{...store,deliveryAddress:`${eligibility.baseAddress} ${eligibility.addressDetail}`},payload}
        : {scope:store,payload,snapshot:body.deliverySnapshot});
      scheduleOrderPushAfterResponse(store.companyId);
      if (member) await recordStoreActivity(store.companyId, member.storeAccountId, "order");
      const orderDocumentStatus = orderReceiptDraftEnabled(store.companyId) ? undefined : await syncStoreOrderSaleDocument(store.companyId, placed.result, member?.authUserId ?? null);
      const lineRequests = await submitLineRequests(store.companyId, member?.storeAccountId, placed.result, body.lineRequests);
      const sharedCartClear = await clearSharedCart(store.companyId, member, body.lines as Record<string, unknown>[]);
      return NextResponse.json({ ...placed, ...(orderDocumentStatus ? { orderDocumentStatus } : {}), ...(lineRequests !== "none" ? { lineRequests } : {}),
        ...(sharedCartClear !== "none" ? { sharedCartClear } : {}) },
        { headers: { "Cache-Control": "no-store" } });
    }
    const result = await supabaseRequest<Record<string, unknown>>(
      catalog
        ? (memberOrdering ? "rpc/place_store_catalog_member_order_v1" : "rpc/place_store_catalog_order_v1")
        : (memberOrdering ? "rpc/place_store_member_order" : "rpc/place_store_order"),
      { method: "POST", body: JSON.stringify(payload) });
    scheduleOrderPushAfterResponse(store.companyId);
    if (member) await recordStoreActivity(store.companyId, member.storeAccountId, "order");
    const orderDocumentStatus = orderReceiptDraftEnabled(store.companyId) ? undefined : await syncStoreOrderSaleDocument(store.companyId, result, member?.authUserId ?? null);
    const lineRequests = await submitLineRequests(store.companyId, member?.storeAccountId, result, body.lineRequests);
    const sharedCartClear = await clearSharedCart(store.companyId, member, body.lines as Record<string, unknown>[]);
    return NextResponse.json(
      { result, ...(orderDocumentStatus ? { orderDocumentStatus } : {}), ...(lineRequests !== "none" ? { lineRequests } : {}),
        ...(sharedCartClear !== "none" ? { sharedCartClear } : {}) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/Store member unavailable/.test(message))
      return NextResponse.json({ message: "매장 구성원 권한이 변경되었습니다. 다시 로그인해 주세요." }, { status: 403 });
    if (/delivery_snapshot_required|delivery_snapshot_invalid/.test(message))
      return NextResponse.json({ message: "등록 배송지를 담당자에게 확인한 뒤 주문을 다시 시도해 주세요." }, { status: 400 });
    const friendly = storeOrderErrorMessage(message) ?? (/Delivery date unavailable/.test(message)
      ? "배송 가능일과 마감 시각을 다시 확인해 주세요."
      : /Minimum order not met/.test(message)
        ? "최소 주문금액을 확인해 주세요."
        : /Promotion unavailable/.test(message)
          ? "행사 품목의 기간·재고를 다시 확인해 주세요."
          : /Idempotency conflict|Order cannot be edited|delivery_snapshot_/.test(message)
            ? "이미 변경된 주문입니다. 내역을 새로고침해 주세요."
            : "주문을 저장하지 못했습니다. 품목과 가격을 새로고침해 주세요.");
    return NextResponse.json({ message: friendly }, { status: 409 });
  }
}
