import { expect, it, vi } from "vitest";
import { groupSupplierMatches, masterChoiceName, type SupplierMatch, type SupplierMatchCommand } from "../domains/purchasing/supplier-match";
import { reviewSupplierMatch, searchSupplierMasters } from "../lib/purchasing/supplier-match";
import { supabaseRequest } from "../lib/store";

vi.mock("../lib/store", () => ({ supabaseRequest: vi.fn() }));
const candidate: SupplierMatch = { id: "candidate-a", supplier_product_id: "source-a", product_catalog_id: "master-a",
  updated_at: "2026-12-30T08:00:00+00:00", candidate_rank: 2, match_status: "candidate" };
const confirm: SupplierMatchCommand = { action: "confirm", expectedMatchId: candidate.id,
  expectedUpdatedAt: candidate.updated_at, productId: candidate.product_catalog_id };
const dbFor = (rows: SupplierMatch[], owned = true, active = true) => {
  const db = vi.mocked(supabaseRequest).mockReset();
  db.mockResolvedValueOnce(owned ? [{ id: "source-a" }] : []).mockResolvedValueOnce(rows)
    .mockResolvedValueOnce(active ? [{ id: "master-a" }] : []).mockResolvedValueOnce([{ id: "updated" }]);
  return db;
};

it("미확정 후보는 연결과 분리하고 후보 순번대로 제시한다", () => {
  const first = { ...candidate, id: "first", product_catalog_id: "master-b", candidate_rank: 1 };
  const group = groupSupplierMatches([candidate, first]).get("source-a")!;
  expect(group.active).toBeUndefined();
  expect(group.candidates.map(row => row.id)).toEqual(["first", "candidate-a"]);
  expect(groupSupplierMatches([{ ...first, match_status: "auto" }, candidate]).get("source-a")?.active?.id).toBe("first");
});

it("후보 선택은 회사·매입처 상품·마스터·상태·수정 시각이 같은 한 건만 확정한다", async () => {
  const db = dbFor([candidate]);
  await reviewSupplierMatch("co-a", "source-a", confirm, db);
  for (const [path] of db.mock.calls) expect(path).toContain("company_id=eq.co-a");
  const [path, options] = db.mock.calls[3];
  expect(path).toContain("supplier_product_id=eq.source-a&product_catalog_id=eq.master-a&id=eq.candidate-a&match_status=eq.candidate&updated_at=eq.");
  expect(options?.method).toBe("PATCH");
  expect(JSON.parse(String(options?.body))).toMatchObject({ match_status: "confirmed", candidate_rank: null });
});

it("원문·가격을 삭제하지 않고 해당 연결만 끊는다", async () => {
  const db = dbFor([{ ...candidate, match_status: "confirmed" }]);
  await reviewSupplierMatch("co-a", "source-a", { ...confirm, action: "disconnect" }, db);
  expect(db).toHaveBeenCalledTimes(3);
  expect(db.mock.calls[2][1]?.method).toBe("PATCH");
  expect(JSON.parse(String(db.mock.calls[2][1]?.body))).toMatchObject({ match_status: "rejected", conversion_confirmed: false });
});

it("다른 회사, 비활성 상품, 버전 충돌, 다른 확정 연결은 변경하지 않는다", async () => {
  const cases: Parameters<typeof dbFor>[] = [
    [[candidate], false], [[candidate], true, false],
    [[{ ...candidate, updated_at: "2026-12-31T01:00:00Z" }]],
    [[candidate, { ...candidate, id: "active", product_catalog_id: "master-b", match_status: "confirmed" }]],
  ];
  for (const args of cases) {
    const db = dbFor(...args);
    await expect(reviewSupplierMatch("co-a", "source-a", confirm, db)).rejects.toThrow();
    expect(db.mock.calls.every(([, options]) => !options?.method)).toBe(true);
  }
});

it("연결이 없을 때 검색으로 고른 새 상품을 명시적으로 연결한다", async () => {
  const db = dbFor([]);
  await reviewSupplierMatch("co-a", "source-a", { ...confirm, expectedMatchId: null, expectedUpdatedAt: null }, db);
  expect(db.mock.calls[3][1]?.method).toBe("POST");
  expect(JSON.parse(String(db.mock.calls[3][1]?.body))).toMatchObject({ company_id: "co-a", supplier_product_id: "source-a", product_catalog_id: "master-a", conversion_confirmed: false });
});

it("활성 상품 검색은 회사 범위와 결과 수 제한을 유지한다", async () => {
  const db = vi.mocked(supabaseRequest).mockReset().mockResolvedValue([]);
  expect(await searchSupplierMasters("co-a", " *%() ", db)).toEqual([]);
  expect(db).not.toHaveBeenCalled();
  await searchSupplierMasters("co-a", "합성 BOX", db);
  expect(db.mock.calls[0][0]).toContain("company_id=eq.co-a&is_active=eq.true");
  expect(db.mock.calls[0][0]).toContain("limit=20");
});

it("동시 확인으로 갱신 대상이 없으면 저장 완료로 표시하지 않는다", async () => {
  const db = vi.mocked(supabaseRequest).mockReset();
  db.mockResolvedValueOnce([{ id: "source-a" }]).mockResolvedValueOnce([candidate])
    .mockResolvedValueOnce([{ id: "master-a" }]).mockResolvedValueOnce([]);
  await expect(reviewSupplierMatch("co-a", "source-a", confirm, db)).rejects.toThrow("새로고침");
});

it("상품 이름이 같아도 코드·규격·판매 단위를 구분해 보여 준다", () => {
  expect(masterChoiceName({ id: "m", canonical_name: "합성 과일", purchase_product_name: "합성 원문",
    product_code: "0003", spec_value: 500, spec_unit: "g", sales_unit: "봉" })).toBe("합성 과일 · 0003 · 500g · 봉");
});
