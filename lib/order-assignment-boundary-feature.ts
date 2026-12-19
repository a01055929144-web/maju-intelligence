// Server-only isolated candidate. No production or Preview activation path.
export function isolatedAssignmentBoundaryMode() {
  if (!["development", "test"].includes(process.env.NODE_ENV || "") || process.env.VERCEL_ENV ||
    process.env.ORDER_ASSIGNMENT_BOUNDARY_ENABLED !== "true" ||
    !(process.env.ORDER_ASSIGNMENT_BOUNDARY_COMPANY_IDS || "").trim()) return false;
  try {
    const url = new URL(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "");
    return url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  } catch { return false; }
}
export function assignmentBoundaryCompanyAllowed(companyId: string) {
  return (process.env.ORDER_ASSIGNMENT_BOUNDARY_COMPANY_IDS || "").split(",").some(id => id.trim() === companyId);
}
export function assertAssignmentWriteAllowed(path: string, method = "GET") {
  if (!isolatedAssignmentBoundaryMode() || ["GET", "HEAD"].includes(method.toUpperCase())) return;
  const resource = path.split("?")[0];
  if (["delivery_route_stops", "route_plan_customer_assignments", "route_plan_confirmations"].includes(resource) ||
    ["rpc/write_route_plan_confirmation", "rpc/confirm_delivery_route_import", "rpc/reorder_driver_delivery_stops",
      "rpc/undo_driver_route_stop", "rpc/complete_driver_delivery_stops_atomic"].includes(resource))
    throw new Error("assignment_boundary_unsupported_writer");
}
