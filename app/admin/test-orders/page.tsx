import { redirect } from "next/navigation";
import { AdminPageHeader } from "../admin-page-header";
import { AdminTestOrderDelete } from "@/components/admin-test-order-delete";
import { getAdminSession } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { supabaseRequest } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function AdminTestOrdersPage() {
  const session = await getAdminSession();
  if (!session) redirect("/admin/login");
  if (session.role !== "super_admin") redirect("/admin");
  const companies = (await supabaseRequest<Array<{ id: string; name: string }>>("companies?select=id,name&order=name.asc&limit=1000").catch(() => []))
    .filter((company) => isFeatureEnabled("ADMIN_TEST_ORDER_DELETE", company.id));
  if (!companies.length) redirect("/admin");
  return <main className="min-h-screen maju-app-bg">
    <AdminPageHeader active="system" badge="CX-163" session={session} subtitle="테스트로 만든 주문을 지웁니다. 지운 주문은 되돌릴 수 없습니다" title="테스트 주문 삭제" />
    <section className="mx-auto max-w-7xl space-y-4 px-4 py-4"><AdminTestOrderDelete companies={companies} /></section>
  </main>;
}
