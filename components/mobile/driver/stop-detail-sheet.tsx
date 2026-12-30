import type { ReactNode } from "react";

type Activity = { completedAt: string; orderPending?: boolean };
const clock = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false,
});

export function StopDetailSheet({ activities, children }: { activities: readonly Activity[]; children: ReactNode }) {
  const recent = activities.filter(item => Number.isFinite(Date.parse(item.completedAt)))
    .sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt));
  const delivered = recent.find(item => !item.orderPending);
  return (
    <section aria-label="주문과 배송 활동" className="mt-3 min-w-0 space-y-3">
      {children}
      <div className="mobile-card rounded-lg border p-3 text-sm">
        <h3 className="font-bold">최근 배송 · 지난 20시간</h3>
        <p className="mobile-muted mt-1">
          {delivered ? `${clock.format(new Date(delivered.completedAt))} 배송 완료` : "조회 범위에 완료한 배송이 없습니다."}
        </p>
        {recent.length > 0 && <details className="mt-2 border-t">
          <summary className="min-h-11 cursor-pointer py-3 font-semibold">배송 활동 {recent.length}건</summary>
          <ul className="divide-y">{recent.map((item, index) => (
            <li className="flex flex-wrap justify-between gap-2 py-2" key={index}>
              <span>{item.orderPending ? "주문 완료 확인 필요" : "배송 완료"}</span>
              <time className="mobile-muted tabular-nums" dateTime={item.completedAt}>{clock.format(new Date(item.completedAt))}</time>
            </li>
          ))}</ul>
        </details>}
      </div>
    </section>
  );
}
