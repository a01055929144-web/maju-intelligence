import { getCustomerSession, customerHasCapability } from "@/lib/auth";
import { supabaseRequest } from "@/lib/store/00-core";

export async function GET() {
  return review();
}

export async function POST(request: Request) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return new Response(null, { status: 403 });
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return new Response(null, { status: 415 });
  const body = await request.json().catch(() => null);
  if (typeof body?.batchId !== "string" || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(body.batchId)) {
    return new Response(null, { status: 400 });
  }
  return review(body.batchId);
}

async function review(batchId?: string) {
  if (process.env.LEAD_MERGE_REVIEW_ENABLED !== "true") return new Response(null, { status: 404 });
  const session = await getCustomerSession();
  if (!session?.companyId || session.role !== "owner" || !customerHasCapability(session, "manage_customers")) {
    return new Response(null, { status: 403 });
  }
  try {
    const items = await supabaseRequest("rpc/review_lead_merges", {
      method: "POST",
      body: JSON.stringify({ p_company: session.companyId, p_batch: batchId ?? null })
    });
    return Response.json({ items }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const missing = error instanceof Error && /PGRST202|42883/.test(error.message);
    return new Response(null, { status: missing ? 404 : 409 });
  }
}
