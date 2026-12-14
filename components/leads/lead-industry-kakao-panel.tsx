"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

type BatchResult = {
  read: number;
  changed: number;
  matched: number;
  notFound: number;
  nextCursor: string | null;
  stoppedReason?: string;
  message?: string;
};

type Totals = { read: number; changed: number; matched: number; notFound: number };
const ZERO: Totals = { read: 0, changed: 0, matched: 0, notFound: 0 };

/**
 * 리드 업종을 카카오 기준으로 맞추는 관리 도구(2026-12-14 대표 결정: 카카오 > 인허가).
 * ① 저장된 값으로 표준 업종 다시 계산 → ② 카카오 업종이 없는 인허가 리드를 카카오에서 찾아 맞추기.
 * 묶음 단위로 이어서 처리하고, 언제든 멈출 수 있다. 기능이 꺼진 회사에는 보이지 않는다.
 */
export function LeadIndustryKakaoPanel({ onDone }: { onDone?: () => void }) {
  const [enabled, setEnabled] = useState(false);
  const [running, setRunning] = useState<"" | "reclassify" | "kakao_match">("");
  const [totals, setTotals] = useState<Totals>(ZERO);
  const [message, setMessage] = useState("");
  const stopRef = useRef(false);

  useEffect(() => {
    let alive = true;
    fetch("/api/leads/industry-kakao", { cache: "no-store" })
      .then((response) => response.json())
      .then((payload: { enabled?: boolean }) => { if (alive) setEnabled(Boolean(payload.enabled)); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);

  if (!enabled) return null;

  async function run(mode: "reclassify" | "kakao_match") {
    stopRef.current = false;
    setRunning(mode);
    setTotals(ZERO);
    setMessage("");
    let cursor: string | null = null;
    const sum = { ...ZERO };
    try {
      do {
        const response = await fetch("/api/leads/industry-kakao", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ mode, cursor, apply: true })
        });
        const payload = (await response.json()) as BatchResult;
        if (!response.ok) throw new Error(payload.message || "업종 보정에 실패했습니다.");
        sum.read += payload.read; sum.changed += payload.changed; sum.matched += payload.matched; sum.notFound += payload.notFound;
        setTotals({ ...sum });
        if (payload.stoppedReason === "kakao_unavailable") {
          setMessage("카카오 검색을 지금 쓸 수 없어 멈췄습니다. 잠시 뒤 다시 눌러 주세요.");
          return;
        }
        cursor = payload.nextCursor;
      } while (cursor && !stopRef.current);
      setMessage(stopRef.current ? "멈췄습니다. 다시 누르면 남은 리드부터 이어서 합니다." : "끝났습니다.");
      onDone?.();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "업종 보정에 실패했습니다.");
    } finally {
      setRunning("");
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2">
      <span className="text-sm font-semibold text-slate-800">업종 카카오 기준 맞추기</span>
      <Button disabled={Boolean(running)} onClick={() => void run("reclassify")} size="sm" type="button" variant="outline">
        {running === "reclassify" ? "다시 계산 중" : "① 표준 업종 다시 계산"}
      </Button>
      <Button disabled={Boolean(running)} onClick={() => void run("kakao_match")} size="sm" type="button" variant="outline">
        {running === "kakao_match" ? "카카오에서 찾는 중" : "② 카카오에서 찾아 맞추기"}
      </Button>
      {running ? <Button onClick={() => { stopRef.current = true; }} size="sm" type="button" variant="ghost">멈추기</Button> : null}
      {totals.read ? (
        <span className="text-xs font-medium text-slate-600">
          확인 {totals.read.toLocaleString()} · 업종 바뀜 {totals.changed.toLocaleString()}
          {running === "kakao_match" || totals.matched || totals.notFound ? ` · 카카오 일치 ${totals.matched.toLocaleString()} · 못 찾음 ${totals.notFound.toLocaleString()}` : ""}
        </span>
      ) : null}
      {message ? <span className="text-xs font-semibold text-teal-700">{message}</span> : null}
    </div>
  );
}
