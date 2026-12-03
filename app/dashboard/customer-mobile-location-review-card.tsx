import Link from "next/link";

export type MobileLocationReviewItem = { id: string; customerId: string; customerName: string };

export function CustomerMobileLocationReviewCard({ items }: { items: MobileLocationReviewItem[] }) {
  if (!items.length) return null;
  return <section aria-labelledby="mobile-location-review-title" className="mx-4 mt-4 lg:hidden">
    <div className="flex items-center justify-between"><h2 className="text-lg font-black" id="mobile-location-review-title">위치 확인 필요</h2><Link className="text-sm font-bold text-emerald-700" href="/dashboard?routeMode=course&view=course">코스 보기</Link></div>
    <div className="mt-3 space-y-2">{items.map((item) => <Link className="flex min-h-16 items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4" href={`/dashboard?routeMode=course&view=course&customer=${encodeURIComponent(item.customerId)}`} key={item.id}>
      <strong className="min-w-0 truncate text-sm text-slate-950">{item.customerName}</strong><span className="shrink-0 text-xs font-black text-amber-800">주소 확인</span>
    </Link>)}</div>
  </section>;
}
