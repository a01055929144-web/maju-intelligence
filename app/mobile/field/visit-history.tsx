"use client";

import { useCallback, useEffect, useState } from "react";
import { MobileButton } from "@/components/ui/mobile/mobile-button";

type VisitRecord = { id: string; kind: string; capturedAt: string; countsAsVisit: boolean; photoCount: number };
const labels: Record<string, string> = { visit: "방문", placement: "자료 비치", flyer: "전단지" };

export function TeamVisitNotice({ capturedAt }: { capturedAt: string }) {
  return <p className="rounded-lg bg-emerald-50 p-2 text-sm font-semibold text-emerald-900">오늘 {new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(capturedAt))} 동료 방문</p>;
}

export function VisitHistoryList({ records }: { records: VisitRecord[] }) {
  if (!records.length) return <p className="text-sm text-slate-600">아직 현장 기록이 없습니다.</p>;
  return <ul className="space-y-2">{records.map((record) => <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm" key={record.id}>
    <div><p className="font-semibold">{labels[record.kind] ?? "현장 기록"}</p><time dateTime={record.capturedAt}>{new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "short" }).format(new Date(record.capturedAt))}</time></div>
    <span className="rounded-full border px-2 py-1 text-xs font-semibold">{record.countsAsVisit ? "방문 인정" : "방문 미인정"} · 사진 {record.photoCount}장</span>
  </li>)}</ul>;
}

export function VisitHistory({ customerId, leadId }: { customerId?: string; leadId?: string }) {
  const [records, setRecords] = useState<VisitRecord[] | null>(null);
  const [teamVisit, setTeamVisit] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const load = useCallback(async () => {
    setError(false);
    setTeamVisit(null);
    try {
      const params = new URLSearchParams({ limit: "10" });
      if (customerId) params.set("customerId", customerId);
      if (leadId) params.set("leadId", leadId);
      const response = await fetch(`/api/field-records?${params}`, { cache: "no-store" });
      if (!response.ok) throw new Error("history request failed");
      const body = await response.json();
      if (!Array.isArray(body.records)) throw new Error("history response invalid");
      setRecords(body.records);
      if (leadId) {
        const teamResponse = await fetch(`/mobile/field/team-visit?leadId=${encodeURIComponent(leadId)}`, { cache: "no-store" });
        if (teamResponse.ok) {
          const team = await teamResponse.json();
          setTeamVisit(typeof team.capturedAt === "string" ? team.capturedAt : null);
        }
      }
    } catch { setError(true); }
  }, [customerId, leadId]);

  useEffect(() => {
    void load();
    window.addEventListener("field-record-saved", load);
    return () => window.removeEventListener("field-record-saved", load);
  }, [load]);

  return <section aria-label="최근 현장 기록" className="mobile-card space-y-3 rounded-lg border p-3">
    <div className="flex items-center justify-between gap-2"><h2 className="font-bold">최근 현장 기록</h2><MobileButton variant="secondary" size="sm" onClick={() => void load()} type="button">새로고침</MobileButton></div>
    {teamVisit && <TeamVisitNotice capturedAt={teamVisit} />}
    {error ? <p className="text-sm text-rose-700" role="alert">기록을 불러오지 못했습니다. 새로고침을 눌러 다시 시도해 주세요.</p> : records ? <VisitHistoryList records={records} /> : <p className="text-sm text-slate-600" role="status">기록을 불러오는 중…</p>}
  </section>;
}
