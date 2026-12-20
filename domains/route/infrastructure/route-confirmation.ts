import { isolatedAssignmentBoundaryMode, assignmentBoundaryCompanyAllowed } from "@/lib/order-assignment-boundary-feature";
import { getDefaultCompanyId, isProductionStoreConfigured, supabaseRequest } from "@/lib/store/00-core";

export async function saveRouteOrderConfirmation(companyId: string | undefined, driverName: string, customerIds: string[], confirmedBy?: string) {
  const resolvedCompanyId = companyId || getDefaultCompanyId();
  if (!isProductionStoreConfigured()) return { persisted: false };
  const routeDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
  const isolated = isolatedAssignmentBoundaryMode();
  if (isolated && !assignmentBoundaryCompanyAllowed(resolvedCompanyId)) throw new Error("assignment_boundary_company_forbidden");
  const options = {
    method: "POST",
    body: JSON.stringify({ p_append: false, p_company_id: resolvedCompanyId, p_confirmed_by: confirmedBy || null, p_customer_ids: customerIds, p_driver_name: driverName.trim(), p_route_date: routeDate })
  };
  if (isolated) await supabaseRequest("rpc/write_route_plan_confirmation_locked_09", options);
  else await supabaseRequest("rpc/write_route_plan_confirmation", options);
  return { persisted: true };
}
