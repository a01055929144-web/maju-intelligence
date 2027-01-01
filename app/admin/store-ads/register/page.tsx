import { redirect } from "next/navigation";
import { requireAdminSession } from "@/lib/auth";

export default async function Legacy() {
  const session = await requireAdminSession();
  if (session?.role !== "super_admin" || !session.userId) redirect("/admin/login");
  redirect("/admin/partners?tab=register&action=register");
}
