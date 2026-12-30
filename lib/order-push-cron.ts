import "server-only";
import { after } from "next/server";
import { dispatchOrderPush } from "./order-push-sender";
import { orderPushEnabled } from "./order-push";

/** Best-effort post-response wake-up. The scheduled drain remains the retry path. */
export function scheduleOrderPushAfterResponse(companyId: string) {
  if (!orderPushEnabled(companyId)) return false;
  try {
    after(() => dispatchOrderPush(companyId).catch(() => undefined));
    return true;
  } catch {
    return false;
  }
}

/** Bounded pilot drain: one existing claim (at most 20 deliveries), no caller-selected company. */
export async function dispatchConfiguredOrderPush() {
  const companies = Array.from(new Set((process.env.FEATURE_ORDER_WEB_PUSH_COMPANY_IDS || "").split(",").map(id => id.trim()).filter(Boolean)));
  if (!companies.length) return { enabled: false, sent: 0, failed: 0 };
  // R26 authorizes the representative company only. Do not expand a scheduled sender silently.
  if (companies.length !== 1 || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(companies[0]))
    throw new Error("order_push_pilot_company_configuration");
  if (!orderPushEnabled(companies[0])) return { enabled: false, sent: 0, failed: 0 };
  const orders = await dispatchOrderPush(companies[0]);
  if (process.env.ORDER_CUTOFF_PUSH_COMPANY_ID !== companies[0]) return { enabled: true, ...orders };
  // Only the authenticated scheduler can wake the independent summary queue.
  const summary = await dispatchOrderPush(companies[0], true);
  return { enabled: true, sent: orders.sent + summary.sent, failed: orders.failed + summary.failed };
}
