import "server-only";
import { after } from "next/server";
import { dispatchOrderPush } from "./order-push-sender";
import { orderPushEnabled } from "./order-push";
import { baselineCompanyIds } from "./feature-profiles-runtime";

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
  // 12/31: 중앙이 제이에스 기능 묶음을 상속하면서 펼친 값이 2곳이 되어 아래 1곳 검사에서 503이 났다.
  // 정기 발송 승인 범위는 운영에 직접 넣은 값(기준선)으로 판단한다.
  const companies = Array.from(new Set(baselineCompanyIds("FEATURE_ORDER_WEB_PUSH_COMPANY_IDS").split(",").map(id => id.trim()).filter(Boolean)));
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

/** 로그에 남겨도 되는 내부 코드만 통과(예: order_push_pilot_company_configuration). */
export function orderPushErrorCode(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  return /^[a-z][a-z0-9_]{2,80}$/.test(message) ? message : error instanceof Error ? `unclassified_${error.name}`.slice(0, 60) : "unclassified";
}
