"use client";

import Link from "next/link";
import { useState } from "react";

/** R32 FO-6 ④ MAJU 소개 첫 화면(LANDING_V1). 숫자·고객 후기 없음. */
const steps = [["1", "유통사 가입", "회사 정보를 입력하면 바로 시작해요."], ["2", "단가표·매장 연결", "단가표를 올리고 매장에 주문 링크를 보내요."], ["3", "주문 받기", "매장이 링크로 담으면 주문이 한곳에 모여요."]] as const;
const roles = [["유통사", "단가표, 주문, 배송을 한 화면에서 관리해요."], ["매장", "받은 링크로 들어와 품목을 담고 주문해요."], ["기사", "배송 코스와 납품 확인을 휴대폰으로 해요."]] as const;

export function WelcomeLanding({ phone, kakaoUrl }: { phone?: string; kakaoUrl?: string }) {
  const [storeHelp, setStoreHelp] = useState(false);
  const primary = "flex h-12 items-center justify-center rounded-xl bg-teal-700 px-6 text-base font-extrabold text-white";
  return <div className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col px-5 pb-10">
    <header className="flex items-center justify-between py-4">
      <span className="text-lg font-extrabold">MAJU</span>
      <nav className="flex gap-2" aria-label="시작하기">
        <Link className="flex h-10 items-center rounded-[10px] border border-slate-200 px-4 text-sm font-bold" href="/dashboard/login">로그인</Link>
        <Link className="flex h-10 items-center rounded-[10px] bg-teal-700 px-4 text-sm font-bold text-white" href="/signup">유통사 시작하기</Link>
      </nav>
    </header>
    <section className="flex flex-col gap-5 py-10 sm:py-16">
      <h1 className="text-3xl font-extrabold tracking-tight sm:text-5xl">단가표 하나로<br />주문 받기부터 배송까지</h1>
      <p className="max-w-xl text-base text-slate-600">유통사는 단가표를 올리고, 매장은 링크로 주문해요. 전화·문자로 받던 주문을 한곳에서 정리합니다.</p>
      <div className="flex flex-col gap-2.5 sm:flex-row">
        <Link className={primary} href="/signup">유통사로 시작하기</Link>
        <button aria-expanded={storeHelp} className="flex h-12 items-center justify-center rounded-xl border border-slate-200 bg-white px-6 text-base font-bold" onClick={() => setStoreHelp(!storeHelp)} type="button">매장 사장님이세요?</button>
      </div>
      {storeHelp && <p className="max-w-xl rounded-xl bg-slate-50 p-4 text-sm text-slate-700" role="status">매장은 따로 가입하지 않아요. 거래하는 유통사가 보낸 주문 링크(카카오톡·문자)를 열어 주세요. 링크를 못 받았다면 유통사에 다시 보내 달라고 말씀해 주세요.</p>}
    </section>
    <section aria-label="시작 방법" className="grid gap-3 sm:grid-cols-3">
      {steps.map(([n, title, body]) => <div className="rounded-2xl border border-slate-200 p-4" key={n}><p className="text-sm font-extrabold text-teal-700">{n}단계</p><h2 className="mt-1 text-base font-extrabold">{title}</h2><p className="mt-1 text-sm text-slate-600">{body}</p></div>)}
    </section>
    <section aria-label="누가 쓰나요" className="mt-8 grid gap-3 sm:grid-cols-3">
      {roles.map(([title, body]) => <div className="rounded-2xl bg-slate-50 p-4" key={title}><h2 className="text-base font-extrabold">{title}</h2><p className="mt-1 text-sm text-slate-600">{body}</p></div>)}
    </section>
    {(phone || kakaoUrl) && <section aria-label="도입 문의" className="mt-8 flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 p-4">
      <h2 className="mr-auto text-base font-extrabold">도입 문의</h2>
      {phone && <a className="flex h-11 items-center rounded-[10px] border border-slate-200 px-4 text-sm font-bold" href={`tel:${phone}`}>전화 {phone}</a>}
      {kakaoUrl && <a className="flex h-11 items-center rounded-[10px] bg-[#FEE500] px-4 text-sm font-bold text-[#191919]" href={kakaoUrl} rel="noreferrer" target="_blank">카카오톡 문의</a>}
    </section>}
    <footer className="mt-10 flex gap-4 text-xs text-slate-500"><Link href="/legal/terms">이용약관</Link><Link href="/legal/privacy">개인정보처리방침</Link></footer>
  </div>;
}
