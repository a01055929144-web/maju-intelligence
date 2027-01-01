import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth";
import { DesignSample } from "./design-sample";

// 디자인 고정 규칙 견본(docs/design/DESIGN_SYSTEM.md). 관리자만 본다. 데이터는 모두 가짜 예시.
export default async function AdminDesignPage() {
  const session = await getAdminSession();
  if (!session) redirect("/admin/login");
  if (session.role !== "super_admin" || !session.userId) redirect("/admin/login");
  return <DesignSample />;
}
