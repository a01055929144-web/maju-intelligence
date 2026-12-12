"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

export function MobileStoreAccessPassword({ enabled, stopId }: { enabled: boolean; stopId?: string }) {
  const [value, setValue] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  if (!enabled || !stopId) return <span>없음</span>;

  async function reveal() {
    setMessage("");
    const response = await fetch("/api/mobile/store-access-password", {
      body: JSON.stringify({ routeStopId: stopId }), headers: { "Content-Type": "application/json" }, method: "POST",
    }).catch(() => null);
    const body = await response?.json().catch(() => null) as { accessPassword?: string | null; message?: string } | null;
    if (!response?.ok) { setMessage(body?.message || "출입 정보를 확인하지 못했습니다."); return; }
    setValue(body?.accessPassword || "없음");
  }

  return value ? <span>{value}</span> : <span>
    <Button size="touch" variant="outline" onClick={() => void reveal()} type="button">출입 비밀번호 보기</Button>
    {message ? <span className="mt-1 block text-xs text-amber-700" role="status">{message}</span> : null}
  </span>;
}
