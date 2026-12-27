import type { ConfirmOptions } from "@/components/ui/confirm-dialog";

type DeleteResult = { message?: string; deletable?: number; hideOnly?: number };

/**
 * CC-24 상품 삭제(상품관리·매입가 업로드 공용): 먼저 숫자만 세어 확인받고, 동의하면 지운다.
 * 안 쓴 상품은 완전 삭제, 문서·매입 기록에 쓴 상품은 숨김. 취소하면 null을 돌려준다.
 */
export async function confirmAndDeleteProducts(companyId: string, ids: readonly string[], confirm: (options: ConfirmOptions) => Promise<boolean>) {
  const call = async (apply: boolean) => {
    const response = await fetch("/api/product-catalog", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "delete-products", companyId, ids, apply }) });
    const result = await response.json().catch(() => ({})) as DeleteResult;
    if (!response.ok) throw new Error(result.message || "상품을 처리하지 못했습니다.");
    return { deletable: result.deletable ?? 0, hideOnly: result.hideOnly ?? 0 };
  };
  const { deletable, hideOnly } = await call(false);
  if (!await confirm({ title: "선택한 상품 삭제", body: `${deletable}개 완전 삭제 · ${hideOnly}개 숨김\n\n완전 삭제는 되돌릴 수 없습니다(매입가·마진·행사 연결도 함께 지워짐). 주문·문서·재고·매입 기록·계약 단가에 쓰인 상품은 지우지 않고 숨기며, 상품관리의 판매중지·숨김 필터에서 되살릴 수 있습니다. 이미 발행한 문서는 그대로입니다.`, confirmLabel: "삭제" })) return null;
  const done = await call(true);
  return `${done.deletable}개 완전 삭제 · ${done.hideOnly}개 숨김(문서·매입 기록에 쓰여 보관 — 가격·문서·주문 화면에서 안 보임)`;
}
