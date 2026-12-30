import { describe, expect, it } from "vitest";
import { isSameCustomerPlace } from "../domains/customer/business-identity";

describe("isSameCustomerPlace", () => {
  it("compares name and address ignoring spaces and punctuation", () => {
    expect(isSameCustomerPlace({ customerName: "합성 식당", address: "합성시 1층" }, { customerName: "합성식당", address: "합성시, 1층" })).toBe(true);
    expect(isSameCustomerPlace({ customerName: "합성 식당", address: "합성시 1층" }, { customerName: "합성 식당", address: "합성시 2층" })).toBe(false);
    expect(isSameCustomerPlace({ customerName: "합성 반점", address: "합성시" }, { customerName: "합성 반점(주방)", address: "합성시" })).toBe(false);
  });
});
