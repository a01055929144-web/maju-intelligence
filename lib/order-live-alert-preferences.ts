export type OrderLiveAlertPreferences = { browser: boolean; sound: boolean };

export const ORDER_LIVE_ALERT_PREFERENCES_EVENT = "maju:order-live-alert-preferences";
const key = (scope: string) => `maju:order-live-alerts:${scope}`;
const defaults: OrderLiveAlertPreferences = { browser: false, sound: false };

export function readOrderLiveAlertPreferences(scope: string): OrderLiveAlertPreferences {
  if (!scope || typeof window === "undefined") return defaults;
  try {
    const value = JSON.parse(window.localStorage.getItem(key(scope)) || "null");
    return { browser: value?.browser === true, sound: value?.sound === true };
  } catch { return defaults; }
}

export function saveOrderLiveAlertPreferences(scope: string, preferences: OrderLiveAlertPreferences) {
  if (!scope || typeof window === "undefined") return;
  try { window.localStorage.setItem(key(scope), JSON.stringify(preferences)); } catch { /* private browser storage can be unavailable */ }
  window.dispatchEvent(new CustomEvent(ORDER_LIVE_ALERT_PREFERENCES_EVENT, { detail: { preferences, scope } }));
}
