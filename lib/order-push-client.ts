"use client";

/** Best-effort cleanup: a push failure must never block logout. */
export async function clearCurrentOrderPushSubscription() {
  try {
    if (!("serviceWorker" in navigator)) return;
    const registration = await navigator.serviceWorker.getRegistration("/orders/");
    const subscription = await registration?.pushManager.getSubscription();
    if (!subscription) return;
    try {
      await fetch("/api/customer/order-push", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(subscription.toJSON()),
      });
    } finally {
      await subscription.unsubscribe().catch(() => false);
    }
  } catch {
    // The session logout remains the security boundary; stale browser push must not trap it.
  }
}
