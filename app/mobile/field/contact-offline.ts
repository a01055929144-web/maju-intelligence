import type { MetPerson } from "@/domains/lead/follow-up-rule";
import type { OfflineQueueItem } from "@/lib/offline-queue";

export type ContactPayload = {
  flow: "field_contact_v1"; companyId: string; userId: string; leadId: string; capturedAt: string;
  position: { lat: number; lng: number; accuracyMeters: number } | null; memo: string; phone: string;
  person: MetPerson; materials: string[]; photo: Blob; card: Blob | null;
};

export function isOwnContact(item: OfflineQueueItem<ContactPayload>, companyId: string, userId: string) {
  return item.kind === "field_record" && item.payload?.flow === "field_contact_v1"
    && item.payload.companyId === companyId && item.payload.userId === userId;
}

export function hasPendingContactForLead(items: OfflineQueueItem<ContactPayload>[], companyId: string, userId: string, leadId: string) {
  return items.some((item) => isOwnContact(item, companyId, userId) && item.payload.leadId === leadId);
}

/** Reuse the same key and Blobs on retry; the server makes the final write idempotent. */
export async function sendQueuedContact(item: OfflineQueueItem<ContactPayload>, fetchImpl: typeof fetch = fetch): Promise<{ followUpAt: string; phoneLast4?: string }> {
  const { photo, card, leadId, capturedAt, position, memo, phone, person, materials } = item.payload;
  const files = [photo, ...(card ? [card] : [])];
  const signed = await fetchImpl("/api/field-records/upload-urls", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idempotencyKey: item.idempotencyKey, files: files.map((file) => ({ mimeType: file.type, size: file.size })) }) });
  const uploadBody = await signed.json().catch(() => ({}));
  if (!signed.ok) throw new Error(uploadBody.message || "사진 업로드 주소를 받지 못했습니다.");
  const uploads = uploadBody.uploads as Array<{ path: string; uploadUrl: string }>;
  if (uploads?.length !== files.length) throw new Error("사진 업로드 주소를 확인하지 못했습니다.");
  for (let index = 0; index < files.length; index += 1) {
    const put = await fetchImpl(uploads[index].uploadUrl, { method: "PUT", headers: { "Content-Type": files[index].type, "x-upsert": "true" }, body: files[index] });
    if (!put.ok) throw new Error("사진을 올리지 못했습니다. 연결되면 다시 전송합니다.");
  }
  const response = await fetchImpl("/mobile/field/contact", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
    leadId, capturedAt, position, memo, phone, person, materials, idempotencyKey: item.idempotencyKey,
    media: uploads.map((upload, index) => ({ path: upload.path, mimeType: files[index].type, size: files[index].size, kind: index === 0 ? "photo" : "business_card" }))
  }) });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.message || "현장 컨택을 전송하지 못했습니다.");
  return { followUpAt: body.followUpAt, phoneLast4: body.phoneLast4 };
}
