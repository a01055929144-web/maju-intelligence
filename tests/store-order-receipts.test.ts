import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ context: vi.fn(), enabled: vi.fn(), db: vi.fn(), upload: vi.fn() }));
vi.mock("@/lib/store/07-store-member-context", () => ({ getStoreMemberContext: mocks.context }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: mocks.enabled }));
vi.mock("@/lib/store", () => ({ supabaseRequest: mocks.db, uploadCustomerAttachmentFile: mocks.upload }));
import { POST } from "../app/api/store/order-receipts/route";

const ids = {
  companyId: "00000000-0000-4000-8000-000000000001",
  storeAccountId: "20000000-0000-4000-8000-000000000001",
  orderId: "30000000-0000-4000-8000-000000000001",
  documentId: "40000000-0000-4000-8000-000000000001",
};
const request = (patch: Record<string, unknown> = {}, origin = "https://test") => new NextRequest("https://test/api/store/order-receipts", {
  method: "POST", headers: { origin, "Content-Type": "application/json" },
  body: JSON.stringify({ ...ids, revision: 2, status: "confirmed", ...patch }),
});
const issueRequest = () => {
  const form = new FormData();
  Object.entries({ ...ids, revision: 2, status: "disputed", memo: "양파 1망 부족" }).forEach(([key, value]) => form.set(key, String(value)));
  form.set("photo", new File([new Uint8Array([1, 2, 3])], "difference.jpg", { type: "image/jpeg" }));
  return new NextRequest("https://test/api/store/order-receipts", { method: "POST", headers: { origin: "https://test" }, body: form });
};

describe("store order receipts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.enabled.mockReturnValue(true);
    mocks.context.mockResolvedValue({ companyId: ids.companyId, storeAccountId: ids.storeAccountId, memberId: "50000000-0000-4000-8000-000000000001" });
    mocks.upload.mockResolvedValue({ attachment: { id: "70000000-0000-4000-8000-000000000001" }, persisted: true, uploaded: true });
    mocks.db.mockResolvedValueOnce([{ customer_id: "60000000-0000-4000-8000-000000000001" }])
      .mockResolvedValueOnce([{ id: ids.orderId }]).mockResolvedValueOnce([{ id: ids.documentId }])
      .mockResolvedValueOnce({ id: "receipt" });
  });

  it("is closed by default rollout and rejects cross-origin writes", async () => {
    mocks.enabled.mockReturnValue(false);
    expect((await POST(request())).status).toBe(404);
    expect(mocks.context).not.toHaveBeenCalled();
    mocks.enabled.mockReturnValue(true);
    expect((await POST(request({}, "https://other.test"))).status).toBe(403);
    expect(mocks.context).not.toHaveBeenCalled();
  });

  it("records the verified member, document revision, and receipt status through CX-38 RPC", async () => {
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(mocks.context).toHaveBeenCalledWith({ companyId: ids.companyId, storeAccountId: ids.storeAccountId });
    expect(mocks.db.mock.calls[1][0]).toContain("status=eq.delivered");
    expect(mocks.db).toHaveBeenLastCalledWith("rpc/record_business_document_receipt", expect.objectContaining({
      method: "POST", body: expect.stringContaining('"p_revision":2'),
    }));
    expect(JSON.parse(mocks.db.mock.calls.at(-1)![1].body)).toMatchObject({
      p_company_id: ids.companyId, p_document_id: ids.documentId, p_store_account_id: ids.storeAccountId,
      p_store_member_id: "50000000-0000-4000-8000-000000000001", p_status: "confirmed",
    });
  });

  it("rejects a member outside the requested store before reading receipt data", async () => {
    mocks.context.mockResolvedValue(null);
    const response = await POST(request());
    expect(response.status).toBe(401);
    expect(mocks.context).toHaveBeenCalledWith({ companyId: ids.companyId, storeAccountId: ids.storeAccountId });
    expect(mocks.db).not.toHaveBeenCalled();
  });

  it("rejects an order outside the verified store scope or before delivery", async () => {
    mocks.db.mockReset().mockResolvedValueOnce([{ customer_id: "60000000-0000-4000-8000-000000000001" }]).mockResolvedValueOnce([]);
    const response = await POST(request());
    expect(response.status).toBe(409);
    expect(mocks.db.mock.calls[1][0]).toContain(`company_id=eq.${ids.companyId}`);
    expect(mocks.db.mock.calls[1][0]).toContain("customer_id=eq.60000000-0000-4000-8000-000000000001");
    expect(mocks.db.mock.calls[1][0]).toContain(`or=(store_account_id.eq.${ids.storeAccountId},store_account_id.is.null)`);
    expect(mocks.db.mock.calls[1][0]).toContain("status=eq.delivered");
    expect(mocks.db).not.toHaveBeenCalledWith("rpc/record_business_document_receipt", expect.anything());
  });

  it("returns the same receipt when the same confirmation is requested again", async () => {
    const receipt = { id: "receipt", status: "confirmed" };
    mocks.db.mockReset().mockImplementation(async (path: string) => {
      if (path.startsWith("store_accounts?")) return [{ customer_id: "60000000-0000-4000-8000-000000000001" }];
      if (path.startsWith("store_orders?")) return [{ id: ids.orderId }];
      if (path.startsWith("business_documents?")) return [{ id: ids.documentId }];
      if (path === "rpc/record_business_document_receipt") return receipt;
      throw new Error(`Unexpected receipt test path: ${path}`);
    });
    const first = await POST(request());
    const second = await POST(request());
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(await first.json()).toEqual({ receipt });
    expect(await second.json()).toEqual({ receipt });
    const calls = mocks.db.mock.calls.filter(([path]) => path === "rpc/record_business_document_receipt");
    expect(calls).toHaveLength(2);
    expect(calls[0][1]).toEqual(calls[1][1]);
  });

  it("requires a memo for an issue report before any membership or database access", async () => {
    expect((await POST(request({ status: "disputed", memo: "" }))).status).toBe(400);
    expect(mocks.context).not.toHaveBeenCalled();
    expect(mocks.db).not.toHaveBeenCalled();
  });

  it("stores a quantity-difference photo and notifies the customer order inbox contract", async () => {
    const response = await POST(issueRequest());
    expect(response.status).toBe(200);
    expect(mocks.upload).toHaveBeenCalledWith(expect.objectContaining({ attachmentType: "delivery_proof", customerId: "60000000-0000-4000-8000-000000000001" }));
    expect(JSON.parse(mocks.db.mock.calls[3][1].body)).toMatchObject({
      p_status: "disputed", p_memo: "양파 1망 부족", p_photo_attachment_id: "70000000-0000-4000-8000-000000000001",
    });
    expect(mocks.db.mock.calls[4][0]).toContain("company_notifications");
    expect(JSON.parse(mocks.db.mock.calls[4][1].body)).toMatchObject({ notification_type: "delivery_quantity_difference", order_id: ids.orderId });
  });
});
