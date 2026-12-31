"use client";

import { Chip } from "../ui/chip";
import { composeLineRequest, lineRequestOtherLimit, LINE_REQUEST_PRESETS, parseLineRequest } from "../../domains/order/line-request-presets";

/** 담은 품목마다 품목 요청사항 — 자주 쓰는 말은 뱃지로 고르고 나머지는 "기타"에 적는다(합쳐 50자). 저장은 주문을 낸 직후 서버가 한다(CC29-05). */
export function LineRequestField({ name, value, disabled, onChange, recent = [] }: { name: string; value: string; disabled?: boolean; onChange: (next: string) => void; recent?: readonly string[] }) {
  const { tags, other } = parseLineRequest(value);
  const limit = lineRequestOtherLimit(tags);
  const toggle = (tag: string) => onChange(composeLineRequest(tags.includes(tag) ? tags.filter((item) => item !== tag) : [...tags, tag], other));
  return (
    <details className="mt-1" open={value ? true : undefined}>
      <summary className="flex min-h-[44px] cursor-pointer [overflow-wrap:anywhere] items-center text-[15px] font-semibold text-teal-700">{value ? `요청: ${value}` : "＋ 품목 요청사항"}</summary>
      {recent.length ? <div aria-label={`${name} 최근 요청`} className="mt-1 flex flex-wrap items-center gap-2" role="group">
        <span className="text-[13px] font-semibold text-slate-600">최근</span>
        {recent.map((memo) => <Chip className="max-w-full whitespace-normal [overflow-wrap:anywhere] sm:min-h-[44px]" disabled={disabled} key={memo} onClick={() => onChange(memo === value ? "" : memo.slice(0, 50))} selected={memo === value}>{memo}</Chip>)}
      </div> : null}
      <div aria-label={`${name} 품목 요청사항`} className="mt-2 flex flex-wrap gap-2" role="group">
        {LINE_REQUEST_PRESETS.map((tag) => <Chip className="sm:min-h-[44px]" disabled={disabled} key={tag} onClick={() => toggle(tag)} selected={tags.includes(tag)}>{tag}</Chip>)}
      </div>
      <input
        aria-label={`${name} 기타 요청`}
        className="maju-input mt-2 min-h-[44px] w-full"
        disabled={disabled}
        maxLength={limit}
        onChange={(event) => onChange(composeLineRequest(tags, event.target.value.slice(0, limit)))}
        placeholder={limit ? `기타 (${limit}자까지)` : "50자를 모두 썼습니다"}
        value={other}
      />
    </details>
  );
}
