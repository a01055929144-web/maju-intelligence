"use client";

import { useState } from "react";
import { Button } from "./ui/button";

const labels = { orders: "주문", published: "발행 단가표·견적", stores: "매장 연결", documents: "거래명세서 등 전표",
  batches: "날짜별 묶음", legacy: "기존 묶음", pending: "보류 행", lines: "매입 행", overrides: "수정값",
  events: "정정 기록", history: "원가 이력", runs: "재계산", changes: "변경 내역", products: "매입가 초기화 상품" };
type Counts = Record<keyof typeof labels, number>;

export function CompanyPurchaseReset({ id, name }: { id: string; name: string }) {
  const [counts, setCounts] = useState<Counts>();
  const [typed, setTyped] = useState("");
  const [backup, setBackup] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const blocked = counts && (["orders", "published", "stores", "documents"] as const).filter(key => counts[key] > 0);
  async function run(write: boolean) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    setCounts(undefined);
    try {
      const response = await fetch(`/api/admin/companies/${id}/data-reset`, write ? {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ companyName: typed, restoreId: backup }),
      } : { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) { setMessage(result.message); return; }
      if (!write && Object.keys(labels).every(key => Number.isSafeInteger(result?.[key]))) setCounts(result);
      else if (write && result?.backupId && (!backup || result.backupId === backup)) {
        setBackup(backup ? undefined : result.backupId);
        setMessage(backup ? "매입 이력을 복원했습니다." : "초기화했습니다. 7일 내 복구하려면 다시 건수를 확인하세요.");
      } else throw new Error();
    } catch { setMessage("결과가 불확실합니다. 재실행 전에 감사 기록을 확인하세요."); }
    finally { setBusy(false); setTyped(""); }
  }
  return <section className="maju-section-card space-y-3 p-4">
    <h2 className="font-semibold">사용 전 매입 초기화</h2>
    <p>매입 이력을 지우고 매입가를 0원으로 바꿉니다. 06:00~07:30 한국 시간에는 사용할 수 없습니다.</p>
    <Button disabled={busy} type="button" variant="outline" onClick={() => void run(false)}>대상 건수 확인</Button>
    {counts && <>
      <ul className="grid grid-cols-2 gap-2">{(Object.keys(labels) as (keyof Counts)[]).map(key => <li key={key}>{labels[key]} {counts[key]}건</li>)}</ul>
      {blocked?.length ? <p role="alert">{blocked.map(key => labels[key]).join(", ")} 기록이 있어 진행할 수 없습니다.</p> : <>
        <label className="block">회사 이름을 직접 입력하세요 ({name})<input className="block min-h-11 w-full rounded border px-2" value={typed} onChange={e => setTyped(e.target.value)} /></label>
        <Button variant="danger" type="button" disabled={busy || !name.trim() || typed !== name} onClick={() => void run(true)}>{backup ? "매입 복원" : "매입 초기화"}</Button>
      </>}
    </>}
    <p role="status">{message}</p>
  </section>;
}
