export type CrmStage = { group: "new" | "in_progress" | "done"; label: string };
export type CrmItem = {
  kind: "store-inquiry" | "partner-referral" | "lead-action";
  id: string;
  title: string;
  counterparty: string;
  stage: CrmStage;
  contactVisible: boolean;
  dueAt: string | null;
};
export type CrmEvent = { id: string; at: string; actor: string; kind: string; memo: string | null };
export const stages = { new: "새로", in_progress: "진행 중", done: "끝남" } as const;

export function timeline(events: readonly CrmEvent[]) {
  return [...events].sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || a.id.localeCompare(b.id));
}
