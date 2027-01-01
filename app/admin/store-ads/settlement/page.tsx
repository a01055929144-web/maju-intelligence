import { redirect } from "next/navigation";
import { requireAdminSession } from "@/lib/auth";

export default async function StoreAdsPage({ searchParams }: { searchParams: Promise<{ from?: string | string[]; to?: string | string[]; companyId?: string | string[]; outcome?: string | string[] }> }) {
  const params = await searchParams;
  const session = await requireAdminSession();
  if (!session || session.role !== "super_admin" || !session.userId) redirect("/admin/login");
  const query = new URLSearchParams({ tab: "settlement" });
  for (const key of ["from", "to", "companyId", "outcome"] as const) {
    const value = params[key];
    if (typeof value === "string") query.set(key, value);
  }
  redirect("/admin/partners?" + query);
}
