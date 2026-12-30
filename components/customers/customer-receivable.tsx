"use client";

import { useEffect, useState } from "react";
import { fetchWithTimeout } from "@/lib/fetch-with-timeout";

export function CustomerReceivable({ companyId, customerId }: { companyId: string; customerId: string }) {
  const [summary, setSummary] = useState<{ balance: number | null; last: string | null }>();
  const [message, setMessage] = useState("미수 잔액을 확인하고 있습니다.");
  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ companyId, customerId });
    void fetchWithTimeout(`/api/customers/receivable?${params}`, { cache: "no-store" }, 12000)
      .then(async response => {
        if (!active) return;
        if (response.status === 403) return setMessage("미수 조회 권한이 없습니다.");
        if (response.status === 404) return setMessage("미수 조회가 꺼져 있습니다.");
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (active) setSummary(data);
      })
      .catch(() => { if (active) setMessage("미수 잔액을 불러오지 못했습니다. 탭을 다시 열어 주세요."); });
    return () => { active = false; };
  }, [companyId, customerId]);

  if (!summary) return <p role="status" className="text-sm">{message}</p>;
  if (summary.balance === null) return <p className="text-sm">오늘까지 미수 현황에 표시된 잔액이 없습니다.</p>;
  return (
    <section aria-label="미수 요약" className="min-w-0 space-y-2">
      <h3 className="text-sm font-semibold">오늘까지 미수 잔액</h3>
      <p className="break-words text-xl font-bold tabular-nums">{summary.balance.toLocaleString("ko-KR")}원</p>
      <p className="text-sm">마지막 입금일 · {summary.last || "기록 없음"}</p>
    </section>
  );
}
