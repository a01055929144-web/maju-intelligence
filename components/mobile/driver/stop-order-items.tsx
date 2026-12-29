"use client";

import { useState } from "react";
import { MobileButton } from "@/components/ui/mobile/mobile-button";

type Line = { productName: string; specification?: string | null; quantity: number; unit?: string | null };

export function StopOrderItems({ lines }: { lines: readonly Line[] }) {
  const [checked, setChecked] = useState(false);
  if (!lines.length) return null;

  return (
    <section className="mobile-card mt-3 min-w-0 space-y-3 rounded-lg border p-3" aria-label="주문 품목">
      <h3 className="flex flex-wrap items-center justify-between gap-2 text-sm font-bold">
        주문 품목 · 수량
        <span className="mobile-muted text-xs" role="status">{checked ? "확인 완료" : "확인 대기"}</span>
      </h3>
      <ul className="divide-y">
        {lines.map((line, index) => (
          <li className="flex flex-wrap justify-between gap-2 py-2 text-sm" key={index}>
            <span className="min-w-0 flex-1 break-words">{line.productName}{line.specification ? ` · ${line.specification}` : ""}</span>
            <strong className="tabular-nums">{line.quantity.toLocaleString("ko-KR")}{line.unit}</strong>
          </li>
        ))}
      </ul>
      <MobileButton className="w-full" variant="secondary" aria-pressed={checked} onClick={() => setChecked(!checked)}>
        {checked ? "품목 확인 취소" : "주문 품목 확인 완료"}
      </MobileButton>
      <p className="mobile-muted text-xs">이 화면에서만 표시됩니다. 배송 완료는 별도로 기록해 주세요.</p>
    </section>
  );
}
