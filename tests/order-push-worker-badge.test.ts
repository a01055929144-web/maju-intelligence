import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, it, vi } from "vitest";

it.each([["unread", 200, 4], ["empty", 200, 0], ["signed-out", 401, 0]] as const)(
  "syncs the app badge without sharing order details (%s)", async (_case, status, count) => {
    const setAppBadge = vi.fn(), clearAppBadge = vi.fn(), showNotification = vi.fn();
    const fetch = vi.fn().mockResolvedValue({ ok: status === 200, status, json: async () => ({ count }) });
    const listeners = new Map<string, (event: object) => void>();
    const self = {
      navigator: { setAppBadge, clearAppBadge },
      registration: { showNotification },
      addEventListener: (type: string, action: (event: object) => void) => listeners.set(type, action),
    };
    runInNewContext(readFileSync("public/order-push-sw.js", "utf8"), { self, fetch });
    const waitUntil = vi.fn();
    listeners.get("push")?.({ data: { json: () => ({ title: "MAJU 새 주문", body: "새 주문 알림이 있습니다.", url: "/orders" }) }, waitUntil });
    await waitUntil.mock.calls[0][0];
    expect(fetch).toHaveBeenCalledExactlyOnceWith("/api/customer/order-notification-count?badge=1", { cache: "no-store", credentials: "same-origin" });
    if (count > 0) {
      expect(setAppBadge).toHaveBeenCalledExactlyOnceWith(count);
      expect(clearAppBadge).not.toHaveBeenCalled();
    } else {
      expect(clearAppBadge).toHaveBeenCalledExactlyOnceWith();
      expect(setAppBadge).not.toHaveBeenCalled();
    }
    expect(showNotification).toHaveBeenCalledOnce();
  },
);
