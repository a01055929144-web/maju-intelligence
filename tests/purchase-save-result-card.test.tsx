import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PurchaseSaveResultCard } from "../components/purchase-import/purchase-save-result-card";

describe("매입가 저장 결과", () => {
  it("현재가 변경은 상태로 알리고 다시 저장을 노출하지 않는다", () => {
    const html = renderToStaticMarkup(<PurchaseSaveResultCard currentCount={3} historyOnlyCount={2} onRetry={() => {}} />);
    expect(html).toContain('aria-label="매입가 저장 결과"');
    expect(html).toContain('role="status"');
    expect(html).toContain("현재 매입가 변경 3품목 / 이력만 2품목");
    expect(html).not.toContain("다시 저장");
    expect(html).not.toContain("매입 전표");
    expect(html).not.toContain("<button");
  });

  it("0건과 미제공을 구분하고 기존 재시도와 되돌리기 동작을 분리한다", () => {
    const html = renderToStaticMarkup(<PurchaseSaveResultCard currentCount={0} historyOnlyCount={7}
      savedRows={0} documentCount={0} onRetry={() => {}} onRestore={() => {}} restoreDisabled />);
    expect(html).toContain('role="alert"');
    expect(html).toContain("현재 매입가가 바뀐 상품이 없습니다. 저장 방식을 확인해 다시 올려 주세요.");
    expect(html).toContain("0행");
    expect(html).toContain("0건");
    expect(html).not.toContain("보류");
    expect(html).toMatch(/<button[^>]*>다시 저장<\/button>/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>되돌리기<\/button>/);
    expect(html).not.toContain("매입 이력 보기");
  });

  it("원본 행 번호를 그대로 표시하고 번호가 없을 때 임의로 채우지 않는다", () => {
    const html = renderToStaticMarkup(<PurchaseSaveResultCard currentCount={2} historyOnlyCount={1}
      savedRows={1200} heldRows={3} documentCount={1} onHistory={() => {}}
      reasons={[{ reason: "합성 단위 확인", count: 2, rows: [4, 29] }, { reason: "합성 연결 필요", count: 1 }]} />);
    for (const token of ["1,200행", "3행", "1건", "합성 단위 확인", "4, 29", "합성 연결 필요", "미제공", "매입 이력 보기"]) {
      expect(html).toContain(token);
    }
    expect(html).not.toContain("되돌리기");
  });
});
