"use client";

import { StoreButton } from "@/components/ui/store/store-button";
import type { StoreKakaoLogin } from "../../store-kakao-entry";
import { LineRequestField } from "../line-request-field";
import { OfflineCard, SendFailureCard, useOnline } from "./state-cards";

/** R32 FO-2 ① 담은 품목 확인 시트. 비로그인이면 카카오로 시작하고 보내기, 로그인이면 바로 주문 보내기. */
export type CartSheetLine = { key: string; name: string; quantity: number; sum: string };

export function CartSheet({ alternatives, failure, lines, total, estimate, login, requests, error, busy, canSend, onClose, onSend, onBeforeLogin }: {
  alternatives?: import("react").ReactNode;
  lines: readonly CartSheetLine[]; total: string | null; estimate: boolean;
  /** 값이 있으면 아직 로그인 전. */
  login: StoreKakaoLogin | null;
  /** 품목 요청 기능이 켜져 있을 때만 넘긴다. */
  requests?: { values: Readonly<Record<string, string>>; onChange: (key: string, next: string) => void };
  /** 마감 지남 등 보내지 못한 이유(있으면 빨간 카드). */
  failure?: { text: string; nextLabel?: string; onNext?: () => void; phone?: string | null };
  error: string; busy: boolean; canSend: boolean;
  onClose: () => void; onSend: () => void; onBeforeLogin: () => void;
}) {
  const online = useOnline();
  const kakao = login && login.enabled && login.companyId && login.storeAccountId ? login : null;
  return <div className="fixed inset-0 z-40 flex flex-col justify-end bg-slate-900/45" data-testid="first-order-cart-sheet">
    <button aria-label="닫기" className="flex-1 cursor-default" onClick={onClose} type="button" />
    <section aria-label="담은 품목 확인" className="mx-auto flex max-h-[85dvh] w-full max-w-xl flex-col gap-3 overflow-y-auto rounded-t-lg bg-white px-5 pb-5 pt-[18px]">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-extrabold">담은 품목 {lines.length}개</h2>
        <StoreButton className="min-h-[44px] px-3 text-sm" onClick={onClose} variant="soft">더 담기</StoreButton>
      </div>
      {alternatives}
      <ul className="flex flex-col gap-2">
        {lines.map((line) => <li className="flex flex-col gap-1.5 rounded-lg border border-slate-200 px-3 py-2.5" key={line.key}>
          <div className="flex justify-between text-sm font-bold"><span>{line.name} ×{line.quantity}</span><span>{line.sum}</span></div>
          {requests && <LineRequestField disabled={busy} name={line.name} onChange={(next) => requests.onChange(line.key, next)} value={requests.values[line.key] ?? ""} />}
        </li>)}
      </ul>
      <div className="flex justify-between pt-1 text-[15px] font-extrabold"><span>합계 (부가세 포함)</span><span>{total === null ? "주문 금액 비공개" : `${total}원${estimate ? " + 시가" : ""}`}</span></div>
      <OfflineCard />
      {failure ? <SendFailureCard {...failure} /> : error && <p className="text-sm font-semibold text-orange-800" role="alert">{error}</p>}
      {login ? <>
        {kakao ? <form action="/api/auth/kakao/start" method="get" onSubmit={onBeforeLogin}>
          <input name="store" type="hidden" value="1" /><input name="companyId" type="hidden" value={kakao.companyId} /><input name="storeAccountId" type="hidden" value={kakao.storeAccountId} />
          <StoreButton className="w-full" disabled={!canSend || !online} size="lg" type="submit" variant="kakao">카카오로 시작하고 주문 보내기</StoreButton>
        </form> : <p className="text-sm text-slate-600" role="status">{login.message || "매장 로그인은 아직 준비 중입니다. 담당자에게 확인해 주세요."}</p>}
        <p className="text-center text-xs text-slate-600">처음 한 번만 · 다음 화면에서 배송지만 적으면 끝나요</p>
      </> : <StoreButton className="w-full" disabled={!canSend || busy || !online} onClick={onSend} size="lg">{busy ? "접수 중" : "주문 보내기"}</StoreButton>}
    </section>
  </div>;
}
