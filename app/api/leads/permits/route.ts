import { NextRequest, NextResponse } from "next/server";
import { leadFavoritesEnabled, listCompanyFavoriteLeadIds } from "@/lib/lead-favorites";
import { getRequestAuthScope, scopeHasCapability } from "@/lib/auth";
import { getCompanySalesAdministrativeAreas, getPermitLeadQueues, ingestPermitLeadRows, listPermitLeads, PermitLeadIngestRow, PermitLeadPeriod } from "@/lib/store";
import { parseStoreAreaFilterParams } from "@/domains/lead/store-area";
import { LEAD_WORKFLOW_FETCH_LIMIT } from "@/domains/lead/workflow-tab";
import { normalizeLeadServerSearch } from "@/domains/lead/lead-search";
import { parseViewportBoundsParam } from "@/domains/route/map-viewport";
import { leadDocumentEntryAccess } from "@/domains/lead/document-entry";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { priceSheetsEnabled } from "@/lib/pricing/feature";
import { isLeadContactFilterChannel } from "@/domains/lead/contact-channels";
import { splitMultiFilter } from "@/domains/lead/map-filters";

export const dynamic = "force-dynamic";
// 리드가 많은 회사는 목록 + 액션 큐 조회가 10초 기본값을 넘겼다(11/11 시간 초과 6건). 조회를 줄인 뒤에도 안전 여유로 30초.
export const maxDuration = 30;

// GET: 리드 목록(필터 포함) + 4개 액션 큐(오늘 전화/이번 주 방문/DM/보강 필요)를 함께 내려줍니다.
// 화면이 두 번 호출하지 않도록 한 번에 묶어서 반환합니다.
export async function GET(request: NextRequest) {
  const scope = await getRequestAuthScope(request);
  if (!scope.ok) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const params = request.nextUrl.searchParams;
  const period = (params.get("period") || "all") as PermitLeadPeriod | "all";
  // 업종 다중 선택: industry=한식&industry=분식 처럼 여러 번 보낸다(업종 이름에 쉼표가 있을 수 있어 나누지 않는다).
  const industries = Array.from(new Set(params.getAll("industry").map((value) => value.trim()).filter(Boolean)));
  if (industries.length > 30 || industries.some((value) => value.length > 100)) {
    return NextResponse.json({ message: "업종은 30개 이하로 선택해 주세요." }, { status: 400 });
  }
  const regions = Array.from(new Set(params.getAll("region").map((value) => value.trim()).filter(Boolean)));
  if (regions.length > 10 || regions.some((value) => !/^[가-힣]{1,10}\s[가-힣0-9]{1,20}$/.test(value))) {
    return NextResponse.json({ message: "지역은 '서울 강남구'처럼 10개 이하로 골라 주세요." }, { status: 400 });
  }
  const requestedMapStatus = params.get("mapStatus");
  if (requestedMapStatus && !["active", "dismissed", "rejected"].includes(requestedMapStatus)) {
    return NextResponse.json({ message: "지원하지 않는 지도 리드 상태입니다." }, { status: 400 });
  }
  const mapStatus = requestedMapStatus as "active" | "dismissed" | "rejected" | null;
  const requestedMapIndustries = params.getAll("mapIndustry");
  const mapIndustries = Array.from(new Set(requestedMapIndustries.flatMap((value) => value ? splitMultiFilter(value) : ["미분류"])));
  if (mapIndustries.length > 30 || mapIndustries.some((value) => value.length > 100)) {
    return NextResponse.json({ message: "지도 업종은 30개 이하로 선택해 주세요." }, { status: 400 });
  }
  const action = params.get("action") || undefined;
  const grade = params.get("grade") || undefined;
  const hasPhone = params.get("hasPhone") === "true";
  const requestedContactChannel = params.get("contactChannel");
  if (requestedContactChannel && !isLeadContactFilterChannel(requestedContactChannel)) {
    return NextResponse.json({ message: "지원하지 않는 연락 채널입니다." }, { status: 400 });
  }
  const contactChannel = isLeadContactFilterChannel(requestedContactChannel) ? requestedContactChannel : undefined;
  const pageSizeParam = params.get("pageSize");
  const requestedPageSize = Number(pageSizeParam);
  if (pageSizeParam && (!Number.isInteger(requestedPageSize) || requestedPageSize < 1)) {
    return NextResponse.json({ message: "페이지 크기는 1 이상의 정수여야 합니다." }, { status: 400 });
  }
  const pageSize = pageSizeParam ? Math.min(500, requestedPageSize) : undefined;
  const pageParam = params.get("page");
  const requestedPage = Number(pageParam);
  if (pageParam && !pageSizeParam) {
    return NextResponse.json({ message: "페이지 번호를 사용할 때는 페이지 크기도 필요합니다." }, { status: 400 });
  }
  if (pageParam && (!Number.isInteger(requestedPage) || requestedPage < 1)) {
    return NextResponse.json({ message: "페이지 번호는 1 이상의 정수여야 합니다." }, { status: 400 });
  }
  const page = pageSize && Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const excludeExcluded = params.get("excludeExcluded") !== "false";
  const includeOutsideSalesArea = params.get("includeOutsideSalesArea") === "true";
  const includeExistingCustomers = params.get("includeExistingCustomers") === "true";
  const includeTemporaryOperations = params.get("includeTemporaryOperations") === "true";
  const leadId = params.get("leadId") || undefined;
  // CC-21: 유통사 리드는 DISTRIBUTOR_SALES가 켜진 회사(비브)만 본다. 꺼진 회사는 요청값과 관계없이 매장(restaurant)만.
  const distributorSales = isFeatureEnabled("DISTRIBUTOR_SALES", scope.companyId);
  const targetType = !distributorSales ? "restaurant" as const : leadId ? undefined : params.get("targetType") === "distributor" ? "distributor" as const : "restaurant" as const;
  // 면적 필터: storeAreaMin/storeAreaMax(㎡). 옛 storeArea=lte10 등은 같은 범위로 읽는다.
  const storeAreaFilter = parseStoreAreaFilterParams(params.get("storeAreaMin"), params.get("storeAreaMax"), params.get("storeArea"));

  // 12/26 리드 탭: 진행 중·끝난 리드는 DB에서 바로 고른다(받아 둔 3000곳 밖에 있어도 빠지지 않게).
  const workflowParam = params.get("workflow");
  const workflow = workflowParam === "active" || workflowParam === "closed" || workflowParam === "new" || workflowParam === "existing" ? workflowParam : undefined;
  const favoriteLeadIds = workflow === "active" && leadFavoritesEnabled(scope.companyId!)
    ? await listCompanyFavoriteLeadIds(scope.companyId!).catch(() => [])
    : undefined;

  const [{ leads, total }, queues, salesAreas] = await Promise.all([
    listPermitLeads(scope.companyId!, {
      period,
      industries,
      mapStatus: mapStatus || undefined,
      mapIndustries: mapIndustries.includes("all") ? undefined : mapIndustries,
      action,
      grade,
      hasPhone,
      contactChannel,
      limit: pageSize || (workflow ? LEAD_WORKFLOW_FETCH_LIMIT[workflow] : undefined),
      offset: pageSize ? (page - 1) * pageSize : undefined,
      excludeExcluded: leadId || workflow === "closed" ? false : excludeExcluded,
      includeOutsideSalesArea: Boolean(leadId) || workflow === "active" || workflow === "closed" || includeOutsideSalesArea,
      includeExistingCustomers: Boolean(leadId) || includeExistingCustomers,
      includeTemporaryOperations: Boolean(leadId) || includeTemporaryOperations,
      leadId,
      storeAreaFilter,
      targetType,
      regions,
      workflow,
      search: normalizeLeadServerSearch(params.get("q")) || undefined,
      favoriteLeadIds,
      viewport: parseViewportBoundsParam(params.get("bounds")) || undefined
    }),
    // 나눠 받는 2쪽 이후는 화면이 첫 쪽 요약만 쓰므로 다시 계산하지 않는다.
    page > 1 ? Promise.resolve(null) : getPermitLeadQueues(scope.companyId!),
    getCompanySalesAdministrativeAreas(scope.companyId!)
  ]);

  const documentEntry = leadDocumentEntryAccess({
    admin: scope.role === "admin",
    pricingEnabled: priceSheetsEnabled() && isFeatureEnabled("PRICING", scope.companyId),
    workspaceRole: scope.customerSession?.workspaceRole,
  });
  return NextResponse.json({ leads, total, page, pageSize: pageSize || leads.length, queues, salesAreas, salesRegionsConfigured: salesAreas.length > 0, documentEntry, distributorSales, targetType });
}

// POST: 사업자 인허가 데이터 업로드(엑셀/CSV를 클라이언트에서 미리 파싱한 행 배열)를 일괄 적재합니다.
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { companyId?: string; rows?: PermitLeadIngestRow[] } | null;
  const scope = await getRequestAuthScope(request, body?.companyId);

  if (!scope.ok) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }
  if (!scopeHasCapability(scope, "manage_customers")) {
    return NextResponse.json({ message: "신규 리드를 업로드할 권한이 없습니다." }, { status: 403 });
  }

  const rows = Array.isArray(body?.rows) ? body.rows : [];
  if (!rows.length) {
    return NextResponse.json({ message: "업로드할 행이 없습니다." }, { status: 400 });
  }
  if (rows.length > 5000) {
    return NextResponse.json({ message: "한 번에 5,000행까지만 업로드할 수 있습니다. 파일을 나눠서 업로드하세요." }, { status: 400 });
  }

  try {
    const result = await ingestPermitLeadRows(scope.companyId!, rows);
    return NextResponse.json(result);
  } catch (error) {
    console.error("permit lead ingest failed:", error);
    return NextResponse.json({ message: error instanceof Error ? error.message : "업로드 처리 중 오류가 발생했습니다." }, { status: 500 });
  }
}
