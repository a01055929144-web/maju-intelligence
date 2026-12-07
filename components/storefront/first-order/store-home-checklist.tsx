import Link from "next/link";
import type { FirstOrderHome } from "../../../application/storefront/first-order-home";

/** R32 FO-3 ② 매장 홈 주문 전 + ②-a 배송지 입력 전. 현재 단계만 큰 버튼으로 보인다. */
const BIG = "flex h-[52px] items-center justify-center gap-2 rounded-[14px] bg-teal-700 text-base font-extrabold text-white";
const done = <span aria-hidden="true" className="flex h-7 w-7 items-center justify-center rounded-full bg-teal-50 text-teal-700"><svg fill="none" height="16" stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24" width="16"><path d="M5 12l5 5L20 7" /></svg></span>;
const num = (n: number, active: boolean) => <span aria-hidden="true" className={`box-border flex h-7 w-7 items-center justify-center rounded-full border-2 text-[13px] font-extrabold ${active ? "border-teal-700 text-teal-700" : "border-slate-300 text-slate-500"}`}>{n}</span>;
const day = (value: string) => `${Number(value.slice(5, 7))}월 ${Number(value.slice(8, 10))}일`;

export function StoreHomeChecklist({ home, customerName, canManageAddress, addressHref }: { home: FirstOrderHome; customerName: string; canManageAddress: boolean; addressHref: string }) {
  const atAddress = home.stage === "address";
  const doc = home.document;
  return <div className="space-y-4 text-slate-900" data-testid="store-home-checklist">
    <div>
      <p className="text-[13px] text-slate-600">{atAddress ? "점주님, 반가워요" : `${customerName} · 점주님`}</p>
      <h1 className="mt-1 text-2xl font-extrabold leading-[1.3] tracking-tight">{atAddress ? <>배송지만 적으면<br />바로 주문할 수 있어요</> : <>첫 주문까지<br />한 단계 남았어요</>}</h1>
    </div>
    <section aria-label="시작 준비" className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex items-center gap-3">{done}<span className="flex-1 text-[15px] text-slate-600">카카오로 가입</span><span className="text-xs font-bold text-teal-700">완료</span></div>
      <div className="flex items-center gap-3">{atAddress ? num(2, true) : done}
        <span className={`flex-1 text-[15px] ${atAddress ? "font-bold" : "text-slate-600"}`}>배송지 · 출입 안내</span>
        {atAddress ? <span className="text-xs text-slate-600">1분</span> : <span className="text-xs font-bold text-teal-700">완료</span>}</div>
      {!atAddress && !home.confirmed && <p className="ml-10 rounded-lg bg-slate-100 px-2.5 py-2 text-xs leading-normal text-slate-600" role="status">유통사가 매장 정보를 확인 중이에요. 주문은 지금 미리 보낼 수 있어요.</p>}
      <div className="flex items-center gap-3">{num(3, !atAddress)}<span className={`flex-1 text-[15px] ${atAddress ? "text-slate-500" : "font-bold"}`}>첫 주문 보내기</span></div>
      {atAddress
        ? canManageAddress ? <Link className={BIG} href={addressHref}>배송지 입력하기</Link> : <p className="rounded-lg bg-slate-100 px-2.5 py-2 text-xs text-slate-600" role="status">점주님이 배송지를 입력하면 주문할 수 있어요.</p>
        : doc?.orderHref ? <Link className={BIG} href={doc.orderHref}>받은 단가표로 주문하기 <svg aria-hidden="true" fill="none" height="18" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24" width="18"><path d="M5 12h14M13 6l6 6-6 6" /></svg></Link>
          : home.catalogHref /* 해시 토큰은 마운트 때만 읽으므로 전체 이동 */ ? <a className={BIG} href={home.catalogHref}>전체 상품으로 주문하기</a>
          : <div className="rounded-lg bg-slate-100 px-2.5 py-3 text-sm text-slate-700" data-testid="request-price-sheet" role="status"><p className="font-bold">주문할 수 있는 단가표가 아직 없어요</p><p className="mt-1 text-xs text-slate-600">{home.companyName}에 단가표를 요청해 주세요.</p>{home.phone && <a className="mt-2 flex h-11 items-center justify-center rounded-lg bg-white text-sm font-bold" href={`tel:${home.phone}`}>{home.companyName}에 단가표 요청 전화</a>}</div>}
    </section>
    {atAddress ? <section aria-label="배송지 입력 미리보기" className="flex flex-col gap-2.5 rounded-lg border border-slate-200 bg-white p-4">
      <h2 className="text-[15px] font-extrabold">이렇게만 적으면 돼요</h2>
      <ul className="list-disc space-y-1 pl-[18px] text-[13px] leading-[1.8] text-slate-600">
        <li>매장 주소 (주소 검색으로 한 번에)</li><li>받는 시간 · 받는 곳 (예: 뒷문 냉장고 앞)</li><li>출입 방법은 선택 (기사님만 볼 수 있어요)</li>
      </ul>
      {doc?.orderHref && <p className="text-[13px] text-slate-600">받은 단가표는 배송지를 적는 동안에도 볼 수 있어요. <Link className="font-bold text-teal-700" href={doc.orderHref}>단가표 보기</Link></p>}
    </section> : <>
      {doc && <section aria-label="받은 단가표" className="flex flex-col gap-2">
        <h2 className="text-[15px] font-extrabold">받은 단가표</h2>
        <Link className="flex items-center gap-3 rounded-[14px] border border-slate-200 bg-white p-3.5" href={doc.orderHref}>
          <span aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-teal-700 font-extrabold text-white">{home.companyName.slice(0, 1)}</span>
          <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-bold">{home.companyName} · {doc.title}</span>
            <span className="block text-xs text-slate-500">{doc.itemCount !== undefined ? `${doc.itemCount}개 품목 · ` : ""}{day(doc.validUntil)}까지</span></span>
          <span className="rounded-full bg-teal-50 px-2 py-1 text-xs font-bold text-teal-700">{doc.canOrder ? "주문 가능" : "문서 확인"}</span>
        </Link>
        {home.phone && <a className="flex h-11 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white text-sm font-bold" href={`tel:${home.phone}`}>{home.companyName}에 물어보기</a>}
      </section>}
      {home.cutoffLine && <p className="text-[13px] text-slate-600">{home.cutoffLine}</p>}
      <section aria-label="주문 내역" className="rounded-[14px] border border-dashed border-slate-300 p-[18px] text-center">
        <p className="text-sm font-bold text-slate-700">아직 주문 내역이 없어요</p>
        <p className="mt-1 text-xs text-slate-500">첫 주문을 보내면 다음부터 한 번에 다시 담을 수 있어요</p>
      </section>
    </>}
  </div>;
}
