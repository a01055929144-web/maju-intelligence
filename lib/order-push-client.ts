"use client";

/** Best-effort cleanup: a push failure must never block logout. */
export async function clearCurrentOrderPushSubscription() {
  const controller = new AbortController();
  let expired = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      (async () => {
        if (!("serviceWorker" in navigator)) return;
        const registration = await navigator.serviceWorker.getRegistration("/orders/");
        if (expired) return;
        const subscription = await registration?.pushManager.getSubscription();
        if (!subscription || expired) return;
        const body = JSON.stringify(subscription.toJSON());
        await Promise.allSettled([
          fetch("/api/customer/order-push", { method: "DELETE", headers: { "Content-Type": "application/json" }, body, signal: controller.signal }),
          subscription.unsubscribe(),
        ]);
      })(),
      new Promise<void>(resolve => { timer = setTimeout(() => { expired = true; controller.abort(); resolve(); }, 1500); }),
    ]);
  } catch {
    // The session logout remains the security boundary; stale browser push must not trap it.
  } finally {
    if (timer) clearTimeout(timer);
    controller.abort();
  }
}
