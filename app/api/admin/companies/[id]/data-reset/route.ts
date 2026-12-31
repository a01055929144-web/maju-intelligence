import { requireAdminSession } from "@/lib/auth";
import { supabaseRequest } from "@/lib/store/00-core";

type Context = { params: Promise<{ id: string }> };
const reply = (message: string, status: number) => Response.json({ message }, { status });
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

async function handle(request: Request, context: Context) {
  const session = await requireAdminSession();
  if (!session?.userId || session.role !== "super_admin" || session.appRole !== "maju_super_admin" || session.mustChangePassword) return reply("내부 운영 관리자만 가능합니다.", 403);
  const { id } = await context.params;
  if (!uuid.test(id) || !process.env.FEATURE_COMPANY_DATA_RESET_COMPANY_IDS?.split(",").some(value => value.trim() === id)) return reply("사용할 수 없습니다.", 404);
  try {
    if (request.method === "GET") {
      const counts = await supabaseRequest<Record<string, number>>("rpc/erp01_preview", { method: "POST", body: JSON.stringify({ p_company: id }), cache: "no-store" });
      return Response.json(counts, { headers: { "Cache-Control": "no-store" } });
    }
    if (request.headers.get("origin") !== new URL(request.url).origin || !request.headers.get("content-type")?.startsWith("application/json")) return reply("요청 출처를 확인해 주세요.", 403);
    const { companyName } = await request.json();
    if (typeof companyName !== "string" || !companyName.trim()) return reply("회사 이름과 복구 대상을 확인해 주세요.", 400);
    const result = await supabaseRequest("rpc/reset_company_pre_use_v1", { method: "POST", body: JSON.stringify({
      p_company: id, p_confirm_name: companyName,
    }) });
    return Response.json(result);
  } catch {
    return reply("처리 결과를 확인할 수 없습니다. 다시 실행하기 전에 백업 기록과 회사 상태를 확인해 주세요.", 503);
  }
}
export { handle as GET, handle as POST };
