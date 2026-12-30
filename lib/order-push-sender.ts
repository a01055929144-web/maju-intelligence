import "server-only";
import { effectiveCutoff } from "@/domains/order/effective-cutoff";
import { kstDateTime } from "@/domains/order/order-rules";
import { orderFulfillmentEnabled } from "./order-fulfillment-feature";
import { sendNotification } from "web-push";
import { gateByPermission } from "@/domains/organization/permission-gate";
import { supabaseRequest } from "@/lib/store";
import { getStaffAccessState } from "@/lib/store/07-staff-access";
import { orderPushEnabled, validPushEndpoint, validPushKeys } from "./order-push";

type Delivery = { id: string; company_id: string; subscription_id: string; order_id: string; kind: string; revision: number };
type CutoffJob = Pick<Delivery, "id" | "company_id" | "subscription_id"> & {
  delivery_date: string; cutoff_day: string; received_count: number; attempts: number; user_id: string;
};
type Subscription = { id: string; user_id: string; endpoint: string; p256dh: string; auth: string; enabled: boolean; expires_at: string | null };
type Order = { id: string; status: string; delivery_date: string; delivery_customer_name_snapshot: string | null; known_total: number; has_market_price: boolean };
type Stage = "subscription" | "member" | "access" | "order" | "lines" | "send";

function logFailure(stage: Stage, error?: unknown) {
  if (stage !== "send") {
    console.info("order_push_failed", { stage });
    return;
  }
  const status = error && typeof error === "object" && "statusCode" in error ? error.statusCode : undefined;
  const statusCode = typeof status === "number" && Number.isInteger(status) ? status : undefined;
  const name = error && typeof error === "object" && "name" in error ? error.name : undefined;
  // Error names can also contain arbitrary strings. Only log known names.
  const errorName = typeof name === "string" && ["WebPushError", "Error", "TypeError", "RangeError", "AbortError", "TimeoutError"].includes(name) ? name : "Error";
  console.info("order_push_failed", { stage, statusCode, errorName });
  return statusCode;
}

/** The organization-wide close is independent of early product deadlines. SQL
 * rechecks the calendar and clock while freezing the count and recipients. */
async function claimCutoff(companyId: string) {
  const scope = `company_id=eq.${encodeURIComponent(companyId)}`;
  const [rule] = await supabaseRequest<Array<{ cutoff_days_before: number; cutoff_time: string }>>(
    `store_order_settings?${scope}&select=cutoff_days_before,cutoff_time&limit=1`);
  if (!rule?.cutoff_time || ![0, 1, 2].includes(rule.cutoff_days_before)) return [];
  const now = new Date(Date.now());
  const day = new Date(kstDateTime(now).date + "T00:00:00Z");
  day.setUTCDate(day.getUTCDate() + rule.cutoff_days_before);
  const deliveryDate = day.toISOString().slice(0, 10);
  const [profile] = await supabaseRequest<{ delivery_weekdays: number[] | null }[]>(
    `company_profiles?${scope}&select=delivery_weekdays&limit=1`);
  const cutoff = effectiveCutoff({
    weekdays: profile?.delivery_weekdays ?? [],
    cutoffDaysBefore: rule.cutoff_days_before,
    cutoffTime: rule.cutoff_time.slice(0, 5),
  }, null, null, null, deliveryDate);
  if (!cutoff || now.getTime() < Date.parse(cutoff.cutoffAtKst)) return [];
  try {
    return await supabaseRequest<CutoffJob[]>("rpc/claim_order_cutoff_push_v1", {
      method: "POST", body: JSON.stringify({ p_company: companyId, p_delivery: deliveryDate }),
    });
  } catch (error) {
    // The pilot may be allowlisted before its draft RPC is installed.
    // Only the claim itself is optional. A missing dependency inside it must still fail.
    const reason = error instanceof Error ? error.message : "";
    if (/\bPGRST202\b/.test(reason) ||
        (/\b42883\b/.test(reason) && /\bfunction (?:public\.)?claim_order_cutoff_push_v1\b/i.test(reason))) return [];
    throw error;
  }
}

/** Trusted post-commit hook only. Never call before the order transaction commits. No public sender endpoint. */
export async function dispatchOrderPush(companyId: string, cutoff = false) {
  if (cutoff && (!orderFulfillmentEnabled(companyId) || process.env.ORDER_CUTOFF_PUSH_COMPANY_ID !== companyId))
    return { sent: 0, failed: 0 };
  if (!orderPushEnabled(companyId)) return { sent: 0, failed: 0 };
  const publicKey = process.env.ORDER_PUSH_VAPID_PUBLIC_KEY, privateKey = process.env.ORDER_PUSH_VAPID_PRIVATE_KEY, subject = process.env.ORDER_PUSH_VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) {
    logFailure("send");
    throw new Error("order_push_not_configured");
  }
  let jobs: (Delivery | CutoffJob)[];
  try {
    if (cutoff) {
      jobs = await claimCutoff(companyId);
    } else {
      // Expired devices are excluded from queue claims.
      await supabaseRequest(`order_push_subscriptions?company_id=eq.${encodeURIComponent(companyId)}&expires_at=lt.${encodeURIComponent(new Date().toISOString())}`, { method: "DELETE" });
      jobs = await supabaseRequest<Delivery[]>("rpc/claim_order_web_push_v1", { method: "POST", body: JSON.stringify({ p_company: companyId }) });
    }
  } catch (error) {
    logFailure("subscription");
    throw error;
  }
  let sent = 0, failed = 0;
  await Promise.all(jobs.map(async job => {
    let stage: Stage = "subscription";
    if (job.company_id !== companyId || cutoff !== ("delivery_date" in job)) { logFailure(stage); failed++; return; }
    const scope = `company_id=eq.${encodeURIComponent(companyId)}`;
    try {
      const [subscription] = await supabaseRequest<Subscription[]>(`order_push_subscriptions?select=id,user_id,endpoint,p256dh,auth,enabled,expires_at&${scope}&id=eq.${encodeURIComponent(job.subscription_id)}`);
      if (!subscription?.enabled) return;
      if ("delivery_date" in job && job.user_id !== subscription.user_id) return;
      const erase = () => supabaseRequest(`order_push_subscriptions?${scope}&id=eq.${encodeURIComponent(subscription.id)}`, { method: "DELETE" });
      if ((subscription.expires_at && new Date(subscription.expires_at).getTime() <= Date.now()) || !validPushEndpoint(subscription.endpoint) || !validPushKeys(subscription)) { await erase(); return; }
      stage = "member";
      const [member] = await supabaseRequest<Array<{ role: string; app_users: { status: string } | null }>>(`company_members?select=role,app_users(status)&${scope}&user_id=eq.${encodeURIComponent(subscription.user_id)}&status=eq.active&limit=1`);
      stage = "access";
      const access = await getStaffAccessState({ companyId, userId: subscription.user_id });
      const permissionsOn = process.env.ROLE_PERMISSIONS_ENABLED === "true";
      const legacyAllowed = Boolean(member && ["owner", "manager", "sales"].includes(member.role));
      if (!member || member.app_users?.status !== "active" || !access.active) { stage = "subscription"; await erase(); return; }
      const canViewOrders = gateByPermission(access, "orders_fulfillment", legacyAllowed, permissionsOn);
      let ttl = 300;
      let payload: { title: string; body: string; tag: string; url: string; companyId?: string };
      const finish = () => {
        if ("delivery_date" in job) {
          return supabaseRequest(`order_cutoff_deliveries?${scope}&id=eq.${encodeURIComponent(job.id)}&attempts=eq.${job.attempts}`, {
            method: "PATCH", body: JSON.stringify({ finished_at: new Date().toISOString(), claimed_until: null }),
          });
        }
        return supabaseRequest(`order_push_deliveries?${scope}&id=eq.${encodeURIComponent(job.id)}`, { method: "PATCH", body: JSON.stringify({ sent_at: new Date().toISOString(), claimed_until: null }) });
      };
      if ("delivery_date" in job) {
        const legacyFulfillment = legacyAllowed || ["delivery", "driver"].includes(member.role);
        const permitted = gateByPermission(access, "orders_fulfillment", legacyFulfillment, permissionsOn);
        const midnight = Date.parse(job.cutoff_day + "T00:00:00+09:00") + 86400000;
        const remaining = Math.floor((midnight - Date.now()) / 1000);
        if (!Number.isFinite(remaining) || remaining <= 0 || remaining > 86400) return;
        ttl = Math.min(ttl, remaining);
        if (!permitted || !Number.isSafeInteger(job.received_count)
            || job.received_count < 1 || job.received_count > 1000) {
          await finish();
          return;
        }
        payload = {
          title: `오늘 출고 준비 ${job.received_count}건`,
          body: `${job.delivery_date} 배송 · 출고 준비에서 확인하세요.`,
          url: `/orders/fulfillment?deliveryDate=${job.delivery_date}`,
          tag: `fulfillment-${companyId}-${job.delivery_date}`,
          companyId,
        };
      } else {
        const canViewAmounts = canViewOrders && gateByPermission(access, "cost_prices", true, permissionsOn);
        stage = "order";
        const [order] = await supabaseRequest<Order[]>(`store_orders?select=id,status,delivery_date,delivery_customer_name_snapshot,known_total,has_market_price&${scope}&id=eq.${encodeURIComponent(job.order_id)}&limit=1`);
        if (!order || order.status === "cancelled") { await finish(); return; }
        stage = "lines";
        const lines = canViewOrders ? await supabaseRequest<Array<{ id: string }>>(`store_order_lines?select=id&${scope}&order_id=eq.${encodeURIComponent(order.id)}&limit=101`) : [];
        payload = { title: canViewOrders && job.kind === "reopened" ? "MAJU 주문 재확인" : "MAJU 새 주문",
          body: canViewOrders ? `${order.delivery_customer_name_snapshot?.slice(0, 60) || "매장"} · ${order.delivery_date} · ${lines.length}품목 · ${canViewAmounts ? `${Number(order.known_total).toLocaleString("ko-KR")}원${order.has_market_price ? " + 시세 별도" : ""}` : "금액 비공개"}` : "새 주문 알림이 있습니다.",
          // Details must reauthorize this ID against the logged-in company. No bearer links.
          url: canViewOrders ? `/orders?orderId=${encodeURIComponent(order.id)}` : "/orders",
          tag: canViewOrders ? `order-${order.id}-${job.revision}` : "maju-new-order" };
      }
      try {
        await sendNotification({ endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } }, JSON.stringify(payload), {
          vapidDetails: { subject, publicKey, privateKey }, TTL: ttl, urgency: "high", timeout: 5000,
        });
      } catch (error) {
        const status = logFailure("send", error);
        if (status === 401 || status === 403 || status === 404 || status === 410) {
          stage = "subscription";
          await erase();
        }
        if ("delivery_date" in job && status && status >= 400 && status < 500 &&
            ![401, 403, 404, 408, 410, 429].includes(status)) await finish();
        if (status !== 404 && status !== 410) failed++;
        return;
      }
      stage = "order";
      await finish(); sent++;
    } catch { logFailure(stage); failed++; }
  }));
  return { sent, failed };
}
