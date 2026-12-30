"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

export function MobileStoreAccessPassword({ enabled, stopId }: { enabled: boolean; stopId?: string }) {
  if (!enabled || !stopId) return <span>없음</span>;
  return <AccessValue key={stopId} stopId={stopId} />;
}

function AccessValue({ stopId }: { stopId: string }) {
  const [value, setValue] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const pending = useRef<AbortController | null>(null);

  useEffect(() => {
    function hide() {
      if (!document.hidden) return;
      pending.current?.abort();
      setValue(null);
    }
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      pending.current?.abort();
    };
  }, []);

  async function reveal() {
    if (document.hidden) return;
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    setMessage("");
    const response = await fetch("/api/mobile/store-access-password", {
      signal: request.signal,
      body: JSON.stringify({ routeStopId: stopId }), headers: { "Content-Type": "application/json" }, method: "POST",
    }).catch(() => null);
    const body = await response?.json().catch(() => null) as { accessPassword?: string | null; message?: string } | null;
    if (request.signal.aborted) return;
    if (!response?.ok) { setMessage(body?.message || "출입 정보를 확인하지 못했습니다."); return; }
    setValue(body?.accessPassword || "없음");
  }

  return value ? <span className="flex flex-wrap items-center justify-end gap-2"><span className="min-w-0 break-all">{value}</span><Button size="touch" variant="outline" type="button" onClick={() => setValue(null)}>가리기</Button></span> : <span>
    <Button size="touch" variant="outline" onClick={() => void reveal()} type="button">출입 비밀번호 보기</Button>
    {message ? <span className="mt-1 block text-xs text-amber-700" role="status">{message}</span> : null}
  </span>;
}
