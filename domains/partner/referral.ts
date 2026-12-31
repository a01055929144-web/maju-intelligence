import { isId } from "@/domains/pricing/document";

export const partnerConsentVersion = "partner-v1";
const actions = ["accepted", "rejected", "assign", "schedule", "contacted", "quoted", "first_trade", "closed", "refuse"];

export function referralRequest(body: Record<string, unknown>) {
  const { membershipId, targetCompanyId, idempotencyKey, consent, consentPolicyVersion } = body;
  const region = typeof body.region === "string" ? body.region.trim().replace(/\s+/g, " ") : "";
  const storeName = typeof body.storeName === "string" ? body.storeName.trim() : "";
  if (consent !== true || consentPolicyVersion !== partnerConsentVersion ||
      !isId(membershipId) || (targetCompanyId !== undefined && !isId(targetCompanyId)) || !isId(idempotencyKey) ||
      !/^[가-힣]+(특별시|광역시|특별자치시|도|특별자치도) [가-힣]+[시군구]$/.test(region) || !storeName || storeName.length > 80) return null;
  // 공개 QR은 회사 id를 모른다: 대상사는 서버가 참여 번호로 찾는다(targetCompanyId는 있으면 대조만).
  return { membershipId, targetCompanyId: targetCompanyId as string | undefined, idempotencyKey, region, storeName };
}

export function referralAction(body: Record<string, unknown>) {
  const { id, action, updated_at, due_at, end_reason } = body;
  if (!isId(id) || typeof action !== "string" || !actions.includes(action) ||
      typeof updated_at !== "string" || !Number.isFinite(Date.parse(updated_at))) return null;
  if (action === "schedule" && (typeof due_at !== "string" || !Number.isFinite(Date.parse(due_at)))) return null;
  if (action === "closed" && !["store_closed", "contract_ended", "manual"].includes(String(end_reason))) return null;
  return { p_id: id, p_action: action, p_version: updated_at,
    p_due: action === "schedule" ? due_at : null, p_reason: action === "closed" ? end_reason : null };
}
