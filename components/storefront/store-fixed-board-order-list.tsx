"use client";

import { useId, useRef, useState } from "react";
import { ChevronDown, ChevronUp, GripVertical, X } from "lucide-react";
import { Button } from "@/components/ui/button";

export type FixedBoardItem = { productId: string; name: string; detail?: string };

/** Native drag and arrow buttons produce the same ordered product ID value. */
export function moveFixedBoardItem(productIds: string[], sourceId: string, targetId: string) {
  const from = productIds.indexOf(sourceId);
  const to = productIds.indexOf(targetId);
  if (from < 0 || to < 0 || from === to) return productIds;
  const next = [...productIds];
  next.splice(to, 0, next.splice(from, 1)[0]);
  return next;
}

export function StoreFixedBoardOrderList({ items, disabled = false, onOrderChange, onRemove }: {
  items: readonly FixedBoardItem[];
  disabled?: boolean;
  onOrderChange: (productIds: string[]) => void;
  onRemove?: (productId: string) => void;
}) {
  const dragId = useRef<string | null>(null);
  const hintId = useId();
  const [announcement, setAnnouncement] = useState("");
  const productIds = items.map(item => item.productId);
  const move = (sourceId: string, targetId: string) => {
    if (disabled) return;
    const next = moveFixedBoardItem(productIds, sourceId, targetId);
    if (next === productIds) return;
    onOrderChange(next);
    setAnnouncement(`${items.find(item => item.productId === sourceId)?.name || "품목"} 순서를 ${next.indexOf(sourceId) + 1}번째로 옮겼습니다.`);
  };
  return <section aria-label="고정 발주판 품목 순서">
    <p className="text-sm text-slate-600" id={hintId}>PC에서는 끌어서, 키보드 화살표나 모바일 위·아래 버튼으로 순서를 바꾸세요.</p>
    {!items.length ? <p className="mt-2 text-sm text-slate-600">발주판에 품목을 추가하면 순서를 바꿀 수 있습니다.</p> :
      <ol className="mt-2 space-y-2">{items.map((item, index) => <li className="flex min-w-0 items-center gap-2 rounded border p-2" draggable={!disabled} key={item.productId}
        onDragEnd={() => { dragId.current = null; }}
        onDragOver={event => { if (!disabled) { event.preventDefault(); event.dataTransfer.dropEffect = "move"; } }}
        onDragStart={event => { if (disabled) return; dragId.current = item.productId; event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", item.productId); }}
        onDrop={event => { event.preventDefault(); const source = dragId.current; if (source) move(source, item.productId); dragId.current = null; }}>
        <Button aria-describedby={hintId} aria-label={`${item.name} 순서 이동`} className="grid min-w-11 shrink-0 place-items-center text-slate-600" size="touch" variant="outline" disabled={disabled}
          onKeyDown={event => {
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
            event.preventDefault();
            const target = items[index + (event.key === "ArrowUp" ? -1 : 1)];
            if (target) move(item.productId, target.productId);
          }} type="button"><GripVertical className="h-5 w-5" /></Button>
        <span className="min-w-0 flex-1"><strong className="break-words text-sm">{index + 1}. {item.name}</strong>{item.detail && <span className="block break-words text-xs text-slate-600">{item.detail}</span>}</span>
        <Button aria-label={`${item.name} 위로`} className="grid min-w-11 shrink-0 place-items-center" size="touch" variant="outline" disabled={disabled || index === 0}
          onClick={() => move(item.productId, items[index - 1].productId)} type="button"><ChevronUp className="h-4 w-4" /></Button>
        <Button aria-label={`${item.name} 아래로`} className="grid min-w-11 shrink-0 place-items-center" size="touch" variant="outline" disabled={disabled || index === items.length - 1}
          onClick={() => move(item.productId, items[index + 1].productId)} type="button"><ChevronDown className="h-4 w-4" /></Button>
        {onRemove && <button aria-label={`${item.name} 발주판에서 빼기`} className="grid min-h-11 min-w-11 shrink-0 place-items-center rounded border text-rose-700" disabled={disabled}
          onClick={() => onRemove(item.productId)} type="button"><X className="h-4 w-4" /></button>}
      </li>)}</ol>}
    <p aria-live="polite" className="sr-only" role="status">{announcement}</p>
  </section>;
}
