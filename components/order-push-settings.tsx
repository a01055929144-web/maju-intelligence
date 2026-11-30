"use client";
import { useEffect, useState } from "react";
import { Button } from "./ui/button";

export function OrderPushSettings() {
  const [enabled, setEnabled] = useState(false), [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  const [supported, setSupported] = useState<boolean | null>(null);
  useEffect(() => {
    const available = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    setSupported(available);
    if (available) void navigator.serviceWorker.getRegistration("/orders/").then(async registration => {
      const subscription = await registration?.pushManager.getSubscription();
      if (!subscription) return;
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(subscription.endpoint));
      const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2,"0")).join("");
      const response = await fetch(`/api/customer/order-push?endpointHash=${hash}`, { cache: "no-store" });
      const status = await response.json();
      if (!response.ok) throw new Error("unavailable");
      setEnabled(status.enabled === true);
    }).catch(() => setMessage("알림 상태를 확인하지 못했습니다. 다시 시도해 주세요."));
  }, []);
  async function toggle() {
    setBusy(true); setMessage("");
    try {
      // Called only by a button gesture, never on page mount.
      if (!enabled && await Notification.requestPermission() !== "granted") throw new Error("브라우저 설정에서 알림을 허용한 뒤 다시 시도해 주세요.");
      const registration = await navigator.serviceWorker.register("/order-push-sw.js", { scope: "/orders/" });
      await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (!enabled) {
        const response = await fetch("/api/customer/order-push", { cache: "no-store" });
        const config = await response.json();
        if (!response.ok) throw new Error(config.message || "알림 준비 상태를 확인해 주세요.");
        const key = Uint8Array.from(atob(config.publicKey.replace(/-/g, "+").replace(/_/g, "/")), ch => ch.charCodeAt(0));
        subscription = subscription || await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      }
      if (subscription) {
        const response = await fetch("/api/customer/order-push", { method: enabled ? "DELETE" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(subscription.toJSON()) });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || "알림 설정을 저장하지 못했습니다.");
        if (enabled) await subscription.unsubscribe();
      }
      setEnabled(!enabled); setMessage(enabled ? "이 기기의 주문 알림을 껐습니다." : "이 기기에서 새 주문 알림을 받습니다.");
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : "알림 설정을 저장하지 못했습니다."); }
    finally { setBusy(false); }
  }
  return <section className="maju-section-card space-y-4 p-4">
    <h2 className="maju-section-title">새 주문 알림</h2>
    <p>현재 로그인한 회사·직원 계정으로 이 기기에서 알림을 받습니다. 잠금 화면에 매장명·배송일·품목 수·합계가 표시됩니다.</p>
    <Button aria-pressed={enabled} disabled={busy || !supported} onClick={() => void toggle()}>{busy ? "저장 중..." : enabled ? "주문 알림 끄기" : "주문 알림 켜기"}</Button>
    {supported === false ? <p role="status">이 브라우저에서는 웹 푸시를 사용할 수 없습니다. 아이폰은 Safari에서 홈 화면에 추가한 뒤 열어 주세요.</p> : null}
    {message ? <p role="status">{message}</p> : null}
    <figure className="space-y-2">
      <figcaption className="font-bold">아이폰에서 알림 받기</figcaption>
      <svg viewBox="0 0 300 70" role="img" aria-label="공유 버튼에서 홈 화면에 추가하고 MAJU 아이콘을 여는 순서" className="max-w-sm">
        <rect x="1" y="1" width="80" height="64" rx="8" fill="#f1f5f9"/><text x="40" y="40" textAnchor="middle" fontSize="30">⬆</text>
        <text x="90" y="40" fontSize="20">→</text><rect x="112" y="1" width="80" height="64" rx="8" fill="#f1f5f9"/><text x="152" y="40" textAnchor="middle" fontSize="30">⊕</text>
        <text x="201" y="40" fontSize="20">→</text><rect x="223" y="1" width="76" height="64" rx="8" fill="#0f766e"/><text x="261" y="38" textAnchor="middle" fill="white" fontSize="18">MAJU</text>
      </svg>
      <ol className="flex flex-wrap gap-4" aria-label="아이폰 홈 화면 추가 순서"><li>① Safari의 공유 ⬆</li><li>② ⊕ 홈 화면에 추가</li><li>③ MAJU 아이콘 열기 → 알림 켜기</li></ol>
    </figure>
    <p className="text-sm text-slate-600">안드로이드·PC는 지원 브라우저에서 바로 켤 수 있습니다. 공용 기기에서는 사용을 마친 뒤 알림을 꺼 주세요.</p>
  </section>;
}
