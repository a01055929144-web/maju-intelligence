import { NextRequest, NextResponse } from "next/server";
import { completeOrderDelivery, DeliveryCompletionError } from "@/application/delivery/complete-order-delivery";
import type { OrderDeliveryCompletionCommand } from "@/application/delivery/order-delivery-completion-command";
import { gateByPermission } from "@/domains/organization/permission-gate";
import { isLegacyDeliveryOwner } from "@/domains/organization/staff-access";
import { getCustomerAssignmentKeys, getCustomerOperationalName, getRequestAuthScope } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { supabaseRequest } from "@/lib/store";
import { normalizeWorkspaceRole } from "@/lib/workspace";

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null) as OrderDeliveryCompletionCommand | null;
  const scope = await getRequestAuthScope(request, body?.companyId);
  if (!scope.ok || scope.role !== "customer" || !scope.customerSession) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  if (!isFeatureEnabled("STAGE_D_ORDER_COMPLETION", scope.companyId)) {
    return NextResponse.json({ message: "배송 완료 기능을 잠시 사용할 수 없습니다." }, { status: 503 });
  }

  const session = scope.customerSession;
  // 호차의 기본 기사로 지정된 사람은 담당 업무에 "배송"이 없어도 배송 완료할 수 있다(12/1 실사용: 대표 계정 duties 비어 403).
  // 권한 설정이 켜진 사람은 "배송 앱" 권한이 기준(호차 기본 기사는 그대로 허용). 꺼져 있으면 기존 규칙.
  const legacyDelivery = Boolean(session.duties?.includes("delivery")) || isLegacyDeliveryOwner({
    assignedVehicle: session.assignedVehicle,
    staffAccessV2Enabled: process.env.STAFF_ACCESS_V2_ENABLED === "true",
    workspaceRole: normalizeWorkspaceRole(session.workspaceRole)
  });
  const deliveryAllowed = Boolean(session.routeUnitName?.trim()) || gateByPermission(session, "delivery_app", legacyDelivery, process.env.ROLE_PERMISSIONS_ENABLED === "true");
  const actorKey = session.companyMemberId || session.userId;
  if (!body || !deliveryAllowed || !actorKey) return NextResponse.json({ message: "배송 기사 권한이 필요합니다." }, { status: 403 });

  const assignment = getCustomerAssignmentKeys(session, { forceScope: true });
  const driverKeys = Array.from(new Set([getCustomerOperationalName(session), ...(assignment?.legacyManagerKeys || [])].map((value) => value.trim()).filter(Boolean)));
  const vehicleKeys = Array.from(new Set([session.assignedVehicle, session.vehicleDisplayName, session.vehicleName, session.routeUnitName].map((value) => value?.trim()).filter(Boolean) as string[]));
  try {
    return NextResponse.json({ completion: await completeOrderDelivery(body, {
      actorKey,
      companyId: scope.companyId,
      driverKeys,
      staffMemberId: assignment?.staffMemberId,
      vehicleKeys
    }, supabaseRequest) });
  } catch (error) {
    if (error instanceof DeliveryCompletionError) return NextResponse.json({ message: error.message }, { status: 409 });
    console.error("[delivery-completions] completion_failed", error);
    return NextResponse.json({ message: "배송 완료 요청을 처리하지 못했습니다." }, { status: 500 });
  }
}
