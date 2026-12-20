export type OrderPrintPreferences = {
  showDeliveryAddress: boolean;
  showLoadingPosition: boolean;
  showRequestMemo: boolean;
  showOrderedBy: boolean;
  showCompanyPhone: boolean;
};

export const DEFAULT_ORDER_PRINT_PREFERENCES: OrderPrintPreferences = {
  showDeliveryAddress: true,
  showLoadingPosition: true,
  showRequestMemo: true,
  showOrderedBy: false,
  showCompanyPhone: false,
};

const storageKey = (companyId: string, accountId: string) =>
  `maju:order-print:${encodeURIComponent(companyId)}:${encodeURIComponent(accountId)}`;

function normalize(value: unknown): OrderPrintPreferences {
  const stored = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  return Object.fromEntries(Object.entries(DEFAULT_ORDER_PRINT_PREFERENCES).map(([key, fallback]) =>
    [key, typeof stored[key] === "boolean" ? stored[key] : fallback])) as OrderPrintPreferences;
}

export function readOrderPrintPreferences(companyId: string, accountId: string): OrderPrintPreferences {
  if (!companyId || !accountId || typeof window === "undefined") return { ...DEFAULT_ORDER_PRINT_PREFERENCES };
  try { return normalize(JSON.parse(window.localStorage.getItem(storageKey(companyId, accountId)) || "null")); }
  catch { return { ...DEFAULT_ORDER_PRINT_PREFERENCES }; }
}

export function saveOrderPrintPreferences(companyId: string, accountId: string, preferences: OrderPrintPreferences) {
  if (!companyId || !accountId || typeof window === "undefined") return;
  try { window.localStorage.setItem(storageKey(companyId, accountId), JSON.stringify(normalize(preferences))); }
  catch { /* private browser storage can be unavailable */ }
}
