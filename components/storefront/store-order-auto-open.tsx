"use client";
import { useEffect } from "react";

/** 주문할 곳이 하나면 고르는 카드 없이 바로 주문 화면으로(해시 토큰은 전체 이동해야 읽힌다). */
export function StoreOrderAutoOpen({ href }: { href: string }) {
  useEffect(() => {
    if (!window.location.hash) window.location.replace(href);
  }, [href]);
  return <p className="text-sm text-slate-600" role="status">주문 화면을 여는 중…</p>;
}
