"use client";

import { useEffect, useState } from "react";
import { readOrderLiveAlertPreferences } from "@/lib/order-live-alert-preferences";

/** 매장 문의 목록이 연락함·끝냄을 바꾸면 이 이벤트로 배지를 바로 다시 센다. */
export const STORE_INQUIRIES_CHANGED_EVENT = "maju:store-inquiries-changed";
const POLL_MS = 60_000;

/**
 * 12/28 대표 "PC에는 알림이 안 뜬다": 연락 전(new) 문의 수를 1분마다(화면이 보일 때) 다시 센다.
 * 새 주문 수와 섞지 않는다. 늘어나면, 직원이 주문 알림에서 켠 브라우저 알림 설정을 그대로 따라
 * "새 매장 문의" 한 줄만 띄운다(매장명·번호 없음).
 */
export function useInquiryCount(enabled: boolean, alertScope: string) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!enabled) { setCount(0); return; }
    const controller = new AbortController();
    let previous: number | undefined;
    const load = async () => {
      if (document.visibilityState === "hidden" && !readOrderLiveAlertPreferences(alertScope).browser) return;
      try {
        const response = await fetch("/api/public/store-inquiries?count=new", { cache: "no-store", signal: controller.signal });
        // 기능이 꺼진 회사·권한 없는 직원은 404/403 → 배지 없음, 더 묻지 않는다.
        if ([401, 403, 404].includes(response.status)) { setCount(0); window.clearInterval(timer); return; }
        const payload = await response.json().catch(() => null) as { count?: unknown } | null;
        if (!response.ok || typeof payload?.count !== "number" || controller.signal.aborted) return;
        const next = payload.count;
        setCount(next);
        if (previous !== undefined && next > previous && readOrderLiveAlertPreferences(alertScope).browser
          && "Notification" in window && Notification.permission === "granted") {
          const notification = new Notification("MAJU 새 매장 문의", { body: "새 매장 문의가 들어왔습니다. 리드 화면에서 확인해 주세요.", tag: "maju-store-inquiry" });
          notification.onclick = () => { window.focus(); window.location.assign("/leads#store-inquiries"); notification.close(); };
        }
        previous = next;
      } catch { /* 연결 실패는 다음 주기에 다시 */ }
    };
    const timer = window.setInterval(() => void load(), POLL_MS);
    const refresh = () => void load();
    window.addEventListener(STORE_INQUIRIES_CHANGED_EVENT, refresh);
    document.addEventListener("visibilitychange", refresh);
    void load();
    return () => {
      controller.abort(); window.clearInterval(timer);
      window.removeEventListener(STORE_INQUIRIES_CHANGED_EVENT, refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [enabled, alertScope]);
  return count;
}
