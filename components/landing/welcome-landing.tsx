"use client";

import Link from "next/link";
import { useState } from "react";
import { MajuLogo } from "@/components/brand/maju-logo";
import { Button, buttonClass } from "@/components/ui/button";

/** R32 FO-6 ④ MAJU 소개 첫 화면(LANDING_V1). 문구·구성은 시안, 색·버튼·모서리는 DESIGN_SYSTEM.md. 고객 후기 없음. */
const steps = [
  ["1", "단가표 링크 보내기", "유통사가 매장에 문자·카카오톡으로 링크를 보냅니다. 열람과 관심도를 바로 확인합니다."],
  ["2", "매장은 카카오로 시작", "품목을 고른 뒤 카카오로 가입하고 배송지만 적으면 됩니다. 앱 설치는 필요 없습니다."],
  ["3", "확인하면 배송까지 연결", "유통사가 거래처를 확인하면 주문이 배송 코스와 기사 화면으로 넘어갑니다."],
] as const;
const roles = [
  ["유통사", "단가표·견적서 발행, 주문 접수, 배송 코스, 기사 배송 완료 사진까지 한 곳에서."],
  ["매장", "받은 단가로 바로 주문하고, 지난 주문을 한 번에 다시 담고, 배송 상태를 확인합니다."],
  ["기사", "다음 정류장 하나만 크게. 사진 한 장으로 배송 완료."],
] as const;
const sample = [["양파 15kg", "×2"], ["돼지 앞다리 1kg", "×1"], ["깐마늘 1kg", "×1"]] as const;
const wrap = "mx-auto w-full max-w-6xl px-6";

export function WelcomeLanding({ phone, kakaoUrl }: { phone?: string; kakaoUrl?: string }) {
  const [storeHelp, setStoreHelp] = useState(false);
  return <div className="min-h-dvh bg-white text-slate-900">
    <header className={`${wrap} flex flex-wrap items-center justify-between gap-3 py-4`}>
      <MajuLogo />
      <nav aria-label="바로가기" className="flex gap-2">
        <Link className={buttonClass({ variant: "ghost" })} href="/dashboard/login">로그인</Link>
        <Link className={buttonClass({ variant: "outline" })} href="/signup">유통사 시작하기</Link>
      </nav>
    </header>

    <section className="bg-teal-50 py-16">
      <div className={`${wrap} flex flex-wrap items-center gap-12`}>
        <div className="flex min-w-0 flex-[999_1_28rem] flex-col gap-4">
          <p className="text-sm font-bold text-teal-800">식자재 유통사와 매장을 잇는 주문·배송</p>
          <h1 className="text-3xl font-extrabold leading-tight tracking-tight sm:text-5xl sm:leading-tight">단가표 하나 보내면<br />첫 주문까지 이어집니다</h1>
          <p className="max-w-xl text-base leading-relaxed text-slate-700 sm:text-lg">유통사는 단가표 링크를 보내고, 매장은 카카오로 시작해 바로 주문합니다. 주문은 배송 코스와 기사 화면까지 자동으로 이어집니다.</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Link className={buttonClass({ size: "lg" })} href="/signup">유통사로 시작하기</Link>
            <Button aria-expanded={storeHelp} onClick={() => setStoreHelp(!storeHelp)} size="lg" type="button" variant="outline">매장 사장님이세요?</Button>
          </div>
          <p className="text-sm text-slate-600">매장은 거래하는 유통사가 보낸 링크로 시작해요. 이미 가입했다면 <Link className="font-bold text-teal-700" href="/store">카카오로 로그인</Link></p>
          {storeHelp && <div className="max-w-xl rounded-lg border border-slate-200 bg-white p-4" role="status">
            <h2 className="text-base font-semibold">거래하는 유통사의 링크로 시작해요</h2>
            <p className="mt-1 text-sm text-slate-600">유통사가 문자나 카카오톡으로 보낸 단가표 링크를 눌러 주세요. 링크를 못 받았다면 유통사에 다시 보내 달라고 말씀해 주세요.</p>
          </div>}
        </div>
        <div aria-hidden="true" className="flex flex-[1_1_18rem] justify-center">
          <div className="flex w-72 flex-col gap-2 rounded-lg border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500">유통사가 보낸 단가표 (예시)</p>
            <p className="text-base font-extrabold">12월 정기 단가표</p>
            {sample.map(([name, count]) => <p className="flex justify-between rounded-lg border border-slate-200 p-3 text-sm" key={name}><span>{name}</span><b>{count}</b></p>)}
            <p className="flex h-12 items-center justify-center rounded-md bg-teal-700 text-sm font-extrabold text-white">첫 주문하기</p>
          </div>
        </div>
      </div>
    </section>

    <section className={`${wrap} py-16`}>
      <h2 className="mb-6 text-2xl font-extrabold tracking-tight sm:text-3xl">첫 주문은 세 단계면 끝나요</h2>
      <ol className="m-0 grid list-none gap-4 p-0 md:grid-cols-3">
        {steps.map(([n, title, body]) => <li className="flex flex-col gap-2 rounded-lg border border-slate-200 p-6" key={n}>
          <span className="text-sm font-extrabold text-teal-700">{n}</span><h3 className="text-lg font-extrabold">{title}</h3><p className="text-sm leading-relaxed text-slate-600">{body}</p></li>)}
      </ol>
    </section>

    <section aria-label="누가 쓰나요" className="bg-slate-900 py-16 text-white">
      <div className={`${wrap} grid gap-8 md:grid-cols-3`}>
        {roles.map(([title, body]) => <div key={title}><h3 className="mb-2 text-lg font-extrabold">{title}</h3><p className="text-sm leading-relaxed text-slate-300">{body}</p></div>)}
      </div>
    </section>

    {(phone || kakaoUrl) && <section aria-label="도입 문의" className={`${wrap} flex flex-wrap items-center justify-between gap-6 py-16`}>
      <div className="min-w-0 flex-[999_1_24rem]">
        <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">우리 회사에도 맞을지 궁금하다면</h2>
        <p className="mt-2 text-base text-slate-600">거래처 엑셀만 있으면 하루 안에 시작할 수 있어요. 지금 쓰는 프로그램과 같이 써도 됩니다.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {phone && <a className={buttonClass({ size: "lg", variant: "outline" })} href={`tel:${phone}`}>전화 {phone}</a>}
        {kakaoUrl && <a className={buttonClass({ size: "lg", variant: "kakao" })} href={kakaoUrl} rel="noreferrer" target="_blank">카카오톡으로 도입 문의</a>}
      </div>
    </section>}

    <footer className={`${wrap} flex flex-wrap justify-between gap-4 py-6 text-xs text-slate-500`}>
      <span>© MAJU</span>
      <span className="flex gap-4"><Link href="/legal/terms">이용약관</Link><Link href="/legal/privacy">개인정보처리방침</Link></span>
    </footer>
  </div>;
}
