"use client";

import type { ChangeEvent, ReactNode } from "react";
import { Button } from "@/components/ui/button";

type Review = "mapping" | "quality" | "save";
type Props = {
  filename: string;
  mappingLabel: string;
  onFile: (event: ChangeEvent<HTMLInputElement>) => void;
  busy: boolean;
  ready: boolean;
  saved: boolean;
  savedCount: number;
  statusText: string;
  summary: { rows: number; duplicateCandidates: number; issueRows: unknown[]; invalidBusinessNumbers: unknown[] };
  onSave: () => void;
  ledgerHref: string;
  mapping: ReactNode;
  preset: ReactNode;
  review: Review;
  selectReview: (tab: Review) => void;
  onDownload: () => void;
};

export function CustomerImportSteps({ filename, mappingLabel, onFile, busy, ready, saved, savedCount, statusText, summary,
  onSave, ledgerHref, mapping, preset, review, selectReview, onDownload }: Props) {
  const errors = summary.issueRows.length + summary.invalidBusinessNumbers.length;
  const tabs = [["mapping", "2 열 연결 · 헤더 매칭"], ["quality", "3 검사"], ["save", "4 저장"]] as const;
  return <section aria-label="거래처 엑셀 올리기" className="min-w-0 space-y-4">
    <label className="block space-y-2 text-sm font-semibold">
      <span>1 파일 선택</span>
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
        <p>필수값 누락 {summary.issueRows.length}행 · 사업자번호 오류 {summary.invalidBusinessNumbers.length}행 · 중복 후보 {summary.duplicateCandidates}건</p>
        {errors > 0 ? <Button variant="outline" onClick={onDownload}>오류행 내려받기</Button>
          : <Button onClick={() => selectReview("save")}>검사 결과 확인 후 저장 단계로</Button>}
      </>}
      {review === "save" && (saved ? <>
        {Number.isInteger(savedCount) && savedCount >= 0 && savedCount <= summary.rows && <p>저장 {savedCount}행 · 건너뜀 {summary.rows - savedCount}행</p>}
        <a href={ledgerHref} className="maju-button-secondary">매출처 보기</a>
      </> : <Button disabled={busy || !ready || errors > 0} onClick={onSave}>{busy ? "저장 중" : "거래처 저장"}</Button>)}
    </div>}
  </section>;
}
