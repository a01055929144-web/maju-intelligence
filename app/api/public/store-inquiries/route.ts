import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getRequestAuthScope, scopeHasCapability } from "@/lib/auth";
import {
  createStoreInquiry, getStoreInquiryPhone, inquiryHistory, listStoreInquiries, notifyStoreInquiryStaff,
  StoreInquiryError, updateStoreInquiryStatus,
} from "@/lib/store-inquiries";

const deviceCookie = "maju_store_inquiry_device";

export async function POST(request: NextRequest) {
  try {
    const existingDevice = request.cookies.get(deviceCookie)?.value;
    const deviceId = existingDevice && /^[0-9a-f-]{36}$/i.test(existingDevice) ? existingDevice : randomUUID();
    const body = await request.json().catch(() => { throw new StoreInquiryError("입력 내용을 확인해 주세요.", 400); });
    const created = await createStoreInquiry(body, deviceId);
    await notifyStoreInquiryStaff(created.companyId, created.id).catch(() => undefined);
    const response = NextResponse.json({ ok: true }, { status: 201 });
    if (!existingDevice) response.cookies.set(deviceCookie, deviceId, {
      httpOnly: true, maxAge: 60 * 60 * 24 * 365, sameSite: "lax", secure: process.env.NODE_ENV === "production",
    });
    return response;
  } catch (error) {
    if (error instanceof StoreInquiryError) return NextResponse.json({ message: error.message }, { status: error.status });
    return NextResponse.json({ message: "문의 접수에 실패했습니다. 잠시 후 다시 시도해 주세요." }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  const scope = await getRequestAuthScope(request);
  if (!scope.ok || !scope.companyId) return NextResponse.json({ message: "로그인이 필요합니다." }, { status: 401 });
  if (!scopeHasCapability(scope, "manage_sales")) return NextResponse.json({ message: "권한이 없습니다." }, { status: 403 });
  try {
    const historyId = request.nextUrl.searchParams.get("history");
    if (historyId) return NextResponse.json({ history: await inquiryHistory(scope.companyId, historyId) }, { headers: { "Cache-Control": "no-store" } });
    const inquiryId = request.nextUrl.searchParams.get("id");
    if (inquiryId) return NextResponse.json({ phone: await getStoreInquiryPhone(scope.companyId, inquiryId) });
    // 12/28 대표 "PC 왼쪽 메뉴에 배지가 없음": 메뉴 배지용 — 연락 전(new) 문의 수만.
    if (request.nextUrl.searchParams.get("count") === "new") {
      const rows = await listStoreInquiries(scope.companyId);
      return NextResponse.json({ count: rows.filter((row) => row.status === "new").length }, { headers: { "Cache-Control": "no-store" } });
    }
    return NextResponse.json({ inquiries: request.nextUrl.searchParams.get("view") === "inbox" ? await listStoreInquiries(scope.companyId, true) : await listStoreInquiries(scope.companyId) });
  } catch (error) {
    if (error instanceof StoreInquiryError) return NextResponse.json({ message: error.message }, { status: error.status });
    return NextResponse.json({ message: "문의 목록을 불러오지 못했습니다." }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const scope = await getRequestAuthScope(request);
  if (!scope.ok || !scope.companyId) return NextResponse.json({ message: "로그인이 필요합니다." }, { status: 401 });
  if (!scopeHasCapability(scope, "manage_sales")) return NextResponse.json({ message: "권한이 없습니다." }, { status: 403 });
  try {
    const body = await request.json().catch(() => { throw new StoreInquiryError("입력 내용을 확인해 주세요.", 400); });
    if (!body || typeof body.id !== "string") throw new StoreInquiryError("입력 내용을 확인해 주세요.", 400);
    const inquiry = await updateStoreInquiryStatus(scope.companyId, body.id, body.status, {
      name: scope.customerSession?.name || scope.adminSession?.name || "운영자",
      userId: scope.customerSession?.userId || scope.adminSession?.userId,
    });
    return NextResponse.json({ inquiry });
  } catch (error) {
    if (error instanceof StoreInquiryError) return NextResponse.json({ message: error.message }, { status: error.status });
    return NextResponse.json({ message: "문의 상태를 저장하지 못했습니다." }, { status: 500 });
  }
}
