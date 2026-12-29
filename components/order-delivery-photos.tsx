"use client";

import { useEffect, useState } from "react";
import { fetchWithTimeout } from "@/lib/fetch-with-timeout";
import { Button } from "./ui/button";
import { EmptyState, ErrorState, LoadingState } from "./ui/state";

type Photo = { id: string; sortOrder: number; url: string };
const isPhoto = (value: unknown): value is Photo => {
  if (!value || typeof value !== "object") return false;
  const photo = value as Partial<Photo>;
  return typeof photo.id === "string" && Boolean(photo.id) && typeof photo.sortOrder === "number"
    && Number.isFinite(photo.sortOrder) && typeof photo.url === "string" && /^(https?:\/\/|data:image\/(gif|png|jpeg|webp);base64,)/i.test(photo.url);
};

export function OrderDeliveryPhotos({ audience, companyId, orderId, storeAccountId }: {
  audience: "customer" | "store";
  companyId: string;
  orderId: string;
  storeAccountId?: string;
}) {
  const params = new URLSearchParams({ orderId });
  if (audience === "store") { params.set("companyId", companyId); params.set("storeAccountId", storeAccountId || ""); }
  const url = `${audience === "store" ? "/api/store/order-delivery-photos" : "/api/orders/delivery-photos"}?${params}`;
  // A different order/account starts empty immediately; old signed photos never cross that boundary.
  return <PhotoRequest key={JSON.stringify([audience, companyId, storeAccountId, orderId])} url={url} />;
}

function PhotoRequest({ url }: { url: string }) {
  const [photos, setPhotos] = useState<Photo[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retry = () => { setPhotos(null); setFailed(false); setAttempt(value => value + 1); };
  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    void fetchWithTimeout(url, { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error("photo_read_failed");
        const body: unknown = await response.json();
        const rows = body && typeof body === "object" && "photos" in body ? body.photos : null;
        if (!Array.isArray(rows) || !rows.every(isPhoto)) throw new Error("photo_response_invalid");
        return rows;
      })
      .then(rows => { if (!cancelled) setPhotos(rows); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; controller.abort(); };
  }, [url, attempt]);
  return <section aria-label="배송 사진" className="space-y-2 border-t pt-3">
    <h3 className="font-medium">배송 사진</h3>
    {failed ? <ErrorState bare message="배송 사진을 불러오지 못했습니다." onRetry={retry} retryLabel="사진 다시 불러오기" />
      : photos === null ? <LoadingState bare label="배송 사진을 불러오는 중입니다." />
      : !photos.length ? <EmptyState bare message="표시할 배송 사진이 없습니다." action={<Button className="min-h-11" onClick={retry} type="button" variant="outline">사진 다시 확인</Button>} />
      : <div className="flex flex-wrap gap-2">{photos.map((photo, index) => <a aria-label={`배송 사진 ${index + 1}`} className="block h-20 w-20 overflow-hidden rounded-lg border bg-slate-100" href={photo.url} key={photo.id} rel="noreferrer" target="_blank">
        {/* eslint-disable-next-line @next/next/no-img-element -- 10분짜리 비공개 서명 URL */}
        <img alt="" className="h-full w-full object-cover" loading="lazy" src={photo.url} />
      </a>)}</div>}
  </section>;
}
