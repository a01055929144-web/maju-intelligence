"use client";
import { MAJU_COLORS, MAJU_STATUS_COLORS } from "@/lib/design/colors";
import { MobileButton, MobileChip } from "@/components/ui/mobile/mobile-button";
import { formatMoneyInput } from "@/domains/shared/money";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Camera, CheckCircle2, ChevronRight, Copy, ExternalLink, FileVideo, ImageIcon, Loader2, MapPin, MessageSquareText, Plus, RefreshCw, Send, X } from "lucide-react";
import { Notice } from "@/components/ui/notice";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/state";
import { SlideToConfirm } from "@/components/ui/mobile";
import { evaluateGeofence, geofenceAllowsSave, geofenceNeedsReview } from "@/domains/field/geofence";
import { DriverItemIssueEditor } from "@/components/mobile-driver-run-extras";
import { LinkifiedText } from "@/components/linkified-text";
import { MessageTemplateManager } from "@/components/message-template-manager";
import { fetchWithTimeout } from "@/lib/fetch-with-timeout";
import { copyText } from "@/lib/copy-text";
import { formatUploadSizeMb, MAX_UPLOAD_SIZE_BYTES } from "@/lib/upload-limits";
import { useUnsavedChangesWarning } from "@/lib/use-unsaved-changes-warning";
import { enqueueOfflineRequest, flushOfflineRequests, listOfflineRequests, removeOfflineRequest, type OfflineQueueItem } from "@/lib/offline-queue";
import { DELIVERY_ACTIONS, DELIVERY_EVENT_STATUSES, DELIVERY_ISSUE_CAUSES, DELIVERY_OCCURRENCE_STAGES, DELIVERY_RECORD_TYPES, requiresDeliveryIssueCause, requiresDeliveryItems, type DeliveryAction, type DeliveryEventStatus, type DeliveryIssueCause, type DeliveryOccurrenceStage, type DeliveryRecordType } from "@/domains/delivery/issue-causes";
import type { RouteOrderLine } from "@/application/route/today-route-order-projection";
import { Button } from "@/components/ui/button";
import { DRIVER_PHOTO_COMPLETE_EVENT } from "@/lib/mobile/driver-events";

type DeliveryStatus = DeliveryRecordType;
type MessageChannel = "kakao" | "sms";
type Attachment = {
  id: string;
  attachmentType: string;
  createdAt: string;
  fileUrl: string;
  mimeType: string;
  title: string;
};
type OperationNote = {
  id: string;
  createdAt: string;
  createdByName: string;
  memo: string;
  nextAction: string;
  noteType: string;
};
type LocationTag = { accuracy: number; lat: number; lng: number };
type LocationStatus = "denied" | "granted" | "idle" | "loading" | "unavailable";
type DeliverySaveProgress = {
  attachments: Record<string, Attachment>;
  attemptId: string;
  completedAt: string;
  completionEventId: string;
  key: string;
  noteId?: string;
};
type RecentStructuredDelivery = {
  action_amount?: number | string;
  action_code?: DeliveryAction;
  cause_code?: DeliveryIssueCause;
  event_type?: DeliveryStatus;
  items?: Array<{ item_name?: string; quantity?: number | string; supplier_name?: string }>;
  memo?: string;
  occurrence_stage?: DeliveryOccurrenceStage;
  status?: DeliveryEventStatus;
};
type MessageOutcome = "failed" | "idle" | "pending" | "sent";
type QueuedDeliveryRequest = {
  body: Record<string, unknown>;
  companyId?: string;
  endpoint?: "/api/mobile/driver-stop-outcomes" | "/api/routes/delivery-completions";
  summary?: string;
};
type MessageLog = {
  createdAt: string;
  errorMessage?: string;
  id: string;
  messageBody: string;
  recipientPhone?: string;
  status: "failed" | "queued" | "sent";
};

const deliveryStatuses = DELIVERY_RECORD_TYPES;
const EMPTY_ORDER_IDS: string[] = [];
const EMPTY_ORDER_REVISIONS: Record<string, number> = {};
const deliveryCompletionRetryable = (response: Response | null) =>
  !response || response.status >= 500 || [408, 425, 429].includes(response.status);

const messageChannels: Array<{ label: string; value: MessageChannel }> = [
  { label: "카카오로 보내기", value: "kakao" },
  { label: "SMS", value: "sms" }
];

function ProofPreview({ file }: { file: File }) {
  const ref = useRef<HTMLImageElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const image = ref.current;
    if (!image) return;
    const url = URL.createObjectURL(file);
    image.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  if (failed) return <p className="mobile-muted text-[13px]">사진을 미리 볼 수 없습니다.</p>;
  // Local file previews only exist in this browser.
  // eslint-disable-next-line @next/next/no-img-element
  return <img alt="선택한 적치 사진" className="aspect-square w-full rounded-md object-contain" onError={() => setFailed(true)} ref={ref} />;
}

export function MobileDeliveryProofPanel({
  companyId,
  companyName,
  customerId,
  customerName,
  driverName,
  driverPhone,
  driverReceiptWorkflowEnabled = false,
  driverRunExperienceEnabled = false,
  driverStopId,
  deliveryCompleteMessage,
  deliveryDate,
  deliveryIssueMessage,
  deliveryPartialMessage,
  loadingPosition,
  nextCustomerId,
  nextCustomerName,
  notificationPhone,
  notificationSenderName,
  orderCompletionEnabled = false,
  quickComplete = false,
  storePoint = null,
  geofenceRadiusM,
  orderIds = EMPTY_ORDER_IDS,
  orderLines = [],
  orderRevisions = EMPTY_ORDER_REVISIONS,
  structuredRecordsEnabled = false
}: {
  companyId: string;
  companyName?: string;
  customerId: string;
  customerName: string;
  driverName: string;
  driverPhone?: string;
  driverReceiptWorkflowEnabled?: boolean;
  driverRunExperienceEnabled?: boolean;
  driverStopId?: string;
  deliveryCompleteMessage?: string;
  deliveryDate: string;
  deliveryIssueMessage?: string;
  deliveryPartialMessage?: string;
  loadingPosition?: string;
  nextCustomerId?: string;
  nextCustomerName?: string;
  notificationPhone?: string;
  notificationSenderName?: string;
  orderCompletionEnabled?: boolean;
  /** MOBILE_SHELL_V2: [배송 완료] 큰 버튼 한 개 — 누르면 카메라, 사진을 찍으면 바로 저장·주문 완료. 수량 입력칸은 기본이 주문 수량. */
  quickComplete?: boolean;
  /** 매장 좌표(있을 때). 새 틀의 배송 완료는 반경(기본 500m) 밖이면 저장하지 않고, 위치를 알 수 없으면 저장하되 "위치 확인 필요"를 남긴다. */
  storePoint?: { lat: number; lng: number } | null;
  geofenceRadiusM?: number;
  orderIds?: string[];
  orderLines?: RouteOrderLine[];
  orderRevisions?: Record<string, number>;
  structuredRecordsEnabled?: boolean;
}) {
  const router = useRouter();
  const [copyMessage, setCopyMessage] = useState("");
  const [contactMode, setContactMode] = useState<"company" | "driver">("company");
  const [deliveryStatus, setDeliveryStatus] = useState<DeliveryStatus>("arrived");
  const [issueCause, setIssueCause] = useState<DeliveryIssueCause | "">("");
  const [itemName, setItemName] = useState("");
  const [itemQuantity, setItemQuantity] = useState("");
  const [supplierName, setSupplierName] = useState("");
  const [occurrenceStage, setOccurrenceStage] = useState<DeliveryOccurrenceStage | "">("");
  const [deliveryAction, setDeliveryAction] = useState<DeliveryAction | "">("");
  const [actionAmount, setActionAmount] = useState("");
  const [eventStatus, setEventStatus] = useState<DeliveryEventStatus>("received");
  const [receivedQuantities, setReceivedQuantities] = useState(() => orderLines.map((line) => String(line.quantity)));
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [fileError, setFileError] = useState("");
  const [loadingProofs, setLoadingProofs] = useState(false);
  const [loadProofsError, setLoadProofsError] = useState("");
  const [location, setLocation] = useState<LocationTag | null>(null);
  const [locationStatus, setLocationStatus] = useState<LocationStatus>("idle");
  const [memoInput, setMemo] = useState("");
  const [manualRecipientPhone, setManualRecipientPhone] = useState("");
  const [messageChannel, setMessageChannel] = useState<MessageChannel>("kakao");
  const [messageResult, setMessageResult] = useState("");
  const [messageOutcome, setMessageOutcome] = useState<MessageOutcome>("idle");
  const [messageLogs, setMessageLogs] = useState<MessageLog[]>([]);
  const [retryingMessageId, setRetryingMessageId] = useState("");
  const [resolvedMessage, setResolvedMessage] = useState("");
  const [notes, setNotes] = useState<OperationNote[]>([]);
  const [recentStructuredDelivery, setRecentStructuredDelivery] = useState<RecentStructuredDelivery | null>(null);
  const [saving, setSaving] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [queueConnectionMessage, setQueueConnectionMessage] = useState("");
  const [queuedRequestCount, setQueuedRequestCount] = useState(0);
  const [queuedRequestSummaries, setQueuedRequestSummaries] = useState<string[]>([]);
  const [retryingQueuedRequests, setRetryingQueuedRequests] = useState(false);
  const [progressLabel, setProgressLabel] = useState("");
  const [status, setStatus] = useState<"idle" | "saved" | "error">("idle");
  const [errorDetail, setErrorDetail] = useState("");
  const saveProgressRef = useRef<DeliverySaveProgress | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const [autoSubmit, setAutoSubmit] = useState(false);
  // [부재](quick 모드): 사진 한 장이면 저장 — 품목·수량·원인 입력 없이. 서버는 reasonCode "absent" 를 이미 받는다.
  const [absent, setAbsent] = useState(false);
  // 부재 표시를 입력값과 분리해 사유 변경 시 직접 쓴 메모만 남긴다.
  const memo = absent && !memoInput.includes("부재") ? `부재 ${memoInput}`.trim() : memoInput;
  // quick 모드: 카메라로 사진이 들어오면(최신 상태로) 바로 저장한다. 카메라를 닫으면 대기를 푼다.
  useEffect(() => {
    if (!quickComplete || !autoSubmit || !files.length) return;
    setAutoSubmit(false);
    void submit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [files, autoSubmit, quickComplete]);
  useEffect(() => {
    const input = cameraInputRef.current;
    if (!input) return;
    const cancel = () => setAutoSubmit(false);
    input.addEventListener("cancel", cancel);
    return () => input.removeEventListener("cancel", cancel);
  }, []);
  // 위치 인증: 사진을 찍기 전에도 최신 위치를 한 번 다시 받아 둔다.
  const geo = evaluateGeofence({ position: location ? { lat: location.lat, lng: location.lng, accuracyMeters: location.accuracy } : null, store: storePoint, radiusMeters: geofenceRadiusM });
  function pressQuickComplete() {
    if (saving || status === "saved") return;
    window.dispatchEvent(new Event(DRIVER_PHOTO_COMPLETE_EVENT));
    requestLocation();
    if (files.length || status === "error") { void submit(); return; }
    setAutoSubmit(true);
    cameraInputRef.current?.click();
  }
  const deliveryProofAttachments = useMemo(() => attachments.filter((item) => item.attachmentType === "delivery_proof"), [attachments]);
  const deliveryNotes = useMemo(() => notes.filter((item) => item.noteType === "delivery" || item.noteType === "delivery_message"), [notes]);

  async function refreshOfflineQueue(flush = false, reconnected = false, initialAutomaticRetry = false, reportStorageError = false) {
    const matchesCompany = (item: OfflineQueueItem<QueuedDeliveryRequest>) =>
      ["delivery_completion", "driver_stop_outcome"].includes(item.kind)
      && (item.payload?.companyId || item.payload?.body?.companyId) === companyId;
    const readQueue = () => listOfflineRequests<QueuedDeliveryRequest>(undefined, matchesCompany)
      .catch((error) => { if (reportStorageError) throw error; return []; });
    const items = await readQueue();
    let permanentFailure = "";
    let accessFailure = "";
    if (flush && navigator.onLine) {
      await flushOfflineRequests(items, async (item) => {
        const response = await fetchWithTimeout(item.payload.endpoint || "/api/routes/delivery-completions", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(item.payload.body),
        }, 15000).catch(() => null);
        if (!response?.ok) {
          if (response?.status === 401 || response?.status === 403) {
            accessFailure = response.status === 401
              ? "로그인이 만료되어 전송하지 못했습니다. 다시 로그인한 뒤 재전송해 주세요."
              : "배송 기사 권한이 없어 전송하지 못했습니다. 관리자에게 권한을 확인한 뒤 재전송해 주세요.";
            return false;
          }
          if (!response || deliveryCompletionRetryable(response)) return false;
          const payload = await response.json().catch(() => null) as { message?: string } | null;
          permanentFailure = payload?.message || "주문 배송완료 정보를 다시 확인해 주세요.";
          await removeOfflineRequest(item.idempotencyKey);
          return true;
        }
        await removeOfflineRequest(item.idempotencyKey);
        return true;
      });
    }
    const remaining = await readQueue();
    const remainingCount = remaining.length;
    setQueuedRequestCount(remainingCount);
    setQueuedRequestSummaries(remaining.map((item) => item.payload.summary).filter((summary): summary is string => Boolean(summary)));
    if (flush && items.length && remainingCount === 0) router.refresh();
    if (accessFailure) {
      setQueueConnectionMessage(`${accessFailure} 전송 대기 ${remainingCount.toLocaleString()}건은 보관했습니다.`);
    } else if (permanentFailure) {
      setQueueConnectionMessage(`전송 대기 건을 다시 확인해 주세요. ${permanentFailure}${remainingCount
        ? ` 전송 대기 ${remainingCount.toLocaleString()}건이 남았습니다. 다시 시도해 주세요.`
        : ""}`);
    } else if (reconnected && quickComplete && items.length) {
      setQueueConnectionMessage(remainingCount
        ? `다시 연결됐지만 전송 대기 ${remainingCount.toLocaleString()}건이 남았습니다.`
        : "다시 연결됨 · 대기 전송 완료");
    } else if (initialAutomaticRetry && items.length && remainingCount) {
      setQueueConnectionMessage("자동 전송에 실패했습니다. 대기 전송 다시 시도를 눌러주세요.");
    }
    return { accessFailure, permanentFailure, remainingCount };
  }
  async function retryOfflineQueue() {
    setRetryingQueuedRequests(true);
    try {
      const result = await refreshOfflineQueue(true, false, false, true);
      setQueueConnectionMessage(result.accessFailure
        ? `${result.accessFailure} 전송 대기 ${result.remainingCount.toLocaleString()}건은 보관했습니다.`
        : result.permanentFailure
        ? `전송 대기 건을 다시 확인해 주세요. ${result.permanentFailure}${result.remainingCount
          ? ` 전송 대기 ${result.remainingCount.toLocaleString()}건이 남았습니다. 다시 시도해 주세요.`
          : ""}`
        : result.remainingCount
        ? `재전송했지만 전송 대기 ${result.remainingCount.toLocaleString()}건이 남았습니다.`
        : "대기 전송 완료");
    } catch {
      setQueueConnectionMessage("전송 대기 내역을 확인하지 못했습니다. 다시 시도해주세요.");
    } finally {
      setRetryingQueuedRequests(false);
    }
  }
  const ownerMessage = createOwnerMessage(customerName, memo, deliveryStatus, files.map((file) => file.name).join(", "), loadingPosition, {
    companyName,
    notificationPhone: contactMode === "driver" ? driverPhone : notificationPhone,
    notificationSenderName: contactMode === "driver" ? driverName : notificationSenderName,
    templates: {
      arrived: deliveryCompleteMessage,
      partial: deliveryPartialMessage,
      return: deliveryIssueMessage,
      replenishment: deliveryIssueMessage,
      exchange: deliveryIssueMessage,
      damage: deliveryIssueMessage,
      missing: deliveryIssueMessage,
      other: deliveryIssueMessage
    }
  });
  useUnsavedChangesWarning(Boolean(files.length || memo.trim() || manualRecipientPhone.trim() || deliveryStatus !== "arrived" || itemName.trim() || itemQuantity.trim() || supplierName.trim() || issueCause || occurrenceStage || deliveryAction || actionAmount.trim() || eventStatus !== "received"));

  function handleFileSelect(selected: File[], replaceIndex?: number) {
    if (!selected.length) return;
    const oversized = selected.find((file) => file.size > MAX_UPLOAD_SIZE_BYTES);
    if (oversized) {
      setFileError(`${oversized.name} 용량이 ${formatUploadSizeMb(oversized.size)}로 최대 50MB를 초과합니다.`);
      return;
    }
    const next = replaceIndex === undefined ? [...files, ...selected].slice(0, 5) : files.map((file, index) => index === replaceIndex ? selected[0] : file);
    if (replaceIndex === undefined && files.length + selected.length > 5) setFileError("사진은 최대 5개까지 선택할 수 있습니다.");
    else setFileError("");
    setFiles(next);
    // 2026-08-31 피드백 대응: 저장 완료 직후 다시 배송완료를 기록하려는(같은 거래처를 하루에 두 번
    // 방문하는 등) 의도적인 재입력만 버튼을 다시 눌리게 합니다 — 아래 memo onChange와 동일한 이유.
    if (status === "saved") setStatus("idle");
  }

  // 배송완료를 저장하는 순간 좌표를 한 번만(단발성) 확인합니다. watchPosition처럼 계속 추적하지 않고
  // getCurrentPosition만 쓰기 때문에 백그라운드 권한이 필요 없고, 화면을 열어둔 동안만 잠깐 동작합니다.
  function requestLocation() {
    if (!("geolocation" in navigator)) {
      setLocationStatus("unavailable");
      return;
    }
    setLocationStatus("loading");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocation({
          accuracy: Math.round(position.coords.accuracy),
          lat: position.coords.latitude,
          lng: position.coords.longitude
        });
        setLocationStatus("granted");
      },
      () => {
        setLocation(null);
        setLocationStatus("denied");
      },
      { enableHighAccuracy: true, maximumAge: 60000, timeout: 10000 }
    );
  }

  async function loadProofs() {
    setLoadingProofs(true);
    setLoadProofsError("");
    const response = await fetchWithTimeout(`/api/customer-operations?customerId=${encodeURIComponent(customerId)}`, { cache: "no-store" }, 12000).catch(() => null);
    const payload = response?.ok ? ((await response.json().catch(() => null)) as { attachments?: Attachment[]; messageLogs?: MessageLog[]; notes?: OperationNote[] } | null) : null;
    if (payload) {
      setAttachments(payload.attachments || []);
      setMessageLogs(payload.messageLogs || []);
      setNotes(payload.notes || []);
    } else {
      setLoadProofsError("기록을 불러오지 못했습니다. 연결을 확인하고 다시 눌러주세요.");
    }
    setLoadingProofs(false);
  }

  async function submit() {
    if (saving) return;
    if (quickComplete && !geofenceAllowsSave(geo)) {
      setFileError(`매장에서 약 ${geo.status === "outside" ? geo.distanceMeters.toLocaleString() : 0}m 떨어져 있어 저장할 수 없습니다. 매장 앞에서 다시 눌러 주세요.`);
      requestLocation();
      return;
    }

    if (!files.length) {
      setFileError("배송 완료된 적치 위치와 상품 사진을 1장 이상 촬영해 주세요.");
      return;
    }
    if (!absent && requiresDeliveryItems(deliveryStatus) && (!itemName.trim() || !itemQuantity.trim())) {
      setFileError("품목과 수량을 입력해 주세요.");
      return;
    }
    if (!absent && requiresDeliveryIssueCause(deliveryStatus) && !issueCause) {
      setFileError("원인 코드를 한 번 선택해 주세요.");
      return;
    }
    if (deliveryAction === "deduction" && !actionAmount.trim()) {
      setFileError("차감 금액을 입력해 주세요.");
      return;
    }
    const locationText = (location ? "\n위치 확인: 배송 완료 시점에 확인됨" : "") + (quickComplete && geofenceNeedsReview(geo) ? "\n위치 확인 필요" : "");
    const stageLabel = DELIVERY_OCCURRENCE_STAGES.find((item) => item.value === occurrenceStage)?.label;
    const actionLabel = DELIVERY_ACTIONS.find((item) => item.value === deliveryAction)?.label;
    const eventStatusLabel = DELIVERY_EVENT_STATUSES.find((item) => item.value === eventStatus)?.label;
    const receivedText = orderLines.map((line, index) => `${line.productName} ${receivedQuantities[index] || "0"}${line.unit}`).join(", ");
    const memoText = `${ownerMessage}\n\n배송 상태: ${deliveryStatusLabel(deliveryStatus)}${receivedText ? `\n받은 수량: ${receivedText}` : ""}${itemName.trim() ? `\n품목·수량: ${itemName.trim()} · ${itemQuantity.trim()}` : ""}${supplierName.trim() ? `\n공급처: ${supplierName.trim()}` : ""}${issueCause ? `\n원인 코드: ${issueCause}` : ""}${stageLabel ? `\n발생 단계: ${stageLabel}` : ""}${actionLabel ? `\n조치: ${actionLabel}${deliveryAction === "deduction" && actionAmount.trim() ? ` · ${actionAmount.trim()}원` : ""}` : ""}${requiresDeliveryItems(deliveryStatus) && eventStatusLabel ? `\n처리 상태: ${eventStatusLabel}` : ""}\n알림 방식: ${messageChannel === "kakao" ? "카카오 공유" : "SMS 자동/무료 수동"}${files.length ? `\n증빙 파일: ${files.map((file) => file.name).join(", ")}` : ""}${locationText}`;
    const attemptKey = JSON.stringify([
      customerId,
      deliveryStatus,
      messageChannel,
      memoText,
      files.map(fileKey)
    ]);
    const progress = saveProgressRef.current?.key === attemptKey
      ? saveProgressRef.current
      : {
          attachments: {},
          attemptId: `delivery:${crypto.randomUUID()}`,
          completedAt: new Date().toISOString(),
          completionEventId: crypto.randomUUID(),
          key: attemptKey
        };
    const isNotificationRetry = Boolean(progress.noteId) && files.every((file) => Boolean(progress.attachments[fileKey(file)]));

    setSaving(true);
    setStatus("idle");
    setMessageResult("");
    setMessageOutcome("idle");
    setManualRecipientPhone("");
    // quick 모드(두 번 완료)는 카메라에서 돌아온 뒤 자동 저장이라 사용자 터치가 없어 휴대폰 공유 시트를 열 수 없다 → 수동 공유를 건너뛰고
    // 서버 알림(/api/customer-messages/send)만 쓴다. 수동 공유는 아래 "메시지 카드 공유" 버튼으로 남아 있다.
    if (messageChannel === "kakao" && !isNotificationRetry && !quickComplete) {
      setProgressLabel("카카오 공유 준비 중");
      const shared = await shareOwnerMessage(files);
      if (!shared) { setSaving(false); setProgressLabel(""); return; }
    }

    setProgressLabel(isNotificationRetry ? "알림만 다시 요청 중" : "사진과 메모 저장 중");

    const noteRequest = progress.noteId ? Promise.resolve(null) : fetchWithTimeout(structuredRecordsEnabled ? "/api/customer/structured-field-records" : "/api/customer-operations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(structuredRecordsEnabled ? {
        kind: "delivery",
        customerId,
        memo: memoText,
        idempotencyKey: `${progress.attemptId}:note`,
        event: {
          eventType: deliveryStatus,
          causeCode: issueCause || undefined,
          occurrenceStage: occurrenceStage || undefined,
          actionCode: deliveryAction || undefined,
          actionAmount: toNumericString(actionAmount) || undefined,
          status: eventStatus
        },
        items: itemName.trim() ? [{
          itemName: itemName.trim(),
          quantity: toNumericString(itemQuantity) || undefined,
          supplierName: supplierName.trim() || undefined
        }] : []
      } : {
        action: "note",
        customerId,
        memo: memoText,
        nextAction: messageChannel === "kakao" ? "카카오 알림톡 또는 수동 공유" : "SMS 자동 발송 또는 수동 문자",
        noteType: "delivery",
        idempotencyKey: `${progress.attemptId}:note`
      })
    }, 15000).catch(() => null);
    const pendingFiles = files.filter((file) => !progress.attachments[fileKey(file)]);
    const attachmentRequests = pendingFiles.map(async (file) => ({ file, response: await uploadDeliveryProof(customerId, file, file.name, `${progress.attemptId}:file:${files.indexOf(file)}`).catch(() => null) }));
    const [noteResponse, attachmentResponses] = await Promise.all([noteRequest, Promise.all(attachmentRequests)]);

    const notePayload = noteResponse?.ok ? ((await noteResponse.json().catch(() => null)) as { note?: { id?: string }; record?: { noteId?: string } } | null) : null;
    const noteId = progress.noteId || notePayload?.note?.id || notePayload?.record?.noteId;
    const uploadedAttachments = { ...progress.attachments };
    const attachmentFailures: string[] = [];
    for (const item of attachmentResponses) {
      const payload = item.response?.ok ? ((await item.response.json().catch(() => null)) as { attachment?: Attachment; persisted?: boolean; uploaded?: boolean } | null) : null;
      if (payload?.attachment && payload.persisted === true && payload.uploaded === true) uploadedAttachments[fileKey(item.file)] = payload.attachment;
      else attachmentFailures.push(item.file.name);
    }
    const noteOk = Boolean(noteId);
    const attachmentOk = files.every((file) => Boolean(uploadedAttachments[fileKey(file)]));
    saveProgressRef.current = {
      attachments: uploadedAttachments,
      attemptId: progress.attemptId,
      completedAt: progress.completedAt,
      completionEventId: progress.completionEventId,
      key: attemptKey,
      noteId
    };
    if (!noteOk || !attachmentOk) {
      // 2026-08-28 피드백 대응(배송완료 저장 실패가 성공처럼 보임/부분 실패 시 재시도하면 중복 업로드됨):
      // 메모는 성공했는데 사진 업로드만 실패한 경우, 재시도 시 메모가 또 한 번 저장되지 않도록 사진만
      // 다시 첨부하도록 안내합니다(메모 텍스트는 비우지 않되, 어떤 부분이 실패했는지 구체적으로 알립니다).
      if (noteOk && !attachmentOk) {
        setErrorDetail(
          `배송 메모는 저장됐지만 ${attachmentFailures.join(", ")} 업로드에 실패했습니다. 재시도하면 실패한 파일만 다시 저장합니다.`
        );
      } else if (!noteOk && attachmentOk) {
        setErrorDetail("사진/영상은 업로드됐지만 배송 메모 저장에 실패했습니다. 아래 재시도 버튼을 누르면 메모만 다시 저장합니다.");
      } else {
        setErrorDetail("서버에 저장하지 못했습니다. 네트워크 상태를 확인한 뒤 다시 시도해주세요.");
      }
      setSaving(false);
      setProgressLabel("");
      setStatus("error");
      return;
    }

    setErrorDetail("");
    const savedAttachments = Object.values(uploadedAttachments);
    setAttachments((current) => [...savedAttachments.filter((item) => !current.some((existing) => existing.id === item.id)), ...current]);
    if (orderCompletionEnabled && deliveryStatus === "arrived") {
      if (!orderIds.length || orderIds.some((orderId) => !Number.isInteger(orderRevisions[orderId]))) {
        setErrorDetail("주문 연결 정보를 다시 불러온 후 재시도해 주세요.");
        setSaving(false);
        setProgressLabel("");
        setStatus("error");
        return;
      }
      setProgressLabel("주문 배송완료 저장 중");
      const completionBody = {
        companyId,
        customerId,
        deliveryDate,
        completionEventId: progress.completionEventId,
        idempotencyKey: progress.completionEventId,
        completedAt: progress.completedAt,
        orders: orderIds.map((orderId) => ({ orderId, orderRevision: orderRevisions[orderId] })),
        proof: { noteId, attachmentIds: savedAttachments.map((item) => item.id) }
      };
      const completionResponse = await fetchWithTimeout("/api/routes/delivery-completions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(completionBody)
      }, 15000).catch(() => null);
      if (!completionResponse?.ok) {
        const completionPayload = await completionResponse?.json().catch(() => null) as { message?: string } | null;
        const retryable = deliveryCompletionRetryable(completionResponse);
        if (!retryable) {
          setErrorDetail(completionPayload?.message || "주문 배송완료 정보를 다시 확인한 뒤 재시도해 주세요.");
          setSaving(false);
          setProgressLabel("");
          setStatus("error");
          return;
        }
        const queued: OfflineQueueItem<QueuedDeliveryRequest> = {
          createdAt: new Date().toISOString(), id: progress.completionEventId, idempotencyKey: progress.completionEventId,
          kind: "delivery_completion", payload: {
            body: completionBody,
            companyId,
            endpoint: "/api/routes/delivery-completions",
            summary: `${customerName} · 배송 완료`,
          },
        };
        const savedOffline = await enqueueOfflineRequest(queued).then(() => true).catch(() => false);
        if (savedOffline) {
          await refreshOfflineQueue();
          setMessageResult("연결되면 배송 완료를 자동 전송합니다.");
          setFiles([]); setAbsent(false); setMemo(""); setSaving(false); setProgressLabel(""); setStatus("saved");
          if (nextCustomerId) window.setTimeout(() => router.replace(`/mobile/today?customer=${encodeURIComponent(nextCustomerId)}`), 1800);
          else window.setTimeout(() => router.refresh(), 1800);
          return;
        }
        setErrorDetail("주문 배송완료 전송과 기기 보관에 모두 실패했습니다. 같은 버튼을 다시 누르면 저장된 사진과 메모는 재사용합니다.");
        setSaving(false);
        setProgressLabel("");
        setStatus("error");
        return;
      }
    }
    if (driverReceiptWorkflowEnabled && deliveryStatus !== "arrived") {
      if (!driverStopId) {
        setErrorDetail("기사 정류장 연결 정보를 다시 불러온 후 재시도해 주세요.");
        setSaving(false); setProgressLabel(""); setStatus("error"); return;
      }
      setProgressLabel("일부·문제 배송을 유통사에 알리는 중");
      const stopReasonDetail = [itemName, itemQuantity, issueCause, memo.trim()].filter(Boolean).join(" · ").slice(0, 500);
      const outcomeResponse = await fetchWithTimeout("/api/mobile/driver-stop-outcomes", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
          stopId: driverStopId, outcome: deliveryStatus === "partial" ? "partial" : "problem",
          reasonCode: absent ? "absent" : driverStopReason(deliveryStatus), detail: stopReasonDetail, attachmentIds: savedAttachments.map(item => item.id),
        }),
      }, 15000).catch(() => null);
      const outcomePayload = await outcomeResponse?.json().catch(() => null) as { message?: string } | null;
      if (!outcomeResponse?.ok) {
        if (!deliveryCompletionRetryable(outcomeResponse)) {
          setErrorDetail(outcomePayload?.message || "일부·문제 배송을 유통사에 알리지 못했습니다. 다시 시도해 주세요.");
          setSaving(false); setProgressLabel(""); setStatus("error"); return;
        }
        const outcomeKey = `${progress.completionEventId}:stop-outcome`;
        const savedOffline = await enqueueOfflineRequest<QueuedDeliveryRequest>({
          createdAt: new Date().toISOString(), id: outcomeKey, idempotencyKey: outcomeKey, kind: "driver_stop_outcome",
          payload: {
            body: {
              stopId: driverStopId,
              outcome: deliveryStatus === "partial" ? "partial" : "problem",
              reasonCode: absent ? "absent" : driverStopReason(deliveryStatus),
              detail: stopReasonDetail,
              attachmentIds: savedAttachments.map(item => item.id),
            },
            companyId,
            endpoint: "/api/mobile/driver-stop-outcomes",
            summary: `${customerName} · ${absent ? "부재" : deliveryStatusLabel(deliveryStatus)} · 전송 대기`,
          },
        }).then(() => true).catch(() => false);
        if (!savedOffline) {
          setErrorDetail("일부·문제 배송 전송과 기기 보관에 모두 실패했습니다. 같은 버튼을 다시 눌러 주세요.");
          setSaving(false); setProgressLabel(""); setStatus("error"); return;
        }
        await refreshOfflineQueue();
        setMessageResult("연결되면 일부·문제 배송 상태를 자동 전송합니다.");
      }
    }
    setProgressLabel("알림 처리 중");
    const messageResponse = await fetchWithTimeout("/api/customer-messages/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        attachmentId: savedAttachments[0]?.id,
        channel: messageChannel,
        customerId,
        idempotencyKey: `${progress.attemptId}:message`,
        message: ownerMessage,
        noteId,
        triggerType: deliveryStatus === "arrived" ? "delivery_complete" : "delivery_issue"
      })
    }, 12000).catch(() => null);
    const messagePayload = (await messageResponse?.json().catch(() => null)) as
      | { log?: { errorMessage?: string; messageBody?: string; recipientPhone?: string; status?: string }; message?: string; sent?: boolean }
      | null;
    setManualRecipientPhone(messagePayload?.log?.recipientPhone || "");
    setResolvedMessage(messagePayload?.log?.messageBody || ownerMessage);
    if (!messageResponse?.ok) {
      setMessageOutcome("failed");
      setMessageResult(messagePayload?.message || "거래처 알림 요청에 실패했습니다.");
      setErrorDetail("배송 메모와 증빙은 저장됐지만 거래처 알림 처리에 실패했습니다. 아래 재시도 버튼을 누르면 알림만 다시 요청합니다.");
      setSaving(false);
      setProgressLabel("");
      setStatus("error");
      return;
    }
    setMessageResult(
      messagePayload?.sent
        ? `거래처 알림 발송 완료 · ${messagePayload.log?.recipientPhone || "수신번호"}`
        : messagePayload?.log?.errorMessage || messagePayload?.message || "거래처 알림은 발송 대기 상태로 저장되었습니다."
    );
    setMessageOutcome(messagePayload?.sent ? "sent" : "pending");
    setFiles([]);
    setMemo("");
    setIssueCause("");
    setItemName("");
    setItemQuantity("");
    setSupplierName("");
    setOccurrenceStage("");
    setDeliveryAction("");
    setActionAmount("");
    setEventStatus("received");
    setManualRecipientPhone("");
    saveProgressRef.current = null;
    setSaving(false);
    setProgressLabel("");
    setStatus("saved");
    if (driverReceiptWorkflowEnabled && deliveryStatus !== "arrived") {
      const search = new URLSearchParams(window.location.search);
      search.set("customer", customerId);
      window.setTimeout(() => router.replace(`/mobile/today?${search.toString()}#selected-customer`), 1800);
    } else if (nextCustomerId) {
      window.setTimeout(() => router.replace(`/mobile/today?customer=${encodeURIComponent(nextCustomerId)}`), 1800);
    } else {
      window.setTimeout(() => router.refresh(), 1800);
    }
  }

  async function retryMessage(log: MessageLog) {
    if (retryingMessageId || log.status === "sent") return;
    setRetryingMessageId(log.id);
    setMessageResult("");
    const response = await fetchWithTimeout("/api/customer-messages/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ customerId, message: log.messageBody, retryLogId: log.id })
    }, 12000).catch(() => null);
    const payload = (await response?.json().catch(() => null)) as
      | { log?: MessageLog; message?: string; sent?: boolean }
      | null;
    if (!response?.ok || !payload?.log) {
      setMessageOutcome("failed");
      setMessageResult(payload?.message || "알림을 다시 보내지 못했습니다. 연결 상태를 확인해주세요.");
    } else {
      setMessageLogs((current) => current.map((item) => (item.id === log.id ? payload.log! : item)));
      setMessageOutcome(payload.sent ? "sent" : "pending");
      setMessageResult(payload.sent ? "저장된 배송 사진은 그대로 두고 알림만 다시 보냈습니다." : payload.log.errorMessage || "알림 재전송 요청을 저장했습니다.");
    }
    setRetryingMessageId("");
  }

  function removeFile(index: number) {
    setFiles((current) => current.filter((_, fileIndex) => fileIndex !== index));
    setStatus("idle");
  }

  async function copyOwnerMessage() {
    setCopyMessage((await copyText(ownerMessage)) ? "점주 발송 문구를 복사했습니다." : "복사 권한을 받을 수 없습니다. 문구를 직접 선택해 복사하세요.");
  }

  async function shareOwnerMessage(sharedFiles: File[] = files) {
    if (!navigator.share) {
      setCopyMessage("이 브라우저는 사진과 메시지 공유를 지원하지 않습니다. 휴대폰의 Chrome 또는 Safari에서 다시 시도해주세요.");
      return false;
    }
    if (!sharedFiles.length || !navigator.canShare?.({ files: sharedFiles })) {
      setCopyMessage("선택한 사진을 함께 공유할 수 없습니다. 사진 형식이나 브라우저를 확인해주세요.");
      return false;
    }
    try {
      await copyText(ownerMessage);
      const messageCard = await createMessageCardFile(customerName, ownerMessage);
      const filesWithMessage = messageCard ? [messageCard, ...sharedFiles] : sharedFiles;
      const shareData: ShareData = { text: ownerMessage, title: `${customerName} 배송 안내` };
      shareData.files = filesWithMessage;
      await navigator.share(shareData);
      setCopyMessage("사진과 메시지 카드를 공유했습니다. 문구도 클립보드에 복사해 두었습니다.");
      return true;
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        setCopyMessage("공유를 취소했습니다. 배송완료 처리는 아직 저장되지 않았습니다.");
        return false;
      }
      setCopyMessage("사진과 메시지를 함께 공유하지 못했습니다. 다시 시도해주세요.");
      return false;
    }
  }

  useEffect(() => {
    const structuredController = new AbortController();
    requestLocation();
    void loadProofs();
    setRecentStructuredDelivery(null);
    if (structuredRecordsEnabled) {
      setAbsent(false);
      setDeliveryStatus("arrived");
      setIssueCause("");
      setOccurrenceStage("");
      setDeliveryAction("");
      setActionAmount("");
      setEventStatus("received");
      setItemName("");
      setItemQuantity("");
      setSupplierName("");
      void fetch(`/api/customer/structured-field-records?kind=delivery&customerId=${encodeURIComponent(customerId)}`, { cache: "no-store", signal: structuredController.signal })
        .then(async (response) => response.ok ? response.json() : null)
        .then((payload) => {
          if (!structuredController.signal.aborted) setRecentStructuredDelivery((payload?.record as RecentStructuredDelivery | null) || null);
        })
        .catch(() => undefined);
    }
    const savedContactMode = window.localStorage.getItem(`maju-contact-mode:${driverName}`);
    if (savedContactMode === "driver" && driverPhone) setContactMode("driver");
    return () => structuredController.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerId, structuredRecordsEnabled]);

  useEffect(() => {
    const online = () => { setIsOnline(true); void refreshOfflineQueue(true, true); };
    const offline = () => { setIsOnline(false); setQueueConnectionMessage(""); void refreshOfflineQueue(); };
    setIsOnline(navigator.onLine);
    void refreshOfflineQueue(navigator.onLine, false, true);
    window.addEventListener("online", online);
    window.addEventListener("offline", offline);
    return () => { window.removeEventListener("online", online); window.removeEventListener("offline", offline); };
    // The queue listener is installed once; quickComplete is fixed for this mounted delivery panel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <section aria-busy={saving} className={`mobile-card rounded-lg border p-3 ${quickComplete ? "lg:[&_.text-xs]:text-sm" : ""} ${files.length ? "has-files" : ""}`} id="delivery-proof">
      <div className="proof-heading flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="mobile-accent-soft grid h-10 w-10 shrink-0 place-items-center rounded-lg">
            <Camera className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <span className="mobile-accent-soft mb-1 inline-flex rounded-full px-2 py-1 text-xs font-black">완료 저장</span>
            <p className="truncate font-black">사진 촬영 후 바로 완료</p>
            <p className="mobile-muted mt-1 text-xs font-bold">적치 위치: {loadingPosition || "점주 요청 위치"}</p>
          </div>
        </div>
        <Button aria-label="배송완료 증빙 새로고침" className="mobile-card-raised grid w-11 shrink-0 place-items-center" size="touch" variant="outline" onClick={loadProofs} type="button">
          <RefreshCw className={`h-4 w-4 ${loadingProofs ? "animate-spin" : ""}`} />
        </Button>
      </div>

      <label className={`mobile-primary-action proof-capture mt-3 ${quickComplete && !files.length ? "hidden" : "flex"} min-h-14 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm font-black transition`}>
        <input
          accept="image/*"
          {...(quickComplete ? { capture: "environment" as const } : {})}
          className="hidden"
          multiple
          ref={cameraInputRef}
          onChange={(event) => {
            handleFileSelect(Array.from(event.target.files || []));
            event.target.value = "";
          }}
          type="file"
        />
        <Plus className="h-4 w-4" />
        {files.length ? `사진 추가 (${files.length}/5)` : "1. 완료 사진 촬영"}
      </label>
      {quickComplete && files.length > 0 && <div className="mt-3 grid grid-cols-3 gap-2">{files.map((file, index) => <div className="mobile-card-raised relative rounded-lg border p-2" key={fileKey(file)}><ImageIcon className="mobile-accent h-8 w-8" /><p className="mobile-muted mt-1 truncate pr-7 text-xs font-bold">{file.name}</p><Button variant="ghost" size="touch" disabled={saving} aria-label={`사진 ${index + 1} 삭제`} className="absolute right-0 top-0 grid h-11 w-11 place-items-center rounded-full" onClick={() => removeFile(index)} type="button"><span className="grid h-7 w-7 place-items-center rounded-full bg-white text-slate-950 ring-1 ring-slate-200"><X className="h-3.5 w-3.5" /></span></Button></div>)}</div>}
      {!quickComplete && files.length > 0 && <section aria-label="적치 사진 확인" className="mt-3 space-y-2">
        <h3 className="text-[15px] font-semibold">적치 사진 확인</h3>
        <div className="grid grid-cols-2 gap-2">
          {files.map((file, index) => <div className="mobile-card-raised min-w-0 rounded-lg border p-2" key={fileKey(file)}>
            <ProofPreview file={file} />
            <label className="mobile-secondary-action relative mt-2 flex min-h-11 cursor-pointer items-center justify-center gap-1 rounded-md border text-[13px] font-semibold focus-within:ring-2">
              <Camera aria-hidden="true" className="h-5 w-5" />다시 찍기
              <input aria-label={`사진 ${index + 1} 다시 찍기`} type="file" accept="image/*" capture="environment" disabled={saving} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" onChange={event => {
                const replacement = event.currentTarget.files?.[0];
                if (replacement) handleFileSelect([replacement], index);
                event.currentTarget.value = "";
              }} />
            </label>
            <MobileButton aria-label={`사진 ${index + 1} 삭제`} className="mt-2 w-full gap-1 text-[13px]" onClick={() => removeFile(index)} size="sm" type="button" variant="secondary">
              <X aria-hidden="true" className="h-5 w-5" />사진 삭제
            </MobileButton>
          </div>)}
        </div>
      </section>}
      {fileError ? <p className="mt-2 text-xs font-bold text-rose-600">{fileError}</p> : null}

      {files.length ? (
        <div className="mobile-accent-soft mt-3 flex items-center justify-between rounded-lg border border-teal-200 px-3 py-2 text-xs font-bold">
          <span>사진 {files.length}장 준비됨</span>
          <span>아래 버튼으로 완료</span>
        </div>
      ) : null}

      <ProblemDisclosure open={quickComplete && (absent || deliveryStatus !== "arrived")} quick={quickComplete}>
      {orderLines.length ? <QuantityDisclosure quick={quickComplete}><fieldset className="mobile-card-raised mt-3 rounded-lg border p-3"><legend className="px-1 text-xs font-black">2. 받은 수량</legend><div className="mt-1 space-y-2">{orderLines.map((line, index) => <label className="flex items-center justify-between gap-3 text-sm" key={`${line.productName}-${index}`}><span className="min-w-0 truncate font-semibold">{line.productName}</span><span className="flex shrink-0 items-center gap-1"><input aria-label={`${line.productName} 받은 수량`} className="mobile-input h-11 w-24 rounded-lg border px-2 text-right" min="0" onChange={(event) => setReceivedQuantities((current) => current.map((value, itemIndex) => itemIndex === index ? event.target.value : value))} step="0.001" type="number" value={receivedQuantities[index] || ""} />{line.unit}</span></label>)}</div></fieldset></QuantityDisclosure> : null}

      {driverRunExperienceEnabled ? <DriverItemIssueEditor onChange={(issue) => {
        setItemName(issue.item);
        setAbsent(false); setMemo(issue.memo);
        if (issue.status === "normal") { setDeliveryStatus("arrived"); setIssueCause(""); }
        if (issue.status === "damaged") { setDeliveryStatus("damage"); setIssueCause("파손"); }
        if (issue.status === "missing") { setDeliveryStatus("missing"); setIssueCause("누락"); }
        if (issue.status === "wrong") { setDeliveryStatus("exchange"); setIssueCause("오배송"); }
      }} /> : null}


      {quickComplete ? <div aria-label="문제 배송" className="mt-3 grid grid-cols-3 gap-2" role="group">
        {([["부재", "other", "other"], ["일부만", "partial", "partial"], ["파손·반품", "damage", "damage"]] as const).map(([label, value]) => (
          <MobileChip selected={label === "부재" ? absent : deliveryStatus === value && !absent} className="min-h-12 min-w-0 px-1 text-[13px]"
            key={label} onClick={() => {
              const isAbsent = label === "부재";
              const on = isAbsent ? !absent : !(deliveryStatus === value && !absent);
              setAbsent(isAbsent && on);
              setDeliveryStatus(on ? value : "arrived");
            }} type="button">{label}</MobileChip>
        ))}
      </div> : null}
      {quickComplete && absent ? <p className="mt-2 text-xs font-bold text-amber-800" role="status">부재 · 현장 사진을 첨부하고 저장하세요.</p> : null}
      {quickComplete && deliveryStatus !== "arrived" && !absent ? <p className="mt-2 text-xs font-bold text-amber-800" role="status">문제 배송입니다. 아래 3번 상태 · 메시지 칸에서 품목·수량(필요하면 원인)을 적고 저장하세요.</p> : null}
      <details className="mobile-card-raised group mt-3 scroll-mt-24 rounded-lg border" id="delivery-status" open={quickComplete && deliveryStatus !== "arrived" && !absent ? true : undefined}>
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-3 text-xs font-black">
          3. 상태 · 메시지 (선택)
          <span className="mobile-accent group-open:hidden">열기</span>
          <span className="mobile-accent hidden group-open:inline">닫기</span>
        </summary>
        <div className="border-t border-[var(--mobile-border)] p-3">
          <div className="grid grid-cols-4 gap-2">
            {deliveryStatuses.map((item) => (
              <MobileButton
                className="text-[13px]" aria-pressed={!absent && deliveryStatus === item.value} variant={!absent && deliveryStatus === item.value ? "primary" : "secondary"}
                key={item.value}
                onClick={() => { setAbsent(false); setDeliveryStatus(item.value); }}
                type="button"
              >
                {item.label}
              </MobileButton>
            ))}
          </div>

          {requiresDeliveryItems(deliveryStatus) ? <div className="mt-3 grid grid-cols-[1fr_96px] gap-2">
            <input aria-label="품목" className="mobile-input min-h-11 rounded-lg border px-3 text-sm" onChange={(event) => setItemName(event.target.value)} placeholder="품목" value={itemName} />
            <input aria-label="수량" className="mobile-input min-h-11 rounded-lg border px-3 text-sm" onChange={(event) => setItemQuantity(event.target.value)} placeholder="수량" value={itemQuantity} />
          </div> : null}

          {requiresDeliveryIssueCause(deliveryStatus) ? <fieldset className="mt-3">
            <legend className="text-xs font-black">원인 코드 · 한 번 탭</legend>
            <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
              {DELIVERY_ISSUE_CAUSES.map((cause) => <MobileChip className="shrink-0" selected={issueCause === cause} key={cause} onClick={() => setIssueCause(cause)} type="button">{cause}</MobileChip>)}
            </div>
          </fieldset> : null}

          {requiresDeliveryItems(deliveryStatus) ? <details className="mobile-card mt-3 rounded-lg border p-3">
            <summary className="cursor-pointer text-xs font-black">공급처 · 발생 단계 · 조치 · 처리 상태</summary>
            <input aria-label="공급처" className="mobile-input mt-3 min-h-11 w-full rounded-lg border px-3 text-sm" onChange={(event) => setSupplierName(event.target.value)} placeholder="공급처명 (선택)" value={supplierName} />
            <div className="mt-2 grid grid-cols-2 gap-2">
              <select aria-label="발생 단계" className="mobile-input min-h-11 rounded-lg border px-2 text-sm" onChange={(event) => setOccurrenceStage(event.target.value as DeliveryOccurrenceStage | "")} value={occurrenceStage}><option value="">발생 단계</option>{DELIVERY_OCCURRENCE_STAGES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select>
              <select aria-label="조치" className="mobile-input min-h-11 rounded-lg border px-2 text-sm" onChange={(event) => setDeliveryAction(event.target.value as DeliveryAction | "")} value={deliveryAction}><option value="">조치 선택</option>{DELIVERY_ACTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select>
            </div>
            {deliveryAction === "deduction" ? <input aria-label="차감 금액" className="mobile-input mt-2 min-h-11 w-full rounded-lg border px-3 text-sm" inputMode="numeric" onChange={(event) => setActionAmount(event.target.value.replace(/[^0-9]/g, ""))} placeholder="차감 금액" value={formatMoneyInput(actionAmount)} /> : null}
            <div aria-label="처리 상태" className="mt-2 grid grid-cols-3 gap-2">{DELIVERY_EVENT_STATUSES.map((item) => <MobileButton aria-pressed={eventStatus === item.value} className="text-xs" size="sm" variant={eventStatus === item.value ? "primary" : "secondary"} key={item.value} onClick={() => setEventStatus(item.value)} type="button">{item.label}</MobileButton>)}</div>
          </details> : null}

      <MessageTemplateManager compact mode="driver" onSelect={(body) => setMemo(body.replaceAll("{매장명}", customerName))} />
      <textarea
        className="mobile-input mt-3 min-h-[92px] w-full resize-none rounded-lg border p-3 text-sm font-semibold leading-6 outline-none focus:ring-2 focus:ring-teal-500/20"
        onChange={(event) => {
          setMemo(event.target.value);
          // 저장 성공 직후 버튼이 잠겨 있는 상태에서, 메모를 다시 쓰기 시작하면 새로운 기록임을
          // 의미하므로 버튼을 다시 활성화합니다(아래 handleFileSelect와 동일한 이유).
          if (status === "saved") setStatus("idle");
        }}
        placeholder="점주에게 보낼 메시지를 검토하고 수정하세요."
        value={memoInput}
      />

      <div className="mt-3 grid grid-cols-2 gap-2">
        {messageChannels.map((item) => (
          <MobileButton
            className="text-xs" aria-pressed={messageChannel === item.value} variant={messageChannel === item.value ? "primary" : "secondary"}
            key={item.value}
            onClick={() => setMessageChannel(item.value)}
            type="button"
          >
            {item.label}
          </MobileButton>
        ))}
      </div>

      <div className="mobile-card delivery-message-preview mt-3 rounded-lg border p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-black text-slate-500">점주 발송 문구</p>
          <div className="flex shrink-0 gap-1.5">
            <Button className="px-2.5 text-xs font-black" size="touch" variant="outline" onClick={() => void shareOwnerMessage()} type="button">
              <Send className="h-3.5 w-3.5" />
              공유
            </Button>
            <Button className="px-2.5 text-xs font-black" size="touch" variant="outline" onClick={copyOwnerMessage} type="button">
              <Copy className="h-3.5 w-3.5" />
              복사
            </Button>
          </div>
        </div>
        <p className="mt-2 whitespace-pre-line rounded-lg bg-slate-50 p-3 text-xs font-bold leading-5 text-slate-700">{ownerMessage}</p>
        {copyMessage ? <p className="mt-2 text-xs font-bold text-teal-700">{copyMessage}</p> : null}
      </div>

      <div className="mobile-card-raised mt-3 rounded-lg border p-3">
        <p className="text-xs font-black">☎️ 문의 연락처</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <MobileButton className="text-xs" aria-pressed={contactMode === "company"} size="sm" variant={contactMode === "company" ? "primary" : "secondary"} onClick={() => { setContactMode("company"); window.localStorage.setItem(`maju-contact-mode:${driverName}`, "company"); }} type="button">회사 대표번호</MobileButton>
          <MobileButton className="text-xs" aria-pressed={contactMode === "driver"} size="sm" variant={contactMode === "driver" ? "primary" : "secondary"} disabled={!driverPhone} onClick={() => { setContactMode("driver"); window.localStorage.setItem(`maju-contact-mode:${driverName}`, "driver"); }} type="button">배송기사 연락처</MobileButton>
        </div>
        <p className="mobile-muted mt-2 text-xs font-bold">{contactMode === "driver" ? driverPhone || "관리자가 기사 계정에 연락처를 등록하면 자동 적용됩니다." : notificationPhone || "회사 설정에서 대표번호를 입력하세요."}</p>
      </div>
        </div>
      </details>
      </ProblemDisclosure>
      <p className="mobile-accent mt-2 flex items-center gap-1.5 text-xs font-bold">
        <MapPin className="h-3 w-3 shrink-0" />
        {locationStatus === "granted" && location && geo.status === "unknown" && geo.reason === "inaccurate"
          ? `위치 정확도 낮음 · ${location.accuracy}m · 확인 필요`
          : locationStatus === "granted" && location
          ? `위치 준비됨 · ${location.accuracy}m`
          : locationStatus === "loading"
            ? "위치 확인 중..."
            : locationStatus === "denied"
              ? "위치 없이 저장"
              : locationStatus === "unavailable"
                ? "위치 미지원"
                : "위치 확인 대기 중"}
        {locationStatus === "denied" ? (
          <Button className="-my-3 ml-0 min-h-11" size="inline" variant="link" onClick={requestLocation} type="button">
            다시 시도
          </Button>
        ) : null}
      </p>

      <div className="mobile-card sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 mt-3 rounded-lg border p-2 shadow-[0_-8px_28px_rgba(15,23,42,.14)] backdrop-blur">
      {!isOnline ? <p aria-live="assertive" className="mb-2 rounded-lg bg-amber-100 px-3 py-2 text-center text-xs font-black text-amber-900">오프라인입니다. 사진은 그대로 유지됩니다. 연결 후 같은 버튼을 다시 누르세요.</p> : null}
      {queueConnectionMessage ? <p aria-live="polite" className="mb-2 rounded-lg bg-teal-50 px-3 py-2 text-center text-xs font-black text-teal-800">{queueConnectionMessage}</p> : null}
      {queuedRequestCount ? <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 px-3 py-2 text-[13px] font-semibold text-amber-800"><div className="min-w-0 break-all"><p aria-live="polite">전송 대기 {queuedRequestCount.toLocaleString()}건</p>{queuedRequestSummaries.length ? <ul aria-label="배송 전송 대기 내역" className="mt-1 space-y-0.5 font-bold">{queuedRequestSummaries.map((summary, index) => <li key={`${summary}:${index}`}>{summary}</li>)}</ul> : null}</div>{quickComplete ? <MobileButton className="w-full sm:w-auto" size="md" variant="secondary" disabled={!isOnline || retryingQueuedRequests} onClick={() => void retryOfflineQueue()} type="button">{retryingQueuedRequests ? "재전송 중…" : "대기 전송 다시 시도"}</MobileButton> : null}</div> : null}
      {quickComplete ? (
        <MobileButton
          className="w-full" data-testid="photo-complete" size="xl"
          disabled={saving || status === "saved"}
          onClick={pressQuickComplete}
          type="button"
        >{files.length > 0 && <span className="shrink-0 text-[13px]">사진 {files.length}/5</span>}{saving ? "저장 중…" : status === "saved" ? deliveryStatus === "arrived" ? "완료 · 다음 매장으로 이동" : "상태 저장 · 이 정류장으로 복귀" : status === "error" ? "다시 시도" : absent ? (files.length ? "부재로 저장" : "부재로 저장 (사진 찍기)") : deliveryStatus !== "arrived" ? "문제 배송 저장" : files.length ? "배송 완료 저장" : "배송 완료 (사진 찍기)"}</MobileButton>
      ) : (
      <SlideToConfirm
        busy={saving}
        disabled={status === "saved"}
        label={status === "saved" ? "완료 · 다음 매장으로 이동" : status === "error" ? "밀어서 실패 단계 재시도" : "밀어서 배송 완료"}
        onConfirm={() => void submit()}
      />)}
      {saving ? <p aria-live="polite" className="mobile-muted mt-2 text-center text-xs font-bold">화면을 닫지 마세요 · {progressLabel || "처리 중"}</p> : null}
      </div>

      {status === "idle" && files.length ? (
        <p className="mt-2 text-center text-xs font-bold text-slate-400">
          {nextCustomerName ? `저장 완료 후 ${nextCustomerName}(으)로 자동 이동합니다.` : "저장 완료 후 오늘 코스를 새로고침합니다."}
        </p>
      ) : null}

      {status === "error" ? (
        <Notice className="mt-2" kind="error">
          <span className="block">{errorDetail || "저장에 실패했습니다. 로그인 상태와 첨부 저장 설정을 확인해주세요."}</span>
          {/* 12/15: 같은 일을 하는 큰 버튼이 두 개 보이던 것을 위 [다시 시도] 하나로. */}
          <span className="mt-1 block">위 [다시 시도]를 누르면 완료된 단계는 건너뛰고 실패한 단계만 다시 합니다.</span>
        </Notice>
      ) : null}
      {status === "saved" ? <Notice className="mt-2" kind="success">원장 저장 완료</Notice> : null}
      {messageResult ? (
        <div
          aria-live="polite"
          className={`mt-2 rounded-lg border p-3 ${
            messageOutcome === "sent"
              ? "border-emerald-500/30 bg-emerald-950/30 text-emerald-200"
              : messageOutcome === "failed"
                ? "border-rose-500/40 bg-rose-950/30 text-rose-200"
                : "border-amber-500/30 bg-amber-950/30 text-amber-200"
          }`}
          role="status"
        >
          <p className="flex items-center gap-2 text-xs font-black">
            {messageOutcome === "sent" ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : messageOutcome === "failed" ? <RefreshCw className="h-4 w-4 shrink-0" /> : <MessageSquareText className="h-4 w-4 shrink-0" />}
            {messageOutcome === "sent" ? "알림 발송 완료" : messageOutcome === "failed" ? "알림 발송 실패" : "알림 발송 대기"}
          </p>
          <p className="mt-1 text-xs font-bold leading-5">{messageResult}</p>
          {status === "saved" && nextCustomerName ? <p className="mt-1 text-xs font-bold opacity-80">결과 확인 후 {nextCustomerName}(으)로 이동합니다.</p> : null}
        </div>
      ) : null}
      {status === "saved" && manualRecipientPhone ? (
        <a
          className="mobile-secondary-action mt-2 inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg border text-sm font-black shadow-sm"
          href={createSmsHref(manualRecipientPhone, resolvedMessage || ownerMessage)}
        >
          <MessageSquareText className="h-4 w-4" />
          무료 문자앱으로 보내기
        </a>
      ) : null}

      {recentStructuredDelivery ? <section aria-label="최근 구조화 배송 기록" className="mobile-card-raised mt-4 rounded-lg border p-3">
        <p className="text-xs font-semibold">최근 기록 · 읽기 전용</p>
        <p className="mobile-muted mt-1 text-xs">{deliveryStatusLabel(recentStructuredDelivery.event_type || "arrived")}{recentStructuredDelivery.cause_code ? ` · ${recentStructuredDelivery.cause_code}` : ""}</p>
        {recentStructuredDelivery.items?.map((item, index) => <p className="mt-1 text-xs" key={`${item.item_name || "품목"}-${index}`}>{item.item_name || "품목 미확인"}{item.quantity != null ? ` · ${item.quantity}` : ""}{item.supplier_name ? ` · ${item.supplier_name}` : ""}</p>)}
        {recentStructuredDelivery.memo ? <p className="mt-2 whitespace-pre-wrap text-xs">{recentStructuredDelivery.memo}</p> : null}
      </section> : null}
      <details className="delivery-history mobile-card-raised group mt-4 rounded-lg border" id="delivery-history">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-3 text-xs font-black text-slate-600">
          이전 배송 기록
          <span>{deliveryProofAttachments.length + deliveryNotes.length}건</span>
        </summary>
        <div className="border-t border-[var(--mobile-border)] p-3">
      <div className="grid gap-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-black text-slate-500">최근 배송완료 증빙</p>
          <span className="rounded-full bg-white px-2 py-0.5 text-xs font-black text-teal-700 ring-1 ring-inset ring-teal-100">{deliveryProofAttachments.length}건</span>
        </div>
        {loadingProofs ? (
          <LoadingState bare className="rounded-lg bg-white" label="증빙자료를 불러오는 중입니다." />
        ) : null}
        {loadProofsError ? (
          <ErrorState bare message={loadProofsError} onRetry={loadProofs} />
        ) : null}
        {!loadingProofs && !deliveryProofAttachments.length ? <EmptyState bare className="rounded-lg bg-white p-3" message="아직 배송완료 증빙이 없습니다." /> : null}
        {deliveryProofAttachments.length ? (
          <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
            {deliveryProofAttachments.map((item) => (
              <a
                className="flex items-center gap-3 rounded-lg border border-teal-100 bg-white p-3 transition hover:border-teal-300"
                href={item.fileUrl || "#"}
                key={item.id}
                rel="noreferrer"
                target="_blank"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-teal-50 text-teal-700">
                  {item.mimeType?.startsWith("video") ? <FileVideo className="h-5 w-5" /> : <ImageIcon className="h-5 w-5" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-black text-slate-950">{item.title}</span>
                  <span className="mt-0.5 block truncate text-xs font-bold text-slate-500">{item.createdAt}</span>
                </span>
                <ExternalLink className="h-4 w-4 shrink-0 text-slate-400" />
              </a>
            ))}
          </div>
        ) : null}
      </div>

      <div className="mt-4 grid gap-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-black text-slate-500">최근 배송 메모</p>
          <span className="rounded-full bg-white px-2 py-0.5 text-xs font-black text-teal-700 ring-1 ring-inset ring-teal-100">{deliveryNotes.length}건</span>
        </div>
        {!loadingProofs && !deliveryNotes.length ? <EmptyState bare className="rounded-lg bg-white p-3" message="아직 배송 메모가 없습니다." /> : null}
        {deliveryNotes.length ? (
          <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
            {deliveryNotes.map((item) => (
              <div className="rounded-lg border border-teal-100 bg-white p-3" key={item.id}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className="mb-1 inline-flex rounded-full bg-teal-50 px-2 py-0.5 text-xs font-black text-teal-700 ring-1 ring-inset ring-teal-100">
                      {item.noteType === "delivery_message" ? "알림" : "배송"}
                    </span>
                    <p className="truncate text-xs font-black text-teal-700">{item.nextAction || "배송 기록"}</p>
                  </div>
                  <p className="shrink-0 text-xs font-bold text-slate-400">{formatHistoryDate(item.createdAt)}</p>
                </div>
                <p className="mt-2 whitespace-pre-line text-xs font-bold leading-5 text-slate-700">
                  <LinkifiedText text={item.memo} />
                </p>
                <p className="mt-2 text-xs font-bold text-slate-400">{item.createdByName}</p>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      <div className="mt-4 grid gap-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-black text-slate-500">점주 알림 상태</p>
          <span className="rounded-full bg-white px-2 py-0.5 text-xs font-black text-teal-700 ring-1 ring-inset ring-teal-100">{messageLogs.length}건</span>
        </div>
        {!loadingProofs && !messageLogs.length ? <EmptyState bare className="rounded-lg bg-white p-3" message="저장된 알림 기록이 없습니다." /> : null}
        {messageLogs.map((log) => (
          <div className="rounded-lg border border-slate-200 bg-white p-3" key={log.id}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-black ${log.status === "sent" ? "bg-emerald-50 text-emerald-700" : log.status === "failed" ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-700"}`}>
                  {log.status === "sent" ? "발송 완료" : log.status === "failed" ? "발송 실패" : "발송 대기"}
                </span>
                <p className="mt-1 truncate text-xs font-bold text-slate-600">{log.recipientPhone || "수신번호 확인 필요"} · {log.createdAt}</p>
              </div>
              {log.status === "failed" ? (
                <MobileButton
                  className="shrink-0 text-xs" size="sm" variant="secondary"
                  disabled={Boolean(retryingMessageId)}
                  onClick={() => void retryMessage(log)}
                  type="button"
                >
                  {retryingMessageId === log.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                  알림만 재전송
                </MobileButton>
              ) : null}
            </div>
            {log.errorMessage ? <p className="mt-2 text-xs font-bold leading-5 text-rose-600">{log.errorMessage}</p> : null}
            {log.status === "failed" ? <p className="mt-1 text-xs font-semibold text-slate-500">사진과 배송완료 기록은 다시 저장하지 않습니다.</p> : null}
          </div>
        ))}
      </div>
        </div>
      </details>
    </section>
  );
}

async function uploadDeliveryProof(customerId: string, file: File, title: string, idempotencyKey: string) {
  const formData = new FormData();
  formData.append("attachmentType", "delivery_proof");
  formData.append("customerId", customerId);
  formData.append("file", file);
  formData.append("idempotencyKey", idempotencyKey);
  formData.append("title", title);

  return fetchWithTimeout("/api/customer-attachments/upload", {
    method: "POST",
    body: formData
  }, 120000);
}

function fileKey(file: File) {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

function toNumericString(value: string) {
  const normalized = value.replaceAll(",", "").trim();
  return /^\d+(?:\.\d+)?$/.test(normalized) ? normalized : "";
}

async function createMessageCardFile(customerName: string, message: string) {
  try {
    const canvas = document.createElement("canvas");
    const width = 1080;
    const padding = 80;
    const lineHeight = 62;
    const lines = wrapCanvasText(message, 26);
    canvas.width = width;
    canvas.height = Math.max(560, 260 + lines.length * lineHeight);
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.fillStyle = MAJU_STATUS_COLORS.neutral.soft;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = MAJU_COLORS.primary;
    context.fillRect(0, 0, canvas.width, 24);
    context.fillStyle = MAJU_COLORS.ink;
    context.font = "700 46px sans-serif";
    context.fillText("배송 안내", padding, 120);
    context.fillStyle = MAJU_COLORS.inkMuted;
    context.font = "600 30px sans-serif";
    context.fillText(customerName, padding, 174);
    context.fillStyle = "#172033";
    context.font = "600 38px sans-serif";
    lines.forEach((line, index) => context.fillText(line, padding, 270 + index * lineHeight));
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png", 0.95));
    return blob ? new File([blob], `${customerName}-배송안내.png`, { type: "image/png" }) : null;
  } catch {
    return null;
  }
}

function wrapCanvasText(text: string, maxCharacters: number) {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    if (!paragraph) { lines.push(""); continue; }
    let remaining = paragraph;
    while (remaining.length > maxCharacters) {
      lines.push(remaining.slice(0, maxCharacters));
      remaining = remaining.slice(maxCharacters);
    }
    lines.push(remaining);
  }
  return lines;
}

function createOwnerMessage(
  customerName: string,
  memo: string,
  status: DeliveryStatus,
  fileName: string,
  loadingPosition?: string,
  company?: {
    companyName?: string;
    notificationPhone?: string;
    notificationSenderName?: string;
    templates?: Partial<Record<DeliveryStatus, string | undefined>>;
  }
) {
  const templateMemo = company?.templates?.[status]?.trim();
  const fallbackMemo = status === "arrived" ? `✅ ${customerName}\n배송을 마쳤습니다. 사진을 확인해 주세요.` : status === "partial" ? `📍 ${customerName}\n담당자 부재로 배송품을 지정 장소에 두었습니다. 사진을 확인해 주세요.` : `⚠️ ${customerName}\n배송 중 특이사항이 있습니다. [내용을 입력해 주세요]`;
  const baseMemo = (memo.trim() || templateMemo || fallbackMemo).replaceAll("{매장명}", customerName);
  const proofText = fileName ? `\n📷 사진 ${fileName.split(",").length}장` : "";
  const contactName = company?.notificationSenderName?.trim() || company?.companyName?.trim() || "MAJU";
  const contactPhone = company?.notificationPhone?.trim();
  const contactText = contactPhone ? `\n☎️ 문의 · ${contactName} ${contactPhone}` : `\n☎️ 문의 · ${contactName}`;

  return `${baseMemo}${proofText}${contactText}`;
}

function deliveryStatusLabel(status: DeliveryStatus) {
  return DELIVERY_RECORD_TYPES.find((item) => item.value === status)?.label || "기타";
}
// quick 모드: 받은 수량은 기본이 주문 수량이라 접어 두고, 다를 때만 [수량 다름]을 눌러 펼친다. 접혀 있어도 값은 그대로 유지된다.
function QuantityDisclosure({ quick, children }: { quick: boolean; children: React.ReactNode }) {
  if (!quick) return <>{children}</>;
  return <details className="mt-3 rounded-lg border" data-testid="quantity-differs"><summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-3 text-xs font-black">수량 다름 <span className="mobile-accent">열기</span></summary>{children}</details>;
}
function driverStopReason(status: DeliveryStatus) {
  if (status === "partial") return "quantity_short";
  if (status === "return") return "return_requested";
  if (status === "damage") return "damaged";
  if (status === "missing") return "other_problem";
  return "other_problem";
}

function createSmsHref(phone: string, message: string) {
  const normalizedPhone = phone.startsWith("82") ? `0${phone.slice(2)}` : phone;
  const isIos = typeof navigator !== "undefined" && /iPad|iPhone|iPod/.test(navigator.userAgent);
  return `sms:${normalizedPhone}${isIos ? "&" : "?"}body=${encodeURIComponent(message)}`;
}

function formatHistoryDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("ko-KR", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
}

// 12/26 Stitch 점검: 부재·일부만·파손·수량 다름·메시지를 "문제 있음" 한 줄 안에 접어 둔다(정상 배송은 큰 버튼 하나만).
function ProblemDisclosure({ children, open, quick }: { children: React.ReactNode; open: boolean; quick: boolean }) {
  if (!quick) return <>{children}</>;
  return <details className="mobile-card-raised group/problem mt-3 rounded-lg border" id="delivery-problem" open={open ? true : undefined}>
    <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-3 text-sm">
      <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0 text-amber-600" />
      <span className="font-black">문제 있음</span>
      <span className="mobile-muted min-w-0 flex-1 truncate text-xs font-bold">부재 · 일부만 · 파손 · 수량 · 메시지</span>
      <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 transition-transform group-open/problem:rotate-90" />
    </summary>
    <div className="border-t border-[var(--mobile-border)] px-3 pb-3">{children}</div>
  </details>;
}
