"use client";

export async function syncOrderAppBadge(count: number) {
  if (/Android/i.test(navigator.userAgent)) return;
  try {
    if (count === 0) await navigator.clearAppBadge?.();
    else await navigator.setAppBadge?.(count);
  } catch {
    // Installed app badge support varies by browser and OS.
  }
}

export function readOrderPushKey(publicKey: string) {
  const key = Uint8Array.from(atob(publicKey.replace(/-/g, "+").replace(/_/g, "/")), ch => ch.charCodeAt(0));
  if (key.length !== 65 || key[0] !== 4) throw new Error("알림 준비 상태를 확인해 주세요.");
  return key;
}

export function matchesOrderPushKey(subscription: PushSubscription, key: Uint8Array) {
  const storedKey = subscription.options.applicationServerKey;
  if (!storedKey || storedKey.byteLength !== key.length) return false;
  return new Uint8Array(storedKey).every((byte, index) => byte === key[index]);
}

export async function saveOrderPushSubscription(subscription: PushSubscription, method: "POST" | "DELETE") {
  const response = await fetch("/api/customer/order-push", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(subscription.toJSON()) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || "알림 설정을 저장하지 못했습니다.");
}

export async function enableOrderPushSubscription(pushManager: Pick<PushManager, "subscribe">, subscription: PushSubscription | null, key: Uint8Array<ArrayBuffer>) {
  if (subscription && !matchesOrderPushKey(subscription, key)) {
    await saveOrderPushSubscription(subscription, "DELETE");
    await subscription.unsubscribe();
    subscription = null;
  }
  const active = subscription ?? await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await saveOrderPushSubscription(active, "POST");
}

/** Best-effort cleanup: a push failure must never block logout. */
export async function clearCurrentOrderPushSubscription() {
  void syncOrderAppBadge(0);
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
