import { describe, expect, it } from "vitest";
import { funnelPeriod, staffFunnelRows, stepRate } from "../domains/analytics/drop-funnel-view";
import { kstDateKey } from "../domains/shared/kst-date";

describe("반응 숫자 화면 계산", () => {
  it("직원별 기간 합계·나간 날·이름 없음, 넣고 옴 많은 순", () => {
    const rows = staffFunnelRows([
      { staffId: "a", routeDate: "2026-12-26", dropped: 5, inquiries: 1, signups: 1, firstOrders: 0 },
      { staffId: "a", routeDate: "2026-12-27", dropped: 3, inquiries: 0, signups: 1, firstOrders: 1 },
      { staffId: "b", routeDate: "2026-12-27", dropped: 9, inquiries: 0, signups: 0, firstOrders: 0 },
      { staffId: null, routeDate: "2026-12-27", dropped: 0, inquiries: 0, signups: 1, firstOrders: 0 }
    ], { a: "김합성" });
    expect(rows.map((row) => [row.staffName, row.dropped, row.days, row.signups, row.firstOrders])).toEqual([["이름 없음", 9, 1, 0, 0], ["김합성", 8, 2, 2, 1], ["이름 없음", 0, 0, 1, 0]]);
  });
  it("앞 단계 대비 %, 앞 단계 0이면 없음", () => {
    expect(stepRate(2, 8)).toBe(25);
    expect(stepRate(1, 0)).toBeNull();
  });
  it("성과 기간(끝 미포함)을 KST 날짜(끝 포함)로, 92일 넘으면 자름", () => {
    expect(funnelPeriod(new Date("2026-11-30T15:00:00Z"), new Date("2026-12-31T15:00:00Z"), kstDateKey)).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(funnelPeriod(new Date("2026-06-30T15:00:00Z"), new Date("2026-12-31T15:00:00Z"), kstDateKey).from).toBe("2026-10-01");
  });
});
