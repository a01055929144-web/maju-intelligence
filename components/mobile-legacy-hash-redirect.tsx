"use client";

import { useEffect } from "react";

export function MobileLegacyHashRedirect({ defaultTarget, enabled }: { defaultTarget?: string; enabled: boolean }) {
  useEffect(() => {
    if (!enabled) return;
    const target = window.location.hash === "#lead-list" ? "/mobile/leads"
      : window.location.hash === "#delivery-history" ? "/mobile/history"
      : window.location.hash === "#lead-map" ? "/mobile/map" : defaultTarget;
    if (target) window.location.replace(target);
  }, [defaultTarget, enabled]);
  return null;
}
