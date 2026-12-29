import { describe, expect, it } from "vitest";
import { alignBlockers, saveBlockers } from "../application/pricing/purchase-import-blockers";

describe("purchase import blockers", () => {
  it("is empty when nothing blocks", () => {
    expect(alignBlockers({ missingColumns: [], unresolvedConflicts: 0 })).toEqual([]);
    expect(saveBlockers({ relinkRows: [], missingUnits: 0, suspects: 0 })).toEqual([]);
  });
  it("names each ② reason, and hides the parse error while a required column is missing", () => {
    expect(alignBlockers({ missingColumns: ["품목", "단가"], previewError: "필수 열", unresolvedConflicts: 3 }).map((r) => r.text)).toEqual(["품목·단가 열 고르기", "같은 날 가격 2개 3건 정리"]);
    expect(alignBlockers({ missingColumns: [], previewError: "구매일을 읽지 못했습니다", unresolvedConflicts: 0 })).toEqual([{ target: "mapping", text: "구매일을 읽지 못했습니다" }]);
  });
  it("names each ③ reason", () => {
    expect(saveBlockers({ relinkRows: [3, 4], missingUnits: 1, suspects: 2 }).map((r) => r.text)).toEqual(["단위가 바뀐 2행 상품 연결 다시 확인", "단위 빈 칸 1개 채우기", "중복 의심 2건 정리(신규 탭)"]);
  });
});
