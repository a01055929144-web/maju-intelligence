"use client";
import { LinkedBusinessList } from "@/components/linked-business-list";

import { useCallback, useEffect, useState } from "react";
import { Store } from "lucide-react";
import type { SignupLeadField } from "@/domains/lead/store-signup-profile";
import { formatKoreanPhoneNumber } from "@/domains/lead/contact-channels";
import { Button } from "./ui/button";
import { StatusBadge } from "./ui/status-badge";

type Signup = { signedUpAt: string; storeName: string; addressDetail: string; deliveryContactPhone: string; ordering: boolean; firstOrderAt: string | null; fields: SignupLeadField[] };

const dateText = (value: string | null) => value ? new Intl.DateTimeFormat("ko-KR", { day: "numeric", month: "long", timeZone: "Asia/Seoul" }).format(new Date(value)) : "";
const show = (field: SignupLeadField, value: string) => !value ? "" : field.key === "ownerMobile" ? formatKoreanPhoneNumber(value) : field.key === "businessNumber" && value.length === 10 ? `${value.slice(0, 3)}-${value.slice(3, 5)}-${value.slice(5)}` : value;

/**
 * 12/27 대표 "카카오 가입하면 리드에 카카오 가입 매장이라고 뜨고 점주 기본정보·매장 정보도 갱신돼 관리".
 * 리드 상세 맨 위: 연결된 가입 매장의 점주·매장 정보, 첫 주문 여부, 리드 칸과 다른 값 → [리드에 반영].
 */
export function LeadStoreSignupPanel({ leadId }: { leadId: string }) {
  const [signup, setSignup] = useState<Signup | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    const response = await fetch(`/api/leads/permits/${encodeURIComponent(leadId)}/store-signup`, { cache: "no-store" }).catch(() => null);
    const payload = response?.ok ? await response.json().catch(() => null) as { signup?: Signup | null } | null : null;
    setSignup(payload?.signup ?? null);
  }, [leadId]);
  useEffect(() => { setSignup(null); setMessage(""); void load(); }, [load]);
  const linked = <LinkedBusinessList leadId={leadId} />;
  if (!signup) return linked;

  const pending = signup.fields.filter((field) => field.state === "fill" || field.state === "differs");
  const apply = async (keys: string[]) => {
    setBusy(true); setMessage("");
    try {
      const response = await fetch(`/api/leads/permits/${encodeURIComponent(leadId)}/store-signup`, { body: JSON.stringify({ fields: keys }), headers: { "Content-Type": "application/json" }, method: "POST" });
      const payload = await response.json().catch(() => ({})) as { applied?: string[]; message?: string; signup?: Signup | null };
      if (!response.ok) { setMessage(payload.message || "리드에 반영하지 못했습니다."); return; }
      if (payload.signup !== undefined) setSignup(payload.signup);
      setMessage(payload.applied?.length ? `${payload.applied.join(", ")}을(를) 가입 정보로 바꿨습니다.` : "바꿀 칸이 없습니다.");
    } catch { setMessage("리드에 반영하지 못했습니다. 연결을 확인해 주세요."); }
    finally { setBusy(false); }
  };

  return <>{linked}<section aria-label="카카오 가입 매장" className="space-y-2 rounded-lg border border-teal-200 bg-teal-50/50 p-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="flex min-w-0 items-center gap-1.5 text-sm font-black text-slate-950"><Store aria-hidden="true" className="h-4 w-4 text-teal-700" />카카오 가입 매장{signup.storeName ? ` · ${signup.storeName}` : ""}</p>
      <StatusBadge tone={signup.ordering ? "success" : "warning"}>{signup.ordering ? `주문 중 · 첫 주문 ${dateText(signup.firstOrderAt)}` : "첫 주문 전"}</StatusBadge>
    </div>
    <p className="text-xs font-semibold text-slate-600">{dateText(signup.signedUpAt)} 가입{signup.addressDetail ? ` · 상세주소 ${signup.addressDetail}` : ""}{signup.deliveryContactPhone ? ` · 배송 연락처 ${formatKoreanPhoneNumber(signup.deliveryContactPhone)}` : ""}</p>
    <dl className="grid gap-1 text-sm">
      {signup.fields.filter((field) => field.state !== "none").map((field) => <div className="flex min-w-0 flex-wrap items-baseline gap-x-2" key={field.key}>
        <dt className="w-20 shrink-0 text-xs font-bold text-slate-500">{field.label}</dt>
        <dd className="min-w-0 break-words font-semibold text-slate-900">{show(field, field.signupValue)}
          {field.state === "differs" ? <span className="ml-1 text-xs font-semibold text-amber-700">(리드: {show(field, field.leadValue)})</span> : field.state === "fill" ? <span className="ml-1 text-xs font-semibold text-teal-700">(리드에 없음)</span> : null}
        </dd>
      </div>)}
    </dl>
    {pending.length ? <Button className="w-full sm:w-auto" disabled={busy} onClick={() => void apply(pending.map((field) => field.key))} size="sm" type="button" variant="outline">
      {busy ? "반영 중…" : `리드에 반영 (${pending.map((field) => field.label).join(", ")})`}
    </Button> : null}
    {message ? <p aria-live="polite" className="text-xs font-bold text-teal-800" role="status">{message}</p> : null}
  </section></>;
}
