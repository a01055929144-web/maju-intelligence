import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MobileButton, MobileCardButton, MobileChip, mobileButtonClass } from "../components/ui/mobile";

describe("휴대폰(기사·직원) 화면 공용 부품(12/8 대표 결정)", () => {
  it("버튼은 테마 변수 모양 클래스만 쓰고 실제 px 높이(44·48·56·64)", () => {
    expect(mobileButtonClass()).toContain("mobile-primary-action");
    expect(mobileButtonClass()).toContain("min-h-[48px]");
    expect(mobileButtonClass({ variant: "secondary", size: "sm" })).toMatch(/mobile-secondary-action.*min-h-\[44px\]/);
    expect(mobileButtonClass({ variant: "danger", size: "lg" })).toContain("mobile-danger-action");
    expect(mobileButtonClass({ size: "xl" })).toContain("min-h-[64px]");
    expect(mobileButtonClass({ variant: "warning", size: "sm" })).toContain("mobile-warning-action");
    expect(renderToStaticMarkup(<MobileButton>배송 완료</MobileButton>)).toContain('type="button"');
  });

  it("칩·카드는 selected를 aria-pressed로 알리고 44px·56px 이상", () => {
    const chip = renderToStaticMarkup(<MobileChip selected>부재</MobileChip>);
    expect(chip).toContain('aria-pressed="true"');
    expect(chip).toContain("min-h-[44px]");
    const card = renderToStaticMarkup(<MobileCardButton selected={false}>정류장</MobileCardButton>);
    expect(card).toContain('aria-pressed="false"');
    expect(card).toContain("min-h-[56px]");
  });

  it("색은 테마 변수로만(어두운·밝은 화면 모두 빨강 변수 정의)", () => {
    const css = readFileSync("app/globals.css", "utf8");
    expect(css.match(/--mobile-danger:/g)).toHaveLength(2);
    expect(css).toMatch(/\.mobile-danger-action \{[^}]*var\(--mobile-danger/);
    expect(css).toMatch(/\.mobile-warning-action \{[^}]*var\(--mobile-warning/);
    expect(css).toMatch(/\.mobile-chip\[aria-pressed="true"\]/);
    expect(readFileSync("components/ui/mobile/mobile-button.tsx", "utf8")).not.toMatch(/#[0-9a-f]{3,6}\b|bg-(?:teal|rose|slate)-/i);
  });
});
