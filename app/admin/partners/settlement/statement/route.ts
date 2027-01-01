import { settlementReport } from "@/lib/partner-settlement";
import type { NextRequest } from "next/server";

export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const report = await settlementReport(params.get("from") ?? undefined, params.get("to") ?? undefined, params.get("companyId") ?? "");
  if (report.state !== "ok") return new Response(null, { status: report.state === "off" ? 404 : report.state === "invalid" ? 400 : 503 });
  const lines = report.rows.map(row => [row.id, row.day, row.status, row.amount].join(","));
  const label = '"' + ("'" + report.companyName).replaceAll('"', '""').replace(/[\r\n]/g, " ") + '"';
  const csv = ["회사명," + label, "기간," + report.period.start + " ~ " + report.period.end, "정산번호,거래일,상태,공급가(원)", ...lines, ",,승인 순액," + report.total, ",,수수료(2%)," + report.fee];
  return new Response("\uFEFF" + csv.join("\r\n"), { headers: {
    "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "private, no-store",
    "Content-Disposition": `attachment; filename="settlement-${report.period.start}-${report.period.end}.csv"`,
  } });
}
