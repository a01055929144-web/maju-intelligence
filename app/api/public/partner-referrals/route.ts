import type { NextRequest } from "next/server";
import { referralResponse, requestReferral } from "@/lib/partner-referrals";

export function POST(request: NextRequest) {
  return referralResponse(async () => requestReferral(await request.json()));
}
