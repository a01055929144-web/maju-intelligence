"use client";

import { useEffect, useState } from "react";
import { STANDARD_VISIT_RESULTS, type StandardVisitResult } from "@/domains/lead/visit-results";
import type { RecontactRules } from "@/domains/lead/recontact-rule";
import { Button } from "@/components/ui/button";

export function RecontactRulesPanel({ canManage }: { canManage: boolean }) {
  const [rules, setRules] = useState<RecontactRules>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { void fetch("/api/company-recontact-rules").then(async response => {
    if (response.ok) setRules((await response.json() as { rules: RecontactRules }).rules);
    else setMessage("영업 기준을 불러오지 못했습니다.");
  }).catch(() => setMessage("영업 기준을 불러오지 못했습니다.")); }, []);
  async function save(resultKey: StandardVisitResult) {
    setBusy(true); setMessage("");
    try {
      const days = rules[resultKey];
      const response = await fetch(days === undefined ? `/api/company-recontact-rules?resultKey=${encodeURIComponent(resultKey)}` : "/api/company-recontact-rules", {
        method: days === undefined ? "DELETE" : "PUT", ...(days === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rules: { [resultKey]: days } }) })
      });
      setMessage(response.ok ? "영업 기준을 저장했습니다." : (await response.json() as { message?: string }).message || "저장하지 못했습니다.");
    } catch { setMessage("저장하지 못했습니다. 다시 시도해 주세요."); } finally { setBusy(false); }
  }
  return <section className="rounded-lg border border-slate-200 bg-white p-4">
    <h2 className="text-lg font-semibold text-slate-900">영업 기준 · 결과별 재연락 일수</h2>
    <p className="mt-1 text-sm text-slate-600">비워 두면 해당 결과의 자동 재연락 날짜가 없습니다.</p>
    <div className="mt-4 grid gap-3">{STANDARD_VISIT_RESULTS.map(resultKey => <div className="flex flex-wrap items-center gap-2" key={resultKey}>
      <label className="min-w-24 text-sm text-slate-900" htmlFor={`rule-${resultKey}`}>{resultKey}</label>
      <input className="min-h-11 w-24 rounded-md border border-slate-200 px-2" disabled={!canManage || busy} id={`rule-${resultKey}`} max={365} min={0} onChange={event => setRules(current => {
        const next = { ...current }; const raw = event.target.value;
        if (raw === "") delete next[resultKey]; else next[resultKey] = Number(raw);
        return next;
      })} type="number" value={rules[resultKey] ?? ""} />
      <span className="text-sm text-slate-600">일 뒤</span><Button disabled={!canManage || busy} onClick={() => void save(resultKey)} type="button" variant="outline">저장</Button>
    </div>)}</div>{message ? <p className="mt-3 text-sm text-slate-600" role="status">{message}</p> : null}
  </section>;
}
