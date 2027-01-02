"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { CrmInbox, CrmTimeline } from "@/components/crm";
import { CrmSubjectPanel } from "@/components/crm/subject-panel";
import { StatusBadge } from "@/components/ui/status-badge";

import { referralDisplay, type ReferralRow } from "@/domains/partner/referral-display";
import { partnerReferralCrm } from "@/application/crm/partner-referral";
import { useReferrals } from "./use-referrals";

type Referral = NonNullable<ReturnType<typeof partnerReferralCrm>>;

function ReferralActions({ row, item, busy, save }: { row: ReferralRow; item: Referral["item"] } & Pick<ReturnType<typeof useReferrals>, "save"> & { busy: boolean }) {
  const [confirmReject, setConfirmReject] = useState(false);
  const [confirmRefuse, setConfirmRefuse] = useState(false);
  const state = referralDisplay(row, Date.now());
  const sent = row.status === "sent";

  function schedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const date = new Date(String(new FormData(event.currentTarget).get("nextContact")) + ":00+09:00");
    if (Number.isFinite(date.getTime())) void save(row, { action: "schedule", due_at: date.toISOString() });
  }

  return <div className="min-w-0 space-y-3">
    {item.dueAt && state.overdue ? <StatusBadge tone="danger">기한 초과</StatusBadge> : null}
    <p className="text-sm">담당 {row.assignee ? "배정됨" : "미배정"}{item.stage.group !== "done" && ` · 다음 연락 ${state.dueLabel}`}</p>
    {item.contactVisible && row.contact_phone ? <a className="inline-flex min-h-11 items-center text-sm font-semibold text-teal-800 underline" href={`tel:${row.contact_phone}`}>연락처 {row.contact_phone}</a>
      : item.stage.group === "new" ? <p className="text-sm text-slate-600">수락하면 연락처가 보입니다.</p> : null}
    {state.active ? <div className="space-y-3">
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
          {row.status === "accepted" ? <Button type="button" disabled={busy} onClick={() => void save(row, { action: "contacted" })}>연락 완료</Button> : null}
          {row.status === "contacted" ? <Button type="button" disabled={busy} onClick={() => void save(row, { action: "quoted" })}>견적 전달</Button> : null}
          {row.status === "contacted" || row.status === "quoted" ? <Button type="button" disabled={busy} onClick={() => void save(row, { action: "first_trade" })}>첫 거래</Button> : null}
          <Button type="button" variant="outline" disabled={busy} onClick={() => void save(row, { action: "assign" })}>내게 배정</Button>
          {!sent ? <Button type="button" variant="outline" disabled={busy} onClick={() => void save(row, { action: "closed", end_reason: "manual" })}>종료</Button> : null}
          {!sent ? <Button type="button" variant="outline" disabled={busy} onClick={() => setConfirmRefuse(true)}>연락 거부</Button> : null}
        </div>
        {confirmRefuse ? <div className="flex flex-wrap items-center gap-2">
          <p>매장이 연락을 거부했나요? 이 매장은 다시 상담이 들어오지 않습니다.</p>
          <Button type="button" variant="outline" disabled={busy} onClick={() => setConfirmRefuse(false)}>취소</Button>
          <Button type="button" variant="danger" disabled={busy} onClick={() => void save(row, { action: "refuse" })}>거부 확정</Button>
        </div> : null}
        <form onSubmit={schedule} className="flex flex-wrap items-end gap-2">
          <label className="min-w-0 text-sm">다음 연락 시각(한국 시간)
            <input name="nextContact" className="maju-input block w-full min-w-0" type="datetime-local" disabled={busy} required />
          </label>
          <Button type="submit" variant="outline" disabled={busy}>연락일 저장</Button>
        </form>
      </>}
    </div> : null}
  </div>;
}

export function ReferralInbox({ companyId }: { companyId: string }) {
  const { rows, pending, notice, save } = useReferrals(companyId);
  if (!rows) return null;
  const now = Date.now();
  const entries = new Map<string, { row: ReferralRow } & Referral>();
  for (const row of rows) {
    const referral = partnerReferralCrm(row, companyId, now);
    if (referral) entries.set(row.id, { row, ...referral });
  }
  return <section aria-label="받은 상담함" className="space-y-3">
    <h2 className="text-lg font-bold">받은 상담함</h2>
    {notice && <p role="status">{notice}</p>}
    {entries.size ? <CrmInbox items={Array.from(entries.values(), entry => entry.item)}>{id => {
      const entry = entries.get(id);
      if (!entry) return null;
      const { row, item, events } = entry;
      return <>
        <ReferralActions key={row.updated_at} row={row} item={item} busy={pending} save={save} />
        <CrmTimeline events={events} />
        <CrmSubjectPanel item={item} />
      </>;
    }}</CrmInbox> : <p>받은 상담이 없습니다.</p>}
  </section>;
}
