import { describe, expect, it } from "vitest";
import { splitPurchaseResultMessage } from "../domains/pricing/purchase-result-message";

describe("매입 저장 결과 나누기", () => {
  it("요약 문장과 이유별 이력 행을 나눈다", () => {
    const view = splitPurchaseResultMessage("원본 거래 20행 저장과 판매가 재계산을 2묶음으로 완료했습니다. 판매가 변경 완료. 이력만 저장: 7행 합성 버섯: 같은 날 적용 단가 미확정 · 8행 합성 버섯: 같은 날 적용 단가 미확정 · 9행 합성 부추: 단가 0원");
    expect(view.summary).toEqual(["원본 거래 20행 저장과 판매가 재계산을 2묶음으로 완료했습니다.", "판매가 변경 완료."]);
    expect(view.held).toEqual([
      { reason: "같은 날 적용 단가 미확정", rows: [{ row: 7, name: "합성 버섯" }, { row: 8, name: "합성 버섯" }] },
      { reason: "단가 0원", rows: [{ row: 9, name: "합성 부추" }] },
    ]);
  });
  it("이력 행이 없으면 요약만", () => {
    expect(splitPurchaseResultMessage("저장했습니다.").held).toEqual([]);
  });
});
