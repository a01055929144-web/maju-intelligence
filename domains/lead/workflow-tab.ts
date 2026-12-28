// 12/26 대표: 리드 탭을 개업일이 아니라 일의 순서로 나눈다.
//   새 매장(개업 90일 이내·손대지 않음) → 진행 중(★·연락·견적·재연락) → 기존 매장(90일 넘음·손대지 않음) → 끝난 리드(계약·거절·제외·보류)
// 한 번 손대면 [진행 중]에 머물고 날짜 때문에 탭이 바뀌지 않는다. 예전 [신규/영업]은 개업 90일 기준이라
// 손대지 않아도 날짜가 지나면 탭이 바뀌었다(12/26 "리드가 왜 줄었지").
import { toLeadStageValue } from "./lead-status";
import { getPermitLeadType } from "./map-filters";

export type LeadWorkflowTab = "new" | "active" | "existing" | "closed";

export const LEAD_WORKFLOW_TABS: ReadonlyArray<{ id: LeadWorkflowTab; label: string; description: string }> = [
  { id: "new", label: "새 매장", description: "개업 90일 안쪽, 아직 손대지 않은 매장입니다. 여기서 골라 ★나 연락을 남기면 [진행 중]으로 옮겨집니다." },
  { id: "active", label: "진행 중", description: "★를 눌렀거나 연락·견적·재연락 기록이 있는 매장입니다. 다음 연락일이 가까운 순서로 보여 줍니다." },
  { id: "existing", label: "기존 매장", description: "개업 90일이 지났고 아직 손대지 않은 매장입니다. 지역·업종으로 골라 단가표를 돌립니다." },
  { id: "closed", label: "끝난 리드", description: "계약·거절·제외·보류한 매장입니다. 단계를 바꾸면 다시 [진행 중]으로 돌아갑니다." }
];

/** 진행 중 단계(공통 단계값). 예전 저장값(DM 발송·견적 요청 등)은 toLeadStageValue로 여기에 맞춰진다. */
export const LEAD_ACTIVE_STAGES = ["연락 완료", "견적 발송", "재연락 예정"] as const;
/** 끝난 단계: 계약(전환 진행)·거절·제외·보류(검토 필요). */
export const LEAD_CLOSED_STAGES = ["전환 진행", "거절", "제외", "검토 필요"] as const;
/** DB 조회용 — 진행 중으로 보는 저장값(예전 값 포함). */
export const LEAD_ACTIVE_STATUS_VALUES = [
  ...LEAD_ACTIVE_STAGES,
  "DM 발송", "문자 발송", "톡톡 발송", "이메일 발송", "팩스 발송", "견적 요청", "미팅 예정"
] as const;

const ACTIVE = new Set<string>(LEAD_ACTIVE_STAGES);
const CLOSED = new Set<string>(LEAD_CLOSED_STAGES);

export type LeadWorkflowSource = {
  lastContactAt?: string | null;
  openDate?: string | null;
  permitDate?: string | null;
  status?: string | null;
};

export function getLeadWorkflowTab(lead: LeadWorkflowSource, starred = false): LeadWorkflowTab {
  const stage = toLeadStageValue(lead.status);
  if (CLOSED.has(stage)) return "closed";
  if (starred || Boolean(lead.lastContactAt) || ACTIVE.has(stage)) return "active";
  return getPermitLeadType({ openDate: lead.openDate || undefined, permitDate: lead.permitDate || undefined }) === "new" ? "new" : "existing";
}

/** URL의 tab 값을 읽는다. 예전 링크(type=keyword)는 기존 매장, 그 밖에는 새 매장. */
export function parseLeadWorkflowTab(tab: string | null | undefined, legacyType?: string | null): LeadWorkflowTab {
  if (tab === "new" || tab === "active" || tab === "existing" || tab === "closed") return tab;
  return legacyType === "keyword" ? "existing" : "new";
}

/** 새 매장만 인허가 화면(permit), 나머지는 영업 화면(keyword: 단계 변경·일괄 작업 사용). */
export function leadWorkflowPageMode(tab: LeadWorkflowTab): "permit" | "keyword" {
  return tab === "new" ? "permit" : "keyword";
}

/** [진행 중] 기본 순서: ★ 먼저, 다음 연락일이 이른 순(지난 날짜가 맨 위), 날짜 없는 곳은 뒤. */
export function compareActiveLeads(
  a: { followUpAt?: string | null; starred: boolean },
  b: { followUpAt?: string | null; starred: boolean }
): number {
  if (a.starred !== b.starred) return a.starred ? -1 : 1;
  const left = a.followUpAt || "";
  const right = b.followUpAt || "";
  if (left && right) return left.localeCompare(right);
  if (left) return -1;
  if (right) return 1;
  return 0;
}

/** 새 매장/기존 매장을 가르는 개업일 기준일(오늘 - 90일, YYYY-MM-DD). getPermitLeadType과 같은 90일. */
export function leadNewOpeningCutoffDate(now = new Date()): string {
  const cutoff = new Date(now);
  cutoff.setDate(cutoff.getDate() - 90);
  return cutoff.toISOString().slice(0, 10);
}

/**
 * 한 번에 받는 리드 수. DB는 한 번에 1,000곳까지만 주므로 새 매장은 1,000곳씩 나눠 3,000곳까지, 기존 매장은 점수 상위 1,000곳.
 * 12/28: 끝난 리드는 6천여 곳이라 첫 화면이 느렸다(1,000곳 × 긴 행 + 보강 조회). 다시 볼 일이 적으니 최근 점수 상위 300곳만 받고,
 * 그 밖은 검색어를 서버로 보내 찾는다(12/27). 탭 숫자는 전체 건수(count) 그대로.
 */
export const LEAD_WORKFLOW_FETCH_LIMIT: Record<LeadWorkflowTab, number> = { active: 1000, closed: 300, existing: 1000, new: 3000 };
