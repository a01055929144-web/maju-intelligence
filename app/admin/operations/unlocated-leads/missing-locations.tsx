"use client";

import { ArrowLeft, ChevronLeft, ChevronRight, Pencil, RefreshCw, Save, Search, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/state";
import { StatusBadge } from "@/components/ui/status-badge";

const endpoint = "/api/admin/leads/fix-address";
const labels = { waiting: "대기", failed: "위치 찾기 실패", retrying: "다시 찾는 중" };
type Lead = { leadId: string; businessName: string | null; address: string; status: keyof typeof labels; revision: string };
type Result = {
  companies: { companyId: string; companyName: string; count: number }[];
  items: Lead[];
  total: number;
  page: number;
  pageSize: number;
};

export function MissingLocations() {
  const [companyId, setCompanyId] = useState("");
  const [emptyOnly, setEmptyOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Result>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [saving, setSaving] = useState("");
  const [edit, setEdit] = useState<{ leadId: string; address: string }>();

  const load = useCallback(async (company: string, next: number, empty: boolean) => {
    setSelected([]);
    setData(undefined);
    setError("");
    setEdit(undefined);
    setEmptyOnly(empty);
    setCompanyId(company);
    setPage(next);
    const params = new URLSearchParams();
    if (company) {
      params.set("companyId", company);
      params.set("page", String(next));
    }
    if (empty) params.set("group", "empty");
    const query = params.size ? "?" + params : "";
    try {
      const response = await fetch(endpoint + query, { cache: "no-store" });
      if (response.status === 401 || response.status === 403) {
        setError("관리자 로그인을 확인해 주세요.");
        return;
      }
      if (!response.ok) throw new Error();
      const result: Result = await response.json();
      setData(result);
    } catch {
      setError("목록을 불러오지 못했습니다.");
    }
  }, []);

  useEffect(() => {
    void load("", 1, false);
  }, [load]);

  function requestLocation(item: Lead, address?: string, immediate = false) {
    return fetch(endpoint, {
      method: address ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ companyId, leadId: item.leadId, revision: item.revision, address, immediate: address ? immediate : undefined })
    });
  }

  const eligible = data?.items.filter(item => item.status !== "retrying" && item.address.trim()) ?? [];
  const targets = eligible.filter(item => selected.includes(item.leadId));

  async function retrySelected() {
    if (!data || saving || edit || !targets.length) return;
    let resolved = 0;
    let attempted = 0;
    let changed = 0;
    setNotice("");
    try {
      for (const item of targets) {
        setSaving(item.leadId);
        const response = await requestLocation(item);
        if (response.status === 401 || response.status === 403) {
          setSaving("");
          setData(undefined);
          setSelected([]);
          setError("관리자 로그인을 확인해 주세요.");
          return;
        }
        if (response.status === 404 || response.status === 409) changed++;
        else if (response.ok) {
          const { status } = await response.json();
          if (status === "resolved") resolved++;
          else if (status !== "failed") break;
        } else if (response.status !== 422) break;
        attempted++;
      }
      const remaining = targets.length - attempted;
      setNotice(`위치 확인 ${resolved}건 · 찾지 못함 ${attempted - resolved - changed}건 · 대상 변경 ${changed}건` +
        (remaining ? ` · 결과 미확인 ${remaining}건. 목록을 확인해 주세요.` : ""));
    } catch {
      setNotice(`위치 확인 ${resolved}건 · 통신 오류로 중단했습니다. 최신 목록을 확인해 주세요.`);
    }
    const lastPage = Math.max(1, Math.ceil((data.total - resolved) / data.pageSize));
    await load(companyId, Math.min(page, lastPage), emptyOnly);
    setSaving("");
  }

  async function locate(item: Lead, immediate = false) {
    if (saving || !data) return;
    const address = edit?.address.trim();
    setSaving(item.leadId);
    setNotice("");
    try {
      const response = await requestLocation(item, address, immediate);
      if (response.status === 401 || response.status === 403) {
        setData(undefined);
        setEdit(undefined);
        setError("관리자 로그인을 확인해 주세요.");
        return;
      }
      if (response.status === 404 || response.status === 409) {
        setNotice("대상이 바뀌었습니다. 최신 목록을 확인하세요.");
        await load(companyId, 1, emptyOnly);
        return;
      }
      if (response.status === 422) {
        setNotice("주소를 확인해 주세요.");
        return;
      }
      if (!response.ok) throw new Error();
      const { status, revision }: { status: "saved" | "resolved" | "retrying" | "failed"; revision: string } = await response.json();
      if (status === "saved" || status === "resolved") {
        setNotice(status === "saved" ? "주소를 저장했습니다. 다음 회차에 위치를 찾습니다." : "위치를 찾았습니다.");
        await load(companyId, status === "resolved" && data.items.length === 1 && page > 1 ? page - 1 : page, emptyOnly);
        return;
      }
      setData({ ...data, items: data.items.map(row => row.leadId === item.leadId ? { ...row, status, revision } : row) });
      setNotice(status === "failed" ? "위치를 찾지 못했습니다. 원래 주소를 유지합니다." : "다시 찾는 중입니다. 잠시 후 새로고침하세요.");
    } catch {
      setNotice("결과를 확인할 수 없습니다. 목록을 새로고침하세요.");
    } finally {
      setSaving("");
    }
  }

  const company = data?.companies.find(row => row.companyId === companyId);
  const locked = !!saving || !!edit;
  return (
    <section className="mx-auto max-w-5xl space-y-4 px-4 py-4 text-base">
      <Link href="/admin" className={buttonClass({ variant: "ghost", size: "touch" })}>
        <ArrowLeft aria-hidden size={18} /> 관리자 홈
      </Link>
      {notice && <p role="status" className="text-sm font-semibold">{notice}</p>}
      {error ? <ErrorState message={error} onRetry={() => load(companyId, page, emptyOnly)} /> : !data ? <LoadingState /> : (
        <>
          <div className="flex gap-2" role="group" aria-label="주소 구분">
            <Button size="touch" variant={emptyOnly ? "outline" : "default"} aria-pressed={!emptyOnly} disabled={locked} onClick={() => { setNotice(""); void load(companyId, 1, false); }}>
              <Search aria-hidden size={18} /> 전체
            </Button>
            <Button size="touch" variant={emptyOnly ? "default" : "outline"} aria-pressed={emptyOnly} disabled={locked} onClick={() => { setNotice(""); void load(companyId, 1, true); }}>
              <Pencil aria-hidden size={18} /> 주소 없음
            </Button>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="grid min-w-0 flex-1 gap-1 text-sm font-semibold">
              회사별 미확인 건수
              <select className="maju-input min-h-12 w-full min-w-0 text-base" value={companyId} disabled={locked}
                onChange={event => { setNotice(""); void load(event.target.value, 1, emptyOnly); }}>
                <option value="">회사 선택</option>
                {data.companies.map(row => <option key={row.companyId} value={row.companyId}>{row.companyName} · {row.count}건</option>)}
              </select>
            </label>
            <Button size="lg" variant="outline" disabled={locked} onClick={() => { setNotice(""); void load(companyId, page, emptyOnly); }}>
              <RefreshCw aria-hidden size={18} /> 새로고침
            </Button>
          </div>
          {!companyId ? <EmptyState message={data.companies.length ? "회사를 고르면 주소가 표시됩니다." : "확인할 주소가 없습니다."} /> : (
            <Card>
              <CardContent className="space-y-3 p-4">
                <h2 className="break-words font-bold">{company?.companyName || "선택한 회사"} · {emptyOnly ? "주소 없음" : "전체"} · {data.total}건</h2>
                {eligible.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex min-h-11 items-center gap-2 text-sm">
                      <input type="checkbox" className="size-5" disabled={locked} checked={targets.length === eligible.length}
                        onChange={event => setSelected(event.target.checked ? eligible.map(item => item.leadId) : [])} />
                      이 페이지 전체 선택
                    </label>
                    <Button size="touch" disabled={locked || !targets.length} onClick={retrySelected}>
                      <RefreshCw aria-hidden size={18} /> 선택 {targets.length}건 다시 찾기
                    </Button>
                  </div>
                )}
                {!data.items.length && <EmptyState message="확인할 주소가 없습니다." />}
                <ul className="divide-y">
                  {data.items.map(item => {
                    const editing = edit?.leadId === item.leadId;
                    const busy = !!saving || item.status === "retrying";
                    return (
                      <li key={item.leadId} className="space-y-3 py-4">
                        <div className="flex items-center gap-2">
                          <input type="checkbox" className="size-5 shrink-0" aria-label={`${item.businessName || "상호 없음"} 선택`} disabled={locked || !item.address.trim() || item.status === "retrying"}
                            checked={selected.includes(item.leadId)} onChange={event => setSelected(event.target.checked
                              ? [...selected, item.leadId] : selected.filter(id => id !== item.leadId))} />
                          <h3 className="break-all font-bold">{item.businessName || "상호 없음"} · {company?.companyName}</h3>
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                          <StatusBadge className="text-[13px]" tone={item.status === "failed" ? "danger" : item.status === "retrying" ? "active" : "warning"}>{labels[item.status]}</StatusBadge>
                          <p className="min-w-0 flex-1 break-all">{item.address || "주소 없음 · 주소를 입력하세요"}</p>
                        </div>
                        {editing ? (
                          <form className="grid gap-2" onSubmit={event => { event.preventDefault(); void locate(item); }}>
                            <label className="grid gap-1 text-sm font-semibold">새 주소
                              <input className="maju-input min-h-12 w-full min-w-0 text-base" required maxLength={200} autoComplete="off" disabled={busy}
                                value={edit.address} onChange={event => setEdit({ leadId: item.leadId, address: event.target.value })} />
                            </label>
                            <p className="text-sm">저장하면 이전 좌표와 행정동을 지우고 다음 회차에 다시 찾습니다.</p>
                            <div className="flex flex-wrap gap-2">
                              <Button size="touch" type="button" variant="outline" disabled={!!saving} onClick={() => { setEdit(undefined); setNotice(""); }}><X aria-hidden size={18} /> 취소</Button>
                              <Button size="touch" type="submit" disabled={busy || !edit.address.trim() || edit.address.trim() === item.address.trim()}>
                                <Save aria-hidden size={18} /> 저장
                              </Button>
                              <Button size="touch" type="button" variant="outline" disabled={busy || !edit.address.trim()} onClick={() => locate(item, true)}>
                                <Search aria-hidden size={18} /> {saving === item.leadId ? "확인 중" : "지금 찾기"}
                              </Button>
                            </div>
                          </form>
                        ) : item.status !== "retrying" && (
                          <div className="flex flex-wrap gap-2">
                            <Button size="touch" variant="outline" disabled={locked} onClick={() => { setNotice(""); setEdit({ leadId: item.leadId, address: item.address }); }}><Pencil aria-hidden size={18} /> 주소 고치기</Button>
                            <Button size="touch" variant="outline" disabled={locked || !item.address.trim()} onClick={() => locate(item)}><RefreshCw aria-hidden size={18} /> {saving === item.leadId ? "찾는 중" : "다시 찾기"}</Button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {data.total > data.pageSize && (
                  <nav aria-label="주소 목록" className="flex items-center justify-between">
                    <Button size="touch" variant="outline" disabled={locked || page === 1} onClick={() => load(companyId, page - 1, emptyOnly)}><ChevronLeft aria-hidden size={18} /> 이전</Button>
                    {page} / {Math.ceil(data.total / data.pageSize)}
                    <Button size="touch" variant="outline" disabled={locked || page * data.pageSize >= data.total} onClick={() => load(companyId, page + 1, emptyOnly)}>다음 <ChevronRight aria-hidden size={18} /></Button>
                  </nav>
                )}
              </CardContent>
            </Card>
          )}
        </>
      )}
    </section>
  );
}
