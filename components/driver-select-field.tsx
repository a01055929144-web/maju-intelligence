"use client";

import Link from "next/link";

/**
 * 담당자·배송차 선택 드롭다운. 등록된 직원·차량만 고르고, 추가는 설정 화면에서 합니다.
 * entityLabel로 "담당자"/"배송차" 등 어떤 항목을 고르는 드롭다운인지 문구를 바꿔 재사용합니다.
 * 담당자와 배송차는 서로 다른 값일 수 있어(같은 트럭을 여러 담당자가 나눠 쓰거나, 한 담당자가
 * 상황에 따라 다른 차량을 몰 수 있음) 완전히 독립된 값으로 취급합니다.
 *
 * components/sales-route-map-workspace.tsx(거래처 상세 편집)와
 * app/dashboard/settings/staff-management-panel.tsx(직원 배정 기준 연결)가 함께 씁니다.
 */
export function DriverSelectField({
  compact,
  driverOptions,
  entityLabel = "담당자",
  onChange,
  optionLabels,
  settingsHref = "/dashboard/settings/staff",
  value
}: {
  readonly compact?: boolean;
  readonly driverOptions: string[];
  readonly entityLabel?: string;
  readonly onChange: (value: string) => void;
  /** 저장 값과 다른 표시 문구(예: 호차 "1호차" → "1호차 · 번호판"). 없으면 값을 그대로 보여 줍니다. */
  readonly optionLabels?: Readonly<Record<string, string>>;
  readonly settingsHref?: string | null;
  readonly value: string;
}) {
  const options = Array.from(new Set(driverOptions.map((option) => option.trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, "ko", { numeric: true }));
  const isUnregistered = Boolean(value && !options.includes(value.trim()));
  const selectClassName = compact
    ? "h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs font-bold text-slate-900 outline-none focus:border-teal-300"
    : "h-10 min-w-0 rounded-md border border-slate-200 bg-white px-3 font-bold text-slate-950 outline-none focus:border-teal-300 focus:ring-2 focus:ring-teal-100";

  return (
    <div className="space-y-1">
      <select className={selectClassName} onChange={(event) => onChange(event.target.value)} value={value}>
        <option value="">{entityLabel} 미지정</option>
        {isUnregistered ? <option value={value}>등록 안 됨: {value} — 다시 골라 주세요</option> : null}
        {options.map((driver) => <option key={driver} value={driver}>{optionLabels?.[driver] || driver}</option>)}
      </select>
      {settingsHref ? (
        <Link className="inline-flex min-h-11 items-center text-xs font-bold text-teal-700 underline underline-offset-2" href={settingsHref}>
          직원·차량 설정에서 추가
        </Link>
      ) : null}
    </div>
  );
}
