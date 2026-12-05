import Link from "next/link";

export function CustomerMobileRecontactCard({ count }: { count: number }) {
  if (!count) return null;
  return <section aria-labelledby="mobile-recontact-title" className="mx-4 mt-4 lg:hidden">
    <h2 className="text-lg font-black" id="mobile-recontact-title">재컨택</h2>
    <Link className="mt-3 flex min-h-16 items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4" href="/revenue/contacts?due=action">
      <strong className="text-sm text-slate-950">오늘 확인할 재컨택</strong><span className="shrink-0 rounded-full bg-amber-100 px-2 py-1 text-xs font-black text-amber-800">{count}건</span>
    </Link>
  </section>;
}
