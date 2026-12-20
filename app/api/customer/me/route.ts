import { NextResponse } from "next/server";
import { getCustomerSession, upgradeLegacyCustomerSession } from "@/lib/auth";
import { getWorkspaceCapabilities, workspaceRoleLabels, workspaceTypeLabels } from "@/lib/workspace";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { orderFulfillmentEnabled } from "@/lib/order-fulfillment-feature";
import { getCompanySettings } from "@/lib/store";
import { orderPushStaffScope } from "@/lib/order-push";

export async function GET(request: Request) {
  let session = await getCustomerSession();
  if (!session) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }
  session = await upgradeLegacyCustomerSession(session);

  const workspaceRole = session.workspaceRole || (session.role === "owner" ? "owner" : "member");
  const workspaceType = session.workspaceType || "company";

  // 메뉴는 기능·권한을 먼저 그린다. 최신 회사명 조회가 늦어도 판매·주문 묶음을 기다리게 하지 않는다.
  const shell = request.headers.get("x-maju-shell") === "1" || new URL(request.url).searchParams.get("shell") === "1";
  const companyName = shell ? session.companyName : await getCompanySettings(session.companyId, session.companyName).then((company) => company.name).catch(() => session.companyName);

  return NextResponse.json({
    companyName,
    session: {
      ...session,
      appRole: session.appRole || "customer_user",
      workspaceRole,
      workspaceRoleLabel: workspaceRoleLabels[workspaceRole],
      workspaceType,
      workspaceTypeLabel: workspaceTypeLabels[workspaceType]
    },
    capabilities: getWorkspaceCapabilities(workspaceRole),
    features: {
      companyMobileV1: isFeatureEnabled("COMPANY_MOBILE_V1", session.companyId),
      pricing: isFeatureEnabled("PRICING", session.companyId),
      storeOrdering: isFeatureEnabled("STORE_ORDERING", session.companyId),
      orderFulfillment: orderFulfillmentEnabled(session.companyId),
      orderPushStaff: Boolean(orderPushStaffScope(session)),
      orderLiveUpdates: isFeatureEnabled("ORDER_LIVE_UPDATES", session.companyId)
    }
  });
}
