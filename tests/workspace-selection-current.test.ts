import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

// 12/8 대표 제보: 로그인 2단계에서 현재 회사가 "사용 중"(막힌 버튼)이라 들어갈 길이 없었다.
it("현재 작업공간도 대시보드로 들어가는 링크가 있다", () => {
  const source = readFileSync("components/workspace-selection-panel.tsx", "utf8");
  expect(source).not.toContain('"사용 중"');
  expect(source).toMatch(/isCurrent \? <a [^>]*href=\{CORE_HOME_HREF\}/);
  expect(source).toContain("이 작업공간으로 계속");
  expect(source).not.toMatch(/disabled=\{busy \|\| isCurrent\}/);
});
