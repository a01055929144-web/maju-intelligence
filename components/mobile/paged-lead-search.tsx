"use client";

import { useEffect, useState } from "react";
import { BottomSheet } from "@/components/ui/mobile/bottom-sheet";
import { MobileButton } from "@/components/ui/mobile/mobile-button";
import { mobileLeadScopeParams } from "@/components/mobile/mobile-lead-cache";
import { normalizeLeadServerSearch } from "@/domains/lead/lead-search";
import { LEAD_WORKFLOW_TABS } from "@/domains/lead/workflow-tab";
import type { PermitLeadItem } from "@/lib/store";

const pageSize = 50;

export function PagedLeadSearch({ scope, initialQuery, onOpen }: {
  scope: { region: string; industry: string };
  initialQuery: string;
  onOpen: (lead: PermitLeadItem) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(initialQuery);
  const [workflow, setWorkflow] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<{ leads: PermitLeadItem[]; total: number } | null>();
  const search = normalizeLeadServerSearch(query);
  const invalid = Boolean(query.trim() && !search);
  const params = mobileLeadScopeParams(scope);
  if (workflow) params.set("workflow", workflow);
  if (search) params.set("q", search);
  params.set("pageSize", String(pageSize));
  params.set("page", String(page));
  const key = params.toString();

  useEffect(() => {
    if (!open || invalid) return;
    const controller = new AbortController();
    const timeout = setTimeout(async () => {
      try {
        const response = await fetch("/api/leads/permits?" + key, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error();
        const payload = await response.json();
        if (!controller.signal.aborted) setResult(payload);
      } catch {
        if (!controller.signal.aborted) setResult(null);
      }
    }, search ? 300 : 0);
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [open, key, invalid, search]);

  function changePage(next: number) {
    setResult(undefined);
    setPage(next);
  }

  return <>
    <MobileButton type="button" variant="secondary" size="sm" onClick={() => {
      setQuery(initialQuery);
      setWorkflow("");
      changePage(1);
      setOpen(true);
    }}>전체 목록 검색</MobileButton>
    {open && <BottomSheet title="전체 목록 검색" height="large" onClose={() => setOpen(false)}>
      <p className="mobile-muted mb-2 text-sm">{scope.region || "전체 지역"} · {scope.industry || "전체 업종"} 기준입니다. 목록의 다른 필터는 적용하지 않습니다.</p>
      <input className="mobile-input min-h-11 w-full rounded-lg border px-3" aria-label="전체 리드 상호 또는 전화 검색" placeholder="상호 또는 전화 끝 4자리" value={query}
        onChange={event => {
          const value = event.target.value;
          if (normalizeLeadServerSearch(value) !== search || Boolean(value.trim()) !== Boolean(query.trim())) changePage(1);
          setQuery(value);
        }} />
      <select className="mobile-input my-2 min-h-11 w-full rounded-lg border px-3" aria-label="영업 단계" value={workflow}
        onChange={event => { setWorkflow(event.target.value); changePage(1); }}>
        <option value="">전체 단계</option>
        {LEAD_WORKFLOW_TABS.map(tab => <option key={tab.id} value={tab.id}>{tab.label}</option>)}
      </select>
      {invalid ? <p>검색어를 두 글자 이상 입력하세요.</p> : result === null ? (
        <p role="alert">목록을 불러오지 못했습니다. 검색창을 닫고 다시 열어 주세요.</p>
      ) : !result ? <p role="status">목록을 불러오는 중입니다.</p> : <>
        <nav className="flex flex-wrap items-center justify-between gap-1" aria-label="리드 검색 페이지">
          <MobileButton type="button" size="sm" variant="secondary" disabled={page <= 1} onClick={() => changePage(page - 1)}>이전</MobileButton>
          <span className="text-sm" role="status">{page}쪽 · 총 {result.total.toLocaleString("ko-KR")}곳</span>
          <MobileButton type="button" size="sm" variant="secondary" disabled={page * pageSize >= result.total} onClick={() => changePage(page + 1)}>다음</MobileButton>
        </nav>
        {!result.leads.length && <p className="py-3">이 페이지에 표시할 리드가 없습니다.</p>}
        <ul className="divide-y">
          {result.leads.map(lead => <li key={lead.id} className="py-1">
            <MobileButton type="button" variant="secondary" className="w-full min-w-0 justify-start text-left" onClick={() => { setOpen(false); onOpen(lead); }}>
              <span className="min-w-0 break-all">{lead.businessName}<span className="mobile-muted block text-xs">{lead.address || "주소 미확인"}</span></span>
            </MobileButton>
          </li>)}
        </ul>
      </>}
    </BottomSheet>}
  </>;
}
