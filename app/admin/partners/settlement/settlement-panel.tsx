import { applyReview } from "@/lib/partner-settlement-review";
import { PromoClaims } from "./promo-claims";
import { Button } from "@/components/ui/button";
import { formatWon } from "@/domains/shared/money";
import { supabaseRequest } from "@/lib/store";
import { settlementReport } from "@/lib/partner-settlement";


async function review(id: string, company: string, form: FormData) {
  "use server";
  const decision = form.get("decision");
  if (decision !== "approve" && decision !== "exclude") return;
  await applyReview(company, id, "trade", "pending", decision === "approve" ? "approved" : "excluded", form);

}

export async function SettlementPanel({ from, to, companyId, outcome }: { from?: string; to?: string; companyId?: string; outcome?: string }) {
  const report = await settlementReport(from, to, companyId);
  if (report.state === "off") return <p>귀속 정산이 꺼져 있습니다.</p>;
  const writable = report.state === "ok" && await supabaseRequest(
    "partner_settlement_review?select=id&company_id=eq." + report.company + "&limit=0"
  ).then(() => true, () => false);
  return <section className="space-y-3">
    {report.state === "ok" && !writable && <p>이력 저장을 확인할 수 없어 조회만 가능합니다.</p>}
    {outcome && <p role="status">{outcome === "done" ? "처리 완료" : outcome === "stale" ? "이미 처리됨" : "처리 실패 · 정산 상태를 확인해 주세요."}</p>}
    <h2 className="maju-section-title">제휴 수동 정산</h2>
    <form action="/admin/partners" method="get" className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="tab" value="settlement" />
      {report.state === "ok" && <label>정산 회사<select className="maju-input" name="companyId" defaultValue={report.company}>
        {report.companies.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>}
      <label>시작일<input className="maju-input" name="from" type="date" defaultValue={from || (report.state === "ok" ? report.period.start : "")} required /></label>
      <label>종료일<input className="maju-input" name="to" type="date" defaultValue={to || (report.state === "ok" ? report.period.end : "")} required /></label>
      <Button type="submit">기간 조회</Button>
    </form>
    {report.state === "invalid" ? <p>같은 달 안에서 시작일과 종료일을 확인하세요.</p>
      : report.state === "error" ? <p role="alert">정산 증빙을 조회하지 못했습니다.</p>
      : !report.rows.length ? <p>해당 기간 정산 후보가 없습니다.</p>
      : <>
        <p>{report.companyName} · 승인 공급가 순액 {formatWon(report.total)} · 수수료 2% {formatWon(report.fee)} · 자동 청구 없음</p>
        <a className="maju-button-secondary" href={"/admin/partners/settlement/statement?" + new URLSearchParams({ companyId: report.company, from: report.period.start, to: report.period.end })}>명세 내려받기</a>
        {report.rows.map(row => <article className="space-y-2 border-b py-3" key={row.id}>
          <p>{row.day} · {row.amount > 0 ? "수금" : "반품"} · {formatWon(row.amount)} · {row.status === "approved" ? "승인" : row.status === "excluded" ? "제외" : "대기"}</p>
          <p className="break-all">{row.store} · {row.category}</p>
          {writable && row.status === "pending" && <form action={review.bind(null, row.id, report.company)} className="flex flex-wrap gap-2">
            <input type="hidden" name="from" value={report.period.start} />
            <input type="hidden" name="to" value={report.period.end} />
            <Button type="submit" name="decision" value="approve">승인</Button>
            <input aria-label="처리 사유" name="reason" className="maju-input" maxLength={200} placeholder="처리 사유" required />
            <Button type="submit" variant="outline" name="decision" value="exclude">제외</Button>
          </form>}
        </article>)}
      </>}
    {report.state === "ok" && await PromoClaims(report.company, report.period.start, report.period.end, writable)}
  </section>;
}
