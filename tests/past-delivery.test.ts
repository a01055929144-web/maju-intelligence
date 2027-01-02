import { expect, it } from "vitest";
import { isPastDelivery, kstOrderDay } from "../domains/order/past-delivery";

it("한국 자정부터 어제 배송일인 미완료 주문만 표시한다", () => {
  const row = { status: "submitted", deliveryDate: "2027-01-01" };
  expect(isPastDelivery(row, kstOrderDay(new Date("2027-01-01T14:59:59.999Z")))).toBe(false);
  const today = kstOrderDay(new Date("2027-01-01T15:00:00Z"));
  for (const status of ["submitted", "received", "in_delivery"]) {
    expect(isPastDelivery({ ...row, status }, today)).toBe(true);
  }
  for (const status of ["cancelled", "delivered", "unknown"]) {
    expect(isPastDelivery({ ...row, status }, today)).toBe(false);
  }
  for (const deliveryDate of [today, "2027-01-03", null]) {
    expect(isPastDelivery({ ...row, deliveryDate }, today)).toBe(false);
  }
});
