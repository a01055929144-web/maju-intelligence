"use client";

import { useEffect, useState } from "react";
import { BottomSheet } from "@/components/ui/mobile/bottom-sheet";
import { MobileButton } from "@/components/ui/mobile/mobile-button";

type Batch = {
  batch_id: string;
  applied_at: string | null;
  state: "applied" | "rolled_back";
  lead_count: number;
  move_count: number;
};
const endpoint = "/api/leads/merge-history";

export function LeadMergeHistory() {
  const [rows, setRows] = useState<Batch[]>([]);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void fetch(endpoint, { signal: controller.signal, cache: "no-store" })
      .then(async response => {
        if (response.ok) setRows((await response.json()).items);
      }).catch(() => {});
    return () => controller.abort();
  }, []);

  async function undo(batchId: string) {
    if (busy || selected !== batchId) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ batchId })
      });
      if (!response.ok) {
        setMessage(response.status === 409 ? "기록이 바뀌었거나 복원 근거가 부족합니다. 목록을 다시 확인하세요." : "복원 권한과 기능 사용 여부를 확인하세요.");
        return;
      }
      setRows((await response.json()).items);
      setMessage("합치기를 되돌렸습니다. 새 목록은 리드 화면을 새로고침해 확인하세요.");
    } catch {
      setMessage("결과를 확인하지 못했습니다. 새로고침 후 상태를 확인하세요.");
    } finally {
      setBusy(false);
      setSelected("");
    }
  }

  if (!rows.length && !open) return null;
  return <>
    <MobileButton type="button" size="sm" variant="secondary" onClick={() => setOpen(true)}>합치기 결과</MobileButton>
    {open && <BottomSheet title="합치기 결과 · 최근 50건" onClose={() => {
      if (!busy) { setOpen(false); setSelected(""); setMessage(""); }
    }}>
      {message && <p role="status" className="py-2 text-sm font-semibold">{message}</p>}
      {rows.map(row => (
        <section className="space-y-2 border-b py-3" key={row.batch_id}>
          <h3 className="font-semibold">{row.applied_at ? new Date(row.applied_at).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" }) : "시각 미확인"}</h3>
          <p className="text-sm">리드 {row.lead_count}곳 · 이동 기록 {row.move_count}건</p>
          {row.state === "rolled_back" ? <p>되돌림 완료</p> :
            selected === row.batch_id ? <>
              <p className="text-sm">이 묶음의 기록을 원래 리드로 돌릴까요? 이후 변경이 확인되면 중단합니다.</p>
              <div className="flex flex-wrap gap-2">
                <MobileButton type="button" variant="secondary" disabled={busy} onClick={() => setSelected("")}>취소</MobileButton>
                <MobileButton type="button" variant="danger" disabled={busy} onClick={() => void undo(row.batch_id)}>{busy ? "확인 중" : "되돌리기 확인"}</MobileButton>
              </div>
            </> : <MobileButton type="button" variant="secondary" disabled={busy || !row.move_count || !row.lead_count} onClick={() => { setMessage(""); setSelected(row.batch_id); }}>되돌리기</MobileButton>}
        </section>
      ))}
    </BottomSheet>}
  </>;
}
