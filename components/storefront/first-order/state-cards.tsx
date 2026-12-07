"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { josa, koreanDay } from "../../../domains/order/first-order-rules";

/** R32 FO-4 ⑤ 매장 안내·오류 상태 카드 4종. 문구·간격·색은 시안대로, 값은 실제 단가표·회사 설정에서 온다. */
const CARD = "flex flex-col gap-2.5 rounded-lg border border-slate-200 bg-white p-4";

/** 링크 없이 들어온 매장(소개 화면 '매장 사장님이세요?'): 유통사 링크로 시작하거나 카카오로 로그인. */
export function NoLinkCard({ loginHref }: { loginHref?: string }) {
  return <section aria-label="링크가 없는 매장" className={CARD} data-testid="no-link-card">
    <h2 className="text-[17px] font-extrabold">거래하는 유통사의 링크로 시작해요</h2>
    <p className="text-[13px] leading-normal text-slate-600">유통사가 문자나 카카오톡으로 보낸 단가표 링크를 눌러 주세요. 이미 가입했다면 바로 로그인하면 돼요.</p>
    {loginHref ? <Link className="flex h-12 items-center justify-center rounded-lg bg-kakao text-[15px] font-extrabold text-kakao-ink" href={loginHref}>카카오로 로그인</Link>
      : <p className="text-sm text-slate-600" role="status">매장 로그인이 준비 중입니다. 받은 단가표 링크를 이용해 주세요.</p>}
  </section>;
}

/** 단가표 기간이 지났을 때: 지금 판매가로 주문(전체 상품 목록)을 권한다. onOrder 가 없으면 버튼을 숨긴다. */
export function ExpiredPriceCard({ title, validUntil, onOrder }: { title: string; validUntil: string; onOrder?: () => void }) {
  const end = koreanDay(validUntil);
  return <section aria-label="단가표 기간 지남" className={`${CARD} gap-2`} data-testid="expired-price-card">
    <span className="self-start rounded-md bg-slate-100 px-2 py-[3px] text-xs font-bold text-slate-700">단가표 기간 지남</span>
    <p className="text-sm font-bold">{title}{josa(title, "은", "는")} {end ? `${end}에 ` : ""}끝났어요</p>
    <p className="text-[13px] text-slate-600">지금 판매가로 바로 주문할 수 있어요. 가격이 바뀐 품목은 표시해 드려요.</p>
    {onOrder && <button className="flex h-11 items-center justify-center rounded-lg border border-teal-700 text-sm font-bold text-teal-700" onClick={onOrder} type="button">지금 판매가로 주문하기</button>}
  </section>;
}

export function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    sync(); window.addEventListener("online", sync); window.addEventListener("offline", sync);
    return () => { window.removeEventListener("online", sync); window.removeEventListener("offline", sync); };
  }, []);
  return online;
}

/** 인터넷이 끊겼을 때만 보인다. 담은 품목은 기기에 남아 있다(장바구니는 기기 저장소에 보관). */
export function OfflineCard() {
  if (useOnline()) return null;
  return <section aria-label="인터넷 끊김" className={`${CARD} flex-row items-start gap-3`} data-testid="offline-card" role="status">
    <svg aria-hidden="true" className="flex-none text-slate-600" fill="none" height="22" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" width="22"><path d="M2 8.5a15 15 0 0 1 20 0M5 12a10 10 0 0 1 14 0M8.5 15.5a5 5 0 0 1 7 0M3 3l18 18" /></svg>
    <div><p className="text-sm font-bold">인터넷이 끊겼어요</p><p className="mt-0.5 text-[13px] text-slate-600">담은 품목은 그대로 있어요. 연결되면 주문을 보낼 수 있어요.</p></div>
  </section>;
}

/** 주문 실패(마감 지남): 다음 배송일 제안 버튼 + 전화. 다음 배송일이 없으면 제안 버튼 없이 안내만. */
export function SendFailureCard({ text, nextLabel, onNext, phone }: { text: string; nextLabel?: string; onNext?: () => void; phone?: string | null }) {
  return <section aria-label="주문 실패" className="flex flex-col gap-2 rounded-lg border border-rose-200 bg-rose-50 p-4" data-testid="send-failure-card" role="alert">
    <p className="text-sm font-bold text-rose-800">주문을 보내지 못했어요</p>
    <p className="text-[13px] text-rose-900">{text}</p>
    <div className="flex gap-2">
      {nextLabel && onNext && <button className="h-11 flex-1 rounded-lg bg-rose-700 text-sm font-bold text-white" onClick={onNext} type="button">{nextLabel} 배송으로 바꾸기</button>}
      {phone && <a className="flex h-11 items-center rounded-lg border border-rose-200 bg-white px-3.5 text-sm font-bold text-rose-800" href={`tel:${phone}`}>전화</a>}
    </div>
  </section>;
}
