import type { CustomerSession } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { orderFulfillmentEnabled } from "@/lib/order-fulfillment-feature";

export function customerMenuFeatures(session: CustomerSession) {
  return {
    companyMobileV1: isFeatureEnabled("COMPANY_MOBILE_V1", session.companyId),
    pricing: isFeatureEnabled("PRICING", session.companyId),
    storeOrdering: isFeatureEnabled("STORE_ORDERING", session.companyId),
    orderFulfillment: orderFulfillmentEnabled(session.companyId),
    orderLiveUpdates: isFeatureEnabled("ORDER_LIVE_UPDATES", session.companyId)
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
