import { redirect, notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { collectionAllowed, collectReceipts } from "@/lib/partner-receipt-collection";

export default async function CollectPage({ searchParams }: { searchParams: Promise<{ companyId?: string; result?: string }> }) {
  const { companyId, result } = await searchParams;
  if (!companyId || !await collectionAllowed(companyId)) notFound();
  async function collect() {
    "use server";
    const outcome = await collectReceipts(companyId!);
    redirect("/admin/partners/collect?" + new URLSearchParams({ companyId: companyId!, result: outcome }));
  }
  return <main className="space-y-4 p-4">
    <h1 className="maju-section-title">첫 거래 수금 후보 수집</h1>
    <p>첫 거래 뒤 실제 입금이 확인된 공급가만 승인 대기에 추가합니다. 자동 청구는 없습니다.</p>
    <form action={collect}><Button type="submit">수금 후보 수집</Button></form>
    {result === "off" ? <p>수금 증빙 연결이 꺼져 있습니다.</p>
      : result === "error" ? <p role="alert">수금 후보 수집에 실패했습니다.</p>
      : result && /^\d+$/.test(result) ? <p role="status">새 정산 후보 {result}건</p> : null}
  </main>;
}
