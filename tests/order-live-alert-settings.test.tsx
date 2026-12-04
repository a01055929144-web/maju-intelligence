import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OrderLiveAlertSettings } from "../components/order-live-alert-settings";

describe("MAJU usage order alert settings", () => {
  it("shows accessible sound and browser alert switches when enabled", () => {
    const html = renderToStaticMarkup(<OrderLiveAlertSettings enabled scope="company:user" />);
    expect(html).toContain("이 브라우저의 주문 알림");
    expect(html).toContain('role="switch" aria-checked="false" aria-describedby="order-sound-description" aria-label="주문 소리"');
    expect(html).toContain('role="switch" aria-checked="false" aria-describedby="browser-alert-description" aria-label="브라우저 알림"');
    expect(html).toContain("꺼짐");
  });

  it("does not offer controls while the company feature is off", () => {
    const html = renderToStaticMarkup(<OrderLiveAlertSettings enabled={false} scope="company:user" />);
    expect(html).toContain("이 회사에서는 실시간 주문 알림을 사용하지 않습니다.");
    expect(html).not.toContain('role="switch"');
  });
});
