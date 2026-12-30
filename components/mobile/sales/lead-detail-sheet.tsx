"use client";

import { useState, type ReactNode } from "react";
import { MobileChip } from "@/components/ui/mobile/mobile-button";
import type { PermitLeadActionItem } from "@/lib/store";

export function LeadActivityHistory({ items, renderItem }: {
  items: readonly PermitLeadActionItem[];
  renderItem: (item: PermitLeadActionItem) => ReactNode;
}) {
  const [memoOnly, setMemoOnly] = useState(false);
  const visible = [...items].filter(item => !memoOnly || item.memo?.trim())
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  return (
    <div className="mt-2 space-y-2">
      {items.length > 0 && (
        <MobileChip selected={memoOnly} onClick={() => setMemoOnly(!memoOnly)}>메모 있는 기록만</MobileChip>
      )}
      {visible.map(renderItem)}
      {!visible.length && <p role="status" className="mobile-muted py-4 text-center text-xs">
        {memoOnly ? "메모가 있는 기록이 없습니다." : "아직 저장된 컨택 이력이 없습니다."}
      </p>}
    </div>
  );
}
