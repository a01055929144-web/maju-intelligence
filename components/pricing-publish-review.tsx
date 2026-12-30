import { useState } from "react";
import { documentDisplayPrice, type DocumentContent, type PrintLine } from "@/domains/pricing/document";
import { documentPriceEdit, reviewSheetLines, type ReviewPrices } from "@/domains/pricing/document-publish-review";
import { formatWon } from "@/domains/shared/money";
import { MoneyInput } from "./money-input";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";
import { Notice } from "./ui/notice";

export function PricingPublishReview({ content, prices, busy, error, onRows, onClose, onPublish, onRefresh }: {
  content: DocumentContent;
  prices: ReviewPrices | null;
  busy: boolean;
  error: string;
  onRows: (lines: PrintLine[]) => void;
  onClose: () => void;
  onPublish: () => void;
  onRefresh: () => void;
}) {
  const lines = content.lines;
  const checks = reviewSheetLines(lines, prices);
  const [initial] = useState(() => new Set(checks.filter(row => row.needsReview).map(row => row.index)));
  const [accepted, setAccepted] = useState(false);
  const shown = checks.filter(row => row.needsReview || initial.has(row.index));
  const count = (key: "zero" | "below" | "soldOut" | "tax" | "unchecked") => checks.filter(row => row[key]).length;
  const visible = lines.filter(line => line.visible).length;
  const blocked = !prices || !visible || checks.some(row => row.zero || row.tax || row.soldOut);
  const warning = checks.some(row => row.below || row.unchecked);
  const includesTax = content.display?.priceIncludesTax === true;
  function update(index: number, next: PrintLine) {
    setAccepted(false);
    onRows(lines.map((line, i) => i === index ? next : line));
  }

  return <Dialog title="단가표 발행 전 점검" size="lg" fullScreenOnMobile onClose={onClose}>
    <div className="min-w-0 space-y-3">
      <p className="break-words font-bold">{content.title} · 발행 대상 {visible}개</p>
      <div className="flex flex-wrap gap-3" role="status">
        <span>판매가 0원 {count("zero")}개</span>
        <span>마진 기준 미달 {count("below")}개</span>
        <span>품절 {count("soldOut")}개</span>
        <span>과세 미확정 {count("tax")}개</span>
      </div>
      <p className="text-sm">수정은 이 초안에 반영됩니다. 품절은 원장의 상태를 유지하고 이번 단가표에서만 숨길 수 있습니다.</p>
      {error && <Notice kind="error">{error}</Notice>}
      {!prices && <Notice kind="error">마진 기준과 품절 정보를 조회하지 못했습니다. 다시 점검해 주세요.</Notice>}
      {prices && !prices.stockEnabled && <p>회사 품절 표시 기능이 꺼져 있어 행사 잔량만 확인합니다.</p>}
      {prices && count("unchecked") > 0 && <p>상품 연결·매입가 확인 필요 {count("unchecked")}개</p>}
      {prices && !shown.length && <p>점검할 품목이 없습니다.</p>}
      <ul className="divide-y">
        {shown.map(({ line, index, zero, tax, soldOut, below, target, margin, suggested, unchecked, needsReview }) => {
          const name = `${index + 1}. ${line.displayName}`;
          return <li key={index} className="space-y-2 py-3">
            <p className="break-all font-semibold">{name} · {line.spec} {line.unit}</p>
            <p>{[
              zero && "판매가 0원", soldOut && "품절", tax && "과세 미확정",
              below && `마진 기준 미달 (현재 ${margin?.toFixed(2)}% / 기준 ${target}%)`,
              unchecked && "마진 확인 필요", !line.visible && "발행 제외", !needsReview && line.visible && "수정 완료"
            ].filter(Boolean).join(" · ")}</p>
            <div className="flex flex-wrap items-end gap-2">
              <label>판매가{includesTax && line.taxType === "taxable" ? " (세금 포함)" : ""}
                <MoneyInput ariaLabel={`${name} 점검 판매가`} className="maju-input block w-32 text-right" disabled={busy || !!line.promotionId}
                  value={documentDisplayPrice(line.price, line.taxType, includesTax, line.priceIncludesTax)}
                  onCommit={value => update(index, documentPriceEdit(line, value ?? 0, includesTax))} />
              </label>
              {suggested !== null && (zero || below) && <Button disabled={busy} type="button" variant="outline"
                onClick={() => update(index, { ...line, price: suggested, priceSource: "edited" })}>
                기준가 {formatWon(documentDisplayPrice(suggested, line.taxType, includesTax))} 적용
              </Button>}
              <label>과세 구분
                <select className="maju-input block" aria-label={`${name} 과세 구분`} disabled={busy || !!line.promotionId}
                  value={tax ? "unknown" : line.taxType} onChange={e => update(index, { ...line, taxType: e.target.value as PrintLine["taxType"] })}>
                  <option value="unknown" disabled>확인 필요</option>
                  <option value="taxable">과세</option><option value="exempt">면세</option>
                </select>
              </label>
              <Button disabled={busy} variant="outline" type="button" onClick={() => update(index, { ...line, visible: !line.visible })}>
                {line.visible ? "발행 제외" : "다시 포함"}
              </Button>
            </div>
            {line.promotionId && <p className="text-sm">행사 가격과 과세는 행사 원본에서 수정하세요.</p>}
          </li>;
        })}
      </ul>
      {!visible && <p role="alert">발행할 품목이 한 개 이상 필요합니다.</p>}
      {prices && warning && <label className="flex min-h-[44px] items-center gap-2">
        <input type="checkbox" disabled={busy} checked={accepted} onChange={e => setAccepted(e.target.checked)} />
        기준 미달 또는 확인하지 못한 품목을 검토했고 현재 가격으로 발행합니다.
      </label>}
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} onClick={onClose} variant="outline" type="button">편집으로 돌아가기</Button>
        <Button disabled={busy} onClick={() => { setAccepted(false); onRefresh(); }} variant="outline" type="button">다시 점검</Button>
        <Button disabled={busy || blocked || (warning && !accepted)} onClick={onPublish} type="button">점검 후 버전 확정</Button>
      </div>
    </div>
  </Dialog>;
}
