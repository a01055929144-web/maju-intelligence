import { expect, it, vi } from "vitest";
import { POST, GET } from "../app/api/admin/companies/[id]/data-reset/route";

const mock = vi.hoisted(() => ({ auth: vi.fn(), db: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireAdminSession: mock.auth }));
vi.mock("@/lib/store/00-core", () => ({ supabaseRequest: mock.db }));

it("관리자와 회사 및 출처를 확인하고 로그인한 실행자만 전달한다", async () => {
  const id = crypto.randomUUID(), userId = crypto.randomUUID();
  const context = { params: Promise.resolve({ id }) };
  const url = "https://synthetic.invalid/api/admin/companies/" + id + "/data-reset";
  const request = (origin = "https://synthetic.invalid") => new Request(url, { method: "POST",
    headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ companyName: "합성", actor: "fake" }) });
  try {
    vi.stubEnv("FEATURE_COMPANY_DATA_RESET_COMPANY_IDS", "");
    mock.auth.mockResolvedValue({ userId, role: "super_admin", appRole: "maju_super_admin" });
    expect((await POST(request(), context)).status).toBe(404);
    vi.stubEnv("FEATURE_COMPANY_DATA_RESET_COMPANY_IDS", id);
    mock.auth.mockResolvedValueOnce({ userId, role: "operator", appRole: "maju_operator" });
    expect((await POST(request(), context)).status).toBe(403);
    expect((await POST(request("https://other.invalid"), context)).status).toBe(403);
    expect(mock.db).not.toHaveBeenCalled();
    mock.db.mockResolvedValueOnce({ lines: 1 }).mockResolvedValueOnce({ backupId: crypto.randomUUID() });
    expect((await GET(new Request(url), context)).status).toBe(200);
    expect((await POST(request(), context)).status).toBe(200);
    expect(JSON.parse(mock.db.mock.calls[1][1].body)).toEqual({ c: id, allowed_company: id, actor: userId, company_name: "합성", restore_id: null });
  } finally { vi.unstubAllEnvs(); }
});
