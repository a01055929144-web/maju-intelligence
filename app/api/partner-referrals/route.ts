import { getRequestAuthScope } from "@/lib/auth";
import type { NextRequest } from "next/server";
import { referralInbox, referralResponse, unavailable } from "@/lib/partner-referrals";

export function GET(request: NextRequest) {
  return referralResponse(async () => referralInbox(await getRequestAuthScope(request)));
}

export function PATCH(request: NextRequest) {
  return referralResponse(async () => {
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) return unavailable();
    return referralInbox(await getRequestAuthScope(request), body);
  });
}
