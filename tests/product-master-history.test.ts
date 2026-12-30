import { beforeEach, expect, it, vi } from "vitest";
import { readMasterHistory } from "../lib/product-master-history";
import { supabaseRequest } from "../lib/store";

vi.mock("../lib/store", () => ({ supabaseRequest: vi.fn() }));
const db = vi.mocked(supabaseRequest);
const file = { id: "upload-a", file_name: "합성.xlsx", actor_name: "시험", status: "applied", created_count: 0, updated_count: 1,
  created_at: "2026-12-30T01:02:00Z", restored_at: null, created_ids: [] as string[] };
const original = { id: "p1", productCode: "007", newCode: "007", defaultSupplierId: null };
beforeEach(() => { db.mockReset(); });

it("목록에는 원본 스냅샷을 싣지 않고 시각과 ID로 페이징한다", async () => {
  db.mockResolvedValueOnce(Array.from({ length: 11 }, (_, index) => ({ ...file, id: String(index) })));
  const result = await readMasterHistory("tenant", undefined, 1);
  expect(result?.uploads).toHaveLength(10);
  expect(result?.more).toBe(true);
  const url = db.mock.calls[0][0];
  expect(url).toContain("company_id=eq.tenant");
  expect(url).toContain("order=created_at.desc,id.desc&limit=11&offset=10");
  expect(url).not.toContain("before_rows");
  expect(url).not.toContain("created_ids");
});

it("반영 당시 코드와 채운 과세만 표시하고 나중에 바뀐 구매처를 과거 값으로 쓰지 않는다", async () => {
  db.mockResolvedValueOnce([{ ...file, before_rows: [{ ...original, newCode: "009", taxFilled: true, appliedTax: "exempt", defaultSupplierId: "s1" }] }])
    .mockResolvedValueOnce([{ id: file.id }])
    .mockResolvedValueOnce([{ id: "p1", canonical_name: "합성 상품", product_code: "123", default_supplier_id: "s2" }])
    .mockResolvedValueOnce([{ id: "s1", name: "이전 합성처" }, { id: "s2", name: "현재 합성처" }]);
  const result = await readMasterHistory("tenant", file.id, 0);
  expect(result?.canRestore).toBe(true);
  expect(result?.changes).toMatchObject([
    { field: "품목코드", before: "007", after: "009" },
    { field: "과세구분", before: "미입력", after: "면세" },
    { before: "이전 합성처", after: "반영값 미기록", currentSupplier: "현재 합성처" },
  ]);
  expect(result?.upload).not.toHaveProperty("before_rows");
  for (const [url, options] of db.mock.calls) {
    expect(url).toContain("company_id=eq.tenant");
    expect(options?.method).toBeUndefined();
  }
  expect(db.mock.calls[1][0]).toContain("status=eq.applied&order=created_at.desc,id.desc&limit=1");
});

it("기존 버전의 구매처만 수정한 기록과 삭제된 신규 상품을 보존한다", async () => {
  db.mockResolvedValueOnce([{ ...file, status: "restored", before_rows: [original], created_ids: ["new-a"] }])
    .mockResolvedValueOnce([]).mockResolvedValueOnce([]);
  const result = await readMasterHistory("tenant", file.id, 0);
  expect(result?.canRestore).toBe(false);
  expect(result?.changes).toMatchObject([{ field: "기본 구매처 변경", before: "미지정" }, { field: "신규 등록", productId: "new-a" }]);
});

it("페이지 경계에서 수정과 등록이 섞여도 누락·중복 없이 보여 준다", async () => {
  const saved = { ...file, before_rows: Array.from({ length: 24 }, (_, i) => ({ ...original, id: "p" + i })), created_ids: ["first", "second"] };
  for (const page of [0, 1]) {
    db.mockResolvedValueOnce([saved]).mockResolvedValueOnce([{ id: "other" }]).mockResolvedValueOnce([]);
    const result = await readMasterHistory("tenant", file.id, page);
    expect(result?.canRestore).toBe(false);
    expect(result?.more).toBe(page === 0);
    expect(result?.changes?.filter(row => row.field === "신규 등록").map(row => row.productId)).toEqual([page ? "second" : "first"]);
  }
});

it("회사 내에 반영 ID가 없으면 상품과 구매처를 조회하지 않는다", async () => {
  db.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
  expect(await readMasterHistory("tenant", "other", 0)).toBeNull();
  expect(db).toHaveBeenCalledTimes(2);
});
