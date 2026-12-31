import { PublicPartnerMenuPanel } from "@/components/public-partner-menu-panel";
import { readStoreMenu } from "@/lib/partner/store-menu";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { readStoreBenefits } from "@/lib/store/07-store-benefits";
import { BenefitList } from "./benefit-consultation";

export default async function StoreBenefitsPage({ searchParams }: {
  searchParams: Promise<{ companyId?: string; storeAccountId?: string; benefitId?: string }>;
}) {
  const { companyId, storeAccountId, benefitId } = await searchParams;
  if (typeof companyId !== "string" || typeof storeAccountId !== "string") notFound();
  const [benefits, menu] = await Promise.all([readStoreBenefits(companyId, storeAccountId), readStoreMenu(companyId, storeAccountId).catch(() => undefined)]);
  const query = new URLSearchParams({ companyId, storeAccountId });
  // 12/31 대표 "제휴 버튼 → 고객사 로그인 화면": 혜택 0건이면 전역 404(고객사용 화면)로 떨어졌다. 매장 화면 안에서 빈 상태로 보여 준다.
  if (!benefits.length && menu === null) return (
    <main className="mx-auto max-w-3xl space-y-4 p-4">
      <Link className="inline-flex min-h-11 items-center text-sm font-semibold" href={`/store?${query}`}>매장으로 돌아가기</Link>
      <h1 className="text-xl font-bold">제휴 혜택</h1>
      <Card><CardContent className="p-4 text-sm text-slate-700">지금 우리 매장 지역에 열린 제휴 혜택이 없습니다. 새 혜택이 생기면 여기에 보입니다.</CardContent></Card>
    </main>
  );
  const selected = benefits.find(item => item.id === benefitId);
  const items = selected ? [selected, ...benefits.filter(item => item !== selected)] : benefits;

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4">
      <Link className="inline-flex min-h-11 items-center text-sm font-semibold" href={`/store?${query}`}>매장으로 돌아가기</Link>
      <h1 className="text-xl font-bold">제휴 혜택</h1>
      {menu === undefined && <p role="alert">지역 제휴 혜택을 불러오지 못했습니다.</p>}
      {menu && <PublicPartnerMenuPanel menu={[menu.entry]} fixedRegion={menu.entry.region} companyCode={menu.code} />}
      {items.length > 0 && <BenefitList key={query.toString()} companyId={companyId} storeAccountId={storeAccountId} benefits={items} />}
    </main>
  );
}
