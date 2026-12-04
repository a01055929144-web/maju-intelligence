"use client";

import { useEffect, useState } from "react";
import { ORDER_LIVE_ALERT_PREFERENCES_EVENT, readOrderLiveAlertPreferences, saveOrderLiveAlertPreferences, type OrderLiveAlertPreferences } from "@/lib/order-live-alert-preferences";

function PreferenceSwitch({ checked, descriptionId, label, onClick }: { checked: boolean; descriptionId: string; label: string; onClick: () => void }) {
  return <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-describedby={descriptionId}
    aria-label={label}
    onClick={onClick}
    className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full border border-slate-300 bg-white px-2 py-1.5 text-sm font-bold text-slate-700 transition-colors hover:border-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
  >
    <span aria-hidden="true" className={`relative h-6 w-11 rounded-full transition-colors ${checked ? "bg-indigo-600" : "bg-slate-300"}`}>
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${checked ? "translate-x-5" : "translate-x-0.5"}`} />
    </span>
    <span className="min-w-8">{checked ? "켜짐" : "꺼짐"}</span>
  </button>;
}

export function OrderLiveAlertSettings({ enabled, scope }: { enabled: boolean; scope: string }) {
  const [preferences, setPreferences] = useState<OrderLiveAlertPreferences>({ browser: false, sound: false });
  const [error, setError] = useState("");
  useEffect(() => {
    setPreferences(readOrderLiveAlertPreferences(scope));
    const sync = (event: Event) => {
      const detail = (event as CustomEvent<{ preferences: OrderLiveAlertPreferences; scope: string }>).detail;
      if (detail?.scope === scope) setPreferences(detail.preferences);
    };
    window.addEventListener(ORDER_LIVE_ALERT_PREFERENCES_EVENT, sync);
    return () => window.removeEventListener(ORDER_LIVE_ALERT_PREFERENCES_EVENT, sync);
  }, [scope]);

  function set(next: OrderLiveAlertPreferences) {
    setError("");
    saveOrderLiveAlertPreferences(scope, next);
    setPreferences(next);
  }
  async function toggleBrowser() {
    if (preferences.browser) return set({ ...preferences, browser: false });
    try {
      if (!("Notification" in window) || await Notification.requestPermission() !== "granted") throw new Error("denied");
      set({ ...preferences, browser: true });
    } catch { setError("브라우저 알림을 허용해 주세요. 이 페이지를 연 동안 새 주문을 알려드립니다."); }
  }

  return <section className="maju-section-card space-y-4 p-4">
    <div><h2 className="maju-section-title">이 브라우저의 주문 알림</h2><p className="mt-1 text-sm text-slate-600">이 회사와 내 계정으로 접속한 현재 브라우저에만 적용됩니다.</p></div>
    {enabled ? <div className="grid gap-3 sm:grid-cols-2">
      <div className="rounded-lg border border-slate-200 p-3"><p className="font-bold">주문 소리</p><p id="order-sound-description" className="mt-1 text-xs text-slate-600">브라우저를 다시 열면 첫 클릭 후 소리가 준비됩니다.</p><PreferenceSwitch checked={preferences.sound} descriptionId="order-sound-description" label="주문 소리" onClick={() => set({ ...preferences, sound: !preferences.sound })} /></div>
      <div className="rounded-lg border border-slate-200 p-3"><p className="font-bold">브라우저 알림</p><p id="browser-alert-description" className="mt-1 text-xs text-slate-600">허용하면 이 페이지를 연 동안 새 주문을 알려드립니다.</p><PreferenceSwitch checked={preferences.browser} descriptionId="browser-alert-description" label="브라우저 알림" onClick={() => void toggleBrowser()} /></div>
    </div> : <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">이 회사에서는 실시간 주문 알림을 사용하지 않습니다.</p>}
    {error ? <p className="text-sm font-bold text-rose-700" role="alert">{error}</p> : null}
  </section>;
}
