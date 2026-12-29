import Link from "next/link";
import { notFound } from "next/navigation";
import { readStoreBenefits } from "@/lib/store/07-store-benefits";
import { BenefitList } from "./benefit-consultation";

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
      <BenefitList key={query.toString()} companyId={companyId} storeAccountId={storeAccountId} benefits={items} />
    </main>
  );
}
