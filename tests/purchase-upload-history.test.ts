import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { supabaseRequest } from "../lib/store";
import { purchaseUploads, purchaseUploadDocuments } from "../lib/pricing/purchase-upload-history";

vi.mock("../lib/store", () => ({ supabaseRequest: vi.fn() }));
const db = vi.mocked(supabaseRequest);
afterEach(() => { vi.unstubAllEnvs(); });
beforeEach(() => {
  db.mockReset();
  vi.stubEnv("FEATURE_PURCHASE_DOCUMENTS_COMPANY_IDS", "fixture");
});

it("같은 이름의 서로 다른 저장 묶음을 합치지 않고 페이징한다", async () => {
  db.mockResolvedValueOnce(Array.from({ length: 11 }, (_, index) => ({ id: String(index), source_file_name: "합성.xlsx" })));
  const data = await purchaseUploads("fixture", 1);
  expect(data.uploads).toHaveLength(10);
  expect(data.more).toBe(true);
  expect(db.mock.calls[0][0]).toContain("company_id=eq.fixture&order=created_at.desc,id.desc&limit=11&offset=10");
  expect(db.mock.calls[0][0]).not.toContain(",rows,");
});

it("회사와 묶음에 속한 원본 날짜와 매입처 조합만 한 번씩 연결한다", async () => {
  const source = { receipt_date: "2026-12-29", supplier_name: " 합성 공급 " };
  const document = { id: "ok", document_date: "2026-12-29", partner_name_snapshot: "합성 공급", document_number: "합성-1" };
  db.mockResolvedValueOnce([{ status: "completed" }]).mockResolvedValueOnce([source, source,
    { receipt_date: "2026-12-30", supplier_name: "다른 합성" }]).mockResolvedValueOnce([document,
      { ...document, id: "wrong-day", document_date: "2026-12-30" }, { ...document, id: "wrong-name", partner_name_snapshot: "다른 합성" }]);
  expect((await purchaseUploadDocuments("fixture", "batch"))?.documents).toEqual([document]);
  expect(db.mock.calls[1][0]).toContain("purchase_cost_date_batch_id=eq.batch&source=eq.upload&invalidated_at=is.null");
  expect(db.mock.calls[2][0]).toContain("status=eq.confirmed&source_type=eq.upload&source_key=like.purchase-receipt:*");
  for (const [path, init] of db.mock.calls) {
    expect(path).toContain("company_id=eq.fixture");
    expect(init?.method).toBeUndefined();
  }
});

it("다른 회사, 되돌린 파일, 기능이 꺼진 회사의 전표를 조회하지 않는다", async () => {
  expect((await purchaseUploadDocuments("off", "batch"))?.enabled).toBe(false);
  db.mockResolvedValueOnce([]).mockResolvedValueOnce([{ status: "restored" }]);
  expect(await purchaseUploadDocuments("fixture", "other")).toBeNull();
  expect(await purchaseUploadDocuments("fixture", "restored")).toBeNull();
  expect(db).toHaveBeenCalledTimes(2);
});

it("같은 회사의 정식 매입처명으로 등록된 전표도 별칭과 대조한다", async () => {
  db.mockResolvedValueOnce([{ status: "completed" }])
    .mockResolvedValueOnce([{ receipt_date: "2026-12-30", supplier_name: "합성 별칭" }])
    .mockResolvedValueOnce([{ id: "doc", document_date: "2026-12-30", supplier_id: "supplier", partner_name_snapshot: "정식 합성처" }])
    .mockResolvedValueOnce([{ id: "supplier", name: "정식 합성처", aliases: ["합성 별칭"] }]);
  expect((await purchaseUploadDocuments("fixture", "batch"))?.documents.map(doc => doc.id)).toEqual(["doc"]);
  expect(db.mock.calls[3][0]).toContain("company_id=eq.fixture&id=in.(supplier)");
});
