"use client";

import { useState } from "react";
import { PhoneCall } from "lucide-react";
import { BottomSheet, MobileButton, MobileChip } from "./ui/mobile";

/** CX-F2 계약(POST /api/public/store-inquiries)의 편한 시간 값. */
export const STORE_INQUIRY_TIMES = [
  { label: "오전", value: "morning" },
  { label: "브레이크", value: "break" },
  { label: "저녁", value: "evening" },
  { label: "아무 때나", value: "anytime" }
] as const;
type InquiryTime = (typeof STORE_INQUIRY_TIMES)[number]["value"];

/** QR에 붙어 온 출처(넣고 온 매장 기록 id). 모양이 맞을 때만 그대로 넘긴다 — 해석은 서버(CX-F4) 몫. */
export function storeInquirySourceCode(search: string) {
  const value = new URLSearchParams(search).get("sourceCode") ?? "";
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) ? value.toLowerCase() : undefined;
}

export function normalizeInquiryPhone(value: string) {
  const digits = value.replace(/\D/g, "");
  return /^01[016789]\d{7,8}$/.test(digits) ? digits : null;
}

/**
 * 12/27 대표 "사장님이 QR로 첫 주문 또는 상담 문의로 연락 오게": 공개 단가표의 [연락 받기].
 * 사장님이 매장 이름·휴대폰·편한 시간을 남기면 담당자에게 바로 알림이 간다(CX-F2).
 * 회사가 켜지 않았거나(404) 꺼지면 버튼을 숨기고 전화 문의만 남긴다.
 */
export function PublicStoreInquiry({ companyCode }: { companyCode: string }) {
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [storeName, setStoreName] = useState("");
  const [phone, setPhone] = useState("");
  const [time, setTime] = useState<InquiryTime | "">("");
  const [interest, setInterest] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [done, setDone] = useState(false);
  if (hidden) return null;
  if (done) return <p className="rounded-lg border border-teal-200 bg-teal-50 p-3 text-[15px] font-semibold text-teal-800" role="status">연락 요청을 받았습니다. 담당자가 곧 연락드립니다.</p>;

  const submit = async () => {
    const normalized = normalizeInquiryPhone(phone);
    if (!storeName.trim()) { setMessage("매장 이름을 적어 주세요."); return; }
    if (!normalized) { setMessage("휴대폰 번호를 확인해 주세요. (010으로 시작)"); return; }
    if (!consent) { setMessage("연락을 위한 개인정보 수집에 동의해 주세요."); return; }
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/public/store-inquiries", {
        body: JSON.stringify({ companyCode, consent: true, interest: interest.trim() || undefined, phone: normalized, preferredTime: time || undefined,
          sourceCode: storeInquirySourceCode(window.location.search), storeName: storeName.trim() }),
        headers: { "Content-Type": "application/json" }, method: "POST"
      });
      if (response.status === 201) { setDone(true); setOpen(false); return; }
      if (response.status === 404) { setHidden(true); return; }
      const payload = await response.json().catch(() => ({})) as { message?: string };
      setMessage(response.status === 429 ? "방금 요청을 받았습니다. 잠시 뒤 다시 남겨 주시거나 전화로 문의해 주세요." : payload.message || "요청을 보내지 못했습니다. 다시 시도해 주세요.");
    } catch {
      setMessage("요청을 보내지 못했습니다. 연결을 확인해 주세요.");
    } finally { setBusy(false); }
  };

  return <>
    <MobileButton className="mt-3 w-full" onClick={() => setOpen(true)} size="lg" type="button"><PhoneCall aria-hidden="true" className="h-4 w-4" />번호 남기고 연락 받기</MobileButton>
    {open && <BottomSheet mode="modal" onClose={() => setOpen(false)} title="연락 받기">
      <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <p className="text-sm text-slate-600">번호를 남기시면 담당자가 편한 시간에 연락드립니다.</p>
        <label className="block text-sm font-semibold text-slate-700">매장 이름
          <input autoComplete="organization" className="maju-input mt-1 w-full" maxLength={80} onChange={(event) => setStoreName(event.target.value)} value={storeName} />
        </label>
        <label className="block text-sm font-semibold text-slate-700">휴대폰 번호
          <input autoComplete="tel" className="maju-input mt-1 w-full" inputMode="tel" maxLength={13} onChange={(event) => setPhone(event.target.value)} placeholder="010" value={phone} />
        </label>
        <div aria-label="편한 시간" className="space-y-1" role="group">
          <p className="text-sm font-semibold text-slate-700">편한 시간 (선택)</p>
          <div className="grid grid-cols-4 gap-1">
            {STORE_INQUIRY_TIMES.map((option) => <MobileChip className="min-w-0 justify-center text-xs" key={option.value} onClick={() => setTime(time === option.value ? "" : option.value)} selected={time === option.value} type="button">{option.label}</MobileChip>)}
          </div>
        </div>
        <label className="block text-sm font-semibold text-slate-700">궁금한 점 (선택)
          <input className="maju-input mt-1 w-full" maxLength={200} onChange={(event) => setInterest(event.target.value)} placeholder="예: 채소 단가, 배송 요일" value={interest} />
        </label>
        <label className="flex min-h-[44px] items-center gap-2 text-sm text-slate-700">
          <input checked={consent} className="h-4 w-4 accent-teal-700" onChange={(event) => setConsent(event.target.checked)} type="checkbox" />
          연락을 위해 매장 이름·휴대폰 번호를 받는 데 동의합니다.
        </label>
        {message && <p aria-live="polite" className="text-sm font-semibold text-rose-700" role="alert">{message}</p>}
        <MobileButton className="w-full" disabled={busy} size="lg" type="submit">{busy ? "보내는 중…" : "연락 받기"}</MobileButton>
      </form>
    </BottomSheet>}
  </>;
}
