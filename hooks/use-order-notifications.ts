"use client";

import { useEffect, useRef, useState } from "react";
import { ORDER_LIVE_ALERT_PREFERENCES_EVENT, readOrderLiveAlertPreferences, saveOrderLiveAlertPreferences, type OrderLiveAlertPreferences } from "@/lib/order-live-alert-preferences";
import { syncOrderAppBadge } from "@/lib/order-push-client";

export function useOrderNotifications(scope: string, liveEnabled: boolean, title: string, { syncBadge = false, badgeOnly = false } = {}) {
  const [value, setValue] = useState<{ scope: string; count: number | "unavailable"; hasNewOrders: boolean; hasOrderChanges: boolean }>({ scope: "", count: 0, hasNewOrders: false, hasOrderChanges: false });
  const [preferences, setPreferences] = useState({ scope: "", sound: false, browser: false });
  const [error, setError] = useState("");
  const audio = useRef<AudioContext | null>(null);
  const sound = liveEnabled && preferences.scope === scope && preferences.sound;
  const browser = liveEnabled && preferences.scope === scope && preferences.browser;
  const options = useRef({ sound, browser });
  options.current = { sound, browser };

  useEffect(() => {
    setPreferences({ scope, ...readOrderLiveAlertPreferences(scope) });
    setError("");
    return () => { void audio.current?.close().catch(() => undefined); audio.current = null; };
  }, [scope, liveEnabled]);

  useEffect(() => {
    const apply = async (next: OrderLiveAlertPreferences) => {
      setPreferences({ scope, ...next });
      if (!next.sound) await audio.current?.suspend();
      else try {
        if (!audio.current) audio.current = new AudioContext();
        await audio.current.resume();
      } catch { setError("소리를 켜지 못했습니다. 브라우저 소리 설정을 확인해 주세요."); }
    };
    const sync = (event: Event) => {
      const detail = (event as CustomEvent<{ preferences: OrderLiveAlertPreferences; scope: string }>).detail;
      if (detail?.scope === scope) void apply(detail.preferences);
    };
    window.addEventListener(ORDER_LIVE_ALERT_PREFERENCES_EVENT, sync);
    const saved = readOrderLiveAlertPreferences(scope);
    const resumeSavedSound = () => void apply(saved);
    if (saved.sound) window.addEventListener("pointerdown", resumeSavedSound, { once: true });
    return () => {
      window.removeEventListener(ORDER_LIVE_ALERT_PREFERENCES_EVENT, sync);
      window.removeEventListener("pointerdown", resumeSavedSound);
    };
  }, [scope]);

  useEffect(() => {
    if (!scope) return;
    const controller = new AbortController();
    let pending = false;
    let previous: number | undefined;
    let previousEvent: string | undefined;
    const load = async () => {
      // Visible views pause; explicitly enabled desktop alerts keep a count-only poll.
      if (pending || (document.visibilityState === "hidden" && !options.current.sound && !options.current.browser)) return;
      pending = true;
      try {
        const response = await fetch(badgeOnly ? "/api/customer/order-notification-count?badge=1" : "/api/customer/order-notification-count", { cache: "no-store", signal: controller.signal });
        if (syncBadge && !controller.signal.aborted && [401, 403, 404].includes(response.status)) void syncOrderAppBadge(0);
        const payload: { count?: unknown; eventKey?: unknown; hasNewOrders?: unknown; hasOrderChanges?: unknown } | null = await response.json();
        if (!response.ok || typeof payload?.count !== "number" || !Number.isInteger(payload.count) || payload.count < 0 || payload.count > 100) throw new Error("count_unavailable");
        if (controller.signal.aborted) return;
        const count = payload.count;
        if (syncBadge) void syncOrderAppBadge(count);
        const eventKey = typeof payload.eventKey === "string" && /^[0-9a-f]{64}$/.test(payload.eventKey) ? payload.eventKey : undefined;
        setValue({ scope, count, hasNewOrders: payload.hasNewOrders === true, hasOrderChanges: payload.hasOrderChanges === true });
        const newEvent = eventKey && previousEvent ? eventKey !== previousEvent : previous !== undefined && count > previous;
        if (liveEnabled && newEvent) try {
          if (options.current.sound && audio.current?.state === "running") {
            const oscillator = audio.current.createOscillator();
            const gain = audio.current.createGain();
            oscillator.connect(gain); gain.connect(audio.current.destination);
            gain.gain.setValueAtTime(0.12, audio.current.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, audio.current.currentTime + 0.25);
            oscillator.start(); oscillator.stop(audio.current.currentTime + 0.25);
            oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
          }
          if (options.current.browser && "Notification" in window && Notification.permission === "granted") {
            // No customer names, prices, order IDs or tokens on the lock screen.
            const notification = new Notification("MAJU 새 주문", { body: "새 주문이 들어왔습니다. 주문 관리에서 확인해 주세요.", tag: "maju-new-order" });
            notification.onclick = () => { window.focus(); window.location.assign("/orders"); notification.close(); };
          }
        } catch { setError("주문은 조회됐지만 알림을 보내지 못했습니다. 브라우저 설정을 확인해 주세요."); }
        previous = count;
        previousEvent = eventKey;
      } catch {
        if (!controller.signal.aborted) setValue({ scope, count: "unavailable", hasNewOrders: false, hasOrderChanges: false });
      } finally { pending = false; }
    };
    void load();
    const refresh = () => { void load(); };
    const timer = window.setInterval(refresh, 15_000);
    window.addEventListener("focus", refresh);
    window.addEventListener("company-notifications:reload", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort(); window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("company-notifications:reload", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [scope, liveEnabled, syncBadge, badgeOnly]);

  const count = scope && value.scope === scope ? value.count : undefined;
  useEffect(() => {
    if (!scope || !liveEnabled) return;
    const original = document.title.replace(/^\(\d+\+?\) /, "");
    const label = `${title} · MAJU`;
    document.title = typeof count === "number" && count > 0 ? `(${count > 99 ? "99+" : count}) ${label}` : label;
    return () => { document.title = original; };
  }, [scope, liveEnabled, count, title]);

  async function toggleSound() {
    setError("");
    if (sound) { saveOrderLiveAlertPreferences(scope, { browser, sound: false }); return; }
    try {
      if (!audio.current) audio.current = new AudioContext();
      await audio.current.resume();
      saveOrderLiveAlertPreferences(scope, { browser, sound: true });
    } catch { setError("소리를 켜지 못했습니다. 브라우저 소리 설정을 확인해 주세요."); }
  }
  async function toggleBrowser() {
    setError("");
    if (browser) { saveOrderLiveAlertPreferences(scope, { browser: false, sound }); return; }
    try {
      if (!("Notification" in window)) throw new Error("unsupported");
      const permission = await Notification.requestPermission();
      if (permission !== "granted") throw new Error("permission_denied");
      saveOrderLiveAlertPreferences(scope, { browser: true, sound });
    } catch { setError("브라우저 알림을 허용해 주세요. 이 페이지를 연 동안 새 주문을 알려드립니다."); }
  }
  return { count, hasNewOrders: value.hasNewOrders, hasOrderChanges: value.hasOrderChanges, sound, browser, error, toggleSound, toggleBrowser };
}
