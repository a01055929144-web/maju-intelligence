import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("mobile map sheet contract", () => {
  const source = readFileSync("components/mobile-map-sheet.tsx", "utf8");
  it("reuses the three-height shared BottomSheet", () => {
    expect(source).toContain("<BottomSheet");
    expect(source).toContain('setHeight("medium")');
  });
  it("starts with 30 items and offers more without virtual scrolling", () => {
    expect(source).toContain("useState(30)");
    expect(source).toContain("더 보기");
    expect(source).not.toContain("virtual");
  });
  it("links the lead sheet back to delivery stops", () => {
    expect(source).toContain('href="/mobile/today"');
    expect(source).toContain("정류장");
  });
});

describe("mobile delivery stop sheet contract", () => {
  const source = readFileSync("components/mobile-driver-route-workspace.tsx", "utf8");
  it("raises the sheet for a selected pin and pages stops by 30", () => {
    expect(source).toContain('setHeight("medium")');
    expect(source).toContain("stops.slice(0, limit)");
    expect(source).toContain("value + 30");
  });
});
