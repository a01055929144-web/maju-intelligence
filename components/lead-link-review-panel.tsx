"use client";

import { useCallback, useEffect, useState } from "react";
import { Link2 } from "lucide-react";
import { Button } from "./ui/button";
import { StatusBadge } from "./ui/status-badge";

type Candidate = { id: string; name: string; address: string; status: string };
type Review = { reviewType: "store_signup_review" | "customer_link_review"; customerId: string | null; customerName: string; storeAccountId: string | null; blockedReason: string | null; candidates: Candidate[] };

const TYPE_LABEL: Record<Review["reviewType"], string> = { customer_link_review: "기존 거래처", store_signup_review: "카카오 가입 매장" };

/** 고를 수 있는 확인만(거래처가 하나로 정해지고 후보가 있는 것). */
export function resolvableReviews(reviews: readonly Review[]) {
  return reviews.filter((review) => review.customerId && !review.blockedReason && review.candidates.length > 0);
}

/**
 * 12/27 CX-L2 화면(CC-F10): 카카오 가입 매장·기존 거래처가 리드 후보 둘 이상과 맞아 "연결 확인 필요"로 남은 것을
 * 담당자가 후보 중 하나를 골라 [이 리드로 연결]. 고르면 그 리드에 연결되고 나머지 후보의 확인 표시는 끝난다(서버 함수).
 * 스위치가 꺼졌거나(404) 남은 확인이 없으면 아무것도 안 보인다.
 */
export function LeadLinkReviewPanel() {
  const [reviews, setReviews] = useState<Review[]>([]);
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

  const link = async (review: Review, candidate: Candidate) => {
    if (!review.customerId) return;
    setBusy(`${review.customerId}:${candidate.id}`); setMessage("");
    try {
      const response = await fetch("/api/leads/link-reviews", { body: JSON.stringify({ customerId: review.customerId, leadId: candidate.id }), headers: { "Content-Type": "application/json" }, method: "POST" });
      const payload = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) { setMessage(payload.message || "연결하지 못했습니다."); return; }
      setMessage(`${review.customerName}을(를) "${candidate.name}" 리드에 연결했습니다.`);
      await load();
    } catch { setMessage("연결하지 못했습니다. 연결 상태를 확인해 주세요."); }
    finally { setBusy(""); }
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
        <ul className="mt-1.5 grid gap-1.5 sm:grid-cols-2">
          {review.candidates.map((candidate) => <li className="flex min-w-0 items-center justify-between gap-2 rounded-md border border-slate-200 p-2" key={candidate.id}>
            <span className="min-w-0"><span className="block truncate text-sm font-semibold">{candidate.name}</span><span className="block truncate text-xs text-slate-500">{[candidate.address || "주소 없음", candidate.status].filter(Boolean).join(" · ")}</span></span>
            <Button aria-label={`${review.customerName}을(를) ${candidate.name} 리드로 연결`} disabled={Boolean(busy)} onClick={() => void link(review, candidate)} size="sm" type="button" variant="outline">{busy === `${review.customerId}:${candidate.id}` ? "연결 중…" : "이 리드로 연결"}</Button>
          </li>)}
        </ul>
      </li>)}
    </ul>
    {message ? <p aria-live="polite" className="mt-2 text-xs font-bold text-slate-700" role="status">{message}</p> : null}
  </section>;
}
