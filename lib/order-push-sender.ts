import "server-only";
import { sendNotification } from "web-push";
import { gateByPermission } from "@/domains/organization/permission-gate";
import { supabaseRequest } from "@/lib/store";
import { getStaffAccessState } from "@/lib/store/07-staff-access";
import { orderPushEnabled, validPushEndpoint, validPushKeys } from "./order-push";

type Delivery = { id: string; company_id: string; subscription_id: string; order_id: string; kind: string; revision: number };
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

/** Trusted post-commit hook only. Never call before the order transaction commits. No public sender endpoint. */
export async function dispatchOrderPush(companyId: string) {
  if (!orderPushEnabled(companyId)) return { sent: 0, failed: 0 };
  const publicKey = process.env.ORDER_PUSH_VAPID_PUBLIC_KEY, privateKey = process.env.ORDER_PUSH_VAPID_PRIVATE_KEY, subject = process.env.ORDER_PUSH_VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) {
    logFailure("send");
    throw new Error("order_push_not_configured");
  }
  let jobs: Delivery[];
  try {
    // Expired devices are excluded from queue claims.
    await supabaseRequest(`order_push_subscriptions?company_id=eq.${encodeURIComponent(companyId)}&expires_at=lt.${encodeURIComponent(new Date().toISOString())}`, { method: "DELETE" });
    jobs = await supabaseRequest<Delivery[]>("rpc/claim_order_web_push_v1", { method: "POST", body: JSON.stringify({ p_company: companyId }) });
  } catch (error) {
    logFailure("subscription");
    throw error;
  }
  let sent = 0, failed = 0;
  await Promise.all(jobs.map(async job => {
    let stage: Stage = "subscription";
    if (job.company_id !== companyId) { logFailure(stage); failed++; return; }
    const scope = `company_id=eq.${encodeURIComponent(companyId)}`;
    try {
      const [subscription] = await supabaseRequest<Subscription[]>(`order_push_subscriptions?select=id,user_id,endpoint,p256dh,auth,enabled,expires_at&${scope}&id=eq.${encodeURIComponent(job.subscription_id)}`);
      if (!subscription?.enabled) return;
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
      const canViewAmounts = canViewOrders && gateByPermission(access, "cost_prices", true, permissionsOn);
      stage = "order";
      const [order] = await supabaseRequest<Order[]>(`store_orders?select=id,status,delivery_date,delivery_customer_name_snapshot,known_total,has_market_price&${scope}&id=eq.${encodeURIComponent(job.order_id)}&limit=1`);
      const finish = () => supabaseRequest(`order_push_deliveries?${scope}&id=eq.${encodeURIComponent(job.id)}`, { method: "PATCH", body: JSON.stringify({ sent_at: new Date().toISOString(), claimed_until: null }) });
      if (!order || order.status === "cancelled") { await finish(); return; }
      stage = "lines";
      const lines = canViewOrders ? await supabaseRequest<Array<{ id: string }>>(`store_order_lines?select=id&${scope}&order_id=eq.${encodeURIComponent(order.id)}&limit=101`) : [];
      const payload = { title: canViewOrders && job.kind === "reopened" ? "MAJU 주문 재확인" : "MAJU 새 주문",
        body: canViewOrders ? `${order.delivery_customer_name_snapshot?.slice(0, 60) || "매장"} · ${order.delivery_date} · ${lines.length}품목 · ${canViewAmounts ? `${Number(order.known_total).toLocaleString("ko-KR")}원${order.has_market_price ? " + 시세 별도" : ""}` : "금액 비공개"}` : "새 주문 알림이 있습니다.",
        // Details must reauthorize this ID against the logged-in company. No bearer links.
        url: canViewOrders ? `/orders?orderId=${encodeURIComponent(order.id)}` : "/orders",
        tag: canViewOrders ? `order-${order.id}-${job.revision}` : "maju-new-order" };
      try {
        await sendNotification({ endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } }, JSON.stringify(payload), {
          vapidDetails: { subject, publicKey, privateKey }, TTL: 300, urgency: "high", timeout: 5000,
        });
      } catch (error) {
        const status = logFailure("send", error);
        if (status === 401 || status === 403 || status === 404 || status === 410) {
          stage = "subscription";
          await erase();
        }
        if (status !== 404 && status !== 410) failed++;
        return;
      }
      stage = "order";
      await finish(); sent++;
    } catch { logFailure(stage); failed++; }
  }));
  return { sent, failed };
}
