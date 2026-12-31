import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth";
import { fields, getRegionBoard } from "@/application/admin/region-board";
import { AdminPageHeader } from "../admin-page-header";
import { RegionTables } from "./region-tables";

export default async function RegionsPage() {
  const session = await getAdminSession();
  if (!session) redirect("/admin/login");
  const board = await getRegionBoard();
  if (!board) redirect("/admin/login");

  return <main className="min-h-screen maju-app-bg">
    <AdminPageHeader active="regions" session={session} title="영업지역" subtitle="고객사별 영업 지역과 제휴 가능한 분야를 확인합니다." />
    <div className="mx-auto max-w-7xl px-4 py-4">
      <RegionTables fields={fields} board={board} loadFailed={board.coverageState === "error"} partnerState={board.partnerState} />
    </div>
  </main>;
}
