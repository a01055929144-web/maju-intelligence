import { describe, expect, it } from "vitest";
import { ATTACH_MAX_PAGES, documentPageImages } from "../lib/print/document-page-images";

describe("함께 인쇄할 회사 자료", () => {
  it("이미지 자료는 그대로 한 쪽으로 붙인다(PDF만 쪽마다 그린다)", async () => {
    expect(await documentPageImages("https://example.test/flyer.png", "image/png")).toEqual(["https://example.test/flyer.png"]);
    expect(ATTACH_MAX_PAGES).toBe(12);
  });
});
