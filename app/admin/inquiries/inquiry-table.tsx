"use client";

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
