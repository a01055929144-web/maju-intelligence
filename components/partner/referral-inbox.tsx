"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";

type Received = {
  id: string;
  category: string;
  statusLabel: string;
  dueLabel: string;
  assignee: string;
  nextContact: string;
  allowed: readonly ("accept" | "reject" | "schedule")[];
};

type Decision = { action: "reject" } | { action: "accept" | "schedule"; assignee: string; nextContact: string };
type Save = (id: string, decision: Decision) => Promise<void>;

function ReceivedCard({ item, save }: { item: Received; save: Save }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [confirmReject, setConfirmReject] = useState(false);
  const accept = item.allowed.includes("accept");
  const editable = accept || item.allowed.includes("schedule");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const assignee = String(data.get("assignee") || "").trim();
    const nextContact = String(data.get("nextContact") || "");
    if (!confirmReject && (!assignee || !nextContact)) {
      setMessage("담당자와 다음 연락일을 입력해 주세요.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      await save(item.id, confirmReject ? { action: "reject" } : { action: accept ? "accept" : "schedule", assignee, nextContact });
      setConfirmReject(false);
      setMessage("반영했습니다.");
    } catch {
      setMessage("처리하지 못했습니다. 상담 상태를 확인하고 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  return <Card className="min-w-0">
    <CardHeader>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle className="break-all">{item.category}</CardTitle>
        <StatusBadge>{item.statusLabel}</StatusBadge>
      </div>
      <p className="text-sm">처리 기한 {item.dueLabel}</p>
    </CardHeader>
    <CardContent>
      <form onSubmit={submit} className="space-y-3">
        {editable ? <div hidden={confirmReject} className={confirmReject ? "hidden" : "grid gap-3 sm:grid-cols-2"}>
          <label className="min-w-0 text-sm">담당자
            <input name="assignee" className="maju-input w-full" defaultValue={item.assignee} disabled={busy || confirmReject} required />
          </label>
          <label className="min-w-0 text-sm">다음 연락일
            <input name="nextContact" className="maju-input w-full min-w-0" type="date" defaultValue={item.nextContact} disabled={busy || confirmReject} required />
          </label>
        </div> : null}
        {confirmReject ? <p>이 상담을 반려할까요?</p> : null}
        <div key={confirmReject ? "confirm" : "edit"} className="flex flex-wrap gap-2">
          {confirmReject ? <>
            <Button type="button" variant="outline" disabled={busy} onClick={() => { setMessage(""); setConfirmReject(false); }}>취소</Button>
            <Button type="submit" variant="danger" disabled={busy}>반려 확정</Button>
          </> : <>
            {editable ? <Button type="submit" disabled={busy}>{accept ? "수락" : "담당·연락일 저장"}</Button> : null}
            {item.allowed.includes("reject") ? <Button type="button" variant="outline" disabled={busy} onClick={() => { setMessage(""); setConfirmReject(true); }}>반려</Button> : null}
          </>}
        </div>
        {busy || message ? <p role="status" className="text-sm">{busy ? "처리 중…" : message}</p> : null}
      </form>
    </CardContent>
  </Card>;
}

// 접근할 수 없는 경우 null, 조회 가능한 빈 목록은 [].
export function ReferralInbox({ items, save }: { items: readonly Received[] | null; save: Save }) {
  if (!items) return null;
  return <section aria-label="받은 상담함" className="space-y-3">
    <h2 className="text-lg font-bold">받은 상담함</h2>
    {items.length ? items.map(item => <ReceivedCard key={JSON.stringify([item.id, item.statusLabel, item.assignee, item.nextContact])} item={item} save={save} />) : <p>받은 상담이 없습니다.</p>}
  </section>;
}
