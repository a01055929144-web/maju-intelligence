import "server-only";
import { dispatchOrderPush } from "./order-push-sender";
import { orderPushEnabled } from "./order-push";

/** Bounded pilot drain: one existing claim (at most 20 deliveries), no caller-selected company. */
export async function dispatchConfiguredOrderPush() {
  const companies = Array.from(new Set((process.env.FEATURE_ORDER_WEB_PUSH_COMPANY_IDS || "").split(",").map(id => id.trim()).filter(Boolean)));
  if (!companies.length) return { enabled: false, sent: 0, failed: 0 };
  // R26 authorizes the representative company only. Do not expand a scheduled sender silently.
  if (companies.length !== 1 || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(companies[0]))
    throw new Error("order_push_pilot_company_configuration");
  if (!orderPushEnabled(companies[0])) return { enabled: false, sent: 0, failed: 0 };
  return { enabled: true, ...await dispatchOrderPush(companies[0]) };
}
