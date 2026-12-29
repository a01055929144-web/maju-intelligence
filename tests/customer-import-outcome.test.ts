import { describe, expect, it } from "vitest";
import { customerImportOutcome } from "../domains/customer/import-outcome";

describe("거래처 저장 결과", () => {
  it("저장된 같은 번호의 지점은 건너뛰지 않는다", () => {
    expect(customerImportOutcome(2, 2, {})?.lines).toEqual([]);
  });
  it("빈 상호 제외 후의 동명 경고를 원본 데이터 순번으로 되돌린다", () => {
    expect(customerImportOutcome(4, 2, { skippedRowNumbers: [2], duplicateWarnings: [{ rowNumber: 2 }] }))
      .toEqual({ empty: 1, duplicates: 1, failed: 0, lines: [
        { line: 2, reason: "상호명 누락" }, { line: 3, reason: "같은 이름의 기존 거래처" },
      ] });
  });
  it("실패한 묶음은 건너뛴 행에 섞지 않는다", () => {
    expect(customerImportOutcome(3, 1, { normalizedBatchFailures: [{ rows: 2 }] })).toMatchObject({ failed: 2, lines: [] });
  });
  it("저장 수 불일치·범위 밖·중복 경고는 파일로 내보내지 않는다", () => {
    expect(customerImportOutcome(2, 1, {})).toBeNull();
    expect(customerImportOutcome(2, 1, { skippedRowNumbers: [3] })).toBeNull();
    expect(customerImportOutcome(2, 0, { duplicateWarnings: [{ rowNumber: 1 }, { rowNumber: 1 }] })).toBeNull();
  });
});
