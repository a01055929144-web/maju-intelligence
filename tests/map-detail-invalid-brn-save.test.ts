import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

// 12/28 대표: 사업자번호가 비었거나 유효하지 않아도 거래처 상세 [변경 저장]은 막지 않는다(안내 + 배지만).
it("거래처 상세 저장은 사업자번호 유효성으로 막히지 않는다", () => {
  const source = readFileSync("components/map/map-place-detail.tsx", "utf8");
  const save = source.slice(source.indexOf("const saveDraft = async"), source.indexOf("setIsSaving(true);", source.indexOf("const saveDraft = async")));
  expect(save).not.toContain("return;");
  expect(source).toContain("사업자번호가 유효하지 않습니다(확인 필요)");
  expect(source).toContain('{businessNumberValid ? "사업자번호 유효" : "사업자번호 확인"}');
});
