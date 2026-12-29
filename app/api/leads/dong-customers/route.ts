import { type NextRequest, NextResponse } from "next/server";
import { getCustomerAssignmentKeys, getRequestAuthScope } from "@/lib/auth";
import { getCustomerMaster } from "@/lib/store";
import { supabaseRequest } from "@/lib/store/00-core";
import { countDongCustomers, type DongCustomer } from "@/domains/lead/dong-customers";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const scope = await getRequestAuthScope(request);
  if (!scope.ok || !scope.companyId) return NextResponse.json({}, { status: 403 });
  const region = request.nextUrl.searchParams.get("region")?.trim();
  if (!region || region.length > 100) return NextResponse.json({}, { status: 400 });

  try {
    const assignmentKeys = getCustomerAssignmentKeys(scope.customerSession);
    let allowedIds: Set<string> | undefined;
    if (assignmentKeys) {
      const master = await getCustomerMaster(scope.companyId, { assignmentKeys });
      if (master.truncated || master.source !== "supabase") return NextResponse.json({}, { status: 503 });
      allowedIds = new Set(master.customers.map(customer => customer.id));
    }

    const company = encodeURIComponent(scope.companyId);
    const customers: DongCustomer[] = [];
    for (;;) {
      const cursor = customers.at(-1)?.id;
      const page = await supabaseRequest<typeof customers>(
        `normalized_customers?select=id,company_id,address,administrative_dong,duplicate_of&company_id=eq.${company}&duplicate_of=is.null&order=id.asc&limit=1000${cursor ? "&id=gt." + encodeURIComponent(cursor) : ""}`
      );
      if (!page.length) break;
      customers.push(...page);
    }
    return NextResponse.json({ counts: countDongCustomers(customers, scope.companyId, region, allowedIds) });
  } catch {
    return NextResponse.json({}, { status: 503 });
  }
}
