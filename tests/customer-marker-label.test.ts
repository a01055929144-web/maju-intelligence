import { describe, expect, it } from "vitest";
import { customerMarkerLabel, isCompactCustomerLevel } from "../components/map/customer-marker-label";
import { markerIndustryIcon, markerNameLines, markerStatus } from "../components/map/marker-html";

describe("거래처 마커 알약 라벨 (47-2b)", () => {
  it("등급 보기: 배지는 등급, title은 C등급 · 상호(차량 보기와 같은 형식)", () => {
    expect(customerMarkerLabel({ label: "C", name: "가짜상회" })).toEqual({ badge: "C", title: "C등급 · 가짜상회" });
  });
  it("차량 보기: 배지는 차량 번호, title은 N호차 · 상호(name의 '배송차 ·'는 쓰지 않는다)", () => {
    expect(customerMarkerLabel({ label: "1", markerColor: "#2563eb", name: "1호차 · 가짜상회", displayName: "가짜상회" })).toEqual({ badge: "1", title: "1호차 · 가짜상회" });
  });
  it("미배정('?')은 배지 '미', title 미배정", () => {
    expect(customerMarkerLabel({ label: "?", name: "배송차 미지정 · 가짜상회", displayName: "가짜상회" })).toEqual({ badge: "미", title: "미배정 · 가짜상회" });
  });
  it("등급이 빈 거래처는 배지 '-', title은 상호만", () => {
    expect(customerMarkerLabel({ label: "", name: "가짜상회" })).toEqual({ badge: "-", title: "가짜상회" });
  });
  it("축소는 level 7 이상부터(거래처 개수와 무관)", () => {
    expect([5, 6].map(isCompactCustomerLevel)).toEqual([false, false]);
    expect([7, 12].map(isCompactCustomerLevel)).toEqual([true, true]);
  });
});

describe("CC29-18 작은 지도 마커", () => {
  it("리드는 기존 업종에 맞는 아이콘을 쓰고 미확인은 공통 핀으로 둔다", () => {
    expect(markerIndustryIcon("카페/디저트")).toBe("☕");
    expect(markerIndustryIcon("일반음식점")).toBe("🍽️");
    expect(markerIndustryIcon("소매업")).toBe("🛍️");
    expect(markerIndustryIcon("미분류")).toBe("📍");
  });

  it("상호명을 약 8글자 기준 최대 두 줄로 자르고 넘치면 말줄임한다", () => {
    expect(markerNameLines("선린식품 논현점")).toEqual(["선린식품", "논현점"]);
    expect(markerNameLines("가나다라마바사아자차카타파하매우긴상호")).toEqual(["가나다라마바사아", "자차카타파하매…"]);
  });

  it("확인 필요가 완료보다 우선하고 나머지 배지는 만들지 않는다", () => {
    expect(markerStatus(true, true)).toBe("needs-check");
    expect(markerStatus(false, true)).toBe("complete");
    expect(markerStatus(false, false)).toBeNull();
  });
});
