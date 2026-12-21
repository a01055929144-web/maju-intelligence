import { shrinkPhoto } from "@/lib/field-records/client";

export type QueuedSalesPhoto = { companyId: string; userId: string; leadId: string; photo: File; memo: string; action: Record<string, unknown>; items: unknown[] };

async function readError(response: Response) {
  const body = await response.json().catch(() => null) as { message?: string } | null;
  return body?.message || "영업 기록을 전송하지 못했습니다.";
}

export async function prepareSalesPhoto(file: File) {
  const photo = await shrinkPhoto(file);
  if (!["image/jpeg", "image/png", "image/webp"].includes(photo.type)) throw new Error("JPEG, PNG, WebP 사진을 선택해 주세요.");
  return photo;
}

export async function sendSalesPhoto(item: QueuedSalesPhoto, idempotencyKey: string, fetchImpl: typeof fetch = fetch) {
  const meta = { mimeType: item.photo.type, size: item.photo.size };
  const signed = await fetchImpl("/api/field-records/upload-urls", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ purpose: "mobile_sales_photo", idempotencyKey, files: [meta] }) });
  if (!signed.ok) throw new Error(await readError(signed));
  const body = await signed.json() as { uploads: Array<{ path: string; uploadUrl: string }> };
  if (body.uploads.length !== 1) throw new Error("사진 업로드 주소를 확인하지 못했습니다.");
  const target = body.uploads[0];
  const uploaded = await fetchImpl(target.uploadUrl, { method: "PUT", headers: { "Content-Type": item.photo.type, "x-upsert": "true" }, body: item.photo });
  if (!uploaded.ok) throw new Error("사진을 올리지 못했습니다. 같은 기록을 다시 보내 주세요.");
  const saved = await fetchImpl("/api/customer/structured-field-records", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind: "lead_sales_photo", leadId: item.leadId, memo: item.memo, action: item.action,
      items: item.items, idempotencyKey, photo: { path: target.path, ...meta } }) });
  if (!saved.ok) throw new Error(await readError(saved));
  return await saved.json() as { record: { actionId: string; replayed: boolean } };
}
