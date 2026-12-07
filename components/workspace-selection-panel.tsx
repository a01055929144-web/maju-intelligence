"use client";

import { useState } from "react";
import { ArrowRight, Building2, Loader2, UserRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClass } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { fetchWithTimeout } from "@/lib/fetch-with-timeout";
import { CORE_HOME_HREF } from "@/lib/feature-modules";
import type { CustomerWorkspaceSummary } from "@/lib/store";
import { normalizeWorkspaceRole, workspaceRoleLabels, workspaceTypeLabels } from "@/lib/workspace";

type WorkspaceSelectionPanelProps = {
  currentCompanyId?: string;
  workspaces: CustomerWorkspaceSummary[];
};

export function WorkspaceSelectionPanel({ currentCompanyId, workspaces }: WorkspaceSelectionPanelProps) {
  const [workspaceList, setWorkspaceList] = useState(workspaces);
  const [pendingCompanyId, setPendingCompanyId] = useState("");
  const [leavingCompanyId, setLeavingCompanyId] = useState("");
  const [error, setError] = useState("");
  const { confirm, confirmDialog } = useConfirm();
  const busy = Boolean(pendingCompanyId || leavingCompanyId);

  async function selectWorkspace(companyId: string) {
    setPendingCompanyId(companyId);
    setError("");
    try {
      const response = await fetchWithTimeout(
        "/api/customer/workspaces",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ companyId })
        },
        12000
      );
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { message?: string } | null;
        setError(data?.message || "워크스페이스를 전환하지 못했습니다.");
        return;
      }
      window.location.href = CORE_HOME_HREF;
    } catch (error) {
      setError(error instanceof Error ? error.message : "워크스페이스를 전환하지 못했습니다.");
    } finally {
      setPendingCompanyId("");
    }
  }

  async function leaveWorkspace(workspace: CustomerWorkspaceSummary) {
    const isPersonal = workspace.workspaceType === "personal";
    const confirmed = await confirm({ title: "워크스페이스 나가기", body: `"${workspace.companyName}" 워크스페이스에서 나가시겠습니까?\n${
        isPersonal ? "개인 워크스페이스라 나가면 관련 데이터도 함께 삭제됩니다." : "다시 들어오려면 관리자의 재초대가 필요합니다."
      }\n되돌릴 수 없습니다.`, confirmLabel: "나가기", tone: "danger" });
    if (!confirmed) return;

    setLeavingCompanyId(workspace.companyId);
    setError("");
    try {
      const response = await fetchWithTimeout(
        "/api/customer/workspaces",
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ companyId: workspace.companyId })
        },
        12000
      );
      const payload = (await response.json().catch(() => null)) as { message?: string; switchedTo?: string } | null;

      if (!response.ok) {
        setError(payload?.message || "워크스페이스 나가기에 실패했습니다.");
        return;
      }

      if (workspace.companyId === currentCompanyId) {
        // 지금 쓰던 워크스페이스를 나갔습니다. 서버가 남은 워크스페이스로 세션을 전환해줬으면
        // 대시보드로, 남은 워크스페이스가 없으면 로그인 화면으로 이동합니다.
        window.location.href = payload?.switchedTo ? CORE_HOME_HREF : "/dashboard/login";
        return;
      }
      setWorkspaceList((current) => current.filter((item) => item.companyId !== workspace.companyId));
    } catch (error) {
      setError(error instanceof Error ? error.message : "워크스페이스 나가기에 실패했습니다.");
    } finally {
      setLeavingCompanyId("");
    }
  }

  return (
    <div aria-busy={busy}>
      {error ? <p className="m-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-bold text-rose-700" role="alert">{error}</p> : null}
      <div className="divide-y divide-slate-200">
        {workspaceList.map((workspace) => {
          const isPersonal = workspace.workspaceType === "personal";
          const isCurrent = workspace.companyId === currentCompanyId;
          return (
            <div
              key={workspace.companyId}
              className={`grid gap-3 px-4 py-4 transition sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center ${
                isCurrent ? "bg-teal-50/70" : "bg-white hover:bg-slate-50"
              }`}
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg ${isPersonal ? "bg-teal-50 text-teal-700" : "bg-teal-50 text-teal-700"}`}>
                  {isPersonal ? <UserRound className="h-5 w-5" /> : <Building2 className="h-5 w-5" />}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-black text-slate-950">{workspace.companyName}</p>
                    {isCurrent ? <Badge className="bg-primary text-primary-foreground">현재</Badge> : null}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs font-bold text-slate-500">
                    <span>{workspaceTypeLabels[workspace.workspaceType]}</span>
                    <span className="text-slate-300">/</span>
                    <span>{workspaceRoleLabels[normalizeWorkspaceRole(workspace.role)]}</span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 sm:flex-col sm:items-stretch">
                {/* 12/8: 로그인 직후 현재 회사가 이미 정해져 있어 "사용 중"으로 막히면 들어갈 길이 없었다 → 바로 대시보드로. */}
                {isCurrent ? <a aria-disabled={busy || undefined} className={buttonClass({ size: "sm", className: `min-h-11 w-full sm:min-h-9 sm:w-auto ${busy ? "pointer-events-none opacity-50" : ""}` })} href={CORE_HOME_HREF}>
                  이 작업공간으로 계속<ArrowRight className="h-4 w-4" />
                </a> : <Button className="min-h-11 w-full sm:min-h-9 sm:w-auto" disabled={busy} onClick={() => selectWorkspace(workspace.companyId)} size="sm">
                  {pendingCompanyId === workspace.companyId ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  {pendingCompanyId === workspace.companyId ? "전환하는 중" : "이 작업공간 열기"}
                  {pendingCompanyId !== workspace.companyId ? <ArrowRight className="h-4 w-4" /> : null}
                </Button>}
                <button
                  className="min-h-11 rounded-md px-3 text-xs font-bold text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-8"
                  disabled={busy}
                  onClick={() => leaveWorkspace(workspace)}
                  type="button"
                >
                  {leavingCompanyId === workspace.companyId ? (
                    <span className="inline-flex items-center gap-1.5"><Loader2 className="h-3.5 w-3.5 animate-spin" />나가는 중</span>
                  ) : "나가기"}
                </button>
              </div>
            </div>
          );
        })}
      </div>
      {confirmDialog}
    </div>
  );
}
