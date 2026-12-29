import { expect, it, vi } from "vitest";
import { hasPendingContactForLead, isOwnContact, sendQueuedContact, type ContactPayload } from "@/app/mobile/field/contact-offline";
import type { OfflineQueueItem } from "@/lib/offline-queue";

const item: OfflineQueueItem<ContactPayload> = {
  id: "contact-key-0001", idempotencyKey: "contact-key-0001", kind: "field_record", createdAt: "2026-12-02T00:00:00Z",
  payload: { flow: "field_contact_v1", companyId: "company-a", userId: "user-a", leadId: "lead-a", capturedAt: "2026-12-02T00:00:00Z",
    position: null, memo: "합성 메모", phone: "01012345678", person: "staff", materials: ["flyer"],
    photo: new Blob(["photo"], { type: "image/jpeg" }), card: new Blob(["card"], { type: "image/jpeg" }) }
};

it("flushes only the current company's current user's field contacts", () => {
  expect(isOwnContact(item, "company-a", "user-a")).toBe(true);
  expect(isOwnContact(item, "company-b", "user-a")).toBe(false);
  expect(isOwnContact(item, "company-a", "user-b")).toBe(false);
  expect(isOwnContact({ ...item, kind: "delivery_completion" }, "company-a", "user-a")).toBe(false);
});

it("blocks a second submission only while this user's same-lead contact is queued", () => {
  expect(hasPendingContactForLead([item], "company-a", "user-a", "lead-a")).toBe(true);
  expect(hasPendingContactForLead([item], "company-a", "user-a", "lead-b")).toBe(false);
  expect(hasPendingContactForLead([item], "company-b", "user-a", "lead-a")).toBe(false);
  expect(hasPendingContactForLead([item], "company-a", "user-b", "lead-a")).toBe(false);
  expect(hasPendingContactForLead([{ ...item, kind: "delivery_completion" }], "company-a", "user-a", "lead-a")).toBe(false);
});

it("reuses the queued key and photos for signed upload then sends only contact fields", async () => {
  const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const target = String(url);
    if (target === "/api/field-records/upload-urls") return Response.json({ uploads: [
      { path: "company-a/field-records/k/0.jpg", uploadUrl: "https://storage.test/0" },
      { path: "company-a/field-records/k/1.jpg", uploadUrl: "https://storage.test/1" }
    ] });
    if (target.startsWith("https://storage.test/")) return new Response("", { status: 200 });
    if (target === "/mobile/field/contact") return Response.json({ followUpAt: "2026-12-07T09:00:00+09:00", phoneLast4: "5678" });
    throw new Error(`unexpected ${target} ${init?.method}`);
  });
  expect(await sendQueuedContact(item, fetchImpl as typeof fetch)).toEqual({ followUpAt: "2026-12-07T09:00:00+09:00", phoneLast4: "5678" });
  expect(fetchImpl.mock.calls.map(([url, init]) => `${init?.method} ${String(url).startsWith("https") ? "STORAGE" : url}`)).toEqual([
    "POST /api/field-records/upload-urls", "PUT STORAGE", "PUT STORAGE", "POST /mobile/field/contact"
  ]);
  const body = JSON.parse(String(fetchImpl.mock.calls[3][1]?.body));
  expect(body).toMatchObject({ idempotencyKey: item.idempotencyKey, leadId: "lead-a", phone: "01012345678" });
  expect(body).not.toHaveProperty("companyId");
  expect(body).not.toHaveProperty("userId");
  expect(body.media.map((file: { kind: string }) => file.kind)).toEqual(["photo", "business_card"]);
});
