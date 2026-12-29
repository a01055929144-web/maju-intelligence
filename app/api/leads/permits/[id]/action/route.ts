import { NextRequest, NextResponse } from "next/server";
import { recordLeadContact } from "@/application/lead/manage-lead-actions";
import { resolveRecontactAt } from "@/application/lead/resolve-recontact";
import { LEAD_ACTION_TYPES, LeadActionType, resolveLeadContactActorName } from "@/domains/lead/lead-action";
import { isSelectableLeadStatus } from "@/domains/lead/lead-status";
import { getCustomerOperationalName, getRequestAuthScope, scopeHasCapability } from "@/lib/auth";
import { leadActionRepository } from "@/lib/store";

const VALID_ACTION_TYPES: readonly LeadActionType[] = LEAD_ACTION_TYPES;

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = (await request.json().catch(() => null)) as
    | { actionType?: string; collateralTypes?: string[]; companyId?: string; followUpAt?: string; memo?: string; result?: string }
    | null;
  const scope = await getRequestAuthScope(request, body?.companyId);

  if (!scope.ok) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }
  if (!scopeHasCapability(scope, "manage_customers")) {
    return NextResponse.json({ message: "영업 결과를 기록할 권한이 없습니다." }, { status: 403 });
  }
  if (!body?.actionType || !VALID_ACTION_TYPES.includes(body.actionType as LeadActionType)) {
    return NextResponse.json({ message: "올바르지 않은 액션입니다." }, { status: 400 });
  }
  if (body.actionType === "status" && !isSelectableLeadStatus(body.result)) {
    return NextResponse.json({ message: "바꿀 수 없는 상태값입니다." }, { status: 400 });
  }

  try {
    const actorName = resolveLeadContactActorName([
      getCustomerOperationalName(scope.customerSession),
      scope.customerSession?.name,
      scope.adminSession?.name
    ]);
    const result = await recordLeadContact(leadActionRepository, scope.companyId!, id, {
      actionType: body.actionType as LeadActionType,
      collateralTypes: body.collateralTypes,
      followUpAt: await resolveRecontactAt(scope.companyId!, body.result, body.followUpAt),
      result: body.result,
      memo: body.memo,
      actorName
    });
    return NextResponse.json(result);
  } catch (error) {
    console.error("permit lead action failed:", error);
    const message = error instanceof Error ? error.message : "처리 중 오류가 발생했습니다.";
    return NextResponse.json({ message }, { status: message === "리드를 찾을 수 없습니다." ? 404 : 500 });
  }
}
