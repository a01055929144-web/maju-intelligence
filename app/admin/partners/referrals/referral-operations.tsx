"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";

import { referralDisplay } from "@/domains/partner/referral-display";
import { useOperationsList } from "@/components/partner/use-referrals";

type Props = { companyId: string; companyLabels: ReadonlyMap<string, string> };

export function ReferralOperations(props: Props) {
  if (!props.companyId) return null;
  return <CompanyOperations key={props.companyId} {...props} />;
}

function CompanyOperations({ companyId, companyLabels }: Props) {
  const rows = useOperationsList(companyId);
  if (!rows) return null;
  const now = Date.now();
  const items = rows.filter(row => row.target_company_id === companyId).map(row => ({
    id: row.id,
    sourceLabel: companyLabels.get(row.source_company_id) || "유입사 미확인",
    targetLabel: companyLabels.get(row.target_company_id) || "대상사 미확인",
    ...referralDisplay(row, now),
  }));
  return <section aria-label="상담 운영함" className="space-y-3">
    <h2 className="text-lg font-bold">상담 운영함</h2>
    <label className="block text-sm">대상사
      <select className="maju-input block w-full" value={companyId} onChange={event => {
        window.location.assign("/admin/partners/referrals?companyId=" + encodeURIComponent(event.target.value));
      }}>
        {Array.from(companyLabels, ([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>
    {items.length ? items.map(item => <Card key={item.id} className="min-w-0">
      <CardHeader>
        <CardTitle className="break-all">{item.sourceLabel} → {item.targetLabel}</CardTitle>
        <div className="flex flex-wrap gap-2">
          <StatusBadge>{item.statusLabel}</StatusBadge>
          {item.overdue ? <StatusBadge tone="danger" dot>기한 초과</StatusBadge> : null}
        </div>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-3 text-sm">
        <span>동의 시각 {item.consentLabel}</span>
        <span>처리 기한 {item.dueLabel}</span>
      </CardContent>
    </Card>) : <p>접수된 상담이 없습니다.</p>}
  </section>;
}
