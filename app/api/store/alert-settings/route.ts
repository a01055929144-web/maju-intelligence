import { NextRequest, NextResponse } from "next/server";
import { getStoreMemberContext } from "@/lib/store/07-store-member-context";
import { supabaseRequest } from "@/lib/store";

const reply = (value: unknown, status = 200) => NextResponse.json(value, { status, headers: { "Cache-Control": "no-store" } });
const unavailable = () => reply(null, 404);
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

async function settings(request: NextRequest) {
  const companyId = request.nextUrl.searchParams.get("companyId") ?? "";
  const storeAccountId = request.nextUrl.searchParams.get("storeAccountId") ?? "";
  if (!uuid.test(companyId) || !uuid.test(storeAccountId) ||
      !process.env.STORE_OWNER_ALERT_COMPANY_IDS?.split(",").some(id => id.trim() === companyId)) return unavailable();
  try {
    const member = await getStoreMemberContext({ companyId, storeAccountId });
    if (member?.role !== "owner") return reply(null, 403);
    let preferences: Record<string, unknown> | null = null;
    if (request.method === "PUT") {
      if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return reply(null, 415);
      const input = await request.json().catch(() => null);
      if (!input || Object.keys(input).length !== 3 ||
          !["received", "cutoff", "departed"].every(key => typeof input[key] === "boolean")) return reply(null, 400);
      preferences = { received: input.received, cutoff: input.cutoff, departed: input.departed };
    }
    const result = await supabaseRequest("rpc/store_owner_alert_settings_v1", {
      method: "POST", body: JSON.stringify({ p_company: companyId, p_store: storeAccountId, p_actor: member.authUserId, p_settings: preferences }),
    });
    return result ? reply(result) : reply(null, 403);
  } catch (error) {
    const reason = error instanceof Error ? error.message : "";
    if (/\b(PGRST202|42883)\b/.test(reason) && reason.includes("store_owner_alert_settings_v1")) return unavailable();
    return reply(null, 503);
  }
}

export { settings as GET, settings as PUT };
