"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/state";
import { fetchWithTimeout } from "@/lib/fetch-with-timeout";
import { elapsedLabel, firstOrderLinesText, matchChips, reviewFilterOf, type FirstOrderSummary, type ReviewFilter } from "../../domains/order/new-store-review";
import { PriceSheetAssign, type PriceSheetTarget } from "@/components/partners/price-sheet-assign";
import { confirmNewStore } from "@/application/partners/new-store-confirm";
import type { PendingStoreCustomerReview } from "@/lib/business-partner-new-stores";
import type { ReviewCandidate } from "@/lib/pricing/store-customer-review";

/** R32 FO-5 ③ 고객사 새 매장 첫 주문 확인(NEW_STORE_REVIEW_V2). 1280 이상은 목록+상세, 그 아래는 목록 → 상세 시트. */
const won = (value: number) => `${value.toLocaleString("ko-KR")}원`;

export function NewStoreReviewV2({ companyId = "" }: { companyId?: string }) {
  const [items, setItems] = useState<PendingStoreCustomerReview[]>([]);
  const [firstOrders, setFirstOrders] = useState<Record<string, FirstOrderSummary>>({});
  const [signups, setSignups] = useState<number | null>(null);
  const [filter, setFilter] = useState<ReviewFilter>("none");
  const [selected, setSelected] = useState<PendingStoreCustomerReview | null>(null);
  const [candidates, setCandidates] = useState<ReviewCandidate[]>([]);
  const [message, setMessage] = useState(""), [error, setError] = useState(""), [loading, setLoading] = useState(true), [busy, setBusy] = useState(false);
  const [now, setNow] = useState(0);
  const [vehicles, setVehicles] = useState<string[]>([]), [vehicle, setVehicle] = useState("");
  const [terms, setTerms] = useState<Array<{ id: string; label: string; hidden: boolean }>>([]), [termId, setTermId] = useState("");
  const [sheets, setSheets] = useState<Array<{ id: string; title: string }>>([]), [sheetId, setSheetId] = useState("");
  const [assignTarget, setAssignTarget] = useState<PriceSheetTarget | null>(null);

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
  // 등록된 호차가 없거나 읽지 못하면 배송 코스 칸을 숨긴다.
  useEffect(() => {
    fetchWithTimeout(`/api/delivery-vehicle-master?companyId=${encodeURIComponent(companyId)}`, { cache: "no-store" }, 12000)
      .then((response) => response.ok ? response.json() : null)
      .then((payload) => setVehicles((payload?.vehicles ?? []).filter((item: { status: string }) => item.status === "active").map((item: { name: string }) => item.name)))
      .catch(() => setVehicles([]));
  }, [companyId]);

  // 결제 조건도 읽지 못하면 칸을 숨긴다.
  useEffect(() => {
    fetchWithTimeout(`/api/payment-terms?companyId=${encodeURIComponent(companyId)}`, { cache: "no-store" }, 12000)
      .then((response) => response.ok ? response.json() : null)
      .then((payload) => setTerms((payload?.terms ?? []).filter((item: { hidden: boolean }) => !item.hidden)))
      .catch(() => setTerms([]));
  }, [companyId]);

  // 대표·관리자가 아니면 403이라 칸이 보이지 않는다.
  useEffect(() => {
    fetchWithTimeout(`/api/customers/price-sheet?companyId=${encodeURIComponent(companyId)}`, { cache: "no-store" }, 12000)
      .then((response) => response.ok ? response.json() : null)
      .then((payload) => setSheets(payload?.sheets ?? []))
      .catch(() => setSheets([]));
  }, [companyId]);

  const open = async (item: PendingStoreCustomerReview) => {
    setError(""); setMessage(""); setSelected(item); setCandidates([]); setVehicle(""); setTermId(""); setSheetId(""); setAssignTarget(null);
    try { setCandidates((await api({ action: "candidates", storeAccountId: item.storeAccountId })).candidates || []); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "매출처 후보를 불러오지 못했습니다."); }
  };
  const decide = async (action: "confirm_customer" | "link_customer", customerId?: string) => {
    if (!selected || busy) return;
    setBusy(true); setError("");
    try {
      if (action === "link_customer") { await api({ action, customerId, storeAccountId: selected.storeAccountId }); setMessage("기존 매출처에 연결했습니다."); }
      else {
        let customerId = "";
        setMessage(await confirmNewStore(async (url, body) => {
        const response = await fetchWithTimeout(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }, 12000);
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.message || "요청을 처리하지 못했습니다.");
        customerId ||= payload.customerId || "";
        return payload;
      }, { companyId: companyId || undefined, storeAccountId: selected.storeAccountId, vehicle, paymentTermId: termId }));
        const sheet = sheets.find((item) => item.id === sheetId);
        if (sheet && customerId) setAssignTarget({ customerId, documentId: sheet.id, storeName: selected.name, title: sheet.title });
      }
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

  const close = () => { setSelected(null); setCandidates([]); };
  return <section className="space-y-6" aria-label="새 매장 확인">
    {/* 제목줄은 셸(CustomerAppShell)이 그린다 */}
    <p className="text-sm text-slate-600">단가표를 받고 가입한 매장이에요. 첫 주문 전에 거래처를 확인해 주세요. 출입 비밀번호는 이 목록에 포함되지 않습니다.</p>
    <ol aria-label="진행 단계" className="m-0 grid list-none gap-2 p-0" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
      {steps.map((step) => <li key={step.key}><Button aria-pressed={filter === step.key} className="h-auto w-full flex-col items-start gap-1 rounded-lg p-3 sm:h-auto" onClick={() => setFilter(filter === step.key ? "none" : step.key)} type="button" variant="outline">
        <span className={`text-xs ${step.hot ? "text-amber-800" : "text-slate-500"}`}>{step.label}</span>
        <span className={`text-xl font-bold tabular-nums ${step.hot ? "text-amber-800" : ""}`}>{step.count}</span></Button></li>)}
    </ol>
    {message && <p className="rounded-lg border border-teal-200 bg-teal-50 p-3 text-sm text-teal-800" role="status">{message}</p>}
    {assignTarget && <PriceSheetAssign companyId={companyId} key={assignTarget.customerId} target={assignTarget} />}
    {loading ? <LoadingState bare label="새 매장을 불러오는 중입니다..." /> : null}
    {!loading && error && !selected ? <ErrorState bare message={error} onRetry={() => void load()} /> : null}
    {!loading && filter === "signup" ? <EmptyState bare message="가입을 시작하고 매장 등록을 기다리는 점주 목록은 아직 준비 중입니다." /> : null}
    {!loading && !error && filter !== "signup" && !shown.length ? <EmptyState bare message="확인할 새 매장이 없습니다." /> : null}
    {!loading && filter !== "signup" && shown.length ? <div className="flex gap-4">
      <ul aria-label="새 매장 목록" className="m-0 flex w-full list-none flex-col gap-2 p-0 xl:w-96 xl:flex-none">
        {shown.map((item) => {
          const first = firstOrders[item.storeAccountId];
          return <li key={item.storeAccountId}><Button aria-pressed={selected?.storeAccountId === item.storeAccountId} className="h-auto w-full flex-col items-stretch gap-2 rounded-lg p-3 text-left sm:h-auto" onClick={() => void open(item)} type="button" variant="outline">
            <span className="flex items-center justify-between gap-2"><span className="text-base font-semibold text-slate-900">{item.name}</span>
              <StatusBadge tone={first ? "warning" : "neutral"}>{first ? "첫 주문 들어옴" : "매장 등록 완료"}</StatusBadge></span>
            <span className="text-xs font-normal text-slate-600">{item.address || "주소 없음"}</span>
            {first && <span className="text-xs text-amber-800">{elapsedLabel(first.submittedAt, now)} 주문 · {first.itemCount}개 품목 · 접수 대기</span>}
          </Button></li>;
        })}
      </ul>
      {selected ? <section aria-label={`${selected.name} 확인`} className="fixed inset-0 z-40 flex-1 overflow-y-auto bg-white p-4 xl:static xl:z-auto xl:rounded-lg xl:border xl:border-slate-200">
        <div className="flex flex-col gap-4">
          <Button className="w-fit xl:hidden" onClick={close} type="button" variant="ghost">← 목록</Button>
          <div><h2 className="text-xl font-bold">{selected.name}</h2>
            <p className="mt-1 text-sm text-slate-600">{selected.address || "주소 없음"}{selected.businessNumber ? ` · 사업자번호 ${selected.businessNumber}` : ""}</p></div>
          {order && <div className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 p-3">
            <div className="min-w-0"><p className="text-xs text-slate-500">첫 주문</p><p className="mt-1 text-sm font-semibold">{firstOrderLinesText(order.lines, order.itemCount)}</p></div>
            <p className="flex-none text-base font-bold tabular-nums">{order.total === null ? "시가 포함" : won(order.total)}</p></div>}
          <div className="flex flex-col gap-2"><h3 className="text-base font-semibold">이미 거래 중인 곳인가요?</h3>
            {!candidates.length ? <p className="text-sm text-slate-600">일치하는 기존 매출처 후보가 없습니다.</p> : candidates.map((candidate) =>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3" key={candidate.customerId}>
                <div><p className="text-sm font-semibold">{candidate.name}{candidate.address ? ` · ${candidate.address}` : ""}</p>
                  <p className="mt-2 flex flex-wrap gap-2">{matchChips(candidate.reason).map((text) => <StatusBadge key={text} tone="active">{text}</StatusBadge>)}</p></div>
                <Button disabled={busy} onClick={() => void decide("link_customer", candidate.customerId)} type="button" variant="outline">이 매출처에 연결</Button>
              </div>)}
          </div>
          {vehicles.length > 0 && <label className="flex max-w-xs flex-col gap-1 text-xs font-medium text-slate-600">배송 코스 (새 매출처로 확인할 때 저장)
            <select className="maju-input" disabled={busy} onChange={(event) => setVehicle(event.target.value)} value={vehicle}>
              <option value="">나중에 정하기</option>
              {vehicles.map((name) => <option key={name} value={name}>{name}</option>)}
            </select></label>}
          {terms.length > 0 && <label className="flex max-w-xs flex-col gap-1 text-xs font-medium text-slate-600">결제 조건 (새 매출처로 확인할 때 저장)
            <select className="maju-input" disabled={busy} onChange={(event) => setTermId(event.target.value)} value={termId}>
              <option value="">나중에 정하기</option>
              {terms.map((term) => <option key={term.id} value={term.id}>{term.label}</option>)}
            </select></label>}
          {sheets.length > 0 && <label className="flex max-w-xs flex-col gap-1 text-xs font-medium text-slate-600">적용 단가표 (새 매출처로 확인한 뒤 지정)
            <select className="maju-input" disabled={busy} onChange={(event) => setSheetId(event.target.value)} value={sheetId}>
              <option value="">지정하지 않기</option>
              {sheets.map((sheet) => <option key={sheet.id} value={sheet.id}>{sheet.title}</option>)}
            </select></label>}
          {error && <p className="text-sm font-semibold text-rose-700" role="alert">{error}</p>}
          <div className="mt-2 flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-4">
            <p className="mr-auto text-xs text-slate-500">확인 전까지 주문은 접수 대기로 남아요</p>
            <Button onClick={close} type="button" variant="outline">나중에</Button>
            <Button disabled={busy} onClick={() => void decide("confirm_customer")} type="button">새 매출처로 확인하고 주문 받기</Button>
          </div>
        </div>
      </section> : <p className="hidden flex-1 items-center justify-center rounded-lg border border-dashed border-slate-300 text-sm text-slate-500 xl:flex">왼쪽에서 매장을 골라 확인해 주세요.</p>}
    </div> : null}
  </section>;
}
