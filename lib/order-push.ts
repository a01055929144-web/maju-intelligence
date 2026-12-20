import "server-only";
import { createHash } from "crypto";
import { isFeatureEnabled } from "@/lib/feature-flags";

/** Dedicated company list only: no global rollout switch. */
export function orderPushEnabled(companyId: string) {
  return isFeatureEnabled("PRICING", companyId) && isFeatureEnabled("STORE_ORDERING", companyId)
    && (process.env.FEATURE_ORDER_WEB_PUSH_COMPANY_IDS || "").split(",").some(id => id.trim() === companyId);
}

/** Use only with a customer session refreshed by getCustomerSession. Store sessions are separate. */
export function orderPushStaffScope(session: { companyId: string; userId?: string; companyMemberId?: string } | null) {
  return session?.userId && session.companyMemberId && orderPushEnabled(session.companyId)
    ? `${session.companyId}:${session.userId}`
    : "";
}
export function pushEndpointHash(endpoint: string) { return createHash("sha256").update(endpoint).digest("hex"); }
export function validPushEndpoint(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== "string" || endpoint.length > 4096) return false;
  try {
    const url = new URL(endpoint);
    return url.protocol === "https:" && !url.username && !url.password && !url.port && !url.hash
      && ["fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com", "notify.windows.com"]
        .some(host => url.hostname === host || (host === "notify.windows.com" && url.hostname.endsWith(`.${host}`)));
  } catch { return false; }
}
export function validPushKeys(keys: unknown): keys is { p256dh: string; auth: string } {
  if (!keys || typeof keys !== "object" || !("p256dh" in keys) || !("auth" in keys)) return false;
  return typeof keys.p256dh === "string" && /^[A-Za-z0-9_-]{87}$/.test(keys.p256dh)
    && Buffer.from(keys.p256dh, "base64url")[0] === 4
    && typeof keys.auth === "string" && /^[A-Za-z0-9_-]{22}$/.test(keys.auth);
}
