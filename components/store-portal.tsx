import Link from "next/link";
import type { StorePortalAccount } from "@/lib/store/07-store-portal";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { storeDirectSignupEnabled } from "@/lib/store/11-store-direct-signup";
import { StoreDirectSignup } from "./store-direct-signup";
import { StoreInformationPanel } from "./store-information-panel";
import { StoreSettlementAccountCard } from "./store-settlement-account-card";
import { documentExpiryNotice } from "@/domains/pricing/document-expiry";
import { koreaDay } from "@/domains/pricing/document";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { NoLinkCard } from "./storefront/first-order/state-cards";
import { StoreHomeChecklist } from "./storefront/first-order/store-home-checklist";
import type { FirstOrderHome } from "../application/storefront/first-order-home";
import { buttonClass } from "@/components/ui/button";

export function StorePortal({ accounts, error = false, fixture, loginEnabled, view = "home", memberView = false, documentHref, firstOrder, hideSingleDocumentOnMobile = false }: { hideSingleDocumentOnMobile?: boolean; accounts: StorePortalAccount[] | null; error?: boolean; fixture?: string; loginEnabled: boolean; view?: string; memberView?: boolean; documentHref?: (document: StorePortalAccount["documents"][number]) => string; firstOrder?: FirstOrderHome | null }) {
  const directSignup = storeDirectSignupEnabled() || Boolean(fixture); // fixture는 CI 전용(page.tsx가 CI 픽스처 모드에서만 넘긴다)
  const today = koreaDay();
  const storeNoLinkV2 = isFeatureEnabled("FIRST_ORDER_V2"); // 링크 없는 방문자는 회사를 알 수 없어 전역 스위치만 본다
  const industries = Array.from(new Set((accounts || []).map((account) => account.businessType).filter(Boolean)));
  return <section className="space-y-4" aria-label="매장 홈">
    {/* R32 FO-3: 첫 주문 전 체크리스트 홈은 안내가 그 안에 있으므로 머리말·업종 칩을 겹쳐 보이지 않는다. */}
    {firstOrder && view === "home" ? null : <>
    {accounts === null && !error ? <section aria-label="매장 시작 안내" className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      {/* 12/15 대표: 마주 주소로 처음 들어온 매장 첫 화면 — 무엇을 하는 곳인지·어떻게 시작하는지 한눈에. */}
      <div className="bg-teal-700 px-5 py-6 text-white">
        <h1 className="text-sm font-semibold text-teal-100">MAJU 매장</h1>
        <p className="mt-2 text-2xl font-bold leading-8">거래하는 유통사에<br />휴대폰으로 바로 주문</p>
        <p className="mt-2 text-sm text-teal-50">받은 견적서·단가표를 확인하고 주문하세요.</p>
      </div>
      <ol className="grid gap-3 p-5 text-sm">
        {[["1", "유통사가 보낸 단가표 링크를 열어요", "문자·카카오톡으로 받은 링크"], ["2", "카카오로 로그인해요", "등록된 휴대폰 번호면 바로 연결"], ["3", "자주 쓰는 품목은 ★로 담아 주문", "다음부터는 즐겨찾기에서 바로"]].map(([step, title, sub]) =>
          <li className="flex items-start gap-3" key={step}><span aria-hidden="true" className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-teal-50 text-sm font-bold text-teal-800">{step}</span>
            <span><span className="block font-semibold text-slate-900">{title}</span><span className="block text-xs text-slate-500">{sub}</span></span></li>)}
      </ol>
    </section> : memberView ? null : <div><h1 className="text-xl font-semibold sm:hidden">MAJU 매장</h1><p className="text-sm text-slate-600">받은 견적서·단가표를 확인하고 주문하세요.</p></div>}
    {industries.length ? <div aria-label="연결 유통사 업종" className="flex flex-wrap gap-2">{industries.map((industry) => <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-bold text-slate-700" key={industry}>{industry}</span>)}</div> : null}
    </>}
    {error ? <Card><CardContent className="space-y-2 pt-4"><p role="alert">매장 정보를 불러오지 못했습니다.</p><Link className="inline-flex min-h-[44px] items-center underline" href="/store">다시 시도</Link></CardContent></Card> : accounts === null ? (storeNoLinkV2 ? <NoLinkCard loginHref={loginEnabled ? "/api/auth/kakao/start?storePortal=1" : undefined} /> : <Card><CardHeader><CardTitle>카카오로 시작</CardTitle></CardHeader><CardContent className="space-y-3">
      <p className="text-sm text-slate-600">{directSignup ? "카카오로 시작하세요. 처음이면 매장 정보를 입력하고 바로 시작할 수 있어요." : "이미 가입한 점주·직원은 카카오로 로그인하세요. 첫 가입은 받은 견적서·단가표 링크에서 진행합니다."}</p>
      {loginEnabled ? <Link className={buttonClass({ size: "touch" })} href="/api/auth/kakao/start?storePortal=1">{directSignup ? "카카오로 시작" : "카카오로 로그인"}</Link> : <p role="status" className="text-sm">매장 로그인이 준비 중입니다. 받은 문서 링크를 이용해 주세요.</p>}
    </CardContent></Card>) : accounts.length === 0 && directSignup ? <StoreDirectSignup fixture={fixture} /> : accounts.length === 0 ? <Card><CardContent className="space-y-2 pt-4">
      <p role="status">이 계정에 연결된 매장이 없습니다.</p><p className="text-sm text-slate-600">받은 견적서·단가표 링크에서 매장 가입을 완료하거나 점주에게 구성원 초대를 요청해 주세요.</p>
    </CardContent></Card> : accounts.map(account => {
      const scope = new URLSearchParams({ companyId: account.companyId, storeAccountId: account.storeAccountId });
      if (view === "info") return <StoreInformationPanel key={`${account.companyId}:${account.storeAccountId}`} {...account} />;
      if (firstOrder && view === "home") return <StoreHomeChecklist key={`${account.companyId}:${account.storeAccountId}`} home={firstOrder} customerName={account.customerName} canManageAddress={account.canManageAddress}
        addressHref={memberView ? `/store?view=info&${scope}#store-address-management` : `/store?${scope}#store-address-management`} />;
      return <Card key={`${account.companyId}:${account.storeAccountId}`}><CardHeader><CardTitle>{account.customerName}</CardTitle></CardHeader><CardContent className="space-y-4">
        {!memberView && <StoreSettlementAccountCard account={account.settlementAccount} />}
        <div className="flex flex-wrap gap-2">
          {account.canManageAddress && <Link className={buttonClass({ variant: "outline", size: "touch" })} href={memberView ? `/store?view=info&${scope}#store-address-management` : `/store?${scope}#store-address-management`}>배송지 주소</Link>}
          {account.canManageMembers && <Link className={buttonClass({ variant: "outline", size: "touch" })} href={`/store/members?${scope}`}>구성원</Link>}
          {memberView && account.hasCostAccess && <Link className={buttonClass({ variant: "outline", size: "touch" })} href={`/store?view=data&${scope}#store-costs`}>원가관리</Link>}
        </div>
        {/* 12/28 대표 "문서라는 말 대신 그냥 주문, 이번 달 단가표가 왜 2개": 같은 단가표(종류·이름·기한)는 하나만, 주문되는 쪽을 남긴다. */}
        <div className={hideSingleDocumentOnMobile && uniqueDocuments(account.documents).length <= 1 ? "max-sm:hidden" : undefined}><h2 className="font-semibold">{account.documents.some(document => document.kind === "quote") ? "받은 단가표·견적서" : "받은 단가표"}</h2>
          {account.documents.length ? <ul className="mt-2 space-y-2">{uniqueDocuments(account.documents).map(document => {
            const expiry = documentExpiryNotice(document.validUntil, today);
            return <li key={document.href}>
            <Link className="flex min-h-[44px] flex-wrap items-center justify-between gap-2 rounded-lg border p-3 underline" href={documentHref?.(document) ?? document.href}>
              <span>{document.kind === "quote" ? "견적서 · " : ""}{document.title}</span>
              <span className="text-sm">{document.canOrder ? "주문하기" : "보기"}</span>
            </Link>
            {expiry && ["today", "tomorrow", "soon"].includes(expiry.level) ? <p className="mt-1 text-sm font-semibold text-amber-800" role="status">{expiry.label} · {expiry.endsFrom}부터 끝납니다.</p> : null}
          </li>})}</ul> : <p role="status" className="mt-2 text-sm text-slate-600">연결된 문서가 없습니다. 유통사에서 받은 공개 링크를 열거나 담당자에게 문서 공유를 요청해 주세요.</p>}
        </div>
      </CardContent></Card>;
    })}
    {directSignup && accounts && accounts.length > 0 ? <StoreDirectSignup connected fixture={fixture} /> : null}
  </section>;
}

/** 같은 종류·이름·기한의 문서는 하나만(주문 가능한 쪽 우선). */
function uniqueDocuments<T extends { kind?: string | null; title: string; validUntil?: string | null; canOrder?: boolean }>(documents: readonly T[]) {
  const byKey = new Map<string, T>();
  for (const document of documents) {
    const key = `${document.kind ?? ""}|${document.title.trim()}|${document.validUntil ?? ""}`;
    const kept = byKey.get(key);
    if (!kept || (!kept.canOrder && document.canOrder)) byKey.set(key, document);
  }
  return Array.from(byKey.values());
}
