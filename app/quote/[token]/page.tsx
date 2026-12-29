import { formatKstDate } from "@/domains/shared/kst-date";
import { PublicQuoteActions } from "@/components/public-quote-actions";
import { getPublicSalesQuote } from "@/lib/store";
import { formatNumber, formatWon } from "@/domains/shared/money";
import { MajuLogoMark } from "@/components/brand/maju-logo";
import { isCiLayoutFixturesEnabled } from "@/lib/ci-layout-fixtures";

export const dynamic = "force-dynamic";

export default async function PublicQuotePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const quote = isCiLayoutFixturesEnabled() && token === "40000000-0000-4000-8000-000000000001" ? {
    companyName: "합성 유통",
    exemptSupplyAmount: 16000,
    items: [
      { amount: 37500, productName: "아주 긴 상품명이 여러 줄에서도 잘리지 않고 읽혀야 하는 합성 테스트 상품", quantity: 3, salesUnitPrice: 12500, specification: "대용량 1kg × 12입", supplyAmount: 34091, taxAmount: 3409, taxType: "taxable" as const, totalAmount: 37500, unit: "BOX" },
      { amount: 16000, productName: "면세 신선 상품", quantity: 2, salesUnitPrice: 8000, supplyAmount: 16000, taxAmount: 0, taxType: "exempt" as const, totalAmount: 16000, unit: "EA" },
    ],
    quoteNumber: "Q-CI-MOBILE-001",
    recipientName: "합성 거래처",
    title: "공개 견적 모바일 확인",
    total: 53500,
    taxAmount: 3409,
    taxableSupplyAmount: 34091,
    validUntil: "2099-12-31T00:00:00.000Z",
  } : await getPublicSalesQuote(token);
  if (!quote) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-100 px-4 py-10 text-slate-950">
        <section className="w-full max-w-lg rounded-lg border border-slate-200 bg-white px-6 py-10 text-center shadow-sm sm:px-10">
          <MajuLogoMark className="mx-auto" size="md" />
          <p className="mt-4 text-sm font-bold tracking-wide text-teal-700">MAJU</p>
          <h1 className="mt-5 text-2xl font-black tracking-tight">견적서를 확인할 수 없습니다</h1>
          <p className="mt-3 text-sm font-medium leading-6 text-slate-600">
            이 견적 링크가 만료되었거나 더 이상 유효하지 않습니다.<br className="hidden sm:block" /> 담당 영업사원에게 새 견적을 요청해주세요.
          </p>
          <div className="mt-7 rounded-lg bg-slate-50 px-4 py-3 text-xs font-semibold leading-5 text-slate-500">
            견적 링크는 발행 시 설정된 유효기간 동안만 열람할 수 있습니다.
          </div>
        </section>
      </main>
    );
  }
  return (
    <main className="min-h-screen bg-slate-100 px-4 py-8 text-slate-950 print:bg-white print:p-0">
      <article className="mx-auto max-w-4xl rounded-lg border border-slate-200 bg-white p-6 shadow-sm print:border-0 print:shadow-none sm:p-10">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-6">
          <div><p className="text-sm font-bold text-teal-700">{quote.companyName}</p><h1 className="mt-2 text-2xl font-black">{quote.title}</h1><p className="mt-2 text-sm text-slate-500">견적번호 {quote.quoteNumber}</p></div>
          <div className="text-right text-sm"><p className="font-bold">{quote.recipientName || "거래처 담당자"} 귀하</p><p className="mt-1 text-slate-500">유효기간 {formatKstDate(quote.validUntil, "long")}까지</p></div>
        </header>
        <ul aria-label="견적 품목" className="mt-6 space-y-2 md:hidden print:hidden">
          {quote.items.map((item, index) => (
            <li className="rounded-lg border border-slate-200 bg-white p-4" key={`${item.productName}-${index}`}>
              <div className="flex min-w-0 items-start gap-3">
                {item.photoUrl ? <img alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" src={item.photoUrl} /> : null}
                <div className="min-w-0 flex-1">
                  <p className="break-words font-bold leading-6">{item.productName}</p>
                  <p className="mt-1 break-words text-sm text-slate-500">{[item.specification, item.unit].filter(Boolean).join(" / ") || "규격·단위 없음"}</p>
                </div>
              </div>
              <dl className="mt-4 grid grid-cols-[auto_1fr] items-baseline gap-x-3 gap-y-2 border-t border-slate-100 pt-3 text-sm tabular-nums">
                <dt className="text-slate-500">수량 × 단가</dt>
                <dd className="min-w-0 break-words text-right font-medium">{formatNumber(item.quantity)} × {formatWon(item.salesUnitPrice)}</dd>
                <dt className="font-bold text-slate-700">금액</dt>
                <dd className="text-right text-base font-black">{formatWon(item.amount)}</dd>
              </dl>
            </li>
          ))}
        </ul>
        {/* design-exception: public document keeps a semantic table for desktop and A4 printing. */}
        <div className="mt-6 hidden md:block print:block"><table className="w-full border-collapse text-sm"><thead><tr className="bg-slate-50 text-slate-700"><th className="p-3 text-left">상품명</th><th className="p-3 text-left">규격·단위</th><th className="p-3 text-right">수량</th><th className="p-3 text-right">판매단가</th><th className="p-3 text-right">금액</th></tr></thead><tbody>{quote.items.map((item, index) => <tr className="border-b border-slate-200" key={`${item.productName}-${index}`}><td className="p-3 font-bold"><span className="flex items-center gap-3">{item.photoUrl ? <img alt="" className="h-12 w-12 rounded-lg object-cover" src={item.photoUrl} /> : null}<span>{item.productName}</span></span></td><td className="p-3">{[item.specification, item.unit].filter(Boolean).join(" / ")}</td><td className="p-3 text-right tabular-nums">{formatNumber(item.quantity)}</td><td className="p-3 text-right tabular-nums">{formatWon(item.salesUnitPrice)}</td><td className="p-3 text-right font-bold tabular-nums">{formatWon(item.amount)}</td></tr>)}</tbody></table></div>
        <div className="mt-6 ml-auto grid max-w-sm gap-2 rounded-lg bg-slate-50 p-4 text-sm">
          <p className="flex justify-between"><span className="text-slate-500">과세 공급가액</span><strong>{formatWon(quote.taxableSupplyAmount)}</strong></p>
          <p className="flex justify-between"><span className="text-slate-500">면세 공급가액</span><strong>{formatWon(quote.exemptSupplyAmount)}</strong></p>
          <p className="flex justify-between"><span className="text-slate-500">부가세</span><strong>{formatWon(quote.taxAmount)}</strong></p>
          <p className="flex justify-between border-t border-slate-200 pt-2 text-xl"><span className="font-black">총액</span><strong>{formatWon(quote.total)}</strong></p>
        </div>
        <p className="mt-8 rounded-lg bg-slate-50 p-4 text-sm leading-6 text-slate-600">본 견적은 표시된 유효기간 동안 확인할 수 있습니다. 실제 납품 조건과 재고는 담당자와 최종 협의 후 확정됩니다.</p>
        <PublicQuoteActions quote={quote} />
        <p className="mt-3 text-center text-xs font-medium text-slate-500 print:hidden">공유 파일에는 판매단가와 판매금액만 포함되며 내부 매입가·마진 정보는 제외됩니다.</p>
      </article>
    </main>
  );
}
