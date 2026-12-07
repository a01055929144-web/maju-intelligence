"use client";

import { useMemo, useState } from "react";
import { ArrowRight, X } from "lucide-react";
import { CommonDataTable, type CommonTableColumn } from "@/components/common-data-table";
import { Badge } from "@/components/ui/badge";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import { SearchInput } from "@/components/ui/search-input";
import { formatNumber } from "@/domains/shared/money";
import type { RevenuePipeline } from "@/lib/store";
import { Chip } from "@/components/ui/chip";

const resultLabels: Record<string, string> = {
  interested: "관심 있음",
  "quote-requested": "견적 요청",
  pending: "보류",
  failed: "실패"
};

const resultFilterOptions = [
  ...Object.entries(resultLabels).map(([value, label]) => ({ label, value })),
  { label: "보류·실패", value: "unresolved" }
];

const nextActionLabels: Record<string, string> = {
  interested: "품목 제안",
  "quote-requested": "견적 확정",
  pending: "재연락 일정",
  failed: "실패 사유 확인"
};

const resultTones: Record<string, StatusTone> = {
  interested: "success",
  "quote-requested": "active",
  pending: "warning",
  failed: "neutral"
};

const columns: CommonTableColumn<PipelineItem>[] = [
  { key: "leadName", label: "거래처 후보", value: (item) => item.leadName, sortable: true, searchable: true, render: (item) => <div><p className="font-semibold text-slate-950">{item.leadName}</p><p className="mt-1 line-clamp-1 text-xs text-slate-500">{item.memo || "메모 없음"}</p></div> },
  { key: "result", label: "상태", value: (item) => resultLabels[item.result] || item.result, sortable: true, render: (item) => <span className="flex flex-wrap gap-1.5"><StatusBadge tone="neutral">{item.region}</StatusBadge><StatusBadge tone={resultTones[item.result] || "neutral"}>{resultLabels[item.result] || item.result}</StatusBadge></span> },
  { key: "probability", label: "계약 확률", value: (item) => Math.round(item.probability * 100), align: "right", sortable: true, render: (item) => <span className="font-semibold tabular-nums">{Math.round(item.probability * 100)}%</span> },
  { key: "weightedRevenue", label: "가중 매출", value: (item) => item.weightedRevenue, align: "right", sortable: true, total: true, render: (item) => <span className="font-semibold tabular-nums text-teal-700">{formatNumber(item.weightedRevenue)}만원</span>, totalFormat: (total) => `${formatNumber(total)}만원` },
  { key: "next", label: "다음 행동", value: (item) => nextActionLabels[item.result] || "상태 확인", render: (item) => <span className="inline-flex items-center gap-1.5 whitespace-nowrap">{nextActionLabels[item.result] || "상태 확인"}<ArrowRight className="h-3.5 w-3.5 text-slate-400" /></span> }
];

type PipelineItem = RevenuePipeline["items"][number];

// 2026-09-01 피드백: "서비스 내에 모든 표헤더들은 클릭하면 오름차순/내림차순으로 정렬되도록 만들어" —
// 이 표는 app/revenue/pipeline/page.tsx(서버 컴포넌트) 안에 있었는데, 정렬은 클릭 상태(useState)가
// 필요해 클라이언트 컴포넌트로 분리했습니다(서버 컴포넌트 안에서 훅을 쓸 수 없음 — 2026-08-31
// 배포 장애의 원인이 바로 이 서버/클라이언트 경계를 잘못 다룬 것이었어서, 이번엔 처음부터 별도
// "use client" 파일로 뽑았습니다).
export function PipelineCandidatesTable({ initialResultFilter = "", items, weightedRevenue }: { readonly initialResultFilter?: string; readonly items: PipelineItem[]; readonly weightedRevenue: number }) {
  const [query, setQuery] = useState("");
  const [resultFilter, setResultFilter] = useState(initialResultFilter || "all");
  const filteredItems = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase("ko");
    return items.filter((item) => {
      if (resultFilter === "unresolved" && item.result !== "pending" && item.result !== "failed") return false;
      if (resultFilter !== "all" && resultFilter !== "unresolved" && item.result !== resultFilter) return false;
      if (!normalizedQuery) return true;
      return [item.leadName, item.memo, item.region, resultLabels[item.result] || item.result]
        .filter(Boolean)
        .some((value) => String(value).toLocaleLowerCase("ko").includes(normalizedQuery));
    });
  }, [items, query, resultFilter]);
  const hasActiveFilters = Boolean(query.trim()) || resultFilter !== "all";
  const resultCounts = useMemo(() => items.reduce<Record<string, number>>((counts, item) => {
    counts[item.result] = (counts[item.result] || 0) + 1;
    return counts;
  }, {}), [items]);
  const unresolvedCount = (resultCounts.pending || 0) + (resultCounts.failed || 0);

  return (
    <section className="maju-section-card scroll-mt-28" id="pipeline-table">
      <div className="maju-card-header flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-950">후보 목록</h2>
          <p className="mt-1 text-sm text-slate-500">견적·관심 거래처 우선순위</p>
        </div>
        <Badge className="bg-teal-700 text-white">가중 {formatNumber(weightedRevenue)}만원</Badge>
      </div>
      <div className="border-b border-slate-200/80 bg-slate-50/70 p-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <SearchInput className="min-w-0 flex-1 sm:max-w-xl" onChange={setQuery} placeholder="거래처 후보·지역·상태·메모 검색" value={query} />
        <label className="sr-only" htmlFor="pipeline-result-filter">영업 상태</label>
        <select
          className="h-11 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
          id="pipeline-result-filter"
          onChange={(event) => setResultFilter(event.target.value)}
          value={resultFilter}
        >
          <option value="all">전체 상태</option>
          {resultFilterOptions.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </select>
        {hasActiveFilters ? (
          <button className="maju-button-secondary min-h-11 justify-center" onClick={() => { setQuery(""); setResultFilter("all"); }} type="button">
            <X className="h-4 w-4" /> 초기화
          </button>
        ) : null}
        <p aria-live="polite" className="shrink-0 text-xs font-semibold text-slate-500">{formatNumber(filteredItems.length)} / {formatNumber(items.length)}건</p>
        </div>
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1" aria-label="영업 상태 빠른 필터">
          <Chip className="shrink-0" selected={resultFilter === "all"} onClick={() => setResultFilter("all")} type="button">
            전체 {formatNumber(items.length)}
          </Chip>
          {Object.entries(resultLabels).map(([value, label]) => (
            <Chip className="shrink-0" selected={resultFilter === value} key={value} onClick={() => setResultFilter(value)} type="button">
              {label} {formatNumber(resultCounts[value] || 0)}
            </Chip>
          ))}
          <Chip className="shrink-0" selected={resultFilter === "unresolved"} onClick={() => setResultFilter("unresolved")} type="button">
            보류·실패 {formatNumber(unresolvedCount)}
          </Chip>
        </div>
      </div>
      <CommonDataTable
        columns={columns}
        emptyMessage={items.length ? "검색·상태 조건과 일치하는 매출 후보가 없습니다. 필터를 초기화해 다시 확인하세요." : "아직 관리 중인 매출 후보가 없습니다. 거래처 방문 기록과 견적 요청을 등록하면 이곳에 표시됩니다."}
        filename="매출-후보.csv"
        phoneCards
        rowKey={(item) => item.id}
        rows={filteredItems}
        selectable={false}
        settingsKey="pipeline-candidates"
      />
    </section>
  );
}
