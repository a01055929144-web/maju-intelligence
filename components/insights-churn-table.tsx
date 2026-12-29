"use client";

import { CommonDataTable, type CommonTableColumn } from "@/components/common-data-table";
import { formatWon } from "@/domains/shared/money";

// 성과 › 이탈 위험 거래처 표(공용 표). 서버 화면에서 위 10곳만 넘겨 받는다.
export type ChurnRiskRow = { customerId: string; customerName: string; region?: string | null; lastOrderDate: string; daysSinceLastOrder: number; monthlyRevenue: number };

const columns: CommonTableColumn<ChurnRiskRow>[] = [
  { key: "name", label: "거래처", value: (row) => row.customerName, sortable: true, searchable: true, render: (row) => <span className="font-semibold text-slate-900">{row.customerName}</span> },
  { key: "region", label: "지역", value: (row) => row.region || "미지정", sortable: true },
  { key: "lastOrder", label: "마지막 주문", value: (row) => row.lastOrderDate.slice(0, 10), align: "right", sortable: true },
  { key: "days", label: "경과", value: (row) => row.daysSinceLastOrder, align: "right", sortable: true, render: (row) => <span className="font-semibold text-rose-700 tabular-nums">{row.daysSinceLastOrder}일</span> },
  { key: "revenue", label: "월 매출", value: (row) => row.monthlyRevenue, align: "right", sortable: true, render: (row) => <span className="tabular-nums">{formatWon(row.monthlyRevenue)}</span> }
];

export function InsightsChurnTable({ rows }: { rows: ChurnRiskRow[] }) {
  return <CommonDataTable columns={columns} filename="이탈-위험-거래처.csv" phoneCards rowKey={(row) => row.customerId} rows={rows} selectable={false} settingsKey="insights-churn" />;
}
