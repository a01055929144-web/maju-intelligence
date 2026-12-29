"use client";

import { MobileButton, mobileButtonClass } from "@/components/ui/mobile/mobile-button";
import { Notice, type NoticeKind } from "@/components/ui/notice";
import { useEffect, useState } from "react";
import { AlertTriangle, Camera, CheckCircle2, Copy, MapPinCheck, MapPinned, Phone } from "lucide-react";
import { copyText } from "@/lib/copy-text";
import { startKakaoNavi, type GeoPoint } from "@/lib/navigation-links";
import { Button } from "@/components/ui/button";
import { DRIVER_PHOTO_COMPLETE_EVENT } from "@/lib/mobile/driver-events";

export function resolvePhoneActionText(phone: string, phoneLabel: string, hidePhoneNumber: boolean) {
  const text = phone && hidePhoneNumber ? "전화" : phone || phoneLabel;
  return { ariaLabel: phone && hidePhoneNumber ? "거래처에 전화" : text, text };
}

export function MobileRouteActionPanel({
  address,
  customerName,
  hidePhoneNumber = false,
  point,
  receiptWorkflowEnabled,
  stopId,
  quickComplete = false
}: {
  address: string;
  customerId: string;
  customerName: string;
  distanceKm?: number;
  durationMinutes?: number;
  hidePhoneNumber?: boolean;
  point?: GeoPoint | null;
  receiptWorkflowEnabled?: boolean;
  stopId?: string;
  /** 12/21 대표(스티치 mobile-today-course): [도착] 단계 없이 [사진 찍고 완료] 하나. 누르면 도착 시각을 조용히 남기고 바로 카메라. */
  quickComplete?: boolean;
}) {
  const [copyMessage, setCopyMessage] = useState<{ kind: NoticeKind; text: string } | null>(null);
  const [arrived, setArrived] = useState(false);
  const [savingArrival, setSavingArrival] = useState(false);
  const [phone, setPhone] = useState("");
  const [phoneLabel, setPhoneLabel] = useState("연락처 확인 중");
  const phoneAction = resolvePhoneActionText(phone, phoneLabel, hidePhoneNumber);

  useEffect(() => {
    setPhone("");
    setPhoneLabel("연락처 확인 중");
    // 12/27: 정류장 번호가 없거나 번호가 비었거나 요청이 실패하면 "확인 중"에 멈춰 있지 않게 끝 상태를 보여 준다.
    if (!stopId) { setPhoneLabel("연락처 없음"); return; }
    void fetch(`/api/mobile/driver-stop-contact?stopId=${encodeURIComponent(stopId)}`)
      .then(async (response) => ({ body: await response.json().catch(() => ({})) as { message?: string; phone?: string }, ok: response.ok }))
      .then(({ body, ok }) => {
        if (ok && body.phone) setPhone(body.phone);
        else setPhoneLabel(ok ? "연락처 없음" : body.message || "연락처 확인 불가");
      })
      .catch(() => setPhoneLabel("연락처 확인 불가"));
  }, [stopId]);

  async function callStore() {
    if (!phone || !stopId) return;
    const response = await fetch(`/api/mobile/driver-stop-contact?stopId=${encodeURIComponent(stopId)}`, { method: "POST" }).catch(() => null);
    if (!response?.ok) { setCopyMessage({ kind: "error", text: "전화 요청을 기록하지 못했습니다." }); return; }
    window.location.href = `tel:${phone.replace(/[^0-9+]/g, "")}`;
  }

  async function openNavigation() {
    const result = await startKakaoNavi({ address, name: customerName, point: point || null });
    if (result === "map-link") setCopyMessage({ kind: "success", text: "좌표를 확인하지 못해 카카오맵 길찾기를 열었습니다." });
  }

  async function copyAddress() {
    setCopyMessage((await copyText(address || customerName))
      ? { kind: "success", text: "주소를 복사했습니다." }
      : { kind: "error", text: "복사 권한을 받을 수 없습니다." });
  }

  async function markArrived(quiet = false) {
    if (!stopId || savingArrival) return;
    setSavingArrival(true);
    const response = await fetch("/api/mobile/driver-stop-outcomes", {
      body: JSON.stringify({ attachmentIds: [], outcome: "arrived", stopId }),
      headers: { "Content-Type": "application/json" },
      method: "POST"
    }).catch(() => null);
    setSavingArrival(false);
    if (!response?.ok) {
      if (quiet) return;
      const body = await response?.json().catch(() => null) as { message?: string } | null;
      setCopyMessage({ kind: "error", text: body?.message || "도착 상태를 저장하지 못했습니다." });
      return;
    }
    setArrived(true);
    if (!quiet) setCopyMessage({ kind: "success", text: "도착 시각을 저장했습니다." });
  }

  // 아래 큰 완료 버튼(완료 카드)이 눌리면 도착을 조용히 남긴다 — 실패해도 사진·완료 저장은 그대로.
  useEffect(() => {
    if (!quickComplete) return;
    const onPhotoComplete = () => { if (receiptWorkflowEnabled && stopId && !arrived) void markArrived(true); };
    window.addEventListener(DRIVER_PHOTO_COMPLETE_EVENT, onPhotoComplete);
    return () => window.removeEventListener(DRIVER_PHOTO_COMPLETE_EVENT, onPhotoComplete);
  });

  return (
    <section id="contact-actions">
      <div className={quickComplete ? "grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_48px] gap-2" : "grid grid-cols-[1fr_1fr_44px] gap-2"}>
        <MobileButton
          aria-label="카카오내비 길 안내"
          className="whitespace-nowrap"
          size="lg"
          onClick={() => void openNavigation()}
          type="button"
        >
          <MapPinned className="h-4 w-4" />
          길 안내
        </MobileButton>
        {quickComplete ? (
          <a className={mobileButtonClass({ size: "lg", variant: "secondary", className: "col-span-2" })} href="#delivery-proof">
            <Camera aria-hidden size={18} />
            적치 촬영
          </a>
        ) : null}
        <MobileButton
          aria-label={phoneAction.ariaLabel}
          className={`px-2 text-sm ${quickComplete ? "col-span-2" : ""} ${phone ? "" : "pointer-events-none opacity-45"}`} size="lg"
          disabled={!phone}
          onClick={() => void callStore()}
          type="button"
        >
          <Phone className="h-4 w-4" />
          {phoneAction.text}
        </MobileButton>
        <Button
          aria-label="주소 복사"
          className="mobile-card-raised grid place-items-center" size="lg" variant="outline"
          onClick={copyAddress}
          type="button"
        >
          <Copy className="h-4 w-4" />
        </Button>
        <a
          className="mobile-card-raised flex min-h-12 items-center justify-center gap-2 rounded-lg border px-3 text-sm font-bold"
          href="#loading-position"
        >
          <Camera className="h-4 w-4" />
          {quickComplete ? "적치위치" : "적재위치"}
        </a>
        {/* 12/26 Stitch 점검: 새 틀의 [사진 찍고 완료]는 화면 아래 큰 버튼 하나뿐(완료 카드). 누르면 도착도 함께 남는다. */}
        {quickComplete ? null : <>
        <Button
          className="mobile-card-raised col-span-2 flex disabled:opacity-45" size="lg" variant="outline"
          disabled={!receiptWorkflowEnabled || !stopId || savingArrival || arrived}
          onClick={() => void markArrived()}
          type="button"
        >
          <MapPinCheck className="h-4 w-4" />
          {arrived ? "도착함" : savingArrival ? "저장 중" : "도착"}
        </Button>
        <a
          className="mobile-primary-action col-span-2 flex min-h-12 items-center justify-center gap-2 rounded-lg px-3 text-sm font-bold shadow-sm"
          href="#delivery-proof"
        >
          <CheckCircle2 className="h-4 w-4" />
          배송 완료
        </a></>}
        <a
          className={`mobile-card-raised flex min-h-12 items-center justify-center gap-2 rounded-lg border border-amber-300 px-3 text-sm font-bold text-amber-800 ${quickComplete ? "col-span-2" : ""}`}
          href={quickComplete ? "#delivery-problem" : "#delivery-status"}
          onClick={() => { document.getElementById("delivery-problem")?.setAttribute("open", ""); document.getElementById("delivery-status")?.setAttribute("open", ""); }}
        >
          <AlertTriangle className="h-4 w-4" />
          못 함
        </a>
      </div>
      {copyMessage ? <Notice className="mt-2" kind={copyMessage.kind}>{copyMessage.text}</Notice> : null}
    </section>
  );
}
