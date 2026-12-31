import { expect, test, vi } from "vitest";
import { regionFromAddress, activePartner, membershipRegion, type Membership } from "../domains/partner/membership";
import { isFeatureEnabled } from "../lib/feature-flags";

test("지역과 분야가 같은 참여사만 충돌하고 광고는 전국 한 곳이다", () => {
  const item: Membership = { id: "a", company_id: "sample", region: "가상도 가상시", category: "general", status: "active" };
  expect(activePartner([item], "general", " 가상도 가상시 ")).toBe(item);
  expect(activePartner([item], "meat", "가상도 가상시")).toBeUndefined();
  expect(activePartner([item], "general", "가상도 합성군")).toBeUndefined();
  expect(activePartner([{ ...item, status: "paused" }], "general", "가상도 가상시")).toBeUndefined();
  expect(activePartner([{ ...item, status: "ended" }], "general", "가상도 가상시")).toBeUndefined();
  expect(activePartner([{ ...item, category: "ads", region: "*" }], "ads", "합성군")?.id).toBe("a");
  expect(() => membershipRegion("oil", "*")).toThrow();
});

test("회사 허용 목록이 없으면 전역 설정만으로 열리지 않는다", () => {
  try {
    vi.stubEnv("FEATURE_PARTNER_NETWORK", "true");
    vi.stubEnv("FEATURE_PARTNER_NETWORK_COMPANY_IDS", "");
    expect(isFeatureEnabled("PARTNER_NETWORK", "sample")).toBe(false);
    vi.stubEnv("FEATURE_PARTNER_NETWORK_COMPANY_IDS", "sample");
    expect(isFeatureEnabled("PARTNER_NETWORK", "sample")).toBe(true);
    expect(isFeatureEnabled("PARTNER_NETWORK", "other")).toBe(false);
  } finally { vi.unstubAllEnvs(); }
});

test("지역은 시도와 시군구를 함께 쓴다(같은 이름 구 구분)", () => {
  expect(membershipRegion("general", "  서울특별시   강남구 ")).toBe("서울특별시 강남구");
  expect(membershipRegion("general", "경기도 평택시")).toBe("경기도 평택시");
  expect(() => membershipRegion("general", "중구")).toThrow();
  expect(membershipRegion("ads", "아무거나")).toBe("*");
});

test("주소 앞의 시도와 시군구를 함께 사용한다", () => {
  expect(regionFromAddress("서울특별시  중구 합성로")).toBe("서울특별시 중구");
  expect(regionFromAddress("부산광역시 중구 합성길")).toBe("부산광역시 중구");
  expect(regionFromAddress("중구 합성로")).toBeNull();
});
