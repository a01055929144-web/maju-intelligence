"use client";

import type { ChangeEvent, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { CommonDataTable, type CommonTableColumn } from "@/components/common-data-table";

type Issue = { line: number; problem: string; remedy: string };
const columns: CommonTableColumn<Issue>[] = [
  { key: "line", label: "원본 행", value: row => row.line },
  { key: "problem", label: "오류 항목", value: row => row.problem },
  { key: "remedy", label: "수정 방법", value: row => row.remedy },
];

type Review = "mapping" | "quality" | "save";
type Props = {
  filename: string;
  mappingLabel: string;
  onFile: (event: ChangeEvent<HTMLInputElement>) => void;
  busy: boolean;
  ready: boolean;
  saved: boolean;
  savedCount: number;
  outcome?: ReturnType<typeof import("@/domains/customer/import-outcome").customerImportOutcome>;
  downloadSkipped: () => void;
  statusText: string;
  summary: {
    rows: number;
    repeatRows: { rowNumber: number; firstRow: number; byNumber: boolean }[];
    issueRows: { rowNumber: number; missingLabels: string[] }[];
    invalidBusinessNumbers: { rowNumber: number }[];
  };
  onSave: () => void;
  ledgerHref: string;
  mapping: ReactNode;
  preset: ReactNode;
  review: Review;
  selectReview: (tab: Review) => void;
  onDownload: () => void;
};

export function CustomerImportSteps({ filename, mappingLabel, onFile, busy, ready, saved, savedCount, outcome, downloadSkipped, statusText, summary,
  onSave, ledgerHref, mapping, preset, review, selectReview, onDownload }: Props) {
  const issues = [
    ...summary.issueRows.map(row => ({ line: row.rowNumber, problem: row.missingLabels.join(", "), remedy: "필수값을 채워 파일을 다시 올리세요." })),
    ...summary.invalidBusinessNumbers.map(row => ({ line: row.rowNumber, problem: "사업자번호 오류", remedy: "원본의 사업자번호를 확인하고 다시 올리세요." })),
  ].sort((a, b) => a.line - b.line);
  const errors = issues.length;
  const tabs = [["mapping", "2 열 맞추기 · 헤더 매칭"], ["quality", "3 검사"], ["save", "4 저장"]] as const;
  return <section aria-label="거래처 엑셀 올리기" className="min-w-0 space-y-4">
    <label className="block space-y-2 text-sm font-semibold">
      <span>1 파일</span>
      <input className="maju-input block w-full min-w-0" type="file" accept=".xlsx,.csv" disabled={busy} onChange={onFile} />
    </label>
    <p role="status" className="break-words text-sm text-slate-600">{statusText}</p>
    {summary.rows > 0 && <div id="review-panel" className="space-y-3">
      <p className="break-all text-sm">{filename} · {summary.rows}행</p>
      <span className="text-sm">{mappingLabel}</span>
      <div className="flex flex-wrap gap-2">
        {tabs.map(([key, label]) => <Button key={key} type="button" variant={review === key ? "accent" : "outline"}
          aria-pressed={review === key} disabled={busy || saved || (key !== "mapping" && !ready) || (key === "save" && (errors > 0 || review === "mapping"))}
          onClick={() => selectReview(key)}>{label}</Button>)}
      </div>
      {review === "mapping" && <>{mapping}{preset}</>}
      {review === "quality" && <>
        <p>필수값 누락 {summary.issueRows.length}행 · 사업자번호 오류 {summary.invalidBusinessNumbers.length}행</p>
        {errors > 0 && <CommonDataTable phoneCards settingsKey="customer-import-errors" columns={columns}
          rowKey={row => String(row.line) + row.problem} rows={issues} />}
        <p>파일 내 중복 후보 {summary.repeatRows.length}건 · 기존 거래처와의 중복은 확인하지 않았습니다. 같은 사업자번호로 배송지를 추가할 때는 저장 전에 기존 거래처와 중복 허용 설정을 확인하세요.</p>
        {summary.repeatRows.length > 0 && <CommonDataTable phoneCards settingsKey="customer-import-candidates"
          columns={columns.map(column => column.key === "problem" ? { ...column, label: "중복 기준" } : column)}
          rowKey={row => String(row.line)} rows={summary.repeatRows.map(row => ({
            line: row.rowNumber, problem: row.byNumber ? "사업자번호·종사업장번호·배송주소" : "상호명과 주소",
            remedy: `${row.firstRow}행과 같은 매장인지 확인하세요.`,
          }))} />}
        {errors > 0 ? <Button variant="outline" onClick={onDownload}>오류행 내려받기</Button>
          : <Button onClick={() => selectReview("save")}>검사 결과 확인 후 저장 단계로</Button>}
      </>}
      {review === "save" && (saved ? <>
        {outcome ? <>
          <p>저장 {savedCount}곳 · 건너뜀 {outcome.lines.length}곳</p>
          {outcome.lines.length > 0 && <>
            <p>{[outcome.empty && "상호명 누락 " + outcome.empty + "곳", outcome.duplicates && "같은 이름의 기존 거래처 " + outcome.duplicates + "곳"].filter(Boolean).join(" · ")}</p>
            <Button type="button" variant="outline" onClick={downloadSkipped}>건너뛴 줄 엑셀 내려받기</Button>
          </>}
          {outcome.failed > 0 && <p role="alert">저장 실패 {outcome.failed}행 · 실패 묶음은 내려받기에 포함되지 않습니다.</p>}
        </> : <p role="alert">저장 건수와 원본 행을 대조할 수 없습니다. 등록 이력을 확인해 주세요.</p>}
        <a href={ledgerHref} className="maju-button-secondary">매출처 보기</a>
      </> : <Button disabled={busy || !ready || errors > 0} onClick={onSave}>{busy ? "저장 중" : "거래처 저장"}</Button>)}
    </div>}
  </section>;
}
