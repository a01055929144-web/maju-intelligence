import { customerHasCapability, shouldScopeCustomerData, type CustomerSession } from "@/lib/auth";
import { gateByPermission } from "@/domains/organization/permission-gate";
import { canManagePriceSheets } from "@/domains/pricing/access";

export function canViewFirstOrderGuide(session: CustomerSession | null) {
  const permissions = process.env.ROLE_PERMISSIONS_ENABLED === "true";
  return Boolean(session && canManagePriceSheets(session) && !shouldScopeCustomerData(session) &&
    customerHasCapability(session, "manage_sales") && customerHasCapability(session, "manage_company") &&
    gateByPermission(session, "quotes_prices", true, permissions) &&
    gateByPermission(session, "orders_fulfillment", true, permissions));
}
