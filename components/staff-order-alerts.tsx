"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { buttonClass } from "@/components/ui/button";
import { useOrderNotifications } from "@/hooks/use-order-notifications";

export function StaffOrderPushNotice({ scope, mobileOnly = false }: { scope: string; mobileOnly?: boolean }) {
  const [notice, setNotice] = useState<{ scope: string; inKakao: boolean } | null>(null);
  useEffect(() => {
    if (!scope || (mobileOnly && !window.matchMedia("(max-width: 767px)").matches)) return;
    const inKakao = /KAKAOTALK/i.test(navigator.userAgent);
    const key = `maju-order-push-notice:${scope}${inKakao ? ":kakao" : ""}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, "1");
    } catch {
      // Storage-disabled browsers can still open the settings.
    }
    setNotice({ scope, inKakao });
  }, [scope, mobileOnly]);
  if (!notice || notice.scope !== scope) return null;
  if (notice.inKakao) return <section aria-label="이 휴대폰에서 알림 켜기" className="maju-section-card p-3 text-sm">
    <p className="font-semibold">이 휴대폰에서 알림 켜기</p>
    <ol className="mt-2 list-decimal space-y-1 pl-5">
      <li>Chrome으로 열기 (아이폰은 Safari)</li>
      <li>홈 화면에 MAJU 설치</li>
      <li>홈 화면의 MAJU를 열고 주문 알림 허용</li>
    </ol>
  </section>;
  return <Link href="/orders/notifications" className={buttonClass({ variant: "outline", size: "touch" })}>
    이 휴대폰에서 알림 켜기
  </Link>;
}

export function StaffOrderAlerts({ scope }: { scope: string }) {
  const { count } = useOrderNotifications(scope, false, "", { syncBadge: Boolean(scope), badgeOnly: true });
  if (!scope) return null;
  return <>
    {typeof count === "number" && count > 0 ? <Link href="/orders" className={buttonClass({ size: "touch", className: "w-full justify-start" })}>
      새 주문 {count}건
    </Link> : null}
    <StaffOrderPushNotice scope={scope} />
  </>;
}
