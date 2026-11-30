import { isFeatureEnabled } from "./feature-flags";

export function orderLineRequestsEnabled(companyId: string) {
  return isFeatureEnabled("ORDER_LINE_REQUESTS", companyId) &&
    (process.env.FEATURE_ORDER_LINE_REQUESTS_COMPANY_IDS ?? "").split(",").some(id => id.trim() === companyId);
}
