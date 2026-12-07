import { expect, it } from "vitest";
import { confirmNewStore } from "../application/partners/new-store-confirm";

const run = async (vehicle: string, failVehicle = false) => {
  const calls: Array<[string, Record<string, unknown>]> = [];
  const message = await confirmNewStore(async (url, body) => {
    calls.push([url, body]);
    if (failVehicle && url.endsWith("bulk-vehicle")) throw new Error("x");
    return { customerId: "c1" };
  }, { storeAccountId: "s1", vehicle });
  return { calls, message };
};

it("코스를 안 고르면 확인만 한다", async () => {
  expect((await run("")).calls).toHaveLength(1);
});
it("코스를 고르면 확인된 거래처에 호차를 저장한다", async () => {
  const { calls } = await run("1호차");
  expect(calls[1]).toEqual(["/api/customers/bulk-vehicle", { companyId: undefined, customerIds: ["c1"], deliveryVehicle: "1호차" }]);
});
it("코스 저장이 실패해도 확인 완료와 실패를 함께 알린다", async () => {
  const { message } = await run("1호차", true);
  expect(message).toContain("확인했습니다");
  expect(message).toContain("배송 코스는 저장하지 못했어요");
});
