"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";

import { referralDisplay, type ReferralRow } from "@/domains/partner/referral-display";
import { useReferrals } from "./use-referrals";

function ReceivedCard({ row, busy, save }: { row: ReferralRow } & Pick<ReturnType<typeof useReferrals>, "save"> & { busy: boolean }) {
  const [confirmReject, setConfirmReject] = useState(false);
  const state = referralDisplay(row, Date.now());
  const sent = row.status === "sent";

  function schedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const date = new Date(String(new FormData(event.currentTarget).get("nextContact")) + ":00+09:00");
    if (Number.isFinite(date.getTime())) void save(row, { action: "schedule", due_at: date.toISOString() });
  }

  return <Card className="min-w-0">
    <CardHeader>
      <CardTitle className="break-all">{row.store_name} · {row.category}</CardTitle>
      <div className="flex flex-wrap gap-2">
        <StatusBadge>{state.statusLabel}</StatusBadge>
        {state.overdue ? <StatusBadge tone="danger">기한 초과</StatusBadge> : null}
      </div>
      <p className="text-sm">담당 {row.assignee ? "배정됨" : "미배정"} · 다음 연락 {state.dueLabel}</p>
    </CardHeader>
    {state.active ? <CardContent className="space-y-3">
      {sent && confirmReject ? <div className="flex flex-wrap items-center gap-2">
        <p>이 상담을 반려할까요?</p>
        <Button type="button" variant="outline" disabled={busy} onClick={() => setConfirmReject(false)}>취소</Button>
        <Button type="button" variant="danger" disabled={busy} onClick={() => void save(row, { action: "rejected" })}>반려 확정</Button>
      </div> : <>
        <div className="flex flex-wrap gap-2">
          {sent ? <>
            <Button type="button" disabled={busy} onClick={() => void save(row, { action: "accepted" })}>수락</Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setConfirmReject(true)}>반려</Button>
          </> : null}
          <Button type="button" variant="outline" disabled={busy} onClick={() => void save(row, { action: "assign" })}>내게 배정</Button>
        </div>
        <form onSubmit={schedule} className="flex flex-wrap items-end gap-2">
          <label className="min-w-0 text-sm">다음 연락 시각(한국 시간)
            <input name="nextContact" className="maju-input block w-full min-w-0" type="datetime-local" disabled={busy} required />
          </label>
          <Button type="submit" variant="outline" disabled={busy}>연락일 저장</Button>
        </form>
      </>}
    </CardContent> : null}
  </Card>;
}

export function ReferralInbox() {
  const { rows, pending, notice, save } = useReferrals();
  if (!rows) return null;
  return <section aria-label="받은 상담함" className="space-y-3">
    <h2 className="text-lg font-bold">받은 상담함</h2>
    {notice && <p role="status">{notice}</p>}
    {rows.length ? rows.map(row => <ReceivedCard key={row.id + row.updated_at} row={row} busy={pending} save={save} />) : <p>받은 상담이 없습니다.</p>}
  </section>;
}
