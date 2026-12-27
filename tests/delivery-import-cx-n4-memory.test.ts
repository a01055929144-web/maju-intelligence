import { describe, expect, it } from "vitest";
import { importRouteFile } from "@/application/route/import-route-file";
import { deliveryImportMatchKey, matchDeliveryImportRow } from "@/domains/route/delivery-import";

const customers = [
  { id: "first", name: "합성상회(동문)" },
  { id: "second", name: "합성상회(서문)" }
];
const accounts = ["합성상회(부식)", "합성상회 (홀)", "합성상회（행사）"];
const input = {
  companyId: "fixture-company", deliveryDate: "2026-12-27", runId: "fixture-run", source: "manual" as const,
  sheet: [
    ["합성 판매조회"],
    ["일자-No.", "거래처명", "품목명(요약)", "금액합계", "거래처코드"],
    ...accounts.map((name, index) => [`2026/12/27 -${index + 1}`, name, "합성 품목", 100, `sample-${index}`])
  ]
};

describe("CX-N4 이카운트 부서별 계정 기억", () => {
  it("한 번 선택한 매장으로 세 계정을 연결하되 전표와 원본 행은 각각 유지한다", () => {
    const preview = importRouteFile(input, { customers, memory: new Map() });
    expect(preview.needsReview).toBe(3);
    const key = preview.items[0].match.key;
    expect(new Set(preview.items.map(item => item.match.key))).toEqual(new Set([key]));
    const memory = new Map([[key, "second"]]);
    const result = importRouteFile(input, { customers, memory });
    expect(result.matched).toBe(3);
    expect(result.items.map(item => item.routeRow?.customerId)).toEqual(["second", "second", "second"]);
    expect(result.items.map(item => item.row.customerName)).toEqual(accounts);
    expect(new Set(result.items.map(item => item.routeRow?.documentKey)).size).toBe(3);
    expect(result.items.map(item => item.rowKey)).toEqual(preview.items.map(item => item.rowKey));
    expect(importRouteFile(input, { customers, memory: new Map() }).matched).toBe(0);
    expect(importRouteFile(input, { customers: [], memory }).matched).toBe(0);
  });

  it("지점명, 다른 괄호, 빈 이름, 식별 번호를 그룹 기억으로 덮지 않는다", () => {
    const memory = new Map([["ecount-account:합성상회", "second"]]);
    for (const customerName of ["합성상회 동문(홀)", "합성상회(본점)", "(홀)", "합성상회"]) {
      expect(matchDeliveryImportRow({ customerName }, customers, memory).method).not.toBe("memory");
    }
    const row = { customerName: accounts[0], businessNumber: "0000000000" };
    expect(matchDeliveryImportRow(row, customers, memory).key).toBe(deliveryImportMatchKey(row));
    expect(matchDeliveryImportRow({ customerName: accounts[0], phone: "0000" }, customers, memory).method).not.toBe("memory");
  });

  it("개별 코드 기억을 우선하고 실제 다른 코드 거래처와 충돌하면 재확인한다", () => {
    const row = { customerName: accounts[2], customerCode: "test-A" };
    const memory = new Map([["ecount-account:합성상회", "second"]]);
    const stores = [{ ...customers[0], customerCode: row.customerCode }, customers[1]];
    expect(matchDeliveryImportRow(row, stores, memory)).toMatchObject({ status: "needs_review", key: "code:testa" });
    memory.set(deliveryImportMatchKey(row), "first");
    expect(matchDeliveryImportRow(row, stores, memory).customer?.id).toBe("first");
  });
});

it("공용 기억의 매장이 사라져도 다른 지점으로 자동 배정하지 않는다", () => {
  const result = matchDeliveryImportRow({ customerName: accounts[0] }, customers.slice(1), new Map([["ecount-account:합성상회", "first"]]));
  expect(result.status).toBe("needs_review");
  expect(result.customer).toBeUndefined();
});
