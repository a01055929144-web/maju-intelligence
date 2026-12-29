"use client";

import { useState } from "react";
import { LEAD_ACTION_TYPE_LABELS } from "@/domains/lead/action-labels";
import type { MySalesRecordSource } from "@/domains/lead/my-sales-records";
import { MobileCardButton, MobileChip } from "@/components/ui/mobile/mobile-button";

type Activity = Pick<MySalesRecordSource, "id" | "leadId" | "businessName" | "actionType" | "createdAt" | "result" | "memo">;

export function SalesActivityList({ recent, availableIds, onOpen }: { recent: readonly Activity[]; availableIds: ReadonlySet<string>; onOpen: (leadId: string) => void }) {
  const [filter, setFilter] = useState("");
  const types = Array.from(new Set(recent.map(item => item.actionType)));
  const selected = types.includes(filter) ? filter : "";
  const visible = selected ? recent.filter(item => item.actionType === selected) : recent;
  const time = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

  return (
    <section className="mt-4 space-y-2 border-t border-[var(--mobile-border)] pt-4" aria-label="최근 7일">
      <h3 className="text-sm font-bold">최근 7일 · {visible.length}건</h3>
      {types.length > 1 && <div className="flex flex-wrap gap-2" role="group" aria-label="기록 종류">
        <MobileChip selected={!selected} onClick={() => setFilter("")}>전체</MobileChip>
        {types.map(type => <MobileChip key={type} selected={selected === type} onClick={() => setFilter(type)}>
          {LEAD_ACTION_TYPE_LABELS[type] || type}
        </MobileChip>)}
      </div>}
      {visible.map(item => (
        <div key={item.id}>
          <MobileCardButton disabled={!availableIds.has(item.leadId)} onClick={() => onOpen(item.leadId)}>
            <span className="flex flex-wrap items-center justify-between gap-2">
              <span className="min-w-0 flex-1 break-words text-sm font-semibold">{item.businessName}</span>
              <time className="mobile-muted text-xs tabular-nums" dateTime={item.createdAt}>{Number.isFinite(Date.parse(item.createdAt)) ? time.format(new Date(item.createdAt)) : "시각 미확인"}</time>
            </span>
            <span className="mt-1 block break-words text-xs">{LEAD_ACTION_TYPE_LABELS[item.actionType] || item.actionType}{item.result ? ` · ${item.result}` : ""}</span>
            {!availableIds.has(item.leadId) && <span className="mobile-muted block text-xs">현재 목록에서 상세를 열 수 없습니다.</span>}
          </MobileCardButton>
        {availableIds.has(item.leadId) && item.memo?.trim() && (
          <details className="mobile-card rounded-lg border px-3">
            <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold">기록 메모</summary>
            <p className="whitespace-pre-wrap break-words pb-3 text-sm">{item.memo}</p>
          </details>
        )}
        </div>
      ))}
      {!visible.length && <p className="mobile-muted p-2 text-sm">최근 7일 동안 남긴 기록이 없습니다.</p>}
    </section>
  );
}
