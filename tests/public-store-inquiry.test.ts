import { afterEach, describe, expect, it, vi } from "vitest";
import { normalizeInquiryPhone, storeInquirySourceCode } from "../components/public-store-inquiry";
import { storeInquiryEnabled } from "../lib/store-inquiry-feature";

describe("CC-F1 연락 받기", () => {
  afterEach(() => { vi.unstubAllEnvs(); });
  it("휴대폰은 숫자만 남기고 010 등 휴대폰 번호만 받는다", () => {
    expect(normalizeInquiryPhone("010-0000-0000")).toBe("01000000000");
    expect(normalizeInquiryPhone("02-123-4567")).toBeNull();
    expect(normalizeInquiryPhone("0100")).toBeNull();
  });
  it("출처는 UUID 모양일 때만 넘긴다", () => {
    expect(storeInquirySourceCode("?sourceCode=00000000-0000-4000-8000-0000000000AA")).toBe("00000000-0000-4000-8000-0000000000aa");
    expect(storeInquirySourceCode("?sourceCode=drop'1")).toBeUndefined();
    expect(storeInquirySourceCode("")).toBeUndefined();
  });
  it("회사 스위치는 적힌 회사만 켠다(기본 OFF)", () => {
    expect(storeInquiryEnabled("c1")).toBe(false);
    vi.stubEnv("FEATURE_STORE_INQUIRY_COMPANY_IDS", "c0, c1");
    expect(storeInquiryEnabled("c1")).toBe(true);
    expect(storeInquiryEnabled("c2")).toBe(false);
  });
});
