"use client";

import { useRef } from "react";
import { cn } from "@/lib/utils";
import { TabButton } from "@/components/ui/tab-button";

export type TabItem = { id: string; label: string; disabled?: boolean; panelId?: string };

/** 공용 탭: 밑줄형 기본, 칩형(variant="chip") 옵션. ←→·Home·End 키로 이동. 선택 상태는 부모가 가진다(URL 쿼리 연결도 부모에서). */
export function Tabs({
  ariaLabel,
  className,
  items,
  onChange,
  value,
  variant = "underline",
}: {
  ariaLabel: string;
  className?: string;
  items: TabItem[];
  onChange: (id: string) => void;
  value: string;
  variant?: "underline" | "chip";
}) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const enabled = items.filter((item) => !item.disabled);

  function onKeyDown(event: React.KeyboardEvent, id: string) {
    const index = enabled.findIndex((item) => item.id === id);
    const target = event.key === "ArrowRight" ? enabled[(index + 1) % enabled.length]
      : event.key === "ArrowLeft" ? enabled[(index - 1 + enabled.length) % enabled.length]
      : event.key === "Home" ? enabled[0]
      : event.key === "End" ? enabled[enabled.length - 1]
      : null;
    if (!target) return;
    event.preventDefault();
    onChange(target.id);
    refs.current[target.id]?.focus();
  }

  return (
    <div
      aria-label={ariaLabel}
      className={cn("flex gap-1 overflow-x-auto", variant === "underline" ? "border-b border-slate-200" : "flex-wrap", className)}
      role="tablist"
    >
      {items.map((item) => {
        const selected = item.id === value;
        return (
          <TabButton
            disabled={item.disabled}
            aria-controls={item.panelId}
            id={item.panelId ? `${item.panelId}-tab` : undefined}
            key={item.id}
            onClick={() => onChange(item.id)}
            onKeyDown={(event) => onKeyDown(event, item.id)}
            ref={(node) => { refs.current[item.id] = node; }}
            selected={selected}
            tabIndex={selected ? 0 : -1}
            variant={variant}
          >
            {item.label}
          </TabButton>
        );
      })}
    </div>
  );
}
