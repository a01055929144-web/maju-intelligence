import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth";
import { AdminPageHeader } from "../../admin-page-header";
import { MissingLocations } from "./missing-locations";

export default async function MissingLocationsPage() {
  const session = await getAdminSession();
  if (!session) redirect("/admin/login");

  return (
    <main className="min-h-screen maju-app-bg">
      <AdminPageHeader active="system" badge="관리자" session={session} title="위치 못 찾은 리드" subtitle="회사를 선택해 주소를 확인하세요." />
      <MissingLocations />
    </main>
  );
}
