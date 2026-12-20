"use client";
import { useEffect, useState } from "react";
import { enableOrderPushSubscription, matchesOrderPushKey, readOrderPushKey, saveOrderPushSubscription } from "@/lib/order-push-client";
import { Button } from "./ui/button";

type InstallWindow = Window & {
  majuInstallPrompt?: Event & {
    prompt(): Promise<{ outcome: "accepted" | "dismissed" }>;
  };
  majuAppInstalled?: boolean;
};

function MajuInstallButton() {
  const [installed, setInstalled] = useState<boolean | null>(null);
  const [showInstructions, setShowInstructions] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [isiOS, setIsiOS] = useState(false);
  const [inKakao, setInKakao] = useState(false);

  useEffect(() => {
    const platform = navigator as Navigator & { standalone?: boolean };
    const browser = window as InstallWindow;
    setIsiOS(/iPhone|iPad|iPod/.test(platform.userAgent) || (platform.platform === "MacIntel" && platform.maxTouchPoints > 1));
    setInKakao(/KAKAOTALK/i.test(platform.userAgent));
    setInstalled(Boolean(browser.majuAppInstalled || window.matchMedia("(display-mode: standalone)").matches || platform.standalone));
    const onInstalled = () => setInstalled(true);
    window.addEventListener("appinstalled", onInstalled);
    return () => window.removeEventListener("appinstalled", onInstalled);
  }, []);

  async function install() {
    const browser = window as InstallWindow;
    const prompt = browser.majuInstallPrompt;
    if (!prompt || isiOS || inKakao) {
      setShowInstructions(true);
      return;
    }
    delete browser.majuInstallPrompt;
    setInstalling(true);
    setShowInstructions(false);
    try {
      const { outcome } = await prompt.prompt();
      if (outcome === "accepted") setInstalled(true);
      else setShowInstructions(true);
    } catch {
      setShowInstructions(true);
    } finally {
      setInstalling(false);
    }
  }

  if (installed === null) return null;
  if (installed) return <p className="text-sm text-slate-600" role="status">홈 화면의 MAJU 앱을 열고 주문 알림을 켜세요.</p>;
  return <div className="space-y-3">
    <Button size="touch" type="button" variant="outline" disabled={installing} onClick={() => void install()}>
      {installing ? "설치 확인 중…" : "MAJU 앱 설치"}
    </Button>
    {showInstructions && <section aria-label="MAJU 앱 설치 안내" className="space-y-2 text-sm">
      {inKakao && <p>카카오톡 메뉴에서 {isiOS ? "Safari" : "Chrome"}로 열어 주세요.</p>}
      {isiOS
        ? <ol aria-label="아이폰 홈 화면 추가 순서" className="list-decimal space-y-1 pl-5">
          <li>Safari에서 공유를 누르세요.</li>
          <li>홈 화면에 추가를 선택하세요.</li>
          <li>웹 앱으로 열기가 보이면 켜고 추가를 누르세요.</li>
        </ol>
        : <p>Chrome 메뉴에서 앱 설치 또는 설치 및 바로가기 만들기 → 설치를 선택해 주세요.</p>}
      <p>설치한 MAJU 앱을 열고 주문 알림을 켜세요.</p>
    </section>}
  </div>;
}

export function OrderPushSettings() {
  const [enabled, setEnabled] = useState(false), [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  const [supported, setSupported] = useState<boolean | null>(null);
  useEffect(() => {
    const available = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    if (!available) { setSupported(false); return; }
    let cancelled = false;
    void navigator.serviceWorker.getRegistration("/orders/").then(async registration => {
      if (!registration) return;
      const subscription = await registration.pushManager.getSubscription();
      if (!subscription) return;
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(subscription.endpoint));
      const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2,"0")).join("");
      const response = await fetch(`/api/customer/order-push?endpointHash=${hash}`, { cache: "no-store" });
      const status = await response.json();
      if (!response.ok) throw new Error("unavailable");
      if (cancelled || status.enabled !== true) return;
      const key = readOrderPushKey(status.publicKey);
      if (!matchesOrderPushKey(subscription, key)) {
        if (Notification.permission !== "granted") return;
        await enableOrderPushSubscription(registration.pushManager, subscription, key);
      }
      if (!cancelled) setEnabled(true);
    }).catch(() => {
      if (!cancelled) setMessage("알림 상태를 확인하지 못했습니다. 알림 켜기 버튼으로 다시 시도해 주세요.");
    }).finally(() => {
      if (!cancelled) setSupported(true);
    });
    return () => { cancelled = true; };
  }, []);
  async function toggle() {
    setBusy(true); setMessage("");
    try {
      // Called only by a button gesture, never on page mount.
      if (!enabled && await Notification.requestPermission() !== "granted") throw new Error("브라우저 설정에서 알림을 허용한 뒤 다시 시도해 주세요.");
      const registration = await navigator.serviceWorker.register("/order-push-sw.js", { scope: "/orders/" });
      await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (!enabled) {
        const response = await fetch("/api/customer/order-push", { cache: "no-store" });
        const config = await response.json();
        if (!response.ok) throw new Error(config.message || "알림 준비 상태를 확인해 주세요.");
        await enableOrderPushSubscription(registration.pushManager, subscription, readOrderPushKey(config.publicKey));
      } else if (subscription) {
        await saveOrderPushSubscription(subscription, "DELETE");
        await subscription.unsubscribe();
      }
      setEnabled(!enabled); setMessage(enabled ? "이 기기의 주문 알림을 껐습니다." : "이 기기에서 새 주문 알림을 받습니다.");
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : "알림 설정을 저장하지 못했습니다."); }
    finally { setBusy(false); }
  }
  return <section className="maju-section-card space-y-4 p-4">
    <h2 className="maju-section-title">새 주문 알림</h2>
    <p>이 휴대폰에서 알림을 켜면 현재 회사의 새 주문을 받습니다. 주문 정보와 금액은 계정의 권한에 따라 표시됩니다.</p>
    <Button aria-pressed={enabled} disabled={busy || !supported} onClick={() => void toggle()}>{busy ? "저장 중..." : enabled ? "주문 알림 끄기" : "주문 알림 켜기"}</Button>
    {supported === false ? <p role="status">이 브라우저에서는 웹 푸시를 사용할 수 없습니다. 아이폰은 Safari에서 홈 화면에 추가한 뒤 열어 주세요.</p> : null}
    {message ? <p role="status">{message}</p> : null}
    <MajuInstallButton />
    <section aria-label="안드로이드 앱 설치와 배지" className="space-y-2">
      <h3 className="font-bold">안드로이드 홈 화면에서 알림 받기</h3>
      <ol className="list-decimal space-y-2 pl-5">
        <li>홈 화면의 MAJU 앱을 열고 주문 알림 켜기 → 알림 허용을 선택해 주세요.</li>
        <li>Galaxy는 휴대폰 설정 → 알림 → 고급 설정 → 앱 아이콘 배지를 켜 주세요. 기기에 따라 메뉴가 다를 수 있습니다.</li>
      </ol>
      <p className="text-sm text-slate-600">배지는 수신한 알림과 휴대폰·런처 설정에 따라 표시됩니다. 알림을 지우면 사라질 수 있으며, 배지 숫자는 MAJU의 새 주문 수와 다를 수 있습니다.</p>
    </section>
    <p className="text-sm text-slate-600">안드로이드·PC는 지원 브라우저에서 바로 켤 수 있습니다. 공용 기기에서는 사용을 마친 뒤 알림을 꺼 주세요.</p>
  </section>;
}
