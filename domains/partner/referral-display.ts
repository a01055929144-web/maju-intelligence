// 대상사 API가 반환한 한 회사의 읽기 모델. 지연 여부는 조회 기준 시각에 판정한다.
export type ReferralRow = {
  id: string;
  store_name: string;
  source_company_id: string;
  target_company_id: string;
  category: string;
  consent_at: string;
  status: string;
  refused_at: string | null;
  relationship_ended_at: string | null;
  due_at: string | null;
  assignee: string | null;
  updated_at: string;
  /** 수락한 뒤에만 서버가 내려 준다(그 전에는 null). */
  contact_phone?: string | null;
};

const labels = new Map(Object.entries({
  sent: "접수", accepted: "수락", rejected: "반려", contacted: "연락 완료",
  quoted: "견적 전달", first_trade: "첫 거래", closed: "종료",
}));

const clock = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", dateStyle: "short", timeStyle: "short",
});

export function referralDisplay(row: ReferralRow, now: number) {
  const due = row.due_at ? Date.parse(row.due_at) : NaN;
  const active = !row.refused_at && !row.relationship_ended_at && ["first_trade", "sent", "accepted", "contacted", "quoted"].includes(row.status);
  return {
    statusLabel: labels.get(row.status) ?? "상태 확인 필요",
    dueLabel: Number.isFinite(due) ? clock.format(due) : "미정",
    consentLabel: clock.format(new Date(row.consent_at)),
    overdue: active && due < now,
    active,
  };
}
