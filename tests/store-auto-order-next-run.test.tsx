import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { autoOrderAlertAt, nextAutoOrderRun, StoreAutoOrderSettings } from "../components/store-auto-order-settings";

describe("store auto-order next run preview", () => {
  it("finds the next selected weekday in KST regardless of the runtime timezone", () => {
    const mondayAfterRun = new Date("2026-12-07T14:00:00.000Z"); // 월요일 23:00 KST
    expect(nextAutoOrderRun(["월"], "22:30", mondayAfterRun))
      .toEqual(new Date("2026-12-14T13:30:00.000Z"));
  });

  it("rejects an empty weekday or invalid time", () => {
    expect(nextAutoOrderRun([], "22:30", new Date(2026, 11, 7))).toBeNull();
    expect(nextAutoOrderRun(["월"], "24:00", new Date(2026, 11, 7))).toBeNull();
  });

  it("previews the notification thirty minutes before the next run", () => {
    expect(autoOrderAlertAt(new Date("2026-12-07T13:30:00.000Z")))
      .toEqual(new Date("2026-12-07T13:00:00.000Z"));
  });

  it("renders editable schedule controls and a preview without save or run actions", () => {
    const html = renderToStaticMarkup(<StoreAutoOrderSettings enabled />);
    expect(html).toContain("다음 실행 미리보기");
    expect(html).toContain("KST");
    expect(html).toContain('type="time"');
    expect(html).not.toContain("<form");
    expect(html).not.toContain("<button");
  });
});
