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
});
