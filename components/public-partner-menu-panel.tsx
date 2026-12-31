"use client";

import { useState } from "react";
import { Gift } from "lucide-react";
import { publicCategories, type PublicPartnerMenu } from "@/domains/partner/public-menu";
import { Button } from "./ui/button";

/** 시군구는 이 화면에서만 선택한다. 연락 동의와 대상 회사 전달은 별도 절차다. */
export function PublicPartnerMenuPanel({ menu, contact }: { menu: PublicPartnerMenu[]; contact: boolean }) {
  const [region, setRegion] = useState("");
  const selected = menu.find(entry => entry.region === region);
  return <section aria-label="지역 제휴 혜택" className="my-4 space-y-3 rounded-lg border border-slate-200 bg-white p-4 print:hidden">
    <h2 className="flex items-center gap-2 font-bold"><Gift aria-hidden className="size-5" />제휴 혜택</h2>
    <label className="block text-[15px]">매장이 있는 시도와 시군구
      <select className="mt-1 min-h-12 w-full rounded-md border border-slate-300 bg-white px-3"
        value={region} onChange={event => setRegion(event.target.value)}>
        <option value="">지역을 선택해 주세요</option>
        {menu.map(entry => <option key={entry.region} value={entry.region}>{entry.region}</option>)}
      </select>
    </label>
    {selected ? <ul className="grid gap-2 sm:grid-cols-2" aria-label="선택 지역 혜택">
      {selected.categories.map(category => <li key={category} className="rounded-md border border-slate-200 p-3">
        <strong className="text-[15px]">{category === "ads" ? "광고" : publicCategories[category] + " 혜택"}</strong>
        <p className="text-[13px] text-slate-600">{category === "ads" ? "전국 제휴 광고" : selected.region + " 참여 분야"}</p>
      </li>)}
    </ul> : contact && <Button type="button" size="touch" variant="outline" className="w-full"
      onClick={() => document.getElementById("qr-store-contact")?.scrollIntoView({ block: "center" })}>상담 요청</Button>}
  </section>;
}
