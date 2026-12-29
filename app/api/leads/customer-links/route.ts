import { NextRequest, NextResponse } from "next/server";
import { getRequestAuthScope, scopeHasCapability } from "@/lib/auth";
import { listPermitLeads } from "@/lib/store";
import { customerLeadLinkEnabled } from "@/lib/customers/customer-lead-link";

export async function GET(request: NextRequest) {
  const scope = await getRequestAuthScope(request, request.nextUrl.searchParams.get("companyId") || undefined);
  if (!scope.ok || !scope.companyId || !scopeHasCapability(scope, "manage_customers")) {
    return NextResponse.json({ leads: [] }, { status: 403 });
  }
  if (!customerLeadLinkEnabled(scope.companyId)) return NextResponse.json({ leads: [] });
  const ids = Array.from(new Set(request.nextUrl.searchParams.getAll("customerId")));
  if (!ids.length || ids.length > 50 || ids.some(id => !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))) {
    return NextResponse.json({ leads: [] }, { status: 400 });
  }
  const { leads } = await listPermitLeads(scope.companyId, {
    linkedCustomerIds: ids, includeExistingCustomers: true, includeTemporaryOperations: true, skipTotal: true, limit: 100
  });
  return NextResponse.json({ enabled: true, leads: leads.filter(lead => lead.matchedCustomerId && ids.includes(lead.matchedCustomerId)) }, {
    headers: { "Cache-Control": "private, no-store" }
  });
}
