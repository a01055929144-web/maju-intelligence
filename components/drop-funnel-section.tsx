"use client";

import { ArrowRight } from "lucide-react";
import { CommonDataTable, type CommonTableColumn } from "./common-data-table";
import { stepRate, type FunnelCounts, type StaffRow } from "@/domains/analytics/drop-funnel-view";

const STEPS: Array<{ key: keyof FunnelCounts; label: string }> = [
  { key: "dropped", label: "넣고 옴" },
  { key: "inquiries", label: "QR 문의" },
  { key: "signups", label: "카카오 가입" },
  { key: "firstOrders", label: "첫 주문" }
];

const columns: CommonTableColumn<StaffRow>[] = [
  { key: "staff", label: "직원", mobileTitle: true, value: (row) => row.staffName, sortable: true },
  { key: "days", label: "나간 날", value: (row) => row.days, align: "right", sortable: true },
  ...STEPS.map((step) => ({ key: step.key, label: step.label, value: (row: StaffRow) => row[step.key], align: "right" as const, sortable: true, total: true }))
];

/**
 * 12/27 대표 "넣고 와서 반응을 본다 · 첫 주문이 급하다": 성과 대시보드의 반응 숫자.
 * 회사 QR은 하나라 출처 코드가 없다 — 카카오 가입·문의가 리드에 연결되면 그 리드의 마지막 [넣고 옴] 직원에게 붙는다(CX-F4b).
 */
type RegionRow = FunnelCounts & { region: string };
const regionColumns: CommonTableColumn<RegionRow>[] = [
  { key: "region", label: "지역", mobileTitle: true, value: (row) => row.region, sortable: true },
  ...STEPS.map((step) => ({ key: step.key, label: step.label, value: (row: RegionRow) => row[step.key], align: "right" as const, sortable: true, total: true }))
];

export function DropFunnelSection({ directSignups, periodLabel, regions = [], rows, totals }: { directSignups: number; periodLabel: string; regions?: RegionRow[]; rows: StaffRow[]; totals: FunnelCounts }) {
  return <section aria-label="넣고 옴 반응" className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
    <h2 className="text-base font-black text-slate-950">넣고 옴 → 첫 주문</h2>
    <p className="mt-1 text-xs font-semibold text-slate-500">{periodLabel} · 브로셔·단가표를 넣고 온 매장이 QR 문의·카카오 가입·첫 주문까지 왔는지(넣고 온 직원 기준)</p>
    <ol className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
      {STEPS.map((step, index) => {
        const rate = index ? stepRate(totals[step.key], totals[STEPS[index - 1].key]) : null;
        return <li className="flex items-center gap-2 rounded-lg border border-slate-200 p-3" key={step.key}>
          {index ? <ArrowRight aria-hidden="true" className="hidden h-4 w-4 shrink-0 text-slate-400 sm:block" /> : null}
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-500">{step.label}</p>
            <p className="text-xl font-black text-slate-950">{totals[step.key].toLocaleString("ko-KR")}곳</p>
            {rate !== null ? <p className="text-xs font-semibold text-teal-700">앞 단계의 {rate}%</p> : null}
          </div>
        </li>;
      })}
    </ol>
    <p className="mt-2 text-xs font-semibold text-slate-500">넣고 옴 없이 바로 카카오 가입 {directSignups.toLocaleString("ko-KR")}곳</p>
    <div className="mt-3">
      <CommonDataTable columns={columns} emptyMessage="이 기간에 [넣고 옴] 기록이 없습니다." filename="넣고옴-반응.csv" settingsKey="insights-drop-funnel" rowKey={(row) => row.staffId || "unknown"} rows={rows} />
    </div>
    {/* 12/28 CC-F12: 지역(구·동)별 — 어느 동네가 반응하는지. */}
    <h3 className="mt-4 text-sm font-bold text-slate-900">지역별</h3>
    <div className="mt-2">
      <CommonDataTable columns={regionColumns} emptyMessage="이 기간에 지역을 알 수 있는 기록이 없습니다." filename="넣고옴-반응-지역별.csv" settingsKey="insights-drop-funnel-region" rowKey={(row) => row.region} rows={regions} />
    </div>
  </section>;
}
