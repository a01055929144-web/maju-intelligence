import { revalidatePath } from "next/cache";
import { PromoClaims } from "./promo-claims";
import { Button } from "@/components/ui/button";
import { formatWon } from "@/domains/shared/money";
import { settlementReport, settlementScope } from "@/lib/partner-settlement";
import { supabaseRequest } from "@/lib/store";

async function review(id: string, month: string, form: FormData) {
  "use server";
  const scope = await settlementScope();
  if (!scope) return;
  const action = form.get("decision");
  const reason = String(form.get("reason") ?? "").trim();
  if (action !== "approve" && (action !== "exclude" || !reason || reason.length > 200)) return;
  const body = action === "approve"
    ? { status: "approved", approved_by: scope.actor, approved_at: new Date().toISOString() }
    : { status: "excluded", exclude_reason: reason };
  await supabaseRequest(`attributed_trades?company_id=eq.${scope.company}&id=eq.${encodeURIComponent(id)}&period_month=eq.${month}-01&status=eq.pending`, {
    method: "PATCH", body: JSON.stringify(body), headers: { Prefer: "return=minimal" },
  });
  revalidatePath("/admin/partners");
}

export async function SettlementPanel({ from, to }: { from?: string; to?: string }) {
  const report = await settlementReport(from, to);
  if (report.state === "off") return <p>귀속 정산이 꺼져 있습니다.</p>;
  return <section className="space-y-3">
    <h2 className="maju-section-title">제휴 수동 정산</h2>
    <form action="/admin/partners" method="get" className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="tab" value="settlement" />
      <label>시작일<input className="maju-input" name="from" type="date" defaultValue={from || (report.state === "ok" ? report.period.start : "")} required /></label>
      <label>종료일<input className="maju-input" name="to" type="date" defaultValue={to || (report.state === "ok" ? report.period.end : "")} required /></label>
      <Button type="submit">기간 조회</Button>
    </form>
    {report.state === "invalid" ? <p>같은 달 안에서 시작일과 종료일을 확인하세요.</p>
      : report.state === "error" ? <p role="alert">정산 증빙을 조회하지 못했습니다.</p>
      : !report.rows.length ? <p>해당 기간 정산 후보가 없습니다.</p>
      : <>
        <p>승인 공급가 순액 {formatWon(report.total)} · 수수료 2% {formatWon(report.fee)} · 자동 청구 없음</p>
        <a className="maju-button-secondary" href={"/admin/partners/settlement/statement?" + new URLSearchParams({ from: report.period.start, to: report.period.end })}>명세 내려받기</a>
        {report.rows.map(row => <article className="space-y-2 border-b py-3" key={row.id}>
          <p>{row.day} · {row.amount > 0 ? "수금" : "반품"} · {formatWon(row.amount)} · {row.status === "approved" ? "승인" : row.status === "excluded" ? "제외" : "대기"}</p>
          <p className="break-all">정산 번호 {row.id}</p>
          {row.status === "pending" && <form action={review.bind(null, row.id, report.period.month)} className="flex flex-wrap gap-2">
            <Button type="submit" name="decision" value="approve" formNoValidate>승인</Button>
            <input aria-label="제외 사유" name="reason" className="maju-input" maxLength={200} placeholder="제외 사유" required />
            <Button type="submit" variant="outline" name="decision" value="exclude">제외</Button>
          </form>}
        </article>)}
      </>}
    {await PromoClaims()}
  </section>;
}
