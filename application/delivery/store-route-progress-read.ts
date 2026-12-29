import { supabaseRequest } from "@/lib/store";

type StopRow = {
  driver_member_id: string | null;
  route_plan_confirmation_id: string | null;
  stop_order: number;
  vehicle_id: string | null;
};

export type StoreRouteProgress = {
  etaMinutes: number;
  stopsBefore: number;
  vehicleName: string;
};

export async function readStoreRouteProgress(companyId: string, customerId: string, routeDate: string): Promise<StoreRouteProgress | null> {
  try {
    const stops = await supabaseRequest<StopRow[]>(
      `delivery_route_stops?select=route_plan_confirmation_id,driver_member_id,vehicle_id,stop_order&company_id=eq.${encodeURIComponent(companyId)}&customer_id=eq.${encodeURIComponent(customerId)}&route_date=eq.${encodeURIComponent(routeDate)}&stop_type=eq.delivery&status=in.(planned,arrived)&order=stop_order.asc&limit=1`,
    );
    const stop = stops[0];
    if (!stop?.vehicle_id) return null;
    const scope = stop.route_plan_confirmation_id
      ? `route_plan_confirmation_id=eq.${encodeURIComponent(stop.route_plan_confirmation_id)}`
      : stop.driver_member_id
        ? `driver_member_id=eq.${encodeURIComponent(stop.driver_member_id)}`
        : null;
    if (!scope) return null;
    const [vehicles, preceding] = await Promise.all([
      supabaseRequest<Array<{ name: string }>>(
        `delivery_vehicle_master?select=name&company_id=eq.${encodeURIComponent(companyId)}&id=eq.${encodeURIComponent(stop.vehicle_id)}&is_active=eq.true&limit=1`,
      ),
      supabaseRequest<Array<{ id: string }>>(
        `delivery_route_stops?select=id&company_id=eq.${encodeURIComponent(companyId)}&route_date=eq.${encodeURIComponent(routeDate)}&${scope}&stop_type=eq.delivery&stop_order=lt.${stop.stop_order}&status=in.(planned,arrived)&limit=500`,
      ),
    ]);
    const vehicleName = vehicles[0]?.name.trim();
    if (!vehicleName) return null;
    return { vehicleName, stopsBefore: preceding.length, etaMinutes: preceding.length * 8 };
  } catch {
    return null;
  }
}
