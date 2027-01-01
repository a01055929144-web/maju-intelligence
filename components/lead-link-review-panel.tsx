"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Link2 } from "lucide-react";
import { Button } from "./ui/button";
import { StatusBadge } from "./ui/status-badge";

type Candidate = { id: string; name: string; address: string; status: string };
type Review = { reviewType: "store_signup_review" | "customer_link_review"; customerId: string | null; customerName: string; storeAccountId: string | null; blockedReason: string | null; eligibleLeadIds?: string[]; candidates: Candidate[] };

const TYPE_LABEL: Record<Review["reviewType"], string> = { customer_link_review: "기존 거래처", store_signup_review: "카카오 가입 매장" };

/** 고를 수 있는 확인만(거래처가 하나로 정해지고 후보가 있는 것). */
export function resolvableReviews(reviews: readonly Review[]) {
  return reviews.filter((review) => review.customerId && !review.blockedReason && review.candidates.length > 0);
}

/** 가입 매장은 단건 유지. 거래처는 서버가 검증한 일치 후보만 복수 선택한다. */
export function LeadLinkReviewPanel() {
  const [reviews, setReviews] = useState<Review[]>([]);
  const saving = useRef(false);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    const response = await fetch("/api/leads/link-reviews", { cache: "no-store" }).catch(() => null);
    const payload = response?.ok ? await response.json().catch(() => null) as { reviews?: Review[] } | null : null;
    setReviews(payload?.reviews ?? []);
  }, []);
  useEffect(() => { void load(); }, [load]);
  const open = resolvableReviews(reviews);
  const blocked = reviews.length - open.length;
  if (!reviews.length) return null;

  const link = async (review: Review, candidate: Candidate | string[]) => {
    if (!review.customerId || saving.current) return;
    saving.current = true;
    const selection = Array.isArray(candidate)
      ? { leadIds: candidate, candidateIds: Array.from(new Set(review.candidates.map(item => item.id))) }
      : { leadId: candidate.id };
    setBusy(review.customerId); setMessage("");
    try {
      const response = await fetch("/api/leads/link-reviews", { body: JSON.stringify({ customerId: review.customerId, ...selection }), headers: { "Content-Type": "application/json" }, method: "POST" });
      const payload = await response.json().catch(() => ({})) as { ok?: boolean; message?: string };
      if (!response.ok || !payload?.ok) { setMessage(payload?.message || "연결하지 못했습니다."); return; }
      setMessage("리드 연결을 저장했습니다.");
      await load();
    } catch { setMessage("연결하지 못했습니다. 연결 상태를 확인해 주세요."); }
    finally { saving.current = false; setBusy(""); }
  };

  return <section aria-label="리드 연결 확인" className="rounded-lg border border-amber-200 bg-amber-50/50 p-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="flex items-center gap-1.5 text-sm font-black text-slate-950"><Link2 aria-hidden="true" className="h-4 w-4 text-amber-700" />리드 연결 확인 {open.length}건</p>
      {blocked ? <StatusBadge tone="neutral">같은 이름 거래처가 여러 곳이라 보류 {blocked}건</StatusBadge> : null}
    </div>
    <p className="mt-1 text-xs font-semibold text-slate-600">같은 매장으로 보이는 리드가 여러 곳이라 자동으로 잇지 않았습니다. 맞는 리드를 골라 주세요.</p>
    <ul className="mt-2 space-y-2">
      {open.map((review) => <li className="rounded-lg border border-slate-200 bg-white p-2" key={`${review.reviewType}:${review.customerId}`}>
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-bold text-slate-950">{review.customerName}</p>
          <StatusBadge tone="active">{TYPE_LABEL[review.reviewType]}</StatusBadge>
        </div>
        {review.reviewType === "customer_link_review" && review.eligibleLeadIds ? (
          <LeadSelection key={JSON.stringify([review.candidates.map(item => item.id), review.eligibleLeadIds])}
            review={review} busy={Boolean(busy)} onSave={ids => void link(review, ids)} />
        ) : <ul className="mt-1.5 grid gap-1.5 sm:grid-cols-2">
          {review.candidates.map((candidate) => <li className="flex min-w-0 items-center justify-between gap-2 rounded-md border border-slate-200 p-2" key={candidate.id}>
            <span className="min-w-0"><span className="block truncate text-sm font-semibold">{candidate.name}</span><span className="block truncate text-xs text-slate-500">{[candidate.address || "주소 없음", candidate.status].filter(Boolean).join(" · ")}</span></span>
            <Button aria-label={`${review.customerName}을(를) ${candidate.name} 리드로 연결`} disabled={Boolean(busy)} onClick={() => void link(review, candidate)} size="sm" type="button" variant="outline">{busy === review.customerId ? "연결 중…" : "이 리드로 연결"}</Button>
          </li>)}
        </ul>}
      </li>)}
    </ul>
    {message ? <p aria-live="polite" className="mt-2 text-xs font-bold text-slate-700" role="status">{message}</p> : null}
  </section>;
}

function LeadSelection({ review, busy, onSave }: { review: Review; busy: boolean; onSave: (ids: string[]) => void }) {
  const [selected, setSelected] = useState<string[]>([]);
  const candidates = Array.from(new Map(review.candidates.filter(item => review.eligibleLeadIds?.includes(item.id))
    .map(item => [item.id, item] as const)).values());
  if (!candidates.length) return <p>사업자번호가 같은 후보가 없습니다.</p>;
  return <fieldset disabled={busy} className="min-w-0 space-y-2">
    <legend className="text-sm">같은 사업자번호의 리드를 여러 개 고를 수 있습니다. 나머지는 연결하지 않습니다.</legend>
    {candidates.map(item => <label key={item.id} className="flex min-h-12 items-center gap-2 text-sm">
      <input type="checkbox" checked={selected.includes(item.id)} onChange={event => setSelected(event.target.checked
        ? [...selected, item.id] : selected.filter(id => id !== item.id))} />
      <span className="min-w-0 break-words">{item.name}</span>
    </label>)}
    <Button disabled={busy || !selected.length} size="touch" type="button" onClick={() => onSave(selected)}>
      {busy ? "연결 중…" : `선택한 리드 ${selected.length}건 연결`}
    </Button>
  </fieldset>;
}
