import { NextRequest, NextResponse } from "next/server";
import { importRouteFile } from "@/application/route/import-route-file";
import { deliveryImportMatchKey, deliveryImportPresetName, deliveryImportRowKey, matchDeliveryImportRow, missingDeliveryImportFields, suggestDeliveryImportMapping, toImportedDeliveryRow, type DeliveryImportMapping, type DeliveryImportRow } from "@/domains/route/delivery-import";
import { getRequestAuthScope, scopeHasCapability } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { getCompanyStaffMemberOptions, getExcelMappingPreset, supabaseRequest } from "@/lib/store";

type CustomerRow = { id: string; customer_name: string; business_registration_number: string | null; phone: string | null; address: string | null; assigned_staff_member_id: string | null; delivery_vehicle_id: string | null };
type MemoryRow = { match_key: string; customer_id: string };
type DefaultAssignment = { driverName: string; vehicleId: string; vehicleName: string };
type SavedRouteRow = ReturnType<typeof toImportedDeliveryRow> & { matchKey: string; matchMethod: string; raw: DeliveryImportRow; rowNumber: number };
type RouteConfirmation = { customerIds: string[]; driverName: string };
const savedMatchMethods = new Set(["business_number", "customer_code", "phone", "name", "memory"]);

async function authorize(request: NextRequest) {
  const scope = await getRequestAuthScope(request);
  if (!scope.ok) return { error: NextResponse.json({ message: "로그인이 필요합니다." }, { status: 401 }) } as const;
  if (!scopeHasCapability(scope, "manage_customers")) return { error: NextResponse.json({ message: "배송 코스를 관리할 권한이 없습니다." }, { status: 403 }) } as const;
  if (!isFeatureEnabled("DELIVERY_ROUTE_IMPORT", scope.companyId)) return { error: NextResponse.json({ message: "준비 중인 기능입니다." }, { status: 404 }) } as const;
  return { scope } as const;
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null) as { deliveryDate?: string; headers?: string[]; rows?: DeliveryImportRow[]; runId?: string; sheet?: unknown[][]; source?: "manual" | "bot" } | null;
  const auth = await authorize(request);
  if ("error" in auth) return auth.error;
  const { scope } = auth;
  const rows = Array.isArray(body?.rows) ? body.rows.slice(0, 5000) : [];
  const headers = Array.isArray(body?.headers) ? body.headers.map(String).slice(0, 100) : [];
  const presetName = headers.length ? deliveryImportPresetName(headers) : "default";
  const preset = await getExcelMappingPreset("delivery-route", scope.companyId, presetName);
  const mapping = (preset.preset?.mapping || suggestDeliveryImportMapping(headers)) as DeliveryImportMapping;
  if (!rows.length && !Array.isArray(body?.sheet)) {
    if (!headers.length) return NextResponse.json({ message: "확인할 행이 없습니다." }, { status: 400 });
    return NextResponse.json({ mapping, matched: 0, missingFields: missingDeliveryImportFields(mapping), needsReview: 0, presetName, presetSaved: Boolean(preset.preset) });
  }

  const [customerRows, memoryRows, staff] = await Promise.all([
    supabaseRequest<CustomerRow[]>(`normalized_customers?select=id,customer_name,business_registration_number,phone,address,assigned_staff_member_id,delivery_vehicle_id&company_id=eq.${scope.companyId}&duplicate_of=is.null&limit=10000`),
    supabaseRequest<MemoryRow[]>(`delivery_route_import_match_memory?select=match_key,customer_id&company_id=eq.${scope.companyId}&limit=10000`).catch(() => []),
    getCompanyStaffMemberOptions(scope.companyId)
  ]);
  const vehicleIds = Array.from(new Set(customerRows.flatMap((row) => row.delivery_vehicle_id ? [row.delivery_vehicle_id] : [])));
  const vehicles = vehicleIds.length ? await supabaseRequest<Array<{ id: string; name: string }>>(
    `delivery_vehicle_master?select=id,name&company_id=eq.${scope.companyId}&operational_status=eq.active&id=in.(${vehicleIds.join(",")})`
  ) : [];
  const staffNameById = new Map(staff.map((item) => [item.id, item.name?.trim()]));
  const vehicleNameById = new Map(vehicles.map((item) => [item.id, item.name?.trim()]));
  const defaultAssignmentByCustomerId = new Map(customerRows.flatMap((row) => {
    const driverName = row.assigned_staff_member_id ? staffNameById.get(row.assigned_staff_member_id) : undefined;
    const vehicleName = row.delivery_vehicle_id ? vehicleNameById.get(row.delivery_vehicle_id) : undefined;
    return driverName && row.delivery_vehicle_id && vehicleName
      ? [[row.id, { driverName, vehicleId: row.delivery_vehicle_id, vehicleName } satisfies DefaultAssignment] as const]
      : [];
  }));
  const customers = customerRows.map((row) => ({
    address: row.address || undefined,
    businessNumber: row.business_registration_number || undefined,
    id: row.id,
    name: row.customer_name,
    phone: row.phone || undefined
  }));
  const memory = new Map(memoryRows.map((row) => [row.match_key, row.customer_id]));
  if (Array.isArray(body?.sheet)) {
    try {
      const preview = importRouteFile({
        companyId: scope.companyId, deliveryDate: String(body.deliveryDate || ""), runId: String(body.runId || ""),
        sheet: body.sheet, source: body.source === "bot" ? "bot" : "manual"
      }, { customers, memory });
      return NextResponse.json({ ...preview, items: preview.items.map((item) => ({
        ...item, ...item.match, match: undefined,
        defaultAssignment: item.match.customer ? defaultAssignmentByCustomerId.get(item.match.customer.id) : undefined
      })) });
    } catch (error) {
      return NextResponse.json({ message: error instanceof Error ? error.message : "판매 파일을 해석하지 못했습니다." }, { status: 400 });
    }
  }
  const items = rows.map((row, index) => {
    const match = matchDeliveryImportRow(row, customers, memory.get(deliveryImportMatchKey(row)));
    return {
      index: index + 1,
      rowKey: deliveryImportRowKey(row, index + 1),
      row,
      ...match,
      defaultAssignment: match.customer ? defaultAssignmentByCustomerId.get(match.customer.id) : undefined,
      routeRow: match.customer ? toImportedDeliveryRow(row, match.customer.id, row.deliveryDate || new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date()), index + 1) : undefined
    };
  });
  return NextResponse.json({
    items,
    mapping,
    matched: items.filter((item) => item.status === "matched").length,
    missingFields: missingDeliveryImportFields(mapping),
    needsReview: items.filter((item) => item.status === "needs_review").length,
    presetName,
    presetSaved: Boolean(preset.preset)
  });
}

export async function PUT(request: NextRequest) {
  const body = await request.json().catch(() => null) as { confirmations?: RouteConfirmation[]; deliveryDate?: string; fileHash?: string; filename?: string; mapping?: Record<string, string>; rows?: SavedRouteRow[] } | null;
  const auth = await authorize(request);
  if ("error" in auth) return auth.error;
  const fileHash = String(body?.fileHash || "").toLowerCase();
  const filename = String(body?.filename || "").trim();
  const deliveryDate = String(body?.deliveryDate || "");
  const rows = Array.isArray(body?.rows) ? body.rows.slice(0, 5000) : [];
  const confirmations = Array.isArray(body?.confirmations) ? body.confirmations.slice(0, 100) : [];
  if (!/^[a-f0-9]{64}$/.test(fileHash) || !/^\d{4}-\d{2}-\d{2}$/.test(deliveryDate) || !filename || filename.length > 255 || !rows.length) {
    return NextResponse.json({ message: "파일 정보와 저장할 행을 확인해 주세요." }, { status: 400 });
  }
  if (rows.some((row) => !row.customerId || !row.rowKey || row.deliveryDate !== deliveryDate || row.rowNumber < 1 || !savedMatchMethods.has(row.matchMethod))) {
    return NextResponse.json({ message: "확인 필요 행을 모두 매장에 연결해 주세요." }, { status: 400 });
  }
  const confirmedCustomerIds = confirmations.flatMap((confirmation) => Array.isArray(confirmation.customerIds) ? confirmation.customerIds : []);
  if (!confirmations.length || confirmations.some((confirmation) => !confirmation.driverName?.trim() || !confirmation.customerIds?.length)
    || new Set(confirmedCustomerIds).size !== confirmedCustomerIds.length
    || new Set(rows.map((row) => row.customerId)).size !== confirmedCustomerIds.length
    || rows.some((row) => !confirmedCustomerIds.includes(row.customerId))) {
    return NextResponse.json({ message: "모든 매장을 배송 담당자에게 한 번씩 배정해 주세요." }, { status: 400 });
  }
  const { scope } = auth;
  const customerIds = Array.from(new Set(rows.map((row) => row.customerId)));
  const owned = await supabaseRequest<Array<{ id: string }>>(`normalized_customers?select=id&company_id=eq.${scope.companyId}&duplicate_of=is.null&id=in.(${customerIds.join(",")})&limit=${customerIds.length}`);
  if (owned.length !== customerIds.length) return NextResponse.json({ message: "다른 회사 매장이 포함되어 있습니다." }, { status: 403 });
  const [result] = await supabaseRequest<Array<{ result_batch_id: string; result_change_count: number; result_route_applied: boolean; result_row_count: number; result_stop_count: number }>>("rpc/confirm_delivery_route_import", {
    method: "POST",
    body: JSON.stringify({
      p_company_id: scope.companyId, p_confirmed_by: scope.customerSession?.userId || "admin", p_confirmations: confirmations,
      p_delivery_date: deliveryDate, p_file_hash: fileHash, p_mapping: body?.mapping || {}, p_original_filename: filename,
      p_rows: rows.map((row) => ({
        customer_id: row.customerId, match_key: row.matchKey, match_method: row.matchMethod, memo: row.memo || null,
        document_key: row.documentKey || null, document_summary_only: Boolean(row.documentSummaryOnly),
        product_key: row.items?.[0]?.productKey || null, product_name: row.items?.[0]?.productName || null,
        quantity: row.items?.[0]?.quantity || null, quantity_mode: row.quantityMode || null, raw_data: row.raw,
        row_key: row.rowKey, row_number: row.rowNumber, specification: row.items?.[0]?.specification || null,
        supply_amount: row.raw.supplyAmount || null, total_amount: row.raw.totalAmount || null,
        unit: row.items?.[0]?.unit || null, unit_price: row.items?.[0]?.unitPrice || null, vat: row.items?.[0]?.vat || null
      }))
    })
  });
  if (!result) return NextResponse.json({ message: "업로드와 코스 확정에 실패했습니다." }, { status: 500 });
  return NextResponse.json({ batchId: result.result_batch_id, rows: result.result_row_count, stops: result.result_stop_count, changeCount: result.result_change_count, confirmed: result.result_route_applied });
}

export async function PATCH(request: NextRequest) {
  const body = await request.json().catch(() => null) as { customerId?: string; matchKey?: string } | null;
  const auth = await authorize(request);
  if ("error" in auth) return auth.error;
  const customerId = String(body?.customerId || "");
  const matchKey = String(body?.matchKey || "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(customerId) || !matchKey || matchKey.length > 500) return NextResponse.json({ message: "선택할 매장과 행 키를 확인해 주세요." }, { status: 400 });
  const { scope } = auth;
  const customers = await supabaseRequest<Array<{ id: string }>>(`normalized_customers?select=id&id=eq.${customerId}&company_id=eq.${scope.companyId}&duplicate_of=is.null&limit=1`);
  if (!customers.length) return NextResponse.json({ message: "이 회사의 매장을 찾을 수 없습니다." }, { status: 404 });
  await supabaseRequest("delivery_route_import_match_memory?on_conflict=company_id,match_key", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ company_id: scope.companyId, customer_id: customerId, match_key: matchKey, updated_at: new Date().toISOString() })
  });
  return NextResponse.json({ customerId, matchKey, saved: true });
}
