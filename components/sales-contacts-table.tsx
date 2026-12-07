"use client";

import Link from "next/link";
import { MapPin, Phone, UserRound } from "lucide-react";
import { CommonDataTable, type CommonTableColumn } from "@/components/common-data-table";
import { permitLeadActionLabel as actionLabel } from "@/components/map/lead-helpers";
import { buttonClass } from "@/components/ui/button";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import { VoidContactButton } from "@/components/void-contact-button";
import type { SalesContactLedgerItem } from "@/lib/store";

// 영업 컨택 원장 표(/revenue/contacts). 서버 화면이 거른 줄을 공용 표 틀(CommonDataTable)로 보여준다.
export function SalesContactsTable({ companyId, companyQuery = "", customerLedgerHref, items, today }: { companyId?: string; companyQuery?: string; customerLedgerHref: string; items: SalesContactLedgerItem[]; today: string }) {
  // 매장 상세(상태 바꾸기 포함)·지도 위치. 관리자 미리보기면 회사 범위를 붙인다.
  const leadHref = (leadId: string) => `/leads/${encodeURIComponent(leadId)}${companyQuery ? `?${companyQuery}` : ""}`;
  const mapHref = (leadId: string) => `/leads?type=permit&lead=${encodeURIComponent(leadId)}${companyQuery ? `&${companyQuery}` : ""}`;
  // 한 매장에 기록이 여러 건이면(예: 상태 변경 + 방문) 같은 매장이 여러 줄로 보이므로 건수를 함께 보여준다.
  const recordsByLead = new Map<string, number>();
  for (const item of items) recordsByLead.set(item.leadId, (recordsByLead.get(item.leadId) ?? 0) + 1);
  const followUp = (item: SalesContactLedgerItem) => {
    const date = item.followUpAt?.slice(0, 10);
    const tone: StatusTone = !date ? "neutral" : date < today ? "danger" : date === today ? "warning" : "active";
    return { date, tone, label: !date ? "일정 없음" : date < today ? "기한 지남" : date === today ? "오늘" : "예정" };
  };
  const columns: CommonTableColumn<SalesContactLedgerItem>[] = [
    { key: "store", label: "매장", value: (item) => item.businessName, sortable: true, searchable: true, priority: 1, render: (item) => <div><Link className="font-bold text-slate-950 underline-offset-2 hover:text-teal-700 hover:underline" href={leadHref(item.leadId)}>{item.businessName}</Link>{(recordsByLead.get(item.leadId) ?? 0) > 1 ? <span className="ml-1.5 text-xs font-semibold text-slate-500">이 매장 기록 {recordsByLead.get(item.leadId)}건</span> : null}<p className="mt-1 max-w-[260px] truncate text-xs text-slate-500">{item.address || "주소 미등록"}</p><span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">{item.phone ? <a className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700" href={`tel:${item.phone}`}><Phone className="h-3 w-3" />{item.phone}</a> : null}<Link className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700" href={mapHref(item.leadId)}><MapPin className="h-3 w-3" />지도</Link></span></div> },
    { key: "stage", label: "리드 → 거래처", value: (item) => item.customerId ? "전환" : item.quoteIssuedAt ? "견적" : "컨택", sortable: true, render: (item) => <SalesStage customerLedgerHref={customerLedgerHref} item={item} leadHref={leadHref(item.leadId)} /> },
    { key: "action", label: "액션·결과", value: (item) => `${actionLabel(item.actionType)} ${item.result || item.leadStatus}`, sortable: true, render: (item) => <div><StatusBadge tone={item.actionType === "exclude" ? "danger" : "active"}>{actionLabel(item.actionType)}</StatusBadge><p className="mt-1.5 text-sm font-semibold text-slate-700">{item.result || item.leadStatus}</p></div> },
    { key: "memo", label: "메모", value: (item) => stripReminderMarker(item.memo) || "", wrap: true, searchable: true, render: (item) => <div className="max-w-[360px]"><p className="line-clamp-3 whitespace-pre-wrap text-sm leading-5 text-slate-700">{stripReminderMarker(item.memo) || "메모 없음"}</p>{item.collateralTypes.length ? <p className="mt-1 text-xs font-semibold text-slate-500">전달: {item.collateralTypes.join(", ")}</p> : null}</div> },
    { key: "actor", label: "담당자", value: (item) => item.actorName || "미기록", sortable: true, render: (item) => <span className="inline-flex items-center gap-1 text-sm font-semibold text-slate-700"><UserRound className="h-4 w-4 text-slate-400" />{item.actorName || "미기록"}</span> },
    { key: "followUp", label: "후속 연락", value: (item) => item.followUpAt ?? "", sortable: true, priority: 1, render: (item) => { const f = followUp(item); return f.date ? <div><StatusBadge tone={f.tone}>{f.label}</StatusBadge><p className={`mt-1.5 text-sm font-bold ${f.tone === "danger" ? "text-rose-700" : "text-slate-800"}`}>{formatKoreanDate(item.followUpAt!)}</p></div> : <span className="text-sm text-slate-400">일정 없음</span>; } },
    { key: "createdAt", label: "기록일", value: (item) => item.createdAt, sortable: true, render: (item) => <span className="text-sm text-slate-600">{formatKoreanDateTime(item.createdAt)}</span> },
    { key: "manage", label: "관리", value: () => "", exportable: false, render: (item) => <VoidContactButton actionId={item.id} companyId={companyId} /> }
  ];
  return <CommonDataTable columns={columns} emptyMessage="조건에 맞는 컨택 기록이 없습니다." filename="영업-컨택-기록.csv" phoneCards rowKey={(item) => item.id} rows={items} selectable={false} settingsKey="revenue-contacts" />;
}

function SalesStage({ customerLedgerHref, item, leadHref }: { customerLedgerHref: string; item: SalesContactLedgerItem; leadHref: string }) {
  const steps = [
    { done: true, label: "컨택" },
    { done: Boolean(item.quoteIssuedAt), label: "견적" },
    { done: Boolean(item.customerId), label: "전환" }
  ];
  return <div className="min-w-[180px]"><div className="flex items-center gap-1">{steps.map((step, index) => <span className="contents" key={step.label}>{index ? <span className={`h-px w-3 ${step.done ? "bg-teal-500" : "bg-slate-200"}`} /> : null}<span className={`rounded-full px-2 py-1 text-xs font-bold ${step.done ? "bg-teal-50 text-teal-800" : "bg-slate-100 text-slate-500"}`}>{step.label}</span></span>)}</div><p className="mt-1.5 text-xs font-semibold text-slate-500">{item.customerId ? "거래처 전환 완료" : item.quoteIssuedAt ? `전환 대기 · ${quoteStatusLabel(item.quoteStatus)}` : "컨택 진행 중"}</p><span className="mt-1 flex flex-wrap gap-x-3">{item.customerId ? <Link className="text-xs font-bold text-teal-700" href={customerLedgerHref}>거래처 원장 보기</Link> : null}<Link aria-label={`${item.businessName} 영업 상태 바꾸기`} className={buttonClass({ variant: "link", size: "inline", className: "text-xs" })} href={leadHref}>상태 바꾸기</Link></span></div>;
}

function quoteStatusLabel(value?: SalesContactLedgerItem["quoteStatus"]) { return ({ accepted: "수락", cancelled: "취소", draft: "작성 중", expired: "만료", rejected: "거절", sent: "발송" } as const)[value || "sent"]; }
function stripReminderMarker(value?: string) { return value?.replace(/\n?\[리마인드:\s*\d{4}-\d{2}-\d{2}\]/g, "").trim(); }
function formatKoreanDate(value: string) { return new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeZone: "Asia/Seoul" }).format(new Date(value)); }
function formatKoreanDateTime(value: string) { return new Intl.DateTimeFormat("ko-KR", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Seoul" }).format(new Date(value)); }
