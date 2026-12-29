import { NextRequest, NextResponse } from "next/server";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { areHoldModulesEnabled, CORE_LEADS_HREF, isHoldModulePath } from "@/lib/feature-modules";
import { isMajuStoreAppRequest, MAJU_STORE_APP_ORIGIN } from "@/lib/maju-store-app";

const ADMIN_COOKIE_NAME = "maju_admin_session";
const CUSTOMER_COOKIE_NAME = "maju_customer_session";

export function middleware(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  if ((pathname === "/" || pathname === "/manifest.webmanifest") && isMajuStoreAppRequest(request)) {
    if (pathname === "/") return NextResponse.redirect(new URL("/store", MAJU_STORE_APP_ORIGIN));
    if (pathname === "/manifest.webmanifest") return NextResponse.rewrite(new URL("/store-app.webmanifest", request.url));
  }
  const hasAdminSession = Boolean(request.cookies.get(ADMIN_COOKIE_NAME)?.value);
  const hasCustomerSession = Boolean(request.cookies.get(CUSTOMER_COOKIE_NAME)?.value);

  if (pathname === "/revenue/billing") {
    const target = new URL("/settings/billing", request.url);
    searchParams.forEach((value, key) => target.searchParams.append(key, value));
    return NextResponse.redirect(target);
  }

  // The exact read-only view performs signed session and company checks on the server.
  if ((request.method === "GET" || request.method === "HEAD")
    && pathname === "/operations/documents" && request.nextUrl.search === "?erpHistory=1") {
    return NextResponse.next();
  }

  if (isHoldModulePath(pathname)) {
    const companyId = hasCustomerSession
      ? readUnsignedSessionCompanyId(request.cookies.get(CUSTOMER_COOKIE_NAME)?.value)
      : searchParams.get("companyId");
    if (!areHoldModulesEnabled(companyId)) return NextResponse.redirect(new URL(CORE_LEADS_HREF, request.url));
  }

  if (pathname === "/" || pathname.startsWith("/crm/")) {
    if (!hasAdminSession && !hasCustomerSession) {
      // R32 FO-6: LANDING_V1(전역 스위치)이 켜졌을 때만 처음 오는 사람에게 소개 화면을 먼저 보여 준다.
      return NextResponse.redirect(new URL(pathname === "/" && isFeatureEnabled("LANDING_V1") ? "/welcome" : "/dashboard/login", request.url));
    }

    if (hasAdminSession && !hasCustomerSession && !searchParams.get("companyId")) {
      return NextResponse.redirect(new URL("/admin/companies", request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/manifest.webmanifest", "/assistant/:path*", "/crm/:path*", "/operations/:path*", "/purchasing/:path*", "/reports/:path*", "/revenue/:path*", "/sales/performance/:path*"]
};

function readUnsignedSessionCompanyId(cookieValue?: string) {
  const payload = cookieValue?.split(".")[0];
  if (!payload) return undefined;
  try {
    const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
    const session = JSON.parse(atob(normalized)) as { companyId?: string };
    return session.companyId;
  } catch {
    return undefined;
  }
}
