import { LoaderCircle } from "lucide-react";

export default function AdminLoading() {
  return (
    <main className="min-h-screen bg-slate-50" aria-busy="true" aria-live="polite">
      <div className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-5">
          <LoaderCircle className="h-5 w-5 animate-spin text-teal-700" />
          <div>
            <p className="font-semibold text-slate-950">관리자 화면 불러오는 중</p>
          </div>
        </div>
      </div>
      <section className="mx-auto max-w-7xl space-y-5 px-4 py-6">
        <span className="sr-only">운영 현황을 불러오는 중</span>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((item) => (
            <div className="h-28 animate-pulse rounded-lg border border-slate-200 bg-white" key={item} />
          ))}
        </div>
        <div className="h-36 animate-pulse rounded-lg border border-slate-200 bg-white" />
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="h-72 animate-pulse rounded-lg border border-slate-200 bg-white" />
          <div className="h-72 animate-pulse rounded-lg border border-slate-200 bg-white" />
        </div>
      </section>
    </main>
  );
}
