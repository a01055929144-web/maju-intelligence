"use client";

// 영업 기록 표(/revenue/contacts)에서 리드 상태를 바로 바꾸는 칸(12/8 대표 결정: 표 안에서 바꾸되 확인 후 저장).
// 상태 선택 모양·거절/제외 사유는 지도·상세와 같은 LeadStageSelect를 그대로 쓰고, 저장 전에 화면 안 확인 창을 띄운다.
// 저장은 기존 리드 기록 API(상태 변경 기록이 연락 내역에 남음)만 쓴다.
import { useRouter } from "next/navigation";
import { LeadStageSelect } from "@/components/lead-stage-select";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { LEAD_STAGE_REASONS, leadStageLabel } from "@/domains/lead/lead-status";
import type { PermitLeadItem } from "@/lib/store";
import type { PermitLeadActionKind, PermitLeadActionResult } from "@/components/sales-route-map-workspace";

export function ContactLeadStageControl({ businessName, companyId, leadId, status }: { businessName: string; companyId?: string; leadId: string; status: string }) {
  const router = useRouter();
  const { confirm, confirmDialog } = useConfirm();
  const lead = { id: leadId, businessName, status } as PermitLeadItem;

  async function save(_lead: PermitLeadItem, actionType: PermitLeadActionKind, result?: string, memo?: string): Promise<PermitLeadActionResult> {
    // 거절·제외는 LeadStageSelect가 사유를 고르고 [저장]을 한 번 더 누르게 하므로 확인 창을 겹쳐 띄우지 않는다.
    const askedAlready = actionType === "exclude" || Boolean(LEAD_STAGE_REASONS[result ?? ""]);
    const ok = askedAlready || await confirm({
      title: "영업 상태 바꾸기",
      body: `${businessName}: ${leadStageLabel(status)} → ${leadStageLabel(result)}\n바꾸면 연락 내역에 '상태 변경'으로 남습니다.`,
      confirmLabel: "바꾸기",
      tone: "default"
    });
    if (!ok) return { ok: false, message: "바꾸지 않았습니다." };
    const response = await fetch(`/api/leads/permits/${encodeURIComponent(leadId)}/action`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actionType, result, memo, ...(companyId ? { companyId } : {}) })
    }).catch(() => null);
    const payload = await response?.json().catch(() => null);
    if (!response?.ok) return { ok: false, message: payload?.message || "상태를 바꾸지 못했습니다." };
    router.refresh();
    return { ok: true, status: result };
  }

  return <>{confirmDialog}<LeadStageSelect compact lead={lead} onAction={save} /></>;
}
