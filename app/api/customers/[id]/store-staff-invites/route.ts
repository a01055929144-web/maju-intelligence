import { NextRequest, NextResponse } from "next/server";

import { getCustomerAssignmentKeys, getCustomerSession } from "@/lib/auth";
import { canAccessAssignedCustomer } from "@/lib/store";
import { getStorePublicBaseUrl } from "@/lib/store/07-store-owner-provisioning";
import { cancelCustomerStaffInvite, createCustomerStaffInvite, customerStaffInviteEnabled, listCustomerStaffInvites } from "@/lib/store/07-store-customer-staff-invite";

export const dynamic = "force-dynamic";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function authorize(id: string) {
  const session = await getCustomerSession();
  if (!session) return { error: NextResponse.json({ message: "로그인이 필요합니다." }, { status: 401 }) };
  if (!uuid.test(id) || !customerStaffInviteEnabled(session.companyId))
    return { error: NextResponse.json({ message: "사용할 수 없는 기능입니다." }, { status: 404 }) };
  const assignment = getCustomerAssignmentKeys(session, { forceScope: session.workspaceRole === "manager" });
  if (!session.companyMemberId || !["owner", "manager"].includes(session.workspaceRole) ||
    !(await canAccessAssignedCustomer(session.companyId, id, assignment)))
    return { error: NextResponse.json({ message: "직원을 초대할 권한이 없습니다." }, { status: 403 }) };
  return { session };
}

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try { return new URL(origin).host.toLowerCase() === (request.headers.get("host") || request.nextUrl.host).toLowerCase(); }
  catch { return false; }
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await authorize(id);
  if (auth.error) return auth.error;
  try {
    return NextResponse.json(await listCustomerStaffInvites(auth.session!.companyId, id), { headers: { "Cache-Control": "private, no-store" } });
  } catch { return NextResponse.json({ message: "직원 등록 내역을 불러오지 못했습니다." }, { status: 503 }); }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return NextResponse.json({ message: "같은 화면에서 다시 시도해 주세요." }, { status: 403 });
  const { id } = await params;
  const auth = await authorize(id);
  if (auth.error) return auth.error;
  const body = await request.json().catch(() => null) as { displayName?: unknown; phone?: unknown } | null;
  if (typeof body?.displayName !== "string" || typeof body.phone !== "string")
    return NextResponse.json({ message: "이름과 휴대폰 번호를 확인해 주세요." }, { status: 400 });
  const origin = getStorePublicBaseUrl();
  if (!origin) return NextResponse.json({ message: "매장 초대가 준비되지 않았습니다." }, { status: 503 });
  try {
    const invite = await createCustomerStaffInvite({ companyId: auth.session!.companyId, customerId: id,
      actorMemberId: auth.session!.companyMemberId!, displayName: body.displayName, phone: body.phone });
    if (!invite) return NextResponse.json({ message: "이름과 010 휴대폰 번호를 확인해 주세요." }, { status: 400 });
    const inviteUrl = new URL("/store/member-invite", origin);
    inviteUrl.hash = invite.token;
    return NextResponse.json({ inviteUrl: inviteUrl.toString(), expiresAt: invite.expiresAt },
      { headers: { "Cache-Control": "private, no-store" } });
  } catch { return NextResponse.json({ message: "직원 등록을 완료하지 못했습니다. 기존 등록과 매장 정보를 확인해 주세요." }, { status: 409 }); }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return NextResponse.json({ message: "같은 화면에서 다시 시도해 주세요." }, { status: 403 });
  const { id } = await params;
  const auth = await authorize(id);
  if (auth.error) return auth.error;
  const body = await request.json().catch(() => null) as { inviteId?: unknown } | null;
  if (typeof body?.inviteId !== "string" || !uuid.test(body.inviteId))
    return NextResponse.json({ message: "등록 내역을 확인해 주세요." }, { status: 400 });
  try {
    await cancelCustomerStaffInvite(auth.session!.companyId, id, body.inviteId);
    return NextResponse.json({ cancelled: true }, { headers: { "Cache-Control": "private, no-store" } });
  } catch { return NextResponse.json({ message: "초대를 회수하지 못했습니다." }, { status: 409 }); }
}
