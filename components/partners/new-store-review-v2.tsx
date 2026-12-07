"use client";

import { useCallback, useEffect, useState } from "react";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/state";
import { fetchWithTimeout } from "@/lib/fetch-with-timeout";
import { elapsedLabel, firstOrderLinesText, matchChips, reviewFilterOf, type FirstOrderSummary, type ReviewFilter } from "../../domains/order/new-store-review";
import type { PendingStoreCustomerReview } from "@/lib/business-partner-new-stores";
import type { ReviewCandidate } from "@/lib/pricing/store-customer-review";

/** R32 FO-5 ③ 고객사 새 매장 첫 주문 확인(NEW_STORE_REVIEW_V2). 1280 이상은 목록+상세, 그 아래는 목록 → 상세 시트. */
const won = (value: number) => `${value.toLocaleString("ko-KR")}원`;
const chip = "rounded-md px-2 py-0.5 text-xs font-bold bg-teal-50 text-teal-700";

export function NewStoreReviewV2({ companyId = "" }: { companyId?: string }) {
  const [items, setItems] = useState<PendingStoreCustomerReview[]>([]);
  const [firstOrders, setFirstOrders] = useState<Record<string, FirstOrderSummary>>({});
  const [signups, setSignups] = useState<number | null>(null);
  const [filter, setFilter] = useState<ReviewFilter>("none");
  const [selected, setSelected] = useState<PendingStoreCustomerReview | null>(null);
  const [candidates, setCandidates] = useState<ReviewCandidate[]>([]);
  const [message, setMessage] = useState(""), [error, setError] = useState(""), [loading, setLoading] = useState(true), [busy, setBusy] = useState(false);
  const [now, setNow] = useState(0);

  const api = useCallback(async (body?: Record<string, unknown>) => {
    const response = await fetchWithTimeout(body ? "/api/business-partners/new-stores" : `/api/business-partners/new-stores?companyId=${encodeURIComponent(companyId)}`,
      body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ companyId: companyId || undefined, ...body }) } : { cache: "no-store" }, 12000);
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.message || "요청을 처리하지 못했습니다.");
    return payload;
  }, [companyId]);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const result = await api();
      setItems(result.items || []); setFirstOrders(result.firstOrders || {});
      setSignups(result.signupIncompleteAvailable === true ? (result.incompleteSignups || []).length : null);
      setNow(Date.now());
    } catch (caught) { setError(caught instanceof Error ? caught.message : "새 매장을 불러오지 못했습니다."); }
    finally { setLoading(false); }
  }, [api]);
  useEffect(() => { void load(); }, [load]);

  const open = async (item: PendingStoreCustomerReview) => {
    setError(""); setMessage(""); setSelected(item); setCandidates([]);
    try { setCandidates((await api({ action: "candidates", storeAccountId: item.storeAccountId })).candidates || []); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "매출처 후보를 불러오지 못했습니다."); }
  };
  const decide = async (action: "confirm_customer" | "link_customer", customerId?: string) => {
    if (!selected || busy) return;
    setBusy(true); setError("");
    try {
      await api({ action, customerId, storeAccountId: selected.storeAccountId });
      setMessage(action === "confirm_customer" ? "새 매출처로 확인했습니다. 접수 대기 주문을 받을 수 있어요." : "기존 매출처에 연결했습니다.");
      setSelected(null); setCandidates([]); await load();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "새 매장을 처리하지 못했습니다."); }
    finally { setBusy(false); }
  };

  const needs = items.filter((item) => item.storeAccountId in firstOrders).length;
  const steps: Array<{ key: ReviewFilter; label: string; count: number; hot?: boolean }> = [
    ...(signups !== null ? [{ key: "signup" as const, label: "가입 시작", count: signups }] : []),
    { key: "registered", label: "매장 등록", count: items.length - needs },
    { key: "needs", label: "확인 필요", count: needs, hot: true },
  ];
  const shown = filter === "signup" ? [] : reviewFilterOf(items, firstOrders, filter);
  const order = selected ? firstOrders[selected.storeAccountId] : undefined;

  return <section className="space-y-5" aria-label="새 매장 확인">
    <div><h2 className="text-2xl font-extrabold tracking-tight">새 매장 확인</h2><p className="mt-1 text-sm text-slate-600">단가표를 받고 가입한 매장이에요. 첫 주문 전에 거래처를 확인해 주세요.</p></div>
    <p className="text-xs text-slate-500">출입 비밀번호는 이 확인 목록에 포함되지 않습니다.</p>
    <ol aria-label="진행 단계" className="m-0 grid list-none gap-2 p-0" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
      {steps.map((step) => <li key={step.key}><button aria-pressed={filter === step.key} className={`w-full rounded-xl p-3 text-left ${filter === step.key ? (step.hot ? "border-2 border-orange-500 bg-orange-50" : "border-2 border-slate-900 bg-white") : "border border-slate-200 bg-white"}`}
        onClick={() => setFilter(filter === step.key ? "none" : step.key)} type="button">
        <p className={`text-xs ${step.hot ? "font-bold text-orange-800" : "text-slate-500"}`}>{step.label}</p>
        <p className={`mt-0.5 text-[22px] font-extrabold ${step.hot ? "text-orange-800" : ""}`}>{step.count}</p></button></li>)}
    </ol>
    {message && <p className="rounded-lg bg-teal-50 p-3 text-sm text-teal-800" role="status">{message}</p>}
    {loading ? <LoadingState bare label="새 매장을 불러오는 중입니다..." /> : null}
    {!loading && error ? <ErrorState bare message={error} onRetry={() => void load()} /> : null}
    {!loading && !error && filter === "signup" ? <EmptyState bare message="가입을 시작하고 매장 등록을 기다리는 점주 목록은 아직 준비 중입니다." /> : null}
    {!loading && !error && filter !== "signup" && !shown.length ? <EmptyState bare message="확인할 새 매장이 없습니다." /> : null}
    {!loading && !error && filter !== "signup" && shown.length ? <div className="flex gap-4">
      <ul aria-label="새 매장 목록" className="m-0 flex w-full list-none flex-col gap-2 p-0 xl:w-[360px] xl:flex-none">
        {shown.map((item) => {
          const first = firstOrders[item.storeAccountId];
          return <li key={item.storeAccountId}><button aria-pressed={selected?.storeAccountId === item.storeAccountId} className={`flex w-full flex-col gap-1.5 rounded-[14px] bg-white p-3.5 text-left ${selected?.storeAccountId === item.storeAccountId ? "border-2 border-teal-700" : "border border-slate-200"}`} onClick={() => void open(item)} type="button">
            <span className="flex items-center justify-between gap-2"><span className="text-base font-extrabold">{item.name}</span>
              <span className={`rounded-full px-2 py-[3px] text-xs font-bold ${first ? "bg-orange-100 text-orange-800" : "bg-slate-100 text-slate-700"}`}>{first ? "첫 주문 들어옴" : "매장 등록 완료"}</span></span>
            <span className="text-[13px] text-slate-600">{item.address || "주소 없음"}</span>
            {first && <span className="text-xs font-bold text-orange-800">{elapsedLabel(first.submittedAt, now)} 주문 · {first.itemCount}개 품목 · 접수 대기</span>}
          </button></li>;
        })}
      </ul>
      {selected ? <section aria-label={`${selected.name} 확인`} className="fixed inset-0 z-40 flex-1 overflow-y-auto bg-white p-5 xl:static xl:z-auto xl:rounded-2xl xl:border xl:border-slate-200 xl:p-6">
        <div className="flex flex-col gap-4">
          <button className="flex h-10 w-fit items-center rounded-[10px] bg-slate-100 px-3 text-sm font-bold text-slate-700 xl:hidden" onClick={() => { setSelected(null); setCandidates([]); }} type="button">← 목록</button>
          <div><h3 className="text-xl font-extrabold">{selected.name}</h3>
            <p className="mt-1 text-sm text-slate-600">{selected.address || "주소 없음"}{selected.businessNumber ? ` · 사업자번호 ${selected.businessNumber}` : ""}</p></div>
          {order && <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-4 py-3.5">
            <div className="min-w-0"><p className="text-xs text-slate-500">첫 주문</p><p className="mt-0.5 text-[15px] font-bold">{firstOrderLinesText(order.lines, order.itemCount)}</p></div>
            <p className="flex-none text-lg font-extrabold">{order.total === null ? "시가 포함" : won(order.total)}</p></div>}
          <div className="flex flex-col gap-2.5"><h4 className="text-[15px] font-extrabold">이미 거래 중인 곳인가요?</h4>
            {!candidates.length ? <p className="text-sm text-slate-600">일치하는 기존 매출처 후보가 없습니다.</p> : candidates.map((candidate) =>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 px-4 py-3.5" key={candidate.customerId}>
                <div><p className="text-[15px] font-bold">{candidate.name}{candidate.address ? ` · ${candidate.address}` : ""}</p>
                  <p className="mt-1.5 flex flex-wrap gap-1.5">{matchChips(candidate.reason).map((text) => <span className={chip} key={text}>{text}</span>)}</p></div>
                <button className="h-11 rounded-[10px] border border-teal-700 bg-white px-4 text-sm font-bold text-teal-700 disabled:opacity-50" disabled={busy} onClick={() => void decide("link_customer", candidate.customerId)} type="button">이 매출처에 연결</button>
              </div>)}
          </div>
          {error && <p className="text-sm font-semibold text-red-700" role="alert">{error}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-2.5 border-t border-slate-200 pt-4">
            <p className="mr-auto text-xs text-slate-500">확인 전까지 주문은 접수 대기로 남아요</p>
            <button className="h-12 rounded-xl border border-slate-200 bg-white px-[18px] text-[15px] font-bold text-slate-700" onClick={() => { setSelected(null); setCandidates([]); }} type="button">나중에</button>
            <button className="h-12 rounded-xl bg-teal-700 px-[22px] text-[15px] font-extrabold text-white disabled:opacity-50" disabled={busy} onClick={() => void decide("confirm_customer")} type="button">새 매출처로 확인하고 주문 받기</button>
          </div>
        </div>
      </section> : <p className="hidden flex-1 items-center justify-center rounded-2xl border border-dashed border-slate-300 text-sm text-slate-500 xl:flex">왼쪽에서 매장을 골라 확인해 주세요.</p>}
    </div> : null}
  </section>;
}
