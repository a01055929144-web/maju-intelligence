import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
import { GET, PUT } from "../app/api/price-sheets/costs/columns/route";

const db = vi.hoisted(() => vi.fn());
const auth = vi.hoisted(() => vi.fn());
vi.mock("@/lib/store/00-core", () => ({ supabaseRequest: db }));
vi.mock("@/lib/auth", () => ({ getRequestAuthScope: auth }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: () => true }));
vi.mock("@/lib/pricing/feature", () => ({ priceSheetsEnabled: () => true }));
vi.mock("@/domains/pricing/access", () => ({ canManagePriceSheets: () => false }));

const companyId = "00000000-0000-4000-8000-000000000001";
const key = "a".repeat(64);
const url = `https://example.test/api/price-sheets/costs/columns?companyId=${companyId}&key=${key}&count=3`;
const mapping = { name: 0, cost: 2 };
const put = (value: unknown) => PUT(new NextRequest(url, { method: "PUT", body: JSON.stringify(value) }));
beforeEach(() => {
  db.mockReset();
  auth.mockReset().mockResolvedValue({ ok: true, companyId });
});

it("회사와 머리글로 같은 매입 설정을 다시 저장하고 조회한다", async () => {
  expect((await put(mapping)).status).toBe(200);
  expect(JSON.parse(db.mock.calls[0][1].body)).toMatchObject({ company_id: companyId, preset_name: key, upload_type: "purchase-cost", mapping });
  db.mockResolvedValueOnce([{ mapping }]);
  expect(await (await GET(new NextRequest(url))).json()).toEqual({ mapping });
  expect(db.mock.calls[1][0]).toContain(`company_id=eq.${companyId}&upload_type=eq.purchase-cost&preset_name=eq.${key}`);
});

it("타 회사와 권한 없는 세션은 조회·저장 전에 차단한다", async () => {
  for (const scope of [{ ok: true, companyId: "other" }, { ok: true, companyId, customerSession: {} }, { ok: false }]) {
    auth.mockResolvedValue(scope);
    expect((await GET(new NextRequest(url))).status).toBe(403);
    expect((await put(mapping)).status).toBe(403);
  }
  expect(db).not.toHaveBeenCalled();
});

it("잘못된 연결은 저장하지 않고 저장소 장애를 파일 처리와 구분한다", async () => {
  expect((await put({ name: 0, cost: 0 })).status).toBe(400);
  expect(db).not.toHaveBeenCalled();
  db.mockRejectedValueOnce(new Error("offline"));
  expect((await GET(new NextRequest(url))).status).toBe(503);
});
