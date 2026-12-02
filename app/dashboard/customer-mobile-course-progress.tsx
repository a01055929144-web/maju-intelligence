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

  if (!groups.length) return null;
  const completed = groups.reduce((sum, group) => sum + group.completed, 0);
  const total = groups.reduce((sum, group) => sum + group.total, 0);
  return (
    <section aria-labelledby="mobile-course-progress-title" className="mx-1 mb-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:hidden">
      <div className="flex items-end justify-between gap-3"><div><p className="text-xs font-bold text-emerald-700">오늘 코스</p><h2 className="mt-1 text-lg font-black" id="mobile-course-progress-title">호차별 진행</h2></div><strong className="text-sm tabular-nums text-slate-700">{completed}/{total}곳 완료</strong></div>
      <ul className="mt-4 space-y-3">{groups.map((group) => <li key={group.label}><div className="mb-1 flex justify-between gap-3 text-xs font-bold"><span className="truncate text-slate-800">{group.label}</span><span className="shrink-0 tabular-nums text-slate-500">{group.completed}/{group.total}</span></div><progress aria-label={`${group.label} 진행`} className="h-2 w-full accent-emerald-700" max={group.total} value={group.completed} /></li>)}</ul>
    </section>
  );
}
