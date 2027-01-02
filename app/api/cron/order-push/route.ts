import { NextRequest, NextResponse } from "next/server";
import { dispatchConfiguredOrderPush, orderPushErrorCode } from "@/lib/order-push-cron";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const headers = { "Cache-Control": "no-store" };

/** Authenticated scheduler entry. Schedule/production activation are separate approval gates. */
export async function GET(request: NextRequest) {
  const secret = process.env.ORDER_PUSH_CRON_SECRET;
  if (!secret) return NextResponse.json({ message: "발송 작업 설정을 확인해 주세요." }, { status: 503, headers });
  if (request.headers.get("authorization") !== `Bearer ${secret}`)
    return NextResponse.json({ message: "Unauthorized" }, { status: 401, headers });
  try {
    return NextResponse.json(await dispatchConfiguredOrderPush(), { headers });
  } catch (error) {
    // No VAPID values, device endpoints, order/customer data or provider response bodies.
    // 1/2: 원인 추적용으로 내부 오류 코드(영문 소문자·숫자·_ 형식)만 남긴다. 그 밖의 메시지는 버린다.
    console.error("[order-push-cron] failed", { code: orderPushErrorCode(error) });
    return NextResponse.json({ message: "발송 작업을 완료하지 못했습니다. 설정과 대기열 상태를 확인해 주세요." }, { status: 503, headers });
  }
}

