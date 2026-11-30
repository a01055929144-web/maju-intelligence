"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, ExternalLink, FileVideo, ImageIcon, Loader2, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { LoadingPositionGallery } from "@/components/loading-position-gallery";
import { fetchWithTimeout } from "@/lib/fetch-with-timeout";
import { formatUploadSizeMb, MAX_UPLOAD_SIZE_BYTES } from "@/lib/upload-limits";

type AttachmentItem = {
  id: string;
  attachmentType: string;
  createdAt: string;
  fileUrl: string;
  mimeType: string;
  title: string;
};

const slots = [
  { accept: "image/*,.pdf", description: "사업자 정보 원본", key: "business_license", label: "사업자등록증", recommended: false, required: true },
  { accept: "image/*", description: "매장 외관과 간판 확인", key: "store_sign", label: "간판 사진", recommended: false, required: false },
  { accept: "image/*,.pdf", description: "계약서 원본 또는 사본", key: "contract", label: "계약서", recommended: false, required: false },
  { accept: "image/*,.pdf", description: "필요 시 마스킹 후 보관", key: "identity_document", label: "신분증", recommended: false, required: false },
  { accept: "image/*,.pdf", description: "정산 계좌 확인", key: "bank_account", label: "통장사본", recommended: true, required: false },
  { accept: "image/*,video/*", description: "후문, 냉장고, 적치 위치", key: "loading_position", label: "배송 적치 위치", recommended: true, required: false }
];

export function CustomerAttachmentUploadPanel({ customerId, customerName }: { customerId: string; customerName: string }) {
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [loadState, setLoadState] = useState<"idle" | "loading" | "ready" | "error">("idle");

  async function loadAttachments() {
    setLoadState("loading");
    const params = new URLSearchParams({ customerId });
    const companyId = getCurrentCompanyId();
    if (companyId) params.set("companyId", companyId);
    const response = await fetchWithTimeout(`/api/customer-operations?${params.toString()}`, { cache: "no-store" }, 12000).catch(() => null);
    if (!response?.ok) {
      setLoadState("error");
      return;
    }

    const payload = (await response.json().catch(() => null)) as { attachments?: AttachmentItem[] } | null;
    setAttachments(payload?.attachments || []);
    setLoadState("ready");
  }

  useEffect(() => {
    loadAttachments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerId]);

  const hasBusinessLicense = attachments.some((item) => item.attachmentType === "business_license");
  const requiredCount = slots.filter((slot) => slot.required).length;
  const completedSlotCount = slots.filter((slot) => attachments.some((item) => item.attachmentType === slot.key)).length;
  const loadingPositionCount = attachments.filter((item) => item.attachmentType === "loading_position").length;
  const missingRequiredSlots = slots.filter((slot) => slot.required && !attachments.some((item) => item.attachmentType === slot.key));
  const missingRecommendedSlots = slots.filter((slot) => slot.recommended && !attachments.some((item) => item.attachmentType === slot.key));
  const orderedSlots = [...slots].sort((a, b) => {
    const priority = (slot: (typeof slots)[number]) => {
      const missing = !attachments.some((item) => item.attachmentType === slot.key);
      if (missing && slot.required) return 0;
      if (missing && slot.recommended) return 1;
      if (missing) return 2;
      return 3;
    };
    return priority(a) - priority(b);
  });

  return (
    <div className="rounded-md border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
        <div>
          <p className="text-sm font-black text-slate-950">{customerName} 첨부자료</p>
          <p className="mt-1 text-xs font-semibold leading-5 text-slate-500">누락 자료를 업로드하면 즉시 거래처 원장에 연결됩니다.</p>
        </div>
        <Badge className={hasBusinessLicense ? "w-fit bg-teal-700 text-white" : "w-fit bg-amber-100 text-amber-800"}>
          필수 {hasBusinessLicense ? requiredCount : 0}/{requiredCount}
        </Badge>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-black text-slate-600">
        <span className="rounded-md bg-slate-100 px-2.5 py-1.5">첨부 {completedSlotCount}/{slots.length}</span>
        <span className="rounded-md bg-slate-100 px-2.5 py-1.5">파일 {attachments.length.toLocaleString()}개</span>
        <span className={`rounded-md px-2.5 py-1.5 ${loadingPositionCount ? "bg-teal-50 text-teal-800" : "bg-amber-50 text-amber-800"}`}>
          적재위치 {loadingPositionCount ? `${loadingPositionCount.toLocaleString()}개` : "보완 필요"}
        </span>
      </div>

      {loadState === "error" ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
          <span className="flex items-center gap-1.5"><AlertTriangle className="h-3.5 w-3.5" />첨부자료를 불러오지 못해 누락 여부를 확인할 수 없습니다.</span>
          <button className="inline-flex h-8 items-center gap-1 rounded-md bg-white px-2.5 font-black ring-1 ring-inset ring-rose-200" onClick={loadAttachments} type="button">
            <RefreshCw className="h-3.5 w-3.5" /> 다시 확인
          </button>
        </div>
      ) : loadState === "ready" && missingRequiredSlots.length ? (
        <p className="mt-3 flex items-start gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold leading-5 text-amber-800">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> 필수 누락: {missingRequiredSlots.map((slot) => slot.label).join(", ")}을 등록해야 원장 서류가 완료됩니다.
        </p>
      ) : loadState === "ready" && missingRecommendedSlots.length ? (
        <p className="mt-3 flex items-start gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-bold leading-5 text-blue-800">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> 운영 보완 권장: {missingRecommendedSlots.map((slot) => slot.label).join(", ")}
        </p>
      ) : loadState === "ready" ? (
        <p className="mt-3 flex items-center gap-1.5 rounded-md border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-bold text-teal-800">
          <CheckCircle2 className="h-3.5 w-3.5" /> 필수 및 운영 권장 첨부자료가 모두 연결됐습니다.
        </p>
      ) : null}

      <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(210px,1fr))] gap-3">
        {orderedSlots.map((slot) => (
          <AttachmentSlot
            accept={slot.accept}
            attachmentType={slot.key}
            customerId={customerId}
            customerName={customerName}
            description={slot.description}
            existingItems={attachments.filter((item) => item.attachmentType === slot.key)}
            key={slot.key}
            label={slot.label}
            loadState={loadState}
            onUploaded={(item) => setAttachments((current) => [item, ...current])}
            required={slot.required}
          />
        ))}
      </div>
    </div>
  );
}

function AttachmentSlot({
  accept,
  attachmentType,
  customerId,
  customerName,
  description,
  existingItems,
  label,
  loadState,
  onUploaded,
  required
}: {
  accept: string;
  attachmentType: string;
  customerId: string;
  customerName: string;
  description: string;
  existingItems: AttachmentItem[];
  label: string;
  loadState: "idle" | "loading" | "ready" | "error";
  onUploaded: (item: AttachmentItem) => void;
  required: boolean;
}) {
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState("");
  const [uploadCount, setUploadCount] = useState(0);
  const [retryFiles, setRetryFiles] = useState<File[]>([]);

  async function uploadFiles(fileList: FileList | File[] | null) {
    const files = Array.from(fileList || []);
    if (!files.length || saveState === "saving") return;

    const oversizedFiles = files.filter((file) => file.size > MAX_UPLOAD_SIZE_BYTES);
    if (oversizedFiles.length) {
      setSaveState("error");
      setErrorMessage(
        oversizedFiles.length === 1
          ? `${oversizedFiles[0].name} 용량이 ${formatUploadSizeMb(oversizedFiles[0].size)}로 최대 50MB를 초과합니다.`
          : `${oversizedFiles.length}개 파일이 최대 50MB를 초과해 업로드할 수 없습니다: ${oversizedFiles.map((file) => file.name).join(", ")}`
      );
      return;
    }

    setErrorMessage("");
    setRetryFiles([]);
    setUploadCount(files.length);
    setSaveState("saving");

    // 2026-08-31 에러 처리/복원력 감사 후속: 예전에는 파일 하나가 실패하면 그 자리에서 멈춰
    // 나머지 파일은 시도조차 하지 않고 조용히 버려졌고, 오류 메시지도 실패한 파일 하나만
    // 언급해 몇 개가 실제로 성공했는지 알 수 없었습니다. 이제 모든 파일을 끝까지 시도하고,
    // 성공/실패 개수와 실패한 파일 이름을 함께 보여줍니다.
    const failedFiles: string[] = [];
    const failedFileObjects: File[] = [];
    let successCount = 0;
    for (const file of files) {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("customerId", customerId);
      formData.append("attachmentType", attachmentType);
      formData.append("title", `${label} - ${customerName}`);
      const companyId = getCurrentCompanyId();
      if (companyId) formData.append("companyId", companyId);

      const response = await fetchWithTimeout("/api/customer-attachments/upload", { method: "POST", body: formData }, 120000).catch(() => null);

      if (!response?.ok) {
        const errorPayload = (await response?.json().catch(() => null)) as { message?: string } | null;
        failedFiles.push(`${file.name}${errorPayload?.message ? ` (${errorPayload.message})` : ""}`);
        failedFileObjects.push(file);
        continue;
      }

      const payload = (await response.json().catch(() => null)) as { attachment?: AttachmentItem } | null;
      if (payload?.attachment) {
        onUploaded(payload.attachment);
        successCount += 1;
      } else {
        failedFiles.push(`${file.name} (원장 연결 응답 없음)`);
        failedFileObjects.push(file);
      }
    }

    if (failedFiles.length) {
      setSaveState("error");
      setRetryFiles(failedFileObjects);
      setErrorMessage(
        successCount
          ? `${successCount}/${files.length}개 업로드 완료, 실패: ${failedFiles.join(", ")} (다시 시도해주세요)`
          : `업로드에 실패했습니다: ${failedFiles.join(", ")}`
      );
      return;
    }

    setSaveState("saved");
    setRetryFiles([]);
  }

  const hasFile = Boolean(existingItems.length);

  return (
    <div className={`grid min-h-[206px] grid-rows-[auto_1fr_auto_auto] rounded-md border p-3 ${required && !hasFile ? "border-amber-200 bg-amber-50" : "border-slate-200 bg-slate-50"}`}>
      <div className="flex min-h-10 items-start justify-between gap-2">
        <p className="min-w-0 text-sm font-black leading-5 text-slate-950">{label}</p>
        <Badge className={`shrink-0 ${required ? (hasFile ? "bg-teal-700 text-white" : "bg-amber-100 text-amber-800") : hasFile ? "bg-teal-700 text-white" : "bg-white text-slate-500"}`}>
          {required ? (hasFile ? "충족" : "필수") : hasFile ? `${existingItems.length}개` : "선택"}
        </Badge>
      </div>

      <div className="min-h-0">
        <p className="min-h-10 text-xs font-semibold leading-5 text-slate-500">{description}</p>
        {existingItems.length && attachmentType === "loading_position" ? (
          <div className="mt-2 max-h-[160px] overflow-y-auto pr-1">
            <LoadingPositionGallery items={existingItems} />
          </div>
        ) : existingItems.length ? (
          <div className="mt-2 max-h-[76px] space-y-1 overflow-y-auto pr-1">
            {existingItems.map((item) => (
              <a
                className="flex items-center gap-2 rounded-md bg-white px-2 py-1.5 ring-1 ring-inset ring-slate-200 transition hover:bg-slate-50"
                href={item.fileUrl || "#"}
                key={item.id}
                rel="noreferrer"
                target="_blank"
              >
                <span className="shrink-0 text-slate-500">
                  {item.mimeType?.startsWith("video") ? <FileVideo className="h-3.5 w-3.5" /> : <ImageIcon className="h-3.5 w-3.5" />}
                </span>
                <p className="min-w-0 flex-1 truncate text-xs font-black text-slate-800">{item.title}</p>
                <ExternalLink className="h-3 w-3 shrink-0 text-slate-400" />
              </a>
            ))}
          </div>
        ) : loadState === "loading" ? (
          <p className="mt-2 rounded-md bg-white px-2 py-1.5 text-xs font-bold text-slate-400 ring-1 ring-inset ring-slate-200">불러오는 중...</p>
        ) : (
          <p className="mt-2 rounded-md bg-white px-2 py-1.5 text-xs font-bold text-slate-400 ring-1 ring-inset ring-slate-200">아직 업로드된 파일 없음</p>
        )}
      </div>

      <label className="mt-3 flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-white text-xs font-black text-slate-700 transition hover:border-slate-300 hover:bg-slate-100 hover:text-slate-950">
        <input
          accept={accept}
          className="sr-only"
          multiple
          onChange={(event) => {
            const files = event.target.files;
            event.target.value = "";
            void uploadFiles(files);
          }}
          type="file"
        />
        {saveState === "saving" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
        {saveState === "saving" ? `${uploadCount.toLocaleString()}개 업로드 중` : "+ 파일 업로드"}
      </label>
      {saveState === "saved" ? (
        <p className="mt-1.5 flex items-center gap-1 text-[11px] font-bold text-slate-700">
          <CheckCircle2 className="h-3 w-3" />
          {uploadCount.toLocaleString()}개 업로드 완료
        </p>
      ) : <span className="mt-1.5 h-[16px]" aria-hidden="true" />}
      {saveState === "error" ? (
        <div className="mt-1.5 space-y-1.5">
          <p className="text-[11px] font-bold text-rose-600">{errorMessage}</p>
          {retryFiles.length ? (
            <button
              className="inline-flex min-h-9 items-center gap-1 rounded-md border border-rose-200 bg-white px-2.5 text-[11px] font-black text-rose-700 hover:bg-rose-50"
              onClick={() => void uploadFiles(retryFiles)}
              type="button"
            >
              <RefreshCw className="h-3 w-3" /> 실패 {retryFiles.length.toLocaleString()}개만 다시 시도
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function getCurrentCompanyId() {
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.search).get("companyId") || "";
}
