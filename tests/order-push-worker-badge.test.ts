import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, it, vi } from "vitest";

it.each([["unread", 200, 4, "iPhone"], ["empty", 200, 0, "Windows"], ["signed-out", 401, 0, "Windows"], ["Galaxy", 200, 4, "Android"]] as const)(
  "syncs the app badge without sharing order details (%s)", async (_case, status, count, userAgent) => {
    const setAppBadge = vi.fn(), clearAppBadge = vi.fn(), showNotification = vi.fn();
    const fetch = vi.fn().mockResolvedValue({ ok: status === 200, status, json: async () => ({ count }) });
    const listeners = new Map<string, (event: object) => void>();
    const self = {
      navigator: { setAppBadge, clearAppBadge, userAgent },
      registration: { showNotification },
      addEventListener: (type: string, action: (event: object) => void) => listeners.set(type, action),
    };
    runInNewContext(readFileSync("public/order-push-sw.js", "utf8"), { self, fetch });
    const waitUntil = vi.fn();
    listeners.get("push")?.({ data: { json: () => ({ title: "MAJU 새 주문", body: "새 주문 알림이 있습니다.", url: "/orders" }) }, waitUntil });
    await waitUntil.mock.calls[0][0];
    expect(showNotification).toHaveBeenCalledOnce();
    if (userAgent === "Android") {
      expect(fetch).not.toHaveBeenCalled();
      expect(setAppBadge).not.toHaveBeenCalled();
      expect(clearAppBadge).not.toHaveBeenCalled();
      return;
    }
    expect(fetch).toHaveBeenCalledExactlyOnceWith("/api/customer/order-notification-count?badge=1", { cache: "no-store", credentials: "same-origin" });
    if (count > 0) {
      expect(setAppBadge).toHaveBeenCalledExactlyOnceWith(count);
      expect(clearAppBadge).not.toHaveBeenCalled();
    } else {
      expect(clearAppBadge).toHaveBeenCalledExactlyOnceWith();
      expect(setAppBadge).not.toHaveBeenCalled();
    }
  },
);

it("keeps a dated, same-company summary separate from unread order badges", async () => {
  const listeners = new Map<string, (event: object) => void>();
  const openWindow = vi.fn(), showNotification = vi.fn().mockResolvedValue(undefined);
  const fetch = vi.fn().mockResolvedValueOnce({status: 403}).mockResolvedValueOnce({status: 204});
  const self = {
    registration: { showNotification }, clients: { openWindow }, location: {origin: "https://synthetic.test"},
    addEventListener: (type: string, action: (event: object) => void) => listeners.set(type, action),
  };
  runInNewContext(readFileSync("public/order-push-sw.js", "utf8"), { self, fetch, URL });
  const companyId = "abcdef00-0000-4000-8000-000000000001";
  const url = "/orders/fulfillment?deliveryDate=2099-01-02";
  const waitUntil = vi.fn();
  listeners.get("push")!({ data: {json: () => ({ title: "합성", body: "2건", url, companyId })}, waitUntil });
  await waitUntil.mock.calls[0][0];
  expect(fetch).not.toHaveBeenCalled();
  const data = showNotification.mock.calls[0][1].data;
  async function click(path: string) {
    listeners.get("notificationclick")!({ notification: { close: vi.fn(), data: {...data, url:path} }, waitUntil });
    await waitUntil.mock.calls.at(-1)[0];
  }
  await click(url);
  expect(openWindow).not.toHaveBeenCalled();
  await click(url);
  expect(openWindow).toHaveBeenCalledExactlyOnceWith(self.location.origin+url);
  expect(fetch.mock.calls[0][1].headers["X-Fulfillment-Company"]).toBe(companyId);
  for (const bad of [url+"&companyId=other", "https://invalid.test"+url, url.slice(0,-2)+"40"]) {
    await click(bad);
    expect(openWindow.mock.calls.at(-1)[0]).toBe(self.location.origin+"/orders");
  }
});
