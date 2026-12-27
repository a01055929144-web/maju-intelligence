"use client";

import { Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLeadBulkFetch, type LeadBulkFetchStep } from "@/components/use-lead-bulk-fetch";

/** 한 번에 받는 최대 리드 수. 무료 요금제 10초 제한과 네이버·카카오 하루 호출 한도 때문에 나눠 처리한다. */
export const LEAD_BULK_FETCH_MAX = 200;

const STEP_LABEL: Record<LeadBulkFetchStep["action"], string> = {
  external_info: "외부 정보",
  instagram_candidates: "인스타 후보",
  place_links: "지도 링크"
};

/**
 * 12/25 대표(CX-LB1): 리드 표에서 체크한 곳의 [외부 정보 + 인스타 후보]를 상세에 들어가지 않고 한 번에 불러온다.
 * 인스타는 상호·구가 맞는 확실한 후보가 하나일 때만 자동 저장되고, 나머지는 상세에서 후보를 골라 저장한다.
 */
export function LeadBulkFetchControl({ leadIds, onFinished }: { leadIds: string[]; onFinished: () => void }) {
  const { cancel, reset, start, state } = useLeadBulkFetch(onFinished);
  const tooMany = leadIds.length > LEAD_BULK_FETCH_MAX;
  const running = state.status === "running";
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {!running ? (
        <Button
          disabled={!leadIds.length || tooMany}
          onClick={() => { reset(); void start(leadIds); }}
          title={tooMany ? `한 번에 ${LEAD_BULK_FETCH_MAX}곳까지 불러올 수 있습니다.` : "외부 정보(카카오)와 인스타 후보(네이버 검색)를 함께 불러옵니다."}
          type="button"
          variant="outline"
        >
          <Download className="h-3.5 w-3.5" />
          {tooMany ? `${LEAD_BULK_FETCH_MAX}곳까지 선택` : `선택 ${leadIds.length.toLocaleString()}곳 정보 불러오기`}
        </Button>
      ) : null}
      {state.status !== "idle" ? (
        <span className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-600" role="status">
          {running ? <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-700" /> : null}
          {state.steps.map((step) => (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 tabular-nums" key={step.action}>
              {STEP_LABEL[step.action]} {step.processed}/{step.total}{step.failed ? ` · 실패 ${step.failed}` : ""}
            </span>
          ))}
          {state.status === "done" && !state.error ? <span className="text-teal-700">완료 · 인스타는 확실한 곳만 저장, 나머지는 상세에서 후보 확인</span> : null}
          {state.status === "cancelled" ? <span>멈춤</span> : null}
          {state.error ? <span className="text-rose-700" role="alert">{state.error}</span> : null}
          {running ? <Button onClick={() => void cancel()} type="button" variant="outline">멈춤</Button> : null}
        </span>
      ) : null}
    </span>
  );
}
