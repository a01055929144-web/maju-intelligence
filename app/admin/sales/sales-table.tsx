"use client";

import Link from "next/link";
import { CommonDataTable, type CommonTableColumn } from "@/components/common-data-table";
import type { CompanySalesRow } from "@/application/admin/company-sales-summary";

const columns: CommonTableColumn<CompanySalesRow>[] = [
  { key: "company", label: "고객사", mobileTitle: true, searchable: true, weight: 2, wrap: true, value: row => row.companyName },
  { key: "activeStores", label: "활성 매장 수", align: "right", value: row => row.activeStoreCount },
  { key: "orderCount", label: "누적 주문 수", align: "right", value: row => row.orderCount === "off" ? "꺼짐" : row.orderCount === "error" ? "조회 실패" : row.orderCount },
  { key: "inquiryRate", label: "문의 처리율", align: "right", value: row => row.inquiryRate },
  { key: "consultationRate", label: "상담 처리율", align: "right", value: row => row.consultationRate },
  { key: "leads", label: "리드 수", align: "right", value: row => row.leadCount },
  { key: "contacts", label: "이번 주 연락", align: "right", value: row => row.contactCount },
  { key: "stores", label: "새 매장 연결", align: "right", value: row => row.newStoreCount },
  { key: "orders", label: "첫 주문", align: "right", value: row => row.firstOrderCount ?? "꺼짐" },
  { key: "use", label: "마지막 사용일", width: 150, value: row => row.lastUsedOn ?? "기록 없음" },
];

// 정렬·검색 후에도 표시된 행의 회사로 이동한다. 키보드 탭은 회사마다 한 번만 멈춘다.
const linkedColumns = columns.map(column => ({
  ...column,
  render: (row: CompanySalesRow) => <Link href={`/admin/companies/${encodeURIComponent(row.companyId)}?tab=sales`}
    className={column.mobileTitle ? "block font-semibold text-teal-800 underline" : "block"}
    prefetch={false} tabIndex={column.mobileTitle ? 0 : -1}>{column.value(row)}</Link>,
}));

export function SalesTable({ rows, settingsKey }: { rows: CompanySalesRow[]; settingsKey: string }) {
  return <CommonDataTable columns={linkedColumns} rows={rows} rowKey={row => row.companyId} phoneCards
    settingsKey={settingsKey} filename="고객사별 영업 현황.csv" selectable={false} numbered={false}
    emptyMessage="표시할 고객사가 없습니다." />;
}
