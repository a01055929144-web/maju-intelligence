import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StoreAutoOrderSettings } from "../components/store-auto-order-settings";
import { isFeatureEnabled } from "../lib/feature-flags";

afterEach(() => vi.unstubAllEnvs());

describe("store auto-order settings preview", () => {
  it("stays hidden while STORE_AUTO_ORDER is off", () => {
    vi.stubEnv("FEATURE_STORE_AUTO_ORDER", "");
    vi.stubEnv("FEATURE_STORE_AUTO_ORDER_COMPANY_IDS", "");

    expect(isFeatureEnabled("STORE_AUTO_ORDER", "company-a")).toBe(false);
    expect(renderToStaticMarkup(<StoreAutoOrderSettings enabled={false} />)).toBe("");
  });

  it("shows a read-only preview without a save or execution path", () => {
    const html = renderToStaticMarkup(<StoreAutoOrderSettings enabled />);
    expect(html).toContain('aria-label="자동 주문 설정"');
    expect(html).toContain('<input type="checkbox"/>지난번 주문과 같게 담기');
    expect(html).toContain("border-teal-600 bg-teal-50 text-teal-900");
    expect(html).toContain("border-slate-200 bg-white text-slate-700");
    expect(html).toContain("자동 주문 30분 전에 알림");
    expect(html).toContain("<fieldset");
    expect(html).toContain("disabled");
    expect(html).not.toContain("<form");
    expect(html).not.toContain("action=");
    expect(html).not.toContain("<button");
  });
});
