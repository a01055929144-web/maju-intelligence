import { getStoreMemberContext } from "@/lib/store/07-store-member-context";
import { NextRequest, NextResponse } from "next/server";
import { readStoreBenefits, recordStoreBenefitEvent } from "@/lib/store/07-store-benefits";

const verifyMember: typeof getStoreMemberContext = scope => getStoreMemberContext(scope);

export const dynamic = "force-dynamic";
const reply = (data: object, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  try {
    return reply({ benefits: await readStoreBenefits(query.get("companyId") ?? "", query.get("storeAccountId") ?? "", verifyMember) });
  } catch { return reply({ ok: false }, 503); }
}

export async function POST(request: NextRequest) {
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return reply({ ok: false }, 415);
  const data = await request.json().catch(() => null);
  if (!data || !["impression", "click", "consultation"].includes(data.kind) ||
    ![data.companyId, data.storeAccountId, data.benefitId, data.eventKey].every(value => typeof value === "string")) return reply({ ok: false }, 400);
  try {
    const result = await recordStoreBenefitEvent(data.companyId, data.storeAccountId, data.benefitId, data.kind, data.eventKey, verifyMember);
    return result ? reply(result) : reply({ ok: false }, 404);
  } catch { return reply({ ok: false }, 503); }
}
