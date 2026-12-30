import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";

// 서버가 계산한 기한 상태와 표시용 회사명만 받는다. 점주 정보는 운영함 계약에서 제외한다.
type ReferralOverview = {
  id: string;
  sourceLabel: string;
  targetLabel: string;
  consentLabel: string;
  statusLabel: string;
  dueLabel: string;
  overdue: boolean;
};

export function ReferralOperations({ items }: { items: readonly ReferralOverview[] | null }) {
  if (!items) return null;
  return <section aria-label="상담 운영함" className="space-y-3">
    <h2 className="text-lg font-bold">상담 운영함</h2>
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
