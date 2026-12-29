"use client";

import { useEffect, useState } from "react";
import { isMajuStoreAppHost } from "@/lib/maju-store-app";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";

type InstallWindow = Window & {
  majuInstallPrompt?: Event & {
    prompt(): Promise<{ outcome: "accepted" | "dismissed" }>;
  };
  majuAppInstalled?: boolean;
};

export function MajuInstallButton({ target = "staff", className }: { target?: "staff" | "store"; className?: string }) {
  const [installed, setInstalled] = useState<boolean | null>(null);
  const [showInstructions, setShowInstructions] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [isiOS, setIsiOS] = useState(false);
  const [inKakao, setInKakao] = useState(false);

  useEffect(() => {
    if (isMajuStoreAppHost(window.location.hostname) !== (target === "store")) return;
    const platform = navigator as Navigator & { standalone?: boolean };
    const browser = window as InstallWindow;
    setIsiOS(/iPhone|iPad|iPod/.test(platform.userAgent) || (platform.platform === "MacIntel" && platform.maxTouchPoints > 1));
    setInKakao(/KAKAOTALK/i.test(platform.userAgent));
    setInstalled(Boolean(browser.majuAppInstalled || window.matchMedia("(display-mode: standalone)").matches || platform.standalone));
    const onInstalled = () => setInstalled(true);
    window.addEventListener("appinstalled", onInstalled);
    return () => window.removeEventListener("appinstalled", onInstalled);
  }, [target]);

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
  if (installed && target === "store") return null;
  if (installed) return <p className="text-sm text-slate-600" role="status">홈 화면의 MAJU 앱을 열고 주문 알림을 켜세요.</p>;
  return <div className={cn("space-y-3", className)}>
    <Button size="touch" type="button" variant="outline" disabled={installing} onClick={() => void install()}>
      {installing ? "설치 확인 중…" : target === "store" ? "MAJU 매장 앱 설치" : "MAJU 앱 설치"}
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
      <p>{target === "store" ? "홈 화면의 MAJU 매장 앱에서 주문을 시작하세요." : "설치한 MAJU 앱을 열고 주문 알림을 켜세요."}</p>
    </section>}
  </div>;
}
