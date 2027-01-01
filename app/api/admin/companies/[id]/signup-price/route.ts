import { requireAdminSession } from "@/lib/auth";
import { canSetSignupPrice } from "@/lib/admin-signup-price";
import { supabaseRequest } from "@/lib/store/00-core";
import { isId } from "@/domains/pricing/document";

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAdminSession();
  if (!session?.userId || !canSetSignupPrice(session)) return Response.json({ message: "최고 관리자만 변경할 수 있습니다." }, { status: 403 });
  if (request.headers.get("origin") !== new URL(request.url).origin) return Response.json({ message: "요청 출처를 확인하세요." }, { status: 403 });
  const { id } = await params;
  const body = await request.json().catch(() => null);
  if (!isId(id) || typeof body?.enabled !== "boolean" || typeof body?.expected !== "boolean") {
    return Response.json({ message: "회사와 설정값을 확인하세요." }, { status: 400 });
  }
  try {
    const enabled = await supabaseRequest<boolean>("rpc/admin_set_signup_price_v1", {
      method: "POST",
      body: JSON.stringify({ p_company: id, p_actor: session.userId, p_enabled: body.enabled, p_expected: body.expected }),
    });
    if (enabled !== body.enabled) throw new Error("unexpected policy result");
    return Response.json({ enabled });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "";
    if (reason.includes("signup_policy_forbidden")) return Response.json({ message: "관리자 권한을 다시 확인하세요." }, { status: 403 });
    if (/PGRST202|42883|42P01|42703/.test(reason)) return Response.json({ message: "설정 기능을 준비 중입니다." }, { status: 503 });
    return Response.json({ message: "변경을 확인하지 못했습니다. 새로고침 후 다시 확인하세요." }, { status: 409 });
  }
}
