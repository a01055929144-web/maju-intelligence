import type { CrmStage } from "@/domains/crm";
import type { listAdminStoreInquiries } from "./inquiry-pipeline";

type Inquiry = NonNullable<Awaited<ReturnType<typeof listAdminStoreInquiries>>>[number];

function stageOf(status: string): CrmStage["group"] {
  switch (status) {
    case "신규": return "new";
    case "연락함": return "in_progress";
    case "종료": return "done";
    default: throw new Error("문의 단계를 확인할 수 없습니다.");
  }
}

// 관리자 화면의 목록·상세에 동일한 표시 필드만 전달한다.
export function adminInquiryPreview(row: Inquiry) {
  const redact = (text: string) => text.replace(/\d(?:[ .()-]*\d){7,}/g, "번호 가림");
  return {
    id: row.id,
    companyId: row.companyId,
    company: redact(row.company),
    store: redact(row.store),
    interest: redact(row.interest),
    phone: /^\d{3}-\*{4}-\d{4}$/.test(row.phone) ? row.phone : "번호 가림",
    status: row.status,
    stage: stageOf(row.status),
    elapsed: row.elapsed,
  };
}
