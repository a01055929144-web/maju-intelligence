"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

export type StoreBenefitPlacement = {
  companyId: string;
  storeAccountId: string;
  benefits: readonly { id: string; title: string; partnerLabel: string }[];
};

export function StoreBenefitSlot({ placement }: { placement?: StoreBenefitPlacement }) {
  if (!placement?.benefits.length) return null;
  return <BenefitStrip key={JSON.stringify([placement.companyId, placement.storeAccountId, placement.benefits])} {...placement} />;
}

function BenefitStrip({ companyId, storeAccountId, benefits }: StoreBenefitPlacement) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const benefit = benefits[index];
  const query = new URLSearchParams({ companyId, storeAccountId, benefitId: benefit.id });

  useEffect(() => {
    if (hidden || paused || hovered || focused || benefits.length < 2) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const timer = window.setInterval(() => {
      if (!motion.matches && !document.hidden) setIndex(i => (i + 1) % benefits.length);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [benefits.length, hidden, paused, hovered, focused]);

  if (hidden) return null;
  return (
    <aside aria-label="제휴 혜택" className="flex h-12 items-center gap-1 bg-slate-50 px-2 text-sm text-slate-800 sm:h-11">
      <span className="rounded-md bg-slate-200 px-1 text-xs font-semibold">광고</span>
      <a onPointerEnter={() => setHovered(true)} onPointerLeave={() => setHovered(false)}
        aria-label={`제휴 혜택 ${benefit.partnerLabel} ${benefit.title}`} className="flex h-full min-w-0 flex-1 items-center gap-1" href={`/store/benefits?${query}`}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}>
        <span className="max-w-[40%] shrink-0 truncate font-semibold">{benefit.partnerLabel}</span>
        <span className="truncate">{benefit.title}</span>
      </a>
      {benefits.length > 1 && <>
        <Button type="button" size="inline" variant="ghost" className="min-h-11 min-w-11" onClick={() => {
          setPaused(true);
          setIndex((index + 1) % benefits.length);
        }}>다음</Button>
        <Button variant="ghost" size="inline" className="min-h-11 min-w-11 shrink-0 px-1 text-sm motion-reduce:hidden"
        type="button" onClick={() => setPaused(!paused)}>{paused ? "재생" : "정지"}</Button>
      </>}
      <Button type="button" variant="ghost" size="inline" className="min-h-11 min-w-11 shrink-0 px-1 text-sm" onClick={() => setHidden(true)}>숨기기</Button>
    </aside>
  );
}
