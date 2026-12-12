import { beforeEach, expect, it, vi } from "vitest";
import { listAllocatableDocuments } from "@/lib/partner-payment-allocations";
import { supabaseRequest } from "@/lib/store";

vi.mock("@/lib/store", () => ({ supabaseRequest: vi.fn() }));

const request = vi.mocked(supabaseRequest);
const document = (id: string, total = "100000") => ({
  id, document_number: id, document_date: "2026-12-01", total_amount: total,
});
const allocation = (id: string, documentId: string, amount: string) => ({
  id, document_id: documentId, allocated_amount: amount,
});

beforeEach(() => { request.mockReset(); });

it("reads all capped allocation pages for the selected confirmed sales and sums multiple rows per document", async () => {
  request.mockResolvedValueOnce([document("doc-1"), document("doc-2"), document("doc-3")])
    .mockResolvedValueOnce([allocation("alloc-1", "doc-1", "20000")])
    .mockResolvedValueOnce([allocation("alloc-2", "doc-2", "10000")])
    .mockResolvedValueOnce([allocation("alloc-3", "doc-1", "30000")])
    .mockResolvedValueOnce([]);

  const rows = await listAllocatableDocuments("company-1", "customer", "customer-1");
  expect(rows.map(({ id, total_amount, allocated_amount, remaining_amount }) => [id, total_amount, allocated_amount, remaining_amount]))
    .toEqual([["doc-1", 100000, 50000, 50000], ["doc-2", 100000, 10000, 90000], ["doc-3", 100000, 0, 100000]]);

  const [documentsPath, ...pages] = request.mock.calls.map(([path]) => path);
  expect(documentsPath).toContain("company_id=eq.company-1&customer_id=eq.customer-1&document_type=eq.sale&status=eq.confirmed&order=document_date.desc,id.desc&limit=200");
  expect(pages).toHaveLength(4);
  for (const path of pages) {
    expect(path).toContain("select=id,document_id,allocated_amount::text&company_id=eq.company-1&document_id=in.(doc-1,doc-2,doc-3)&order=id&limit=1000");
    expect(path).not.toContain(".sum()");
  }
  expect(pages[0]).not.toContain("&id=gt.");
  expect(pages[1]).toContain("&id=gt.alloc-1");
  expect(pages[2]).toContain("&id=gt.alloc-2");
  expect(pages[3]).toContain("&id=gt.alloc-3");
});

it("uses a stable ID tiebreaker to select only 200 confirmed documents on the same date", async () => {
  const candidates = Array.from({ length: 201 }, (_, index) => document(`doc-${String(index + 1).padStart(3, "0")}`));
  const expected = candidates.slice(1).reverse();
  request.mockResolvedValueOnce(expected).mockResolvedValueOnce([]);

  const selected = await listAllocatableDocuments("company-1", "customer", "customer-1");
  const documentsQuery = new URLSearchParams(request.mock.calls[0][0].split("?")[1]);
  expect(documentsQuery.get("order")).toBe("document_date.desc,id.desc");
  expect(documentsQuery.get("limit")).toBe("200");
  expect(selected.map(({ id }) => id)).toEqual(expected.map(({ id }) => id));
  const allocationQuery = new URLSearchParams(request.mock.calls[1][0].split("?")[1]);
  expect(allocationQuery.get("document_id")).toBe("in.(" + selected.map(({ id }) => id).join(",") + ")");
});


it("keeps the confirmed supplier purchase scope and skips allocation reads without documents", async () => {
  request.mockResolvedValueOnce([]);
  await expect(listAllocatableDocuments("company-2", "supplier", "supplier-1")).resolves.toEqual([]);
  expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0][0]).toContain("company_id=eq.company-2&supplier_id=eq.supplier-1&document_type=eq.purchase&status=eq.confirmed");
});

it("rejects a later page failure or a nonadvancing cursor rather than returning a partial total", async () => {
  request.mockResolvedValueOnce([document("doc-1")])
    .mockResolvedValueOnce([allocation("alloc-1", "doc-1", "20")])
    .mockRejectedValueOnce(new Error("later page failed"));
  await expect(listAllocatableDocuments("company-1", "customer", "customer-1")).rejects.toThrow("later page failed");

  const repeated = [allocation("alloc-1", "doc-1", "20")];
  request.mockResolvedValueOnce([document("doc-1")]).mockResolvedValueOnce(repeated).mockResolvedValueOnce(repeated);
  await expect(listAllocatableDocuments("company-1", "customer", "customer-1")).rejects.toThrow("다음 전표 배분 내역");
});

it("returns exact numbers at the safe integer boundary and clamps over-allocation to zero", async () => {
  request.mockResolvedValueOnce([document("doc-1", "9007199254740991"), document("doc-2", "5")])
    .mockResolvedValueOnce([allocation("alloc-1", "doc-1", "9007199254740990"), allocation("alloc-2", "doc-2", "7")])
    .mockResolvedValueOnce([]);
  await expect(listAllocatableDocuments("company-1", "customer", "customer-1")).resolves.toMatchObject([
    { total_amount: Number.MAX_SAFE_INTEGER, allocated_amount: Number.MAX_SAFE_INTEGER - 1, remaining_amount: 1 },
    { total_amount: 5, allocated_amount: 7, remaining_amount: 0 },
  ]);
});

it.each([
  ["document total", "9007199254740992", []],
  ["allocation sum", "9007199254740991", [allocation("alloc-1", "doc-1", "9007199254740991"), allocation("alloc-2", "doc-1", "1")]],
] as const)("rejects an unsafe %s", async (_label, total, allocations) => {
  request.mockResolvedValueOnce([document("doc-1", total)]).mockResolvedValueOnce(allocations).mockResolvedValueOnce([]);
  await expect(listAllocatableDocuments("company-1", "customer", "customer-1")).rejects.toThrow("전표 배분 금액이 지원되는 정수 범위를 벗어났습니다.");
});

