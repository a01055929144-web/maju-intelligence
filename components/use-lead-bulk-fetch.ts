"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { runLeadBulkBatches, type LeadBulkAction, type LeadBulkJob } from "@/domains/lead/bulk-enrichment";

/**
 * 12/25 대표(CX-LB1): 표에서 고른 리드의 외부 정보와 인스타 후보를 한 번에 불러온다.
 * 서버의 기존 일괄 작업(/api/leads/bulk-enrichment)을 그대로 쓴다 — 50곳씩 작업을 만들고 끝날 때까지 1초마다 확인,
 * 멈춘 것처럼 보이면 resume을 보낸다. 외부 정보가 끝나면 같은 리드로 인스타 후보를 이어서 돈다.
 */
export type LeadBulkFetchStep = { action: LeadBulkAction; failed: number; processed: number; succeeded: number; total: number };
export type LeadBulkFetchState = {
  error: string;
  status: "idle" | "running" | "done" | "cancelled";
  steps: LeadBulkFetchStep[];
};

const STEP_ACTIONS: LeadBulkAction[] = ["external_info", "instagram_candidates"];

async function readJob(response: Response): Promise<LeadBulkJob> {
  const payload = await response.json().catch(() => null) as (LeadBulkJob & { message?: string }) | null;
  if (!response.ok || !payload) throw new Error(payload?.message || "일괄 불러오기를 처리하지 못했습니다.");
  return payload;
}

function companyQuery() {
  if (typeof window === "undefined") return "";
  const companyId = new URLSearchParams(window.location.search).get("companyId");
  return companyId ? companyId : "";
}

async function postJob(body: Record<string, unknown>) {
  const companyId = companyQuery();
  return readJob(await fetch("/api/leads/bulk-enrichment", {
    body: JSON.stringify(companyId ? { ...body, companyId } : body), headers: { "Content-Type": "application/json" }, method: "POST"
  }));
}

async function getJob(jobId: string) {
  const companyId = companyQuery();
  const query = new URLSearchParams({ jobId });
  if (companyId) query.set("companyId", companyId);
  return readJob(await fetch(`/api/leads/bulk-enrichment?${query}`, { cache: "no-store" }));
}

const isTerminal = (job: LeadBulkJob) => job.status === "completed" || job.status === "cancelled" || job.status === "failed";

export function useLeadBulkFetch(onFinished?: () => void) {
  const [state, setState] = useState<LeadBulkFetchState>({ error: "", status: "idle", steps: [] });
  const tokenRef = useRef(0);
  const jobRef = useRef<string | null>(null);
  useEffect(() => () => { tokenRef.current += 1; }, []);

  const start = useCallback(async (leadIds: string[]) => {
    if (!leadIds.length) return;
    const token = tokenRef.current + 1;
    tokenRef.current = token;
    const steps: LeadBulkFetchStep[] = STEP_ACTIONS.map((action) => ({ action, failed: 0, processed: 0, succeeded: 0, total: leadIds.length }));
    const publish = (status: LeadBulkFetchState["status"], error = "") => setState({ error, status, steps: steps.map((step) => ({ ...step })) });
    publish("running");
    try {
      for (const step of steps) {
        const finished = await runLeadBulkBatches(leadIds, async (batchIds) => {
          const before = { failed: step.failed, succeeded: step.succeeded };
          let job = await postJob({ action: step.action, idempotencyKey: crypto.randomUUID(), leadIds: batchIds, operation: "start" });
          jobRef.current = job.id;
          let unchanged = 0;
          let previousRemaining = -1;
          while (!isTerminal(job)) {
            await new Promise((resolve) => window.setTimeout(resolve, 1_000));
            if (tokenRef.current !== token) return false;
            job = await getJob(job.id);
            step.succeeded = before.succeeded + job.succeededItems;
            step.failed = before.failed + job.failedItems;
            step.processed = step.succeeded + step.failed;
            publish("running");
            unchanged = job.remainingItems === previousRemaining ? unchanged + 1 : 0;
            previousRemaining = job.remainingItems;
            if (unchanged >= 4) { await postJob({ jobId: job.id, operation: "resume" }); unchanged = 0; }
          }
          step.succeeded = before.succeeded + job.succeededItems;
          step.failed = before.failed + job.failedItems;
          step.processed = step.succeeded + step.failed;
          publish("running");
          if (job.status === "failed") throw new Error(/cap/i.test(job.errorCode || "") ? "오늘 불러올 수 있는 양을 모두 썼습니다. 내일 다시 시도해 주세요." : job.errorCode || "일괄 불러오기를 완료하지 못했습니다.");
          return job.status === "completed";
        });
        if (!finished) { if (tokenRef.current === token) publish("cancelled"); return; }
      }
      publish("done");
      onFinished?.();
    } catch (error) {
      if (tokenRef.current === token) publish("done", error instanceof Error ? error.message : "일괄 불러오기를 완료하지 못했습니다.");
      onFinished?.();
    } finally {
      jobRef.current = null;
    }
  }, [onFinished]);

  const cancel = useCallback(async () => {
    const jobId = jobRef.current;
    tokenRef.current += 1;
    setState((current) => ({ ...current, status: "cancelled" }));
    if (jobId) await postJob({ jobId, operation: "cancel" }).catch(() => null);
    onFinished?.();
  }, [onFinished]);

  const reset = useCallback(() => setState({ error: "", status: "idle", steps: [] }), []);

  return { cancel, reset, start, state };
}
