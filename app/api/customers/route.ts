import { NextRequest, NextResponse } from "next/server";
import { getCustomerAssignmentKeys, getRequestAuthScope, scopeHasCapability } from "@/lib/auth";
import { CustomerMasterInput, getCustomerMaster, supabaseRequest, upsertCustomerMaster } from "@/lib/store";
import { RequestTiming } from "@/lib/performance-timing";
import { parseCustomerBusinessIdentity } from "@/domains/customer/business-identity";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const timing = new RequestTiming();
  const scope = await timing.measure("auth", () => getRequestAuthScope(request));

  if (!scope.ok) {
    return timedJson(timing, { message: "Unauthorized" }, 401);
  }

  const offsetParam = request.nextUrl.searchParams.get("offset");
  const offset = offsetParam ? Math.max(0, Number.parseInt(offsetParam, 10) || 0) : 0;

  try {
    const result = await timing.measure("db_customer_master", () =>
      getCustomerMaster(scope.companyId, { assignmentKeys: getCustomerAssignmentKeys(scope.customerSession), offset })
    );
    // 원장의 하위 조회 단계에서는 null과 미조회가 모두 undefined로 바뀐다.
    // 권한으로 제한된 현재 목록에서 미배정 후보만 확인한다.
    if (request.nextUrl.searchParams.get("territory") === "1") {
      const candidates = result.customers.filter(row => row.id && row.address?.trim() && !row.deliveryTerritoryId);
      const checked = new Set<string>();
      const batches = Array.from({ length: Math.ceil(candidates.length / 100) }, (_, index) => index * 100);
      const checkBatch = async (start: number) => {
        const ids = candidates.slice(start, start + 100).map(row => encodeURIComponent(row.id));
        const outside = await supabaseRequest<{ id: string }[]>(
          `normalized_customers?select=id&company_id=eq.${encodeURIComponent(scope.companyId)}&id=in.(${ids.join(",")})&delivery_territory_id=is.null&limit=100`
        ).catch(() => []);
        for (const row of outside) checked.add(row.id);
      };
      for (let i = 0; i < batches.length; i += 4) {
        await Promise.all(batches.slice(i, i + 4).map(checkBatch));
      }
      return timedJson(timing, { ...result, customers: result.customers.map(row => ({
        ...row, outsideDeliveryArea: Boolean(row.id && checked.has(row.id))
      })) });
    }
    return timedJson(timing, result);
  } catch (error) {
    // 2026-09-11 버그 수정: 이 예외를 못 잡으면 Next.js가 일반 500(HTML) 응답을 만들고,
    // 클라이언트(app/crm/timeline/page.tsx)는 !response.ok를 "거래처 0건"과 동일하게
    // 처리해버려서 실제로는 데이터가 있는 회사도 원장이 빈 것처럼 보였습니다
    // (docs/pages/customers.md KNOWN ISSUES 참고). 진짜 empty(source:"empty")와
    // 구분되는 명시적인 에러 응답을 내려줍니다.
    console.error("[api/customers] getCustomerMaster failed", error);
    return timedJson(
      timing,
      {
        customers: [],
        message: error instanceof Error ? error.message : "거래처 원장을 불러오지 못했습니다.",
        source: "error",
        truncated: false
      },
      502
    );
  }
}

export async function POST(request: NextRequest) {
  const timing = new RequestTiming();
  const body = (await timing.measure("parse_body", () => request.json().catch(() => null))) as
    | (CustomerMasterInput & {
        companyId?: string;
        validateBusinessNumber?: boolean;
        confirmDuplicate?: boolean;
        createOnly?: boolean;
      })
    | null;
  const scope = await timing.measure("auth", () => getRequestAuthScope(request, body?.companyId));

  if (!scope.ok) {
    return timedJson(timing, { message: "Unauthorized" }, 401);
  }
  if (!scopeHasCapability(scope, "manage_customers")) {
    return timedJson(timing, { message: "거래처 정보를 등록·수정할 권한이 없습니다." }, 403);
  }

  if (!body?.customerName) {
    return timedJson(timing, { message: "거래처명은 필수입니다." }, 400);
  }
  if (body.validateBusinessNumber && body.businessNumber && !isValidBusinessRegistrationNumber(body.businessNumber)) {
    return timedJson(timing, { message: "유효하지 않은 사업자등록번호입니다." }, 400);
  }
  const businessIdentity = parseCustomerBusinessIdentity(body);
  if (!businessIdentity.ok) {
    return timedJson(timing, { message: businessIdentity.message }, 400);
  }

  const result = await timing.measure("db_customer_upsert", () => upsertCustomerMaster(
    body,
    scope.companyId,
    {
      actorName: scope.customerSession?.name || scope.adminSession?.name || "시스템",
      actorRole: scope.role,
      requestMethod: request.method
    },
    { confirmDuplicate: body.confirmDuplicate, createOnly: body.createOnly === true }
  ));
  return timedJson(timing, result);
}

export async function PATCH(request: NextRequest) {
  return POST(request);
}

function isValidBusinessRegistrationNumber(value: string) {
  const digits = value.replace(/[^0-9]/g, "");
  if (!/^[0-9]{10}$/.test(digits)) return false;

  const weights = [1, 3, 7, 1, 3, 7, 1, 3, 5];
  const sum = weights.reduce((total, weight, index) => total + Number(digits[index]) * weight, 0) + Math.floor((Number(digits[8]) * 5) / 10);
  const checkDigit = (10 - (sum % 10)) % 10;
  return checkDigit === Number(digits[9]);
}

function timedJson(timing: RequestTiming, body: unknown, status = 200) {
  const response = timing.measureSync("serialize", () => NextResponse.json(body, { status }));
  response.headers.set("Server-Timing", timing.toServerTimingHeader());
  return response;
}
