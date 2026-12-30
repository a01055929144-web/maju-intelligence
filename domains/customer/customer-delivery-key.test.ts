import { expect, it } from "vitest";
import { customerDeliveryKey } from "./customer-delivery-key";

it("다른 종사업장과 다른 배송지는 각각 구분하고 세 값이 모두 같을 때만 묶는다", () => {
  const key = customerDeliveryKey("000-00-00000", "0001", "합성  1-2 1층");
  expect(key).toBeTruthy();
  expect(customerDeliveryKey("0000000000", "0001", " 합성 1-2 1층 ")).toBe(key);
  expect(customerDeliveryKey("0000000000", "0001", "합성 1-2 2층")).not.toBe(key);
  expect(customerDeliveryKey("0000000000", "0001", "합성 12 1층")).not.toBe(key);
  expect(customerDeliveryKey("0000000000", "0002", "합성 1-2 1층")).not.toBe(key);
  expect(customerDeliveryKey("0000000000", "", "합성 1-2 1층")).not.toBe(key);
  expect(customerDeliveryKey("0000000001", "0001", "합성 1-2 1층")).not.toBe(key);
});

it("종사업장 미기재끼리는 배송지를 비교하고 배송지 없는 행은 후보에서 뺀다", () => {
  const key = customerDeliveryKey("0000000000", "", "합성 가");
  expect(customerDeliveryKey("0000000000", " ", "합성 가")).toBe(key);
  expect(customerDeliveryKey("0000000000", "", "합성 나")).not.toBe(key);
  expect(customerDeliveryKey("0000000000", "", " ")).toBe("");
  expect(customerDeliveryKey("", "0001", "합성 가")).toBe("");
});
