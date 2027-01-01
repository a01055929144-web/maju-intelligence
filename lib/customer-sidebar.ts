import type { CustomerSession } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { orderFulfillmentEnabled } from "@/lib/order-fulfillment-feature";
import { storeInquiryEnabled } from "@/lib/store-inquiry-feature";

export function customerMenuFeatures(session: CustomerSession) {
  return {
    companyMobileV1: isFeatureEnabled("COMPANY_MOBILE_V1", session.companyId),
    pricing: isFeatureEnabled("PRICING", session.companyId),
    storeOrdering: isFeatureEnabled("STORE_ORDERING", session.companyId),
    orderFulfillment: orderFulfillmentEnabled(session.companyId),
    orderLiveUpdates: isFeatureEnabled("ORDER_LIVE_UPDATES", session.companyId),
    // 12/31: 제휴 상담을 받는 회사(광고대행 등)는 영업 링크·단가표가 없어도 받은 상담함에 들어갈 수 있어야 한다.
    partnerReferrals: isFeatureEnabled("PARTNER_NETWORK", session.companyId),
    // 1/1 대표(P-7): 매장 문의는 리드 화면 카드가 아니라 별도 메뉴(/partners/inquiries).
    storeInquiries: storeInquiryEnabled(session.companyId)
  };
}

// Pass only menu inputs. Never serialize the session into the shell.
export function customerSidebar(session: CustomerSession | null | undefined) {
  if (!session) return null;
  return {
    features: customerMenuFeatures(session),
    rolePermissions: session.rolePermissionGroup ? session.rolePermissions : undefined,
    role: session.workspaceRole || (session.role === "owner" ? "owner" : "member"),
  };
}
