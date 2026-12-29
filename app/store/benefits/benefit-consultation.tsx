"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useStoreBenefits, type StoreBenefitPlacement } from "@/components/store/store-benefit-slot";

export function BenefitList(props: StoreBenefitPlacement) {
  const { companyId, storeAccountId } = props;
  const items = useStoreBenefits(props);
  if (!items.length) return <p role="status">현재 표시할 혜택이 없습니다.</p>;
  return (
    <ul className="space-y-3">
      {items.map(item => (
        <li className="rounded-lg border bg-white p-4" key={item.id}>
          <p className="flex items-center gap-2 break-all text-sm text-slate-600">
            <span className="shrink-0 rounded-md bg-slate-200 px-1 text-xs font-semibold">광고</span>
            {item.partnerLabel}
          </p>
          <h2 className="my-3 break-words font-semibold">{item.title}</h2>
          <BenefitConsultation key={`${companyId}:${storeAccountId}:${item.id}`}
            companyId={companyId} storeAccountId={storeAccountId} benefitId={item.id} />
        </li>
      ))}
    </ul>
  );
}

export function BenefitConsultation({ companyId, storeAccountId, benefitId }: {
  companyId: string; storeAccountId: string; benefitId: string;
}) {
  const [state, setState] = useState<"idle" | "confirm" | "sending" | "failed" | "done" | "already">("idle");
  const eventKey = useRef("");
  const sending = useRef(false);

  async function submit() {
    if (sending.current) return;
    sending.current = true;
    setState("sending");
    try {
      eventKey.current ||= crypto.randomUUID();
      const response = await fetch("/api/store/benefits", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyId, storeAccountId, benefitId, kind: "consultation", eventKey: eventKey.current }),
      });
      const result = await response.json();
      if (!response.ok || result?.ok !== true) throw new Error();
      setState(result.already ? "already" : "done");
    } catch {
      setState("failed");
    } finally {
      sending.current = false;
    }
  }

  return (
    <div className="space-y-2">
      <p role="status" className="text-sm text-slate-700">
        {state === "done" && "상담 신청 완료"}
        {state === "already" && "이미 신청함"}
        {state === "failed" && "신청 결과를 확인하지 못했습니다. 다시 시도해 주세요."}
      </p>
      {state === "idle" || state === "done" ? (
        <Button type="button" variant="outline" size="touch" onClick={() => setState(state === "done" ? "already" : "confirm")}>상담 신청</Button>
      ) : state !== "already" && (
        <>
          <p className="text-sm">현재 매장으로 이 혜택의 상담을 신청할까요?</p>
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="touch" disabled={state === "sending"} onClick={() => setState("idle")}>취소</Button>
            <Button type="button" variant="outline" size="touch" disabled={state === "sending"} onClick={submit}>
              {state === "sending" ? "신청 중" : state === "failed" ? "다시 시도" : "신청 확인"}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
