import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { isFeatureEnabled } from "../lib/feature-flags";

const route = readFileSync("app/api/mobile/driver-sales-stops/route.ts", "utf8");
const page = readFileSync("app/mobile/today/page.tsx", "utf8");

afterEach(() => {
  delete process.env.FEATURE_DRIVER_SALES_STOPS;
  delete process.env.FEATURE_DRIVER_SALES_STOPS_COMPANY_IDS;
});

it("CX-46e는 기본 OFF이고 회사 allowlist에서만 열린다", () => {
  expect(isFeatureEnabled("DRIVER_SALES_STOPS", "company-a")).toBe(false);
  process.env.FEATURE_DRIVER_SALES_STOPS_COMPANY_IDS = "company-b,company-a";
  expect(isFeatureEnabled("DRIVER_SALES_STOPS", "company-a")).toBe(true);
  expect(isFeatureEnabled("DRIVER_SALES_STOPS", "company-c")).toBe(false);
});

it("합성 API 계약은 세션 회사와 기사 member로만 정류장을 처리한다", () => {
  expect(route).toContain("auth.customerSession?.companyMemberId");
  expect(route).toContain("company_id=eq.${encodeURIComponent(auth.companyId)}");
  expect(route).toContain("driver_member_id=eq.${encodeURIComponent(auth.customerSession.companyMemberId)}");
  expect(route).toContain('stop_type=eq.sales');
  expect(route).toContain('result: "견적 전달"');
  expect(route).toContain('result: body.outcome === "moved_or_closed" ? "제외" : "거절"');
  expect(page).toContain('isFeatureEnabled("DRIVER_SALES_STOPS", session.companyId)');
});

it("넣고 옴 GPS는 국내 범위 숫자일 때만 그 정류장 칸에 남긴다(2026-12-15)", () => {
  expect(route).toContain("body.latitude > 32 && body.latitude < 39.5");
  expect(route).toContain("completed_latitude: lat, completed_longitude: lng");
  expect(route).toContain("...gps");
});

describe("12/27 고른 매장으로 동선 담기 (PUT)", () => {
  it("기능 스위치·임시 접속을 막고, 지우지 않고 뒤에 붙인다", () => {
    const put = route.slice(route.indexOf("export async function PUT"));
    expect(put).toContain('isFeatureEnabled("DRIVER_SALES_STOPS"');
    expect(put).toContain("temporaryTodayFilter");
    expect(put).toContain("salesEligibleLeadFilter");
    expect(put).not.toContain('method: "DELETE"');
    expect(put).not.toContain('method: "PATCH"');
  });
});
