"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ChevronRight, Copy, MessageCircleQuestion, Phone } from "lucide-react";
import { MobileButton, mobileButtonClass } from "./ui/mobile";
import { StatusBadge } from "./ui/status-badge";
import { STORE_INQUIRIES_CHANGED_EVENT } from "@/hooks/use-inquiry-count";

type Inquiry = { id: string; store_name: string; phoneMasked: string; phone?: string; preferred_time: string | null; interest: string | null; status: "new" | "contacted" | "closed"; created_at: string; leadId?: string | null; leadName?: string | null };

const TIME_LABEL: Record<string, string> = { anytime: "아무 때나", break: "브레이크", evening: "저녁", morning: "오전" };
const STATUS: Record<Inquiry["status"], { label: string; tone: "warning" | "active" | "neutral" }> = { closed: { label: "끝남", tone: "neutral" }, contacted: { label: "연락함", tone: "active" }, new: { label: "새 문의", tone: "warning" } };
const formatPhone = (value: string) => value.replace(/\D/g, "").replace(/^(\d{2,3})(\d{3,4})(\d{4})$/, "$1-$2-$3");
const when = (value: string) => new Intl.DateTimeFormat("ko-KR", { day: "numeric", hour: "numeric", minute: "2-digit", month: "numeric", timeZone: "Asia/Seoul" }).format(new Date(value));

/** 새 문의 → 연락함 → 끝냄. 끝낸 것은 목록에서 뺀다. */
export function openInquiries(rows: readonly Inquiry[]) {
  return rows.filter((row) => row.status !== "closed").sort((a, b) => (a.status === b.status ? b.created_at.localeCompare(a.created_at) : a.status === "new" ? -1 : 1));
}

/**
 * 12/27 대표 "QR로 첫 주문 또는 상담 문의로 연락 오게": 단가표 [번호 남기고 연락 받기]로 들어온 문의를
 * 직원 휴대폰 홈 맨 위에서 [전화] → [연락함] → [끝냄]. 기능이 꺼진 회사(404)나 열린 문의가 없으면 아무것도 안 보인다.
 */
export function inquiriesInTab(rows: readonly Inquiry[], tab: Inquiry["status"]) {
  return rows.filter(row => row.status === tab);
}

function InquiryHistory({ id }: { id: string }) {
  const [events, setEvents] = useState<{ at: string; actor: string; status: Inquiry["status"] }[] | null>(null);
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  async function read(kind: "history" | "id") {
    setError("");
    try {
      const response = await fetch("/api/public/store-inquiries?" + kind + "=" + encodeURIComponent(id), { cache: "no-store" });
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (kind === "history") setEvents(data.history);
      else setPhone(data.phone);
    } catch { setError("조회하지 못했습니다. 권한과 연결을 확인해 주세요."); }
  }
  return <div className="min-w-0 text-sm">
    <MobileButton type="button" size="sm" variant="secondary" onClick={() => void read("history")}>처리 이력</MobileButton>
    {events && <ol>{events.map((event, i) => <li key={i}>{when(event.at)} · {event.actor} · {STATUS[event.status].label}</li>)}</ol>}
    {phone ? <a className="inline-flex min-h-11 items-center underline" href={`tel:${phone}`}>전화 걸기</a>
      : <MobileButton type="button" size="sm" variant="secondary" onClick={() => void read("id")}>전화 확인</MobileButton>}
    {error && <p role="alert">{error}</p>}
  </div>;
}

export function StoreInquiryList({ inbox = false, badgeOnly = false }: { inbox?: boolean; badgeOnly?: boolean }) {
  const [tab, setTab] = useState<Inquiry["status"]>("new");
  const [count, setCount] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [rows, setRows] = useState<Inquiry[] | null>(null);
  const [busyId, setBusyId] = useState("");
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    const response = await fetch(badgeOnly ? "/api/public/store-inquiries?count=new" : inbox ? "/api/public/store-inquiries?view=inbox" : "/api/public/store-inquiries", { cache: "no-store" }).catch(() => null);
    const payload = response?.ok ? await response.json().catch(() => null) as { inquiries?: Inquiry[]; count?: number } | null : null;
    setCount(payload?.count ?? null);
    setFailed(!payload && response?.status !== 404 && response?.status !== 403 && response?.status !== 401);
    setRows(payload?.inquiries ?? null);
  }, [badgeOnly, inbox]);
  useEffect(() => { void load(); }, [load]);
  const open = rows ? openInquiries(rows) : [];
  if (failed) return <p role="alert">매장 문의를 불러오지 못했습니다.</p>;
  if (badgeOnly) return count === null ? null : <Link href="/partners/inquiries" className="inline-flex min-h-11 items-center"><StatusBadge tone="warning">새 문의 {count}</StatusBadge></Link>;
  if (!rows || (!inbox && !open.length)) return null;
  const visible = inbox ? inquiriesInTab(rows, tab) : open.slice(0, 10);

  const mark = async (row: Inquiry, status: "contacted" | "closed") => {
    setBusyId(row.id); setMessage("");
    try {
      const response = await fetch("/api/public/store-inquiries", { body: JSON.stringify({ id: row.id, status }), headers: { "Content-Type": "application/json" }, method: "PATCH" });
      const payload = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) { setMessage(payload.message || "상태를 저장하지 못했습니다."); return; }
      if (inbox) setTab(status);
      setRows((current) => current?.map((item) => item.id === row.id ? { ...item, status } : item) ?? current);
      window.dispatchEvent(new Event(STORE_INQUIRIES_CHANGED_EVENT));
    } catch { setMessage("상태를 저장하지 못했습니다. 연결을 확인해 주세요."); }
    finally { setBusyId(""); }
  };

  const fresh = open.filter((row) => row.status === "new").length;
  return <section aria-label="매장 문의" className="mobile-card order-0 rounded-lg border p-3">
    <div className="flex items-center justify-between gap-2">
      <p className="flex items-center gap-1.5 text-sm font-semibold"><MessageCircleQuestion aria-hidden="true" className="h-4 w-4 text-teal-700" />매장 문의</p>
      {fresh ? <StatusBadge tone="warning">새 문의 {fresh}</StatusBadge> : null}
    </div>
    {inbox && <div className="flex flex-wrap gap-2">
      {(["new", "contacted", "closed"] as const).map(key => <MobileButton key={key} type="button" size="sm" disabled={Boolean(busyId)} aria-pressed={key === tab} variant={key === tab ? "primary" : "secondary"} onClick={() => setTab(key)}>{STATUS[key].label} {rows.filter(item => item.status === key).length}</MobileButton>)}
    </div>}
    {!visible.length && <p role="status">해당 상태의 문의가 없습니다.</p>}
    <ul className="mt-2 space-y-2">
      {visible.map((row) => <li className="rounded-lg border p-2 sm:flex sm:items-center sm:justify-between sm:gap-4 sm:px-3" key={row.id}>
        <div className="flex min-w-0 flex-1 items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{row.store_name}</p>
            <p className="mobile-muted text-xs">{[when(row.created_at), row.preferred_time ? `편한 시간 ${TIME_LABEL[row.preferred_time] ?? row.preferred_time}` : ""].filter(Boolean).join(" · ")}</p>
            {/* 12/28 대표 "버튼 누르지 말고 다 노출": 번호를 그대로 — 누르면 전화, 옆 [복사]. */}
            {!inbox && row.phone ? <p className="mt-0.5 flex items-center gap-1">
              <a aria-label={`${row.store_name} 전화 걸기`} className="inline-flex min-h-11 items-center gap-1 text-sm font-bold text-teal-700 underline" href={`tel:${row.phone}`}>
                <Phone aria-hidden="true" className="h-4 w-4" />{formatPhone(row.phone)}</a>
              <MobileButton aria-label={`${row.store_name} 번호 복사`} className="w-auto px-3" onClick={() => void navigator.clipboard?.writeText(row.phone ?? "").then(() => setMessage("번호를 복사했습니다."), () => undefined)} size="sm" type="button" variant="secondary"><Copy aria-hidden="true" className="h-4 w-4" /></MobileButton>
            </p> : !inbox && row.phoneMasked ? <p className="mobile-muted text-xs">{row.phoneMasked}</p> : null}
            {inbox && <InquiryHistory id={row.id} key={row.status} />}
            {row.interest ? <p className="mt-0.5 break-words text-xs text-slate-700">{row.interest}</p> : null}
            {/* CC-F11: 같은 회사 리드 하나와 맞으면(전화·상호) 그 리드로 바로 간다 — 넣고 온 매장인지·이력을 보고 전화. */}
            {row.leadId ? <Link className="mt-1 inline-flex min-h-11 items-center gap-0.5 text-xs font-semibold text-teal-700 underline" href={`/leads/${encodeURIComponent(row.leadId)}?type=permit`}>
              리드 보기{row.leadName ? ` · ${row.leadName}` : ""}<ChevronRight aria-hidden="true" className="h-3.5 w-3.5" /></Link> : null}
          </div>
          <StatusBadge tone={STATUS[row.status].tone}>{STATUS[row.status].label}</StatusBadge>
        </div>
        <div className="mt-2 grid grid-cols-3 gap-1.5 sm:mt-0 sm:flex sm:shrink-0 sm:items-center">
          {!inbox && row.phone ? <a className={mobileButtonClass({ className: "sm:w-auto sm:px-4", size: "sm" })} href={`tel:${row.phone}`}><Phone aria-hidden="true" className="h-4 w-4" />전화</a> : null}

          {row.status !== "closed" && <><MobileButton className="sm:w-auto sm:px-4" disabled={busyId === row.id || row.status === "contacted"} onClick={() => void mark(row, "contacted")} size="sm" type="button" variant="secondary">연락함</MobileButton>
          <MobileButton className="sm:w-auto sm:px-4" disabled={busyId === row.id} onClick={() => void mark(row, "closed")} size="sm" type="button" variant="secondary">{inbox ? "끝남" : "끝냄"}</MobileButton></>}
        </div>
      </li>)}
    </ul>
    {message ? <p aria-live="polite" className={`mt-2 text-xs font-semibold ${message === "번호를 복사했습니다." ? "text-slate-600" : "text-rose-700"}`} role={message === "번호를 복사했습니다." ? "status" : "alert"}>{message}</p> : null}
  </section>;
}
