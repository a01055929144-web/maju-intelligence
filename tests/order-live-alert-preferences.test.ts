import { beforeEach, describe, expect, it, vi } from "vitest";
import { ORDER_LIVE_ALERT_PREFERENCES_EVENT, readOrderLiveAlertPreferences, saveOrderLiveAlertPreferences } from "../lib/order-live-alert-preferences";

const values = new Map<string, string>();
const browser = new EventTarget() as EventTarget & { localStorage: Pick<Storage, "clear" | "getItem" | "setItem"> };
browser.localStorage = {
  clear: () => values.clear(),
  getItem: (key) => values.get(key) ?? null,
  setItem: (key, value) => values.set(key, value)
};
class TestCustomEvent<T> extends Event { readonly detail: T; constructor(type: string, init: { detail: T }) { super(type); this.detail = init.detail; } }
vi.stubGlobal("window", browser);
vi.stubGlobal("CustomEvent", TestCustomEvent);
vi.stubGlobal("localStorage", browser.localStorage);

describe("browser-scoped order live alert preferences", () => {
  beforeEach(() => localStorage.clear());
  it("keeps preferences separate by company and user scope", () => {
    saveOrderLiveAlertPreferences("company-a:user-a", { browser: true, sound: false });
    expect(readOrderLiveAlertPreferences("company-a:user-a")).toEqual({ browser: true, sound: false });
    expect(readOrderLiveAlertPreferences("company-a:user-b")).toEqual({ browser: false, sound: false });
  });

  it("notifies the existing shell hook without creating another poller", () => {
    const listener = vi.fn();
    window.addEventListener(ORDER_LIVE_ALERT_PREFERENCES_EVENT, listener);
    saveOrderLiveAlertPreferences("company:user", { browser: false, sound: true });
    expect(listener).toHaveBeenCalledOnce();
    expect((listener.mock.calls[0][0] as CustomEvent).detail).toEqual({ scope: "company:user", preferences: { browser: false, sound: true } });
    window.removeEventListener(ORDER_LIVE_ALERT_PREFERENCES_EVENT, listener);
  });
});
