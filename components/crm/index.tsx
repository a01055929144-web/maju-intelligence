"use client";

import { useState, type ReactNode } from "react";
import { MobileButton } from "@/components/ui/mobile";
import { StatusBadge } from "@/components/ui/status-badge";
import { stages, timeline, type CrmItem, type CrmEvent, type CrmStage } from "@/domains/crm";

export function CrmSummary({ items }: { items: readonly CrmItem[] }) {
  const now = Date.now();
  const overdue = items.filter(item => item.stage.group !== "done" && item.dueAt && Date.parse(item.dueAt) < now).length;
  return <div className="flex flex-wrap gap-2">
    <StatusBadge tone="warning">새로 {items.filter(item => item.stage.group === "new").length}</StatusBadge>
    <StatusBadge tone="active">진행 중 {items.filter(item => item.stage.group === "in_progress").length}</StatusBadge>
    {overdue > 0 && <StatusBadge tone="danger">기한 넘김 {overdue}</StatusBadge>}
  </div>;
}

export function CrmStageStepper({ stage }: { stage: CrmStage }) {
  return <ol aria-label="진행 단계" className="flex flex-wrap gap-2">
    {Object.entries(stages).map(([key, label]) => <li key={key} aria-current={key === stage.group ? "step" : undefined}>
      {key === stage.group ? <StatusBadge tone="active">{label} · {stage.label}</StatusBadge> : label}
    </li>)}
  </ol>;
}

export function CrmTimeline({ events }: { events: readonly CrmEvent[] }) {
  return <ol aria-label="처리 이력" className="space-y-2 break-words text-sm">
    {timeline(events).map(event => <li key={event.id}>
      <time dateTime={event.at}>{new Date(event.at).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}</time> · {event.actor} · {event.kind}
      {event.memo && <p className="whitespace-pre-wrap break-all">{event.memo}</p>}
    </li>)}
  </ol>;
}

export function CrmInbox({ items, children }: { items: readonly CrmItem[]; children: (id: string) => ReactNode }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("");
  const visible = items.filter(item => item.counterparty.includes(query.trim()));
  const current = visible.find(item => item.id === selected);
  return <div className="min-w-0 space-y-3">
    <CrmSummary items={items} />
    <label className="block text-sm">매장명 검색<input className="maju-input block w-full" value={query} onChange={e => setQuery(e.target.value)} /></label>
    {visible.length ? <div className="grid min-w-0 gap-3 md:grid-cols-2">
      <ul className="min-w-0 space-y-2">{visible.map(item => <li key={item.id}>
        <MobileButton type="button" className="w-full justify-between gap-2" variant="secondary" aria-pressed={current === item} onClick={() => setSelected(item.id)}>
          <span className="truncate">{item.counterparty}</span><StatusBadge>{item.stage.label}</StatusBadge>
        </MobileButton>
      </li>)}</ul>
      {current ? <CrmDetail key={current.id} item={current}>{children(current.id)}</CrmDetail> : <p>목록에서 항목을 선택해 주세요.</p>}
    </div> : <p role="status">해당하는 항목이 없습니다.</p>}
  </div>;
}

export function CrmDetail({ item, children }: { item: CrmItem; children: ReactNode }) {
  return <section className="min-w-0 space-y-3" aria-label={item.title}>
    <h3 className="break-all font-bold">{item.counterparty} · {item.title}</h3>
    <CrmStageStepper stage={item.stage} />
    {children}
  </section>;
}

export function CrmNoteForm({ busy, onSave }: { busy: boolean; onSave: (body: string) => Promise<boolean> }) {
  const [body, setBody] = useState("");
  return <form className="space-y-2" onSubmit={async event => {
    event.preventDefault();
    if (!busy && body.trim() && await onSave(body.trim())) setBody("");
  }}>
    <label className="block">메모<textarea className="maju-input block w-full" required maxLength={2000} value={body} disabled={busy} onChange={e => setBody(e.target.value)} /></label>
    <MobileButton type="submit" disabled={busy || !body.trim()}>메모 저장</MobileButton>
  </form>;
}
