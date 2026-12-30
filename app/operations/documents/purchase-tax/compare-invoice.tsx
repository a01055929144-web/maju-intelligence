"use client";

import { useState } from "react";
import { MoneyInput } from "@/components/money-input";
import { formatWon } from "@/domains/shared/money";

export function CompareInvoice({ expected, name }: { expected: number; name: string }) {
  const [received, setReceived] = useState<number | null>(null);
  const gap = received === null ? null : received - expected;
  return <div className="space-y-2">
    <p>받은 세금계산서 합계(세액 포함) · 입력 후 Enter</p>
    <MoneyInput ariaLabel={name + " 받은 세금계산서 합계"} allowNegative onCommit={setReceived} value={received} suffix="원" />
    <p role="status">{gap === null ? "금액 미입력" : !Number.isSafeInteger(gap) ? "금액 범위를 확인하세요."
      : gap === 0 ? "금액 일치" : "받은 금액이 " + formatWon(Math.abs(gap)) + (gap > 0 ? " 많습니다." : " 적습니다.")}</p>
  </div>;
}
