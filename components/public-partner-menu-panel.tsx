"use client";

import { useState, type FormEvent } from "react";
import { Gift } from "lucide-react";
import { publicCategories, type PublicPartnerMenu, type PublicPartnerOption } from "@/domains/partner/public-menu";
import { partnerConsentVersion } from "@/domains/partner/referral";
import { Button } from "./ui/button";

/** 시군구는 이 화면에서만 선택한다. 상담 요청은 점주가 고른 참여사 1곳에, 동의한 경우에만 전달한다(D3). */
export function PublicPartnerMenuPanel({ menu, companyCode, fixedRegion }: { menu: PublicPartnerMenu[]; companyCode: string; fixedRegion?: string }) {
  const [region, setRegion] = useState("");

  const selected = menu.find(entry => entry.region === (fixedRegion ?? region));
  return <section id="partner-benefits" aria-label="지역 제휴 혜택" className="my-4 scroll-mt-4 space-y-3 rounded-lg border border-slate-200 bg-white p-4 print:hidden">

    <h2 className="flex items-center gap-2 font-bold"><Gift aria-hidden className="size-5" />제휴 혜택</h2>
    {!fixedRegion && <label className="block text-[15px]">매장이 있는 시도와 시군구
      <select className="mt-1 min-h-12 w-full rounded-md border border-slate-300 bg-white px-3"
        value={region} onChange={event => setRegion(event.target.value)}>
        <option value="">지역을 선택해 주세요</option>
        {menu.map(entry => <option key={entry.region} value={entry.region}>{entry.region}</option>)}
      </select>
    </label>}
    {selected ? <ul className="grid gap-2 sm:grid-cols-2" aria-label="선택 지역 혜택">
      {(selected.options ?? []).map(option => <li key={option.membershipId} className="rounded-md border border-slate-200 p-3">
        <PartnerOption option={option} region={selected.region} companyCode={companyCode} />
      </li>)}
    </ul> : null}
  </section>;
}

function label(option: PublicPartnerOption) {
  return option.category === "ads" ? "광고" : publicCategories[option.category];
}

function PartnerOption({ option, region, companyCode }: { option: PublicPartnerOption; region: string; companyCode: string }) {
  return <div className="space-y-2">
    <strong className="block text-[15px]">{label(option)} · {option.partner}</strong>
    <p className="text-[13px] text-slate-600">{option.category === "ads" ? "전국 제휴 광고" : region + " 참여 업체"}</p>
    <PartnerConsultation option={option} region={region} companyCode={companyCode} compact />
  </div>;
}

export function PartnerConsultation({ option, region, companyCode, compact = false }: { option: PublicPartnerOption; region: string; companyCode: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [key] = useState(() => crypto.randomUUID());
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    if (data.get("consent") !== "on") return setMessage("연락처 전달에 동의해 주세요.");
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/public/partner-referrals", {
        method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store",
        body: JSON.stringify({ companyCode, membershipId: option.membershipId, region, idempotencyKey: key,
          storeName: String(data.get("storeName") ?? ""), phone: String(data.get("phone") ?? ""),
          consent: true, consentPolicyVersion: partnerConsentVersion }),
      });
      if (response.status === 202) { setMessage(`${option.partner}에 전달했습니다. 담당자가 연락드립니다.`); setOpen(false); return; }
      setMessage(response.status === 404 ? "지금은 상담을 받을 수 없습니다. 잠시 뒤 다시 시도해 주세요." : "매장 이름과 휴대폰 번호를 확인해 주세요.");
    } catch { setMessage("전달하지 못했습니다. 잠시 뒤 다시 시도해 주세요."); }
    finally { setBusy(false); }
  }
  return <div className="space-y-2">
    {!open ? <Button type="button" size={compact ? "touch" : "lg"} variant={compact ? "outline" : "default"} className="w-full" disabled={!companyCode}
      onClick={() => setOpen(true)}>{compact ? "상담 요청" : "상담 신청"}</Button> : <form className="space-y-2" onSubmit={send}>
      <label className="block text-[13px]">매장 이름<input className="maju-input block w-full" name="storeName" maxLength={80} required /></label>
      <label className="block text-[13px]">휴대폰 번호<input className="maju-input block w-full" name="phone" inputMode="tel" autoComplete="tel" required /></label>
      <label className="flex min-h-11 items-start gap-2 text-[13px]"><input className="mt-1" name="consent" type="checkbox" />
        <span>{option.partner}({label(option)})에 매장 이름과 휴대폰 번호를 상담 목적으로 전달하는 데 동의합니다.</span></label>
      <Button type="submit" size={compact ? "touch" : "lg"} className="w-full" disabled={busy}>{busy ? "전달 중" : "동의하고 상담 요청"}</Button>
    </form>}
    {message ? <p role="status" className="text-[13px]">{message}</p> : null}
  </div>;
}

/** 단가표 위쪽 한 줄: 제휴 혜택이 표 아래에 있어 안 보이던 문제(12/31 대표). 누르면 혜택 칸으로 내려간다. */
export function PublicPartnerMenuTeaser({ menu }: { menu: PublicPartnerMenu[] }) {
  const partners = new Set(menu.flatMap(entry => (entry.options ?? []).map(option => option.membershipId))).size;
  if (!partners) return null;
  return <Button type="button" size="touch" variant="outline" className="w-full justify-start gap-2 border-teal-200 bg-teal-50 text-left text-teal-900 print:hidden"
    onClick={() => document.getElementById("partner-benefits")?.scrollIntoView({ behavior: "smooth", block: "start" })}>
    <Gift aria-hidden className="size-5 shrink-0" />
    <span className="min-w-0 flex-1">우리 지역 제휴 혜택 {partners}곳 · 다른 분야 업체 상담 받기</span>
    <span aria-hidden>↓</span>
  </Button>;
}
