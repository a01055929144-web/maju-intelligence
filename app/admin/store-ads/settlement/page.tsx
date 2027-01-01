import { redirect } from "next/navigation";
import { requireAdminSession } from "@/lib/auth";

export default async function StoreAdsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const { from, to } = await searchParams;
  const session = await requireAdminSession();
  if (!session || session.role !== "super_admin" || !session.userId) redirect("/admin/login");
  const query = new URLSearchParams({ tab: "settlement" });
  if (typeof from === "string") query.set("from", from);
  if (typeof to === "string") query.set("to", to);
  redirect("/admin/partners?" + query);
}
