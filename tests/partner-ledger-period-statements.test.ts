import { expect, it, vi } from "vitest";
import { readPeriodStatements } from "../lib/partner-ledger-period-statements";

const read = vi.hoisted(() => vi.fn());
vi.mock("../lib/store", () => ({ supabaseRequest: read }));

it("회사·매출처·기간으로 확정 매출과 반품만 읽고 여러 묶음의 품목을 연결한다", async () => {
  const docs = Array.from({ length: 51 }, (_, i) => ({ id: "doc" + i, total_amount: 100 }));
  read.mockResolvedValueOnce(docs).mockResolvedValueOnce(docs.slice(0, 50).map(doc => ({ document_id: doc.id, total_amount: 100 })))
    .mockResolvedValueOnce([{ document_id: "doc50", total_amount: 100 }]);
  const result = await readPeriodStatements("fixture", "partner", "2026-12-01", "2026-12-30");
  expect(read.mock.calls[0][0]).toContain("company_id=eq.fixture&customer_id=eq.partner&status=eq.confirmed&document_type=in.(sale,sale_return)&document_date=gte.2026-12-01&document_date=lte.2026-12-30");
  expect(read.mock.calls[2][0]).toContain("company_id=eq.fixture&document_id=in.(doc50)");
  expect(result[50].lines[0].document_id).toBe("doc50");
});

it("기간 역전과 품목 누락 시 불완전한 출력물을 만들지 않는다", async () => {
  read.mockClear();
  await expect(readPeriodStatements("fixture", "partner", "2026-12-30", "2026-12-01")).rejects.toThrow(/기간/);
  expect(read).not.toHaveBeenCalled();
  read.mockResolvedValueOnce([{ id: "doc", total_amount: 100 }]).mockResolvedValueOnce([]);
  await expect(readPeriodStatements("fixture", "partner", "2026-12-01", "2026-12-30")).rejects.toThrow(/합계/);
});
