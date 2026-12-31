"use client";

import { StatusBadge } from "@/components/ui/status-badge";
import Link from "next/link";
import { CommonDataTable, type CommonTableColumn } from "@/components/common-data-table";
import type { listAdminStoreInquiries } from "@/application/admin/inquiry-pipeline";

type Row = NonNullable<Awaited<ReturnType<typeof listAdminStoreInquiries>>>[number];
const columns: CommonTableColumn<Row>[] = [
  { key: "company", label: "유통사", value: row => row.company, render: row => <Link className="underline" href={`/admin/companies/${encodeURIComponent(row.companyId)}?tab=inquiries`}>{row.company}</Link>, searchable: true },
  { key: "store", label: "매장명", value: row => row.store, searchable: true },
  { key: "phone", label: "전화", value: row => row.phone },
  { key: "interest", label: "관심", value: row => row.interest },
  { key: "status", label: "상태", value: row => row.status },
  { key: "elapsed", label: "경과일", value: row => row.elapsed, sortable: true, render: row => row.elapsed ? row.elapsed + "일" : "오늘" }
];

export function InquiryTable({ rows }: { rows: Row[] }) {
  return <CommonDataTable columns={columns} rows={rows} rowKey={row => row.id} selectable={false} phoneCards settingsKey="admin-inquiries" filename="상담문의.csv" />;
}

type Referral = NonNullable<Awaited<ReturnType<typeof import("@/application/admin/inquiry-pipeline").listAdminReferrals>>>[number];
const stages: CommonTableColumn<Referral>[] = [
  { key: "status", label: "상담 전달", value: row => row.status, render: row => <Link className="underline" href={`/admin/partners/referrals?companyId=${encodeURIComponent(row.target)}`}>{row.status}</Link> },
  { key: "deadline", label: "처리 기한", value: row => row.deadline, render: row => row.overdue ? <StatusBadge tone="danger">기한 초과 · {row.deadline}</StatusBadge> : row.deadline },
  { key: "trade", label: "첫 거래", value: row => row.trade },
  { key: "settlement", label: "귀속 정산", value: row => row.settlement }
];

export function ReferralTable({ rows }: { rows: Referral[] }) {
  return <CommonDataTable columns={stages} rows={rows} rowKey={row => row.id} selectable={false} phoneCards settingsKey="admin-referrals" filename="상담전달.csv" />;
}
