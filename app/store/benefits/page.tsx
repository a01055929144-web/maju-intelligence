import Link from "next/link";
import { notFound } from "next/navigation";
import { readStoreBenefits } from "@/lib/store/07-store-benefits";
import { BenefitConsultation } from "./benefit-consultation";

export default async function StoreBenefitsPage({ searchParams }: {
  searchParams: Promise<{ companyId?: string; storeAccountId?: string; benefitId?: string }>;
}) {
  const { companyId, storeAccountId, benefitId } = await searchParams;
  if (typeof companyId !== "string" || typeof storeAccountId !== "string") notFound();
  const benefits = await readStoreBenefits(companyId, storeAccountId);
  if (!benefits.length) notFound();

  const query = new URLSearchParams({ companyId, storeAccountId });
  const selected = benefits.find(item => item.id === benefitId);
  const items = selected ? [selected, ...benefits.filter(item => item !== selected)] : benefits;

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4">
      <Link className="inline-flex min-h-11 items-center text-sm font-semibold" href={`/store?${query}`}>매장으로 돌아가기</Link>
      <h1 className="text-xl font-bold">제휴 혜택</h1>
      <ul className="space-y-3">
        {items.map(item => (
          <li className="rounded-lg border bg-white p-4" key={item.id}>
            <p className="flex items-center gap-2 break-all text-sm text-slate-600">
              <span className="shrink-0 rounded-md bg-slate-200 px-1 text-xs font-semibold">광고</span>
              {item.partnerLabel}
            </p>
            <h2 className="my-3 break-words font-semibold">{item.title}</h2>
            <BenefitConsultation key={`${companyId}:${storeAccountId}:${item.id}`}
              companyId={companyId} storeAccountId={storeAccountId} benefitId={item.id} />
          </li>
        ))}
      </ul>
    </main>
  );
}
