import { redirect } from "next/navigation";
import { UserRound } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { WorkspaceSelectionPanel } from "@/components/workspace-selection-panel";
import { getCustomerSession } from "@/lib/auth";
import { getCustomerWorkspaces } from "@/lib/store";
import { CORE_HOME_HREF } from "@/lib/feature-modules";
import { resolveDisplayName } from "@/lib/display-name";

export default async function WorkspacesPage() {
  const session = await getCustomerSession();
  if (!session) redirect("/dashboard/login");

  const workspaces = await getCustomerWorkspaces({ email: session.email, userId: session.userId });
  if (workspaces.length <= 1) redirect(CORE_HOME_HREF);

  // 12/8 대표: 글은 줄이고 아이콘으로. 회사 이름·역할·버튼만 남긴다.
  return (
    <main className="min-h-screen bg-[#eef1f4] px-4 py-5 sm:px-6 sm:py-8">
      <div className="mx-auto flex min-h-[calc(100vh-48px)] w-full max-w-xl flex-col justify-center">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h1 className="text-2xl font-bold tracking-[-0.04em] text-slate-950">회사 선택</h1>
          <span className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-slate-600">
            <UserRound aria-hidden className="h-4 w-4 shrink-0 text-teal-700" />
            <span className="truncate">{resolveDisplayName({ loginId: session.loginId, name: session.name })}</span>
          </span>
        </div>
        <Card className="overflow-hidden">
          <CardContent className="p-0">
            <WorkspaceSelectionPanel currentCompanyId={session.companyId} workspaces={workspaces} />
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
