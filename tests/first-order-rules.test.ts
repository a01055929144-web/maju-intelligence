import { describe, expect, it } from "vitest";
import { cutoffClock, firstOrderFooterNote, matchesFirstOrderQuery, preorderBadge } from "../domains/order/first-order-rules";
import type { DeliveryPolicy } from "../domains/order/order-rules";

const policy = (over: Partial<DeliveryPolicy> = {}): DeliveryPolicy => ({
  weekdays: [1, 2, 3, 4, 5], cutoffDaysBefore: 1, cutoffTime: "23:00", minimumAmount: 30000, minimumPolicy: "block", deliveryFee: 0, holidays: [], ...over,
});
const base = { deliveryDate: "2026-12-08", today: "2026-12-07" };

describe("firstOrderFooterNote", () => {
  it("담은 게 없으면 안내를 보이지 않는다", () => {
    expect(firstOrderFooterNote({ ...base, subtotal: 0, policy: policy() })).toBeNull();
  });
  it("최소 금액이 모자라면 모자란 금액을 알린다", () => {
    expect(firstOrderFooterNote({ ...base, subtotal: 12500, policy: policy() }))
      .toEqual({ kind: "short", text: "17,500원 더 담으면 배송돼요 (최소 30,000원)" });
  });
  it("최소 금액이 없거나 충족이면 배송 가능과 마감 시각을 알린다", () => {
    expect(firstOrderFooterNote({ ...base, subtotal: 30000, policy: policy() }))
      .toEqual({ kind: "enough", text: "내일 배송 가능 · 오늘 밤 11시 마감" });
    expect(firstOrderFooterNote({ ...base, subtotal: 100, policy: policy({ minimumAmount: 0 }) })?.kind).toBe("enough");
  });
  it("fee 설정은 배송비가 없어지는 금액을 알린다(배송비 값이 있으면 금액까지)", () => {
    expect(firstOrderFooterNote({ ...base, subtotal: 12500, policy: policy({ minimumPolicy: "fee", deliveryFee: 3000 }) }))
      .toEqual({ kind: "short", text: "17,500원 더 담으면 배송비(3,000원)가 없어요" });
    expect(firstOrderFooterNote({ ...base, subtotal: 12500, policy: policy({ minimumPolicy: "fee", deliveryFee: 0 }) })?.text)
      .toBe("17,500원 더 담으면 배송비가 없어요");
    expect(firstOrderFooterNote({ ...base, subtotal: 30000, policy: policy({ minimumPolicy: "fee", deliveryFee: 3000 }) })?.kind).toBe("enough");
  });
  it("notice 설정은 모자라도 충족 문구만 쓴다", () => {
    expect(firstOrderFooterNote({ ...base, subtotal: 100, policy: policy({ minimumPolicy: "notice" }) })?.kind).toBe("enough");
  });
  it("당일 마감·먼 날짜는 날짜 말로 풀어 쓴다", () => {
    expect(firstOrderFooterNote({ deliveryDate: "2026-12-07", today: "2026-12-07", subtotal: 1, policy: policy({ minimumAmount: 0, cutoffDaysBefore: 0, cutoffTime: "09:30" }) })?.text)
      .toBe("오늘 배송 가능 · 오늘 오전 9시 30분 마감");
    expect(firstOrderFooterNote({ deliveryDate: "2026-12-10", today: "2026-12-06", subtotal: 1, policy: policy({ minimumAmount: 0, cutoffDaysBefore: 2 }) })?.text)
      .toBe("12/10 배송 가능 · 모레 밤 11시 마감");
  });
});

it("cutoffClock", () => {
  expect(cutoffClock("23:00")).toBe("밤 11시");
  expect(cutoffClock("14:00")).toBe("오후 2시");
  expect(cutoffClock("00:00")).toBe("오전 12시");
});

it("선주문 배지는 하루 이상 전에 마감하는 상품에만 붙는다", () => {
  expect(preorderBadge(undefined)).toBeNull();
  expect(preorderBadge({ daysBefore: 0, time: "10:00" })).toBeNull();
  expect(preorderBadge({ daysBefore: 1, time: "14:00" })).toBe("선주문 · 전날 14시");
  expect(preorderBadge({ daysBefore: 2, time: "09:00" })).toBe("선주문 · 2일 전 9시");
});

it("검색은 이름·규격·브랜드를 즉시 거른다", () => {
  const line = { name: "양파", spec: "국내산 15kg", brand: "A사" };
  expect(matchesFirstOrderQuery(line, "")).toBe(true);
  expect(matchesFirstOrderQuery(line, " 양 ")).toBe(true);
  expect(matchesFirstOrderQuery(line, "15KG")).toBe(true);
  expect(matchesFirstOrderQuery(line, "a사")).toBe(true);
  expect(matchesFirstOrderQuery(line, "대파")).toBe(false);
});

import { cutoffLine, firstOrderStage } from "../domains/order/first-order-rules";
it("매장 홈 마감 한 줄과 체크리스트 단계", () => {
  expect(cutoffLine({ deliveryDate: "2026-12-08", today: "2026-12-07", policy: policy() })).toBe("오늘 밤 11시까지 주문하면 내일 도착");
  expect(firstOrderStage({ hasAddress: false, hasOrder: false })).toBe("address");
  expect(firstOrderStage({ hasAddress: true, hasOrder: false })).toBe("order");
  expect(firstOrderStage({ hasAddress: false, hasOrder: true })).toBeNull();
});

import { cutoffFailureText, josa, koreanDay, nextDeliveryDay } from "../domains/order/first-order-rules";
it("조사·날짜·다음 배송일·마감 실패 문구", () => {
  expect(josa("11월 정기 단가표", "은", "는")).toBe("는");
  expect(josa("시험유통", "이", "가")).toBe("이");
  expect(koreanDay("2026-11-30")).toBe("11월 30일");
  expect(koreanDay("")).toBe("");
  const days = [{ date: "2026-12-08", ok: false }, { date: "2026-12-09", ok: true }, { date: "2026-12-10", ok: true }];
  expect(nextDeliveryDay(days, "2026-12-08")).toBe("2026-12-09");
  expect(nextDeliveryDay(days, "2026-12-10")).toBeNull();
  expect(nextDeliveryDay(undefined, "2026-12-08")).toBeNull();
  expect(cutoffFailureText({ policy: policy(), deliveryDate: "2026-12-08", nextDay: "2026-12-09", today: "2026-12-07" }))
    .toBe("마감(밤 11시)이 지나 내일 배송은 어려워요. 모레 배송으로 보낼까요?");
  expect(cutoffFailureText({ policy: policy(), deliveryDate: "2026-12-08", nextDay: null, today: "2026-12-07" })).toContain("다른 배송일을 골라 주세요");
});

it("priceListExpired: 기간이 지난 것만 true (가격 숨김·당일·잘못된 날짜는 false)", async () => {
  const { priceListExpired } = await import("../domains/order/first-order-rules");
  expect(priceListExpired("2026-11-30", "2026-12-01")).toBe(true);
  expect(priceListExpired("2026-12-01", "2026-12-01")).toBe(false);
  expect(priceListExpired("2026-12-31", "2026-12-01")).toBe(false);
  expect(priceListExpired("", "2026-12-01")).toBe(false);
});
