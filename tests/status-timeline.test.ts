import { describe, expect, it } from "vitest";
import { buildStatusTimeline } from "../domains/order/status-timeline";

describe("U8 상태 이력", () => {
  it("접수 → 재확인 요청 → 현재 상태가 시간순으로 나온다", () => {
    const timeline = buildStatusTimeline({ status: "received", submittedAt: "2026-11-30T01:00:00Z", updatedAt: "2026-11-30T05:00:00Z",
      history: [{ kind: "reopened", at: "2026-11-30T03:00:00Z", by: "합성 점주" }, { kind: "edited", at: "2026-11-30T02:00:00Z", by: "합성 점주" }] });
    expect(timeline.map((entry) => entry.label)).toEqual(["접수됨", "재확인 요청", "확인됨"]);
  });
  it("재확인이 필요한 접수 상태는 재확인 필요가 마지막에 붙는다", () => {
    const timeline = buildStatusTimeline({ status: "submitted", needsReconfirm: true, submittedAt: "2026-11-30T01:00:00Z", updatedAt: "2026-11-30T04:00:00Z" });
    expect(timeline.map((entry) => entry.label)).toEqual(["접수됨", "재확인 필요"]);
  });
  it("새 주문은 접수됨 하나", () => {
    expect(buildStatusTimeline({ status: "submitted", submittedAt: "2026-11-30T01:00:00Z", updatedAt: "2026-11-30T01:00:00Z" })).toHaveLength(1);
  });
});
