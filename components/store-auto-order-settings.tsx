"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { Notice } from "./ui/notice";

const weekdays = ["월", "화", "수", "목", "금", "토", "일"] as const;
type Weekday = (typeof weekdays)[number];
const kstOffsetMs = 9 * 60 * 60 * 1000;

export function nextAutoOrderRun(days: readonly Weekday[], time: string, now = new Date()): Date | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!days.length || !match) return null;

  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const kstNow = new Date(now.getTime() + kstOffsetMs);
  for (let offset = 0; offset < 8; offset += 1) {
    const candidateKst = new Date(kstNow);
    candidateKst.setUTCDate(kstNow.getUTCDate() + offset);
    candidateKst.setUTCHours(hour, minute, 0, 0);
    const day = weekdays[(candidateKst.getUTCDay() + 6) % 7];
    const candidate = new Date(candidateKst.getTime() - kstOffsetMs);
    if (days.includes(day) && candidate > now) return candidate;
  }
  return null;
}

function formatNextRun(value: Date): string {
  return new Intl.DateTimeFormat("ko-KR", {
    month: "long", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit",
    timeZone: "Asia/Seoul"
  }).format(value);
}

export function autoOrderAlertAt(nextRun: Date): Date {
  return new Date(nextRun.getTime() - 30 * 60 * 1000);
}

export function StoreAutoOrderSettings({ enabled }: { enabled: boolean }) {
  const [days, setDays] = useState<Weekday[]>(["월"]);
  const [time, setTime] = useState("22:30");
  const [repeatLastOrder, setRepeatLastOrder] = useState(false);
  const [nextRun, setNextRun] = useState<Date | null>();
  useEffect(() => setNextRun(nextAutoOrderRun(days, time)), [days, time]);
  if (!enabled) return null;

  const toggleDay = (day: Weekday) => setDays(current =>
    current.includes(day) ? current.filter(value => value !== day) : [...current, day]
  );

  return <Card aria-label="자동 주문 설정" role="region">
    <CardHeader><CardTitle>장바구니 자동 주문</CardTitle></CardHeader>
    <CardContent className="space-y-4">
      <label className="flex min-h-11 items-center gap-3 font-semibold">
        <input disabled type="checkbox" /> 담아 둔 장바구니 자동 주문
      </label>
      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold">자동 주문 요일</legend>
        <div className="flex flex-wrap gap-2">{weekdays.map(day => {
          const selected = days.includes(day);
          return <label className={`flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-lg border px-3 ${selected ? "border-teal-600 bg-teal-50 text-teal-900" : "border-slate-200 bg-white text-slate-700"}`} key={day}><input checked={selected} onChange={() => toggleDay(day)} type="checkbox" />{day}</label>;
        })}</div>
        <label className="block text-sm font-semibold">자동 주문 시간
          <input className="mt-1 min-h-11 w-full rounded-lg border px-3 sm:max-w-48" onChange={event => setTime(event.target.value)} required type="time" value={time} />
        </label>
        <label className="flex min-h-11 items-center gap-3 text-sm font-semibold"><input checked={repeatLastOrder} onChange={event => setRepeatLastOrder(event.target.checked)} type="checkbox" />지난번 주문과 같게 담기</label>
      </fieldset>
      {nextRun === undefined
        ? <p aria-live="polite" className="rounded-lg bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-700">다음 실행 미리보기(KST) · 요일과 시간을 바꾸면 여기에서 확인할 수 있어요.</p>
        : nextRun
        ? <p aria-live="polite" className="rounded-lg bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-700">다음 실행 미리보기 · {formatNextRun(nextRun)} KST<br />30분 전 알림 · {formatNextRun(autoOrderAlertAt(nextRun))} KST</p>
        : <p aria-live="polite" className="text-sm font-semibold text-rose-600">요일을 하나 이상 선택하고 시간을 입력해 주세요.</p>}
      <Notice kind="success">자동 주문 30분 전에 알림을 보내드려요. 이번 주문에서 뺄 품목은 알림에서 바로 확인할 수 있습니다.</Notice>
      <p className="text-xs text-slate-500">설정 저장은 자동 주문 데이터 준비가 끝난 뒤 열립니다.</p>
    </CardContent>
  </Card>;
}
