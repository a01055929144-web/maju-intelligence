import { expect, it } from "vitest";
import { buildPurchaseSheet } from "../domains/pricing/purchase-import";
import { purchaseColumnKey, validPurchaseColumns } from "../lib/pricing/purchase-columns";

it("머리글 순서가 같으면 원본 행 값이 달라도 같은 열 구성을 찾는다", async () => {
  const key = (rows: string[][]) => purchaseColumnKey(buildPurchaseSheet(rows));
  const first = await key([["품명", "단가", "합계"], ["합성", "120", "240"]]);
  expect(first).toMatch(/^[a-f0-9]{64}$/);
  expect(await key([["품명", "단가", "합계"], ["합성2", "10", "20"]])).toBe(first);
  expect(await key([["단가", "품명", "합계"]])).not.toBe(first);
  expect(await key([["품명", "단가", "수량"]])).not.toBe(first);
});

it("필수 열 누락, 중복, 범위 밖 번호, 알 수 없는 연결은 자동 인식으로 돌린다", () => {
  expect(validPurchaseColumns({ name: 0, cost: 2 }, 3)).toBe(true);
  for (const value of [null, [], { name: 0 }, { name: 0, cost: 0 }, { name: 0, cost: 3 },
    { name: -1, cost: 1 }, { name: 0, cost: 1.5 }, { name: 0, cost: 1, other: 2 }]) {
    expect(validPurchaseColumns(value, 3)).toBe(false);
  }
});
