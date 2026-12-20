import { afterEach, describe, expect, it, vi } from "vitest";
import { clearCurrentOrderPushSubscription } from "../lib/order-push-client";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("shared-device order push logout", () => {
  it("deletes the signed-in subscription and unsubscribes this browser", async () => {
    const unsubscribe = vi.fn().mockResolvedValue(true);
    const subscription = { toJSON: () => ({ endpoint: "https://push.example.test/device", keys: { p256dh: "p".repeat(43), auth: "a".repeat(22) } }), unsubscribe };
    const getRegistration = vi.fn().mockResolvedValue({ pushManager: { getSubscription: vi.fn().mockResolvedValue(subscription) } });
    const request = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal("navigator", { serviceWorker: { getRegistration } });
    vi.stubGlobal("fetch", request);

    await clearCurrentOrderPushSubscription();

    expect(getRegistration).toHaveBeenCalledWith("/orders/");
    expect(request).toHaveBeenCalledWith("/api/customer/order-push", expect.objectContaining({ method: "DELETE" }));
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it("still unsubscribes locally when server cleanup fails and never blocks logout", async () => {
    const unsubscribe = vi.fn().mockResolvedValue(true);
    vi.stubGlobal("navigator", { serviceWorker: { getRegistration: vi.fn().mockResolvedValue({ pushManager: { getSubscription: vi.fn().mockResolvedValue({ toJSON: () => ({ endpoint: "https://push.example.test/device" }), unsubscribe }) } }) } });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    await expect(clearCurrentOrderPushSubscription()).resolves.toBeUndefined();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it.each(["service worker lookup", "subscription lookup"])("times out a pending %s without blocking logout", async stage => {
    vi.useFakeTimers();
    const pending = new Promise<never>(() => undefined);
    vi.stubGlobal("navigator", { serviceWorker: { getRegistration: vi.fn().mockReturnValue(stage === "service worker lookup" ? pending : Promise.resolve({ pushManager: { getSubscription: () => pending } })) } });

    const cleanup = clearCurrentOrderPushSubscription();
    await vi.advanceTimersByTimeAsync(1500);

    await expect(cleanup).resolves.toBeUndefined();
  });

  it("starts local unsubscribe even when the server delete never responds", async () => {
    vi.useFakeTimers();
    const unsubscribe = vi.fn().mockResolvedValue(true);
    vi.stubGlobal("navigator", { serviceWorker: { getRegistration: vi.fn().mockResolvedValue({ pushManager: { getSubscription: vi.fn().mockResolvedValue({ toJSON: () => ({ endpoint: "https://push.example.test/device" }), unsubscribe }) } }) } });
    vi.stubGlobal("fetch", vi.fn().mockReturnValue(new Promise<never>(() => undefined)));

    const cleanup = clearCurrentOrderPushSubscription();
    await vi.advanceTimersByTimeAsync(0);
    expect(unsubscribe).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1500);
    await expect(cleanup).resolves.toBeUndefined();
  });
});
