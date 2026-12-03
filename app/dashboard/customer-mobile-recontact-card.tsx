import Link from "next/link";

export type MobileRecontactItem = { id: string; businessName: string; overdue: boolean };

export function CustomerMobileRecontactCard({ items }: { items: MobileRecontactItem[] }) {
  if (!items.length) return null;
  return <section aria-labelledby="mobile-recontact-title" className="mx-4 mt-4 lg:hidden">
    <div className="flex items-center justify-between"><h2 className="text-lg font-black" id="mobile-recontact-title">재컨택</h2><Link className="text-sm font-bold text-emerald-700" href="/revenue/contacts?due=action">전체 보기</Link></div>
    <div className="mt-3 space-y-2">{items.map((item) => <Link className="flex min-h-16 items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4" href={`/revenue/contacts?due=action&q=${encodeURIComponent(item.businessName)}`} key={item.id}>
      <strong className="min-w-0 truncate text-sm text-slate-950">{item.businessName}</strong><span className={`shrink-0 rounded-full px-2 py-1 text-xs font-black ${item.overdue ? "bg-rose-100 text-rose-800" : "bg-amber-100 text-amber-800"}`}>{item.overdue ? "기한 지남" : "오늘"}</span>
    </Link>)}</div>
  </section>;
}
