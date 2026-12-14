"use client";

import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { CommonDataTable, type CommonTableColumn } from "@/components/common-data-table";
import { SalesQuoteAcceptButton } from "@/components/sales-quote-accept-button";
import { buttonClass } from "@/components/ui/button";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import { formatWon } from "@/domains/shared/money";
import { isQuotePricingPending } from "@/lib/quote-pricing-retry";
import type { SalesQuoteListItem } from "@/lib/store";

// 매출 › 견적 목록 표(공용 표). 서버 화면(app/revenue/pipeline)에서 걸러진 견적만 받는다.
const statusPresentation: Record<SalesQuoteListItem["status"], { tone: StatusTone; label: string }> = {
  accepted: { tone: "success", label: "수락" },
  cancelled: { tone: "neutral", label: "취소" },
  draft: { tone: "neutral", label: "초안" },
  expired: { tone: "warning", label: "만료" },
  rejected: { tone: "danger", label: "거절" },
  sent: { tone: "active", label: "발송" }
};

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "확인 필요";
  return new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeZone: "Asia/Seoul" }).format(date);
}

export function SalesQuotesTable({ companyId, quotes }: { companyId?: string; quotes: SalesQuoteListItem[] }) {
  const scoped = companyId ? `?companyId=${encodeURIComponent(companyId)}` : "";
  const columns: CommonTableColumn<SalesQuoteListItem>[] = [
    { key: "number", label: "견적번호", value: (quote) => quote.quoteNumber, sortable: true, searchable: true, render: (quote) => <div><p className="font-mono text-xs font-semibold text-slate-700">{quote.quoteNumber}</p><p className="mt-1 text-xs text-slate-500">{formatDate(quote.createdAt)}</p></div> },
    { key: "recipient", label: "수신처·제목", value: (quote) => `${quote.recipientName || "수신처 미입력"} ${quote.title}`, searchable: true, render: (quote) => <div className="max-w-[260px]"><p className="truncate font-semibold text-slate-950">{quote.recipientName || "수신처 미입력"}</p><p className="mt-1 truncate text-xs text-slate-500">{quote.title}</p></div> },
    { key: "owner", label: "담당자", value: (quote) => quote.createdByName || "담당자 미기록", sortable: true },
    { key: "total", label: "판매 합계", value: (quote) => quote.totalSales, align: "right", sortable: true, render: (quote) => <span className="font-semibold tabular-nums text-slate-950">{formatWon(quote.totalSales)}</span> },
    { key: "valid", label: "유효기간", value: (quote) => quote.validUntil, sortable: true, render: (quote) => formatDate(quote.validUntil) },
    { key: "status", label: "상태", value: (quote) => statusPresentation[quote.status].label, sortable: true, render: (quote) => <StatusBadge tone={statusPresentation[quote.status].tone}>{statusPresentation[quote.status].label}</StatusBadge> },
    { key: "actions", label: "고객용", value: () => "", exportable: false, align: "right", render: (quote) => {
      const publicAvailable = quote.publicEnabled && quote.status !== "expired" && quote.status !== "cancelled";
      return <div className="flex justify-end gap-2">
        {quote.status === "sent" ? <SalesQuoteAcceptButton quoteId={quote.id} /> : null}
        {isQuotePricingPending(quote) ? <SalesQuoteAcceptButton mode="apply" quoteId={quote.id} /> : null}
        <Link className={buttonClass({ size: "sm", variant: "outline" })} href={`/revenue/pipeline/quotes/${quote.id}${scoped}`}>{quote.status === "draft" ? "이어서 작성" : "수정"}</Link>
        {publicAvailable ? <Link className={buttonClass({ size: "sm", variant: "outline" })} href={`/quote/${quote.publicToken}`} target="_blank">열기 <ExternalLink className="h-3.5 w-3.5" /></Link> : <span className="self-center text-xs font-semibold text-slate-500">공유 종료</span>}
      </div>;
    } }
  ];
  return <CommonDataTable phoneCards="compact" columns={columns} filename="견적-목록.csv" rowKey={(quote) => quote.id} rows={quotes} selectable={false} settingsKey="sales-quotes" />;
}
