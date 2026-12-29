"use client";

import { MobileChip } from "@/components/ui/mobile/mobile-button";

const notes = ["방문", "전화", "자료 전달", "재연락"] as const;

export function ActivityMemo({ memo, setMemo, saving }: {
  memo: string;
  setMemo: (value: string) => void;
  saving: boolean;
}) {
  return (
    <div className="mt-4 space-y-2">
      <label className="block text-sm font-semibold" htmlFor="contact-memo">컨택 메모 <span className="mobile-muted text-xs">필수</span></label>
      <div className="flex flex-wrap gap-2" role="group" aria-label="메모에 추가">
        {notes.map(note => (
          <MobileChip key={note} disabled={saving || memo.split("\n").some(line => line.trim() === note)}
            onClick={() => setMemo(memo && !memo.endsWith("\n") ? `${memo}\n${note}` : memo + note)}>
            {note}
          </MobileChip>
        ))}
      </div>
      <textarea className="mobile-input min-h-24 w-full rounded-lg border p-3 text-sm" id="contact-memo"
        disabled={saving} onChange={event => setMemo(event.target.value)}
        placeholder="반응, 필요한 품목, 다음 행동을 기록하세요." value={memo} />
    </div>
  );
}
