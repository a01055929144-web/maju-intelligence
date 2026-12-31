"use client";

import Link from "next/link";
import { useState } from "react";
import { CommonDataTable, type CommonTableColumn } from "@/components/common-data-table";
import { StatusBadge } from "@/components/ui/status-badge";
import type { fields, regionBoard } from "@/application/admin/region-board";
import { categories } from "@/domains/partner/membership";
import { KOREAN_PROVINCES } from "@/lib/korean-administrative-areas";

type Board = ReturnType<typeof regionBoard>;
const companyColumns: CommonTableColumn<Board["companies"][number]>[] = [
  { key: "company", label: "고객사", mobileTitle: true, searchable: true, wrap: true, value: row => row.company,
    render: row => <Link className="font-semibold text-teal-800 underline" href={`/admin/companies/${encodeURIComponent(row.companyId)}?tab=regions`}>{row.company}</Link> },
  { key: "area", label: "영업 지역", searchable: true, wrap: true, value: row => row.area },
  { key: "count", label: "같은 지역 고객사", width: 152, value: row => row.count,
    render: row => row.count > 1 ? <StatusBadge tone="warning">겹침 · {row.count}곳</StatusBadge> : row.count ? "1곳" : "확인 필요" },
];

type Slot = Board["slots"][number];
function coverageColumns(fields: Fields, state: "on" | "off" | "error") {
  if (state !== "on") return companyColumns;
  return [...companyColumns, ...fields.map((field): CommonTableColumn<Board["companies"][number]> => ({
    key: field, label: categories[field], wrap: true, searchable: true,
    value: row => row.slot ? row.slot.occupants[field] || "빈자리" : "시군구 미확인",
    render: row => row.slot ? row.slot.occupants[field] || <StatusBadge tone="warning">빈자리</StatusBadge> : "시군구 미확인",
  }))];
}

type Fields = typeof fields;
const slotColumns = (fields: Fields): CommonTableColumn<Slot>[] => [
  { key: "area", label: "시군구", mobileTitle: true, searchable: true, wrap: true, value: row => row.area },
  ...fields.map((field): CommonTableColumn<Slot> => ({
    key: field, label: categories[field], wrap: true, searchable: true,
    value: row => row.occupants[field] || "빈자리",
    render: row => row.occupants[field] || <StatusBadge tone="warning">빈자리</StatusBadge>,
  })),
];

export function RegionTables({ board, fields, loadFailed, partnerState }: {
  fields: Fields;
  board: Board; loadFailed: boolean; partnerState: "on" | "off" | "error";
}) {
  const [province, setProvince] = useState("");
  const [onlyVacant, setOnlyVacant] = useState(false);
  const vacant = onlyVacant && partnerState === "on";
  const companies = board.companies.filter(row => (!province || row.province === province) && (!vacant || row.slot?.vacant));
  const slots = board.slots.filter(row => !province || row.province === province);
  return <div className="min-w-0 space-y-6">
    <section className="min-w-0 space-y-3" aria-label="고객사별 영업 지역">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">고객사별 영업 지역</h2>
        <label className="flex items-center gap-2 text-sm">시도
          <select className="maju-input" value={province} onChange={event => setProvince(event.target.value)}>
            <option value="">전체 시도</option>
            {KOREAN_PROVINCES.map(name => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
      </div>
      {partnerState === "on" && <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" checked={onlyVacant} onChange={event => setOnlyVacant(event.target.checked)} />
        영업 중인데 제휴 빈 지역
      </label>}
      <CommonDataTable columns={coverageColumns(fields, partnerState)} rows={companies} rowKey={row => row.key} phoneCards selectable={false}
        settingsKey="admin-assigned-regions" filename="고객사별 영업 지역.csv"
        error={loadFailed ? "고객사 영업 지역을 불러오지 못했습니다." : null} emptyMessage="이 조건에 등록된 영업 지역이 없습니다." />
    </section>
    <section className="min-w-0 space-y-3" aria-label="제휴 분야별 빈자리">
      <h2 className="text-lg font-bold">제휴 분야별 빈자리</h2>
      {partnerState === "off" ? <p>제휴 기능이 꺼져 있습니다.</p>
        : partnerState === "error" ? <p role="alert">제휴 현황을 불러오지 못했습니다.</p>
        : <>
          <p className="text-sm">광고 · 전국 · {board.advertising || "빈자리"}</p>
          <CommonDataTable columns={slotColumns(fields)} rows={slots} rowKey={row => row.area} phoneCards selectable={false}
            settingsKey="admin-partner-regions" filename="제휴 분야별 빈자리.csv" emptyMessage="이 조건에 등록된 시군구가 없습니다." />
        </>}
    </section>
  </div>;
}
