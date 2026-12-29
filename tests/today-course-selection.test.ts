import { describe, expect, it } from "vitest";

import { resolveCourseSelectedStoreId } from "../components/today-course-view";

describe("현재 코스 선택 정류장 복원", () => {
  const orderedStoreIds = ["stop-a", "stop-b", "stop-c"];

  it("배송 이력에서 돌아오면 기존 선택 정류장을 목록·지도 공통 선택으로 복원한다", () => {
    expect(resolveCourseSelectedStoreId("stop-b", orderedStoreIds)).toBe("stop-b");
  });

  it("현재 코스 안의 유효한 선택은 유지하고 사라진 선택만 첫 정류장으로 보정한다", () => {
    expect(resolveCourseSelectedStoreId("stop-c", orderedStoreIds)).toBe("stop-c");
    expect(resolveCourseSelectedStoreId("removed", orderedStoreIds)).toBe("stop-a");
    expect(resolveCourseSelectedStoreId("", [])).toBe("");
  });
});
