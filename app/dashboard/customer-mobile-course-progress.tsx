import Link from "next/link";
import type { OrderLinkedRoutePlan } from "@/application/route/today-route-order-projection";

export function CustomerMobileCourseProgress({ routePlan }: { readonly routePlan: OrderLinkedRoutePlan }) {
  const groups = routePlan.groups.map((group) => {
    const stops = group.stops.filter((stop) => stop.orderIds?.length);
    return {
      completed: stops.filter((stop) => stop.completionHistory?.length).length,
      label: group.region,
      total: stops.length,
    };
  }).filter((group) => group.total > 0);

  const completedStops = routePlan.groups.flatMap((group) => group.stops.flatMap((stop) => {
    const completion = stop.completionHistory?.at(-1);
    return completion ? [{ attachmentCount: completion.attachmentCount, completedAt: completion.completedAt, id: stop.id, name: stop.name }] : [];
  }));

  if (!groups.length) return null;
  const completed = groups.reduce((sum, group) => sum + group.completed, 0);
  const total = groups.reduce((sum, group) => sum + group.total, 0);
  return (
    <section aria-labelledby="mobile-course-progress-title" className="mx-1 mb-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:hidden">
      <div className="flex items-end justify-between gap-3"><div><p className="text-xs font-bold text-emerald-700">오늘 코스</p><h2 className="mt-1 text-lg font-black" id="mobile-course-progress-title">호차별 진행</h2></div><strong className="text-sm tabular-nums text-slate-700">{completed}/{total}곳 완료</strong></div>
      <ul className="mt-4 space-y-3">{groups.map((group) => <li key={group.label}><div className="mb-1 flex justify-between gap-3 text-xs font-bold"><span className="truncate text-slate-800">{group.label}</span><span className="shrink-0 tabular-nums text-slate-500">{group.completed}/{group.total}</span></div><progress aria-label={`${group.label} 진행`} className="h-2 w-full accent-emerald-700" max={group.total} value={group.completed} /></li>)}</ul>
      {completedStops.length ? <div className="mt-4 border-t border-slate-100 pt-4"><div className="flex items-center justify-between gap-3"><h3 className="text-sm font-black text-slate-900">기사 완료 확인</h3><Link className="text-xs font-bold text-emerald-700" href="/orders">완료 주문 보기</Link></div><ul className="mt-2 divide-y divide-slate-100">{completedStops.slice(0, 3).map((stop) => <li className="flex items-center justify-between gap-3 py-2 text-xs" key={stop.id}><span className="min-w-0 truncate font-bold text-slate-800">{stop.name}</span><span className="shrink-0 text-slate-500">{new Date(stop.completedAt).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Seoul" })} 완료{stop.attachmentCount ? ` · 사진 ${stop.attachmentCount}장` : ""}</span></li>)}</ul></div> : null}
    </section>
  );
}
