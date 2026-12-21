import { describe, expect, it, vi } from "vitest";
import { sendSalesPhoto, type QueuedSalesPhoto } from "@/application/mobile-sales/photo-record";

const queued: QueuedSalesPhoto = {
  companyId: "company-a", userId: "user-a", leadId: "lead-a", memo: "합성 방문",
  action: { actionType: "visit", result: "interested" }, items: [],
  photo: new File(["photo"], "photo.jpg", { type: "image/jpeg" })
};

describe("mobile sales photo resend", () => {
  it("does not create a sales action when upload fails", async () => {
    const fetcher = vi.fn(async (url: string | URL | Request) => String(url).includes("upload-urls")
      ? Response.json({ uploads: [{ path: "company-a/field-records/hash/0.jpg", uploadUrl: "https://storage.test/0" }] })
      : new Response("failed", { status: 503 }));
    await expect(sendSalesPhoto(queued, "same-key-0001", fetcher as typeof fetch)).rejects.toThrow("사진을 올리지 못했습니다");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("keeps the same idempotency key and photo path after a lost response", async () => {
    let finalCalls = 0;
    const paths: string[] = [];
    const fetcher = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const target = String(url);
      if (target.endsWith("upload-urls")) return Response.json({ uploads: [{ path: "company-a/field-records/hash/0.jpg", uploadUrl: "https://storage.test/0" }] });
      if (target.startsWith("https://storage.test")) return new Response(null, { status: 200 });
      const body = JSON.parse(String(init?.body));
      paths.push(`${body.idempotencyKey}:${body.photo.path}`);
      finalCalls += 1;
      if (finalCalls === 1) throw new Error("response lost");
      return Response.json({ record: { actionId: "action-a", replayed: true } });
    });
    await expect(sendSalesPhoto(queued, "same-key-0001", fetcher as typeof fetch)).rejects.toThrow("response lost");
    await expect(sendSalesPhoto(queued, "same-key-0001", fetcher as typeof fetch)).resolves.toEqual({ record: { actionId: "action-a", replayed: true } });
    expect(paths).toEqual(Array(2).fill("same-key-0001:company-a/field-records/hash/0.jpg"));
  });
});
