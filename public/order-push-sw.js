/* Push-only worker: never intercepts fetches or caches authenticated pages. */
async function syncOrderBadge() {
  if (/Android/i.test(self.navigator.userAgent)) return;
  if (typeof self.navigator.setAppBadge !== "function" || typeof self.navigator.clearAppBadge !== "function") return;
  const response = await fetch("/api/customer/order-notification-count?badge=1", { cache: "no-store", credentials: "same-origin" });
  if ([401, 403, 404].includes(response.status)) {
    await self.navigator.clearAppBadge();
    return;
  }
  if (!response.ok) return;
  const { count } = await response.json();
  if (count === 0) await self.navigator.clearAppBadge();
  else if (Number.isInteger(count) && count > 0 && count <= 100) await self.navigator.setAppBadge(count);
}

self.addEventListener("push", event => {
  let message;
  try { message = event.data?.json(); } catch { return; }
  if (!message || typeof message.title !== "string" || typeof message.body !== "string") return;
  const url = typeof message.url === "string" && /^\/orders\?orderId=[0-9a-f-]{36}$/i.test(message.url) ? message.url : "/orders";
  const notification = self.registration.showNotification(message.title.slice(0, 80), {
    body: message.body.slice(0, 240), tag: typeof message.tag === "string" ? message.tag.slice(0, 100) : "maju-order",
    icon: "/order-push-icon.svg", data: { url },
  });
  event.waitUntil(Promise.all([notification, syncOrderBadge().catch(() => undefined)]));
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const path = event.notification.data?.url;
  const url = new URL(typeof path === "string" && /^\/orders(?:\?orderId=[0-9a-f-]{36})?$/i.test(path) ? path : "/orders", self.location.origin).href;
  event.waitUntil(self.clients.openWindow(url));
});
