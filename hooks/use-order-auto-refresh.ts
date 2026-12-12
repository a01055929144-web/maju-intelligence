"use client";

import { useEffect, useRef } from "react";
import { startOrderAutoRefresh } from "@/lib/order-live-refresh";

/** Caller owns fetch cancellation, scope and visible error state. Does not run initial load. */
export function useOrderAutoRefresh(refresh: () => Promise<void>, onError: (error: unknown) => void, enabled: boolean) {
  const latest = useRef({ refresh, onError });
  latest.current = { refresh, onError };
  useEffect(() => {
    if (!enabled) return;
    return startOrderAutoRefresh(() => latest.current.refresh(), error => latest.current.onError(error));
  }, [enabled]);
}
