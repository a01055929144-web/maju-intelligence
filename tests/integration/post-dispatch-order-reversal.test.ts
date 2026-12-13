import { createHmac, randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const company = "00000000-0000-4000-8000-000000000001";
const otherCompany = "00000000-0000-4000-8000-000000000002";
const actor = "10000000-0000-4000-8000-000000000001";
const orderA = "20000000-0000-4000-8000-000000000001";
const orderB = "20000000-0000-4000-8000-000000000008";
const documentA = "40000000-0000-4000-8000-000000000001";
const documentB = "40000000-0000-4000-8000-000000000008";
const base = process.env.POST_DISPATCH_REVERSAL_POSTGREST_URL!;

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  canManage: vi.fn(),
  capability: vi.fn(),
  gate: vi.fn(),
  rpcCalls: [] as string[],
  outbound: [] as string[],
}));

function token() {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const body = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ role: "service_role", exp: Math.floor(Date.now() / 1000) + 3600 })}`;
  return `${body}.${createHmac("sha256", process.env.PGRST_JWT_SECRET!).update(body).digest("base64url")}`;
}
async function rest(path: string, init: RequestInit = {}) {
  const url = `${base}/${path}`;
  const host = new URL(url).hostname;
  if (!["127.0.0.1", "localhost"].includes(host)) mocks.outbound.push(url);
  const response = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token()}`, "Content-Type": "application/json", ...(init.headers || {}) },
  });
  if (!response.ok) throw new Error(await response.text());
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

vi.mock("@/lib/auth", () => ({
  getRequestAuthScope: mocks.auth,
  scopeHasCapability: mocks.capability,
}));
vi.mock("@/domains/pricing/access", () => ({ canManagePriceSheets: mocks.canManage }));
vi.mock("@/domains/organization/permission-gate", () => ({ gateByPermission: mocks.gate }));
vi.mock("@/lib/store/00-core", () => ({
  getSupabaseConfig: () => ({ url: base }),
  supabaseRequest: async (path: string, options: RequestInit) => {
    mocks.rpcCalls.push(path);
    return rest(path, options);
  },
}));

import { POST } from "../../app/api/orders/reverse-dispatch/route";

function request(orderId = orderA, revision = 3, key = randomUUID()) {
  return new NextRequest("http://localhost/api/orders/reverse-dispatch", {
    method: "POST",
    headers: { Origin: "http://localhost", "Content-Type": "application/json" },
    body: JSON.stringify({ orderId, revision, reason: "합성 출고 취소", idempotencyKey: key }),
  });
}
async function rows(path: string) {
  return rest(path) as Promise<Array<Record<string, unknown>>>;
}
async function snapshot() {
  return {
    orderB: await rows(`store_orders?id=eq.${orderB}&select=id,status,revision`),
    documentB: await rows(`business_documents?id=eq.${documentB}&select=id,status`),
    ledgerB: await rows(`partner_ledger_entries?source_document_id=eq.${documentB}&select=id,entry_type,amount,idempotency_key&order=id`),
    inventoryB: await rows(`inventory_movements?source_document_id=eq.${documentB}&select=id,movement_type,quantity_delta,value_delta,idempotency_key&order=id`),
    lines: await rows("store_order_lines?select=id,order_id,request_note&order=id"),
    stops: await rows("delivery_route_stops?select=id,order_id,assigned_driver_id,status&order=id"),
    photos: await rows("delivery_route_stop_photos?select=id,stop_id,storage_path&order=id"),
    notifications: await rows("company_notifications?select=id,order_id,kind&order=id"),
    messages: await rows("customer_message_logs?select=id,order_id,kind&order=id"),
  };
}

async function targetSnapshot(orderId: string, documentId: string) {
  return {
    order: await rows(`store_orders?id=eq.${orderId}&select=id,status,revision`),
    document: await rows(`business_documents?id=eq.${documentId}&select=id,status,cancelled_at`),
    ledger: await rows(`partner_ledger_entries?source_document_id=eq.${documentId}&select=id,entry_type,amount,supply_amount,tax_amount,idempotency_key&order=id`),
    inventory: await rows(`inventory_movements?source_document_id=eq.${documentId}&select=id,movement_type,quantity_delta,value_delta,idempotency_key&order=id`),
    positions: await rows(`inventory_document_positions?source_document_id=eq.${documentId}&select=product_catalog_id,applied_base_quantity,applied_value&order=product_catalog_id`),
    balances: await rows("inventory_balances?select=company_id,product_catalog_id,on_hand_quantity,inventory_value,average_unit_cost&order=product_catalog_id"),
    audit: await rows(`admin_audit_logs?target_id=eq.${orderId}&select=id,action,metadata&order=id`),
  };
}

const integration = process.env.POST_DISPATCH_REVERSAL_INTEGRATION === "isolated" ? describe : describe.skip;

integration("post-dispatch reversal real API to PostgREST to PG17", () => {
  beforeEach(() => {
    expect(process.env.POST_DISPATCH_REVERSAL_INTEGRATION).toBe("isolated");
    vi.clearAllMocks();
    mocks.rpcCalls.length = 0;
    mocks.outbound.length = 0;
    mocks.canManage.mockReturnValue(true);
    mocks.capability.mockReturnValue(true);
    mocks.gate.mockReturnValue(true);
    mocks.auth.mockResolvedValue({
      ok: true,
      companyId: company,
      role: "customer",
      customerSession: { userId: actor, name: "합성 대표", role: "owner", workspaceRole: "owner" },
    });
    vi.stubEnv("ORDER_POST_DISPATCH_REVERSAL_ENABLED", "true");
    vi.stubEnv("ORDER_POST_DISPATCH_REVERSAL_COMPANY_IDS", company);
    vi.stubEnv("VERCEL_ENV", "");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("cancels only A atomically, replays once, and preserves B, A4 text, delivery evidence and outbound silence", async () => {
    const before = await snapshot();
    const key = randomUUID();

    const first = await POST(request(orderA, 3, key));
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ orderId: orderA, status: "cancelled", revision: 4, documentId: documentA, documentStatus: "cancelled", replayed: false });

    const replay = await POST(request(orderA, 3, key));
    expect(replay.status).toBe(200);
    expect(await replay.json()).toMatchObject({ orderId: orderA, replayed: true });

    const after = await snapshot();
    expect(after).toEqual(before);
    expect(after.lines).toContainEqual(expect.objectContaining({ order_id: orderA, request_note: "메모 1" }));
    expect(mocks.rpcCalls).toEqual(["rpc/reverse_dispatched_store_order_v1", "rpc/reverse_dispatched_store_order_v1"]);
    expect(mocks.outbound).toEqual([]);

    const order = await rows(`store_orders?id=eq.${orderA}&select=status,revision`);
    const document = await rows(`business_documents?id=eq.${documentA}&select=status`);
    const ledger = await rows(`partner_ledger_entries?source_document_id=eq.${documentA}&select=amount`);
    const inventory = await rows(`inventory_movements?source_document_id=eq.${documentA}&select=quantity_delta`);
    const audit = await rows(`admin_audit_logs?action=eq.dispatched_store_order_reversed&target_id=eq.${orderA}&select=id`);
    expect(order).toEqual([{ status: "cancelled", revision: 4 }]);
    expect(document).toEqual([{ status: "cancelled" }]);
    expect(ledger.reduce((sum, row) => sum + Number(row.amount), 0)).toBe(0);
    expect(inventory.reduce((sum, row) => sum + Number(row.quantity_delta), 0)).toBe(0);
    expect(audit).toHaveLength(1);
  });

  it("rolls back order revision, document, ledger, inventory, positions, balance and audit after a late order failure", async () => {
    const before = await targetSnapshot(orderB, documentB);
    const response = await POST(request(orderB, 2));
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ code: "post_dispatch_order_reversal_failed" });
    expect(await targetSnapshot(orderB, documentB)).toEqual(before);
    expect(mocks.outbound).toEqual([]);
  });

  it("rejects company and permission boundaries before RPC", async () => {
    mocks.auth.mockResolvedValueOnce({
      ok: true, companyId: otherCompany, role: "customer",
      customerSession: { userId: actor, name: "타사", role: "owner", workspaceRole: "owner" },
    });
    expect((await POST(request(orderB, 2))).status).toBe(404);
    mocks.canManage.mockReturnValueOnce(false);
    expect((await POST(request(orderB, 2))).status).toBe(403);
    expect(mocks.rpcCalls).toEqual([]);
  });

  it.each([
    ["return", "20000000-0000-4000-8000-000000000003", "40000000-0000-4000-8000-000000000003", "post_dispatch_order_reversal_return_linked"],
    ["payment", "20000000-0000-4000-8000-000000000004", "40000000-0000-4000-8000-000000000004", "post_dispatch_order_reversal_payment_linked"],
    ["tax", "20000000-0000-4000-8000-000000000005", "40000000-0000-4000-8000-000000000005", "post_dispatch_order_reversal_tax_invoice_linked"],
  ])("rejects linked %s without changing that order, document, money, inventory or audit", async (_kind, orderId, documentId, code) => {
    const before = await targetSnapshot(orderId, documentId);
    const response = await POST(request(orderId, 2));
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code });
    expect(await targetSnapshot(orderId, documentId)).toEqual(before);
    expect(mocks.outbound).toEqual([]);
  });
});
