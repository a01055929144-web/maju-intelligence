import { expect, it } from "vitest";
import { hasOrderQuantityPrecision, stepOrderQuantity } from "../domains/order/quantity-step";

it("shares the exact three-decimal quantity rule with order submission", () => {
  expect(hasOrderQuantityPrecision(1.001)).toBe(true);
  expect(hasOrderQuantityPrecision(1.0001)).toBe(false);
});

it("steps one sale unit without floating-point tails, retains decimals and stops at zero/max", () => {
  expect(stepOrderQuantity("0.7", 1)).toBe(1.7);
  expect(stepOrderQuantity(2.7, -1)).toBe(1.7);
  expect(stepOrderQuantity(1.125, 1)).toBe(2.125);
  expect(stepOrderQuantity("", 1)).toBe(1);
  expect(stepOrderQuantity(0.5, -1)).toBe(0);
  expect(stepOrderQuantity(5, 1, 0, 5)).toBe(5);
  expect(stepOrderQuantity(100000, 1)).toBe(100000);
});
it("does not silently replace invalid quantity drafts", () => {
  for (const value of ["no", "Infinity", -1, 1.2345, 100001]) expect(stepOrderQuantity(value, 1)).toBeNull();
});
