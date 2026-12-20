"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { buttonClass } from "@/components/ui/button";
import { useOrderNotifications } from "@/hooks/use-order-notifications";

export function StaffOrderPushNotice({ scope, mobileOnly = false }: { scope: string; mobileOnly?: boolean }) {
  const [shownScope, setShownScope] = useState("");
  useEffect(() => {
    if (!scope || (mobileOnly && !window.matchMedia("(max-width: 767px)").matches)) return;
    const key = `maju-order-push-notice:${scope}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, "1");
    } catch {
      // Storage-disabled browsers can still open the settings.
    }
    setShownScope(scope);
  }, [scope, mobileOnly]);
  return shownScope && shownScope === scope ? <Link href="/orders/notifications" className={buttonClass({ variant: "outline", size: "touch" })}>
    이 휴대폰에서 알림 켜기
  </Link> : null;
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
