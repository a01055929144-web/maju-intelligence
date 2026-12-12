import type { ReactNode } from "react";

export type NextStopState = "next" | "done" | "check";

// 상태 색 4개 원칙: 다음/진행 파랑 · 완료 초록 · 확인 필요 주황(대기 회색은 목록에서). 카카오퀵식 "다음 정류장" 카드 머리.
const TONE: Record<NextStopState, { band: string; label: string; text: string }> = {
  next: { band: "bg-teal-50 border-teal-200", label: "다음 정류장", text: "text-teal-800" },
  done: { band: "bg-emerald-50 border-emerald-200", label: "배송완료 · 기록 확인 가능", text: "text-emerald-800" },
  check: { band: "bg-amber-50 border-amber-200", label: "확인 필요 · 사진·메모는 저장됨, 주문 완료 안 됨", text: "text-amber-900" },
};

export function nextStopState(input: { completed: boolean; needsCheck: boolean }): NextStopState {
  return input.needsCheck ? "check" : input.completed ? "done" : "next";
}

/** 매장명·주소·적치 위치·품목 n개를 한눈에. 길안내·전화·출입 비밀번호는 아래 기존 동작 패널이 그대로 맡는다. */
export function NextStopCardHeader({ state, name, address, distanceKm, loadingPosition, itemCount, orderCount, badge }: {
  state: NextStopState; name: string; address: string; distanceKm?: number; loadingPosition?: string; itemCount?: number; orderCount?: number; badge?: ReactNode;
}) {
  const tone = TONE[state];
  return (
    <div className={`border-b px-3 py-3 ${tone.band}`} data-state={state} data-testid="next-stop-card">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={`text-xs font-black ${tone.text}`}>{tone.label}</p>
          <h2 className="mt-1 truncate text-xl font-bold">{name}</h2>
          <p className="mt-1 text-xs font-bold text-slate-600">{address}{distanceKm ? ` · ${distanceKm}km` : ""}</p>
          <p className="mt-1 flex flex-wrap gap-x-3 text-xs font-semibold text-slate-700">
            {loadingPosition ? <span>적치 {loadingPosition}</span> : null}
            {orderCount ? <span>주문 {orderCount}건</span> : null}
            {itemCount ? <span>품목 {itemCount}개</span> : null}
          </p>
        </div>
        {badge}
      </div>
    </div>
  );
}
