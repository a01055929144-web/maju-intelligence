import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StoreAutoOrderSettings } from "../components/store-auto-order-settings";

describe("store auto-order settings preview", () => {
  it("stays hidden while STORE_AUTO_ORDER is off", () => {
    expect(renderToStaticMarkup(<StoreAutoOrderSettings enabled={false} />)).toBe("");
  });

  it("shows the prepared schedule and notice without a save action", () => {
    const html = renderToStaticMarkup(<StoreAutoOrderSettings enabled />);
    expect(html).toContain('aria-label="자동 주문 설정"');
    expect(html).toContain("지난번 주문과 같게 담기");
    expect(html).toContain("자동 주문 30분 전에 알림");
    expect(html).toContain("disabled");
    expect(html).not.toContain("저장</button>");
  });
});
