"use client";

import Link from "next/link";
import { useState } from "react";
import { SearchInput } from "@/components/ui/search-input";
import { MobileChip } from "@/components/ui/mobile/mobile-button";

export function FieldTargetPicker({ leads, targets }: { leads: boolean; targets: { id: string; name: string }[] | null }) {
  const [query, setQuery] = useState("");
  const rows = targets?.filter(row => row.name?.toLowerCase().includes(query.trim().toLowerCase()));
  return <main className="mobile-shell mx-auto min-h-dvh max-w-md space-y-3 p-4">
    <Link className="mobile-accent inline-flex min-h-11 items-center" href="/mobile/field">돌아가기</Link>
    <h1 className="text-xl font-bold">촬영 매장 선택</h1>
    <p className="mobile-muted text-[13px]">{leads ? "오늘 배정된 리드" : "오늘 배정된 배송 매장"}</p>
    <SearchInput aria-label="매장 검색" className="min-h-11 w-full" onChange={setQuery} placeholder="매장명 검색" value={query} />
    <p role="status" className="text-[13px]">{rows ? `검색 결과 ${rows.length}곳` : "배정 목록을 불러오지 못했습니다."}</p>
    {query && <MobileChip onClick={() => setQuery("")}>검색 지우기</MobileChip>}
    {rows?.map(row => <Link className="mobile-card flex min-h-14 items-center justify-between gap-2 rounded-lg border p-3 text-[15px]" key={row.id} prefetch={false} href={`/mobile/field?${leads ? "leadId" : "customerId"}=${encodeURIComponent(row.id)}`}>
      <span className="min-w-0 break-all">{row.name}</span><span className="mobile-accent shrink-0 font-bold">선택</span>
    </Link>)}
  </main>;
}
