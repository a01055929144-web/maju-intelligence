import { getSupabaseConfig } from "@/lib/store/00-core";
import { kstOrderDay, pastDeliveryFilter } from "@/domains/order/past-delivery";

export async function countPastDeliveryOrders(excludePilot: boolean) {
  const config = getSupabaseConfig();
  if (!config) return "off" as const;
  const excluded = excludePilot ? "internal,pilot" : "internal";
  const query = `select=id,companies!inner(id)&companies.company_kind=not.in.(${excluded})&${pastDeliveryFilter(kstOrderDay())}&limit=1`;
  const response = await fetch(`${config.url}/rest/v1/store_orders?${query}`, {
    method: "HEAD", cache: "no-store",
    headers: { apikey: config.serviceRoleKey, Authorization: `Bearer ${config.serviceRoleKey}`, Prefer: "count=exact" },
  });
  const total = response.headers.get("content-range")?.split("/")[1];
  if (!response.ok || !total || !/^\d+$/.test(total)) throw new Error("지난 주문 집계 실패");
  return Number(total);
}
