import { canConfirmStoreOrder } from "./store-order-status";

/** X4·X5: 주문 상세 맨 위 "다음 할 일" 버튼 하나(확인 → 출고 준비로 → 배송 출발 → 완료)와 상태 색. */
export type NextAction = { kind: "review" | "confirm" | "fulfillment" | "none"; label: string; hint: string };

export function nextOrderAction(order: { status: string; storeAccountId: string | null }, can: { confirm: boolean; fulfillment: boolean }): NextAction {
  if (canConfirmStoreOrder(order.status)) {
    if (!can.confirm) return { kind: "none", label: "", hint: "확인은 대표·관리자가 합니다." };
    return order.storeAccountId
      ? { kind: "review", label: "거래처 확인", hint: "처음 거래하는 매장입니다. 같은 거래처가 있는지 확인한 뒤 주문을 확인하세요." }
      : { kind: "confirm", label: "확인", hint: "내용을 확인하면 출고 준비로 넘어갑니다." };
  }
  if (order.status === "received") return can.fulfillment && can.confirm
    ? { kind: "fulfillment", label: "출고 준비로 이동", hint: "출고 준비·인쇄를 마치면 배송 출발을 누르세요. 전표는 출고 확정 때 만들어집니다." }
    : { kind: "none", label: "", hint: "확인된 주문입니다. 전표는 출고 확정 때 만들어집니다." };
  if (order.status === "in_delivery") return { kind: "none", label: "", hint: "배송 완료는 기사 화면에서 코스·증빙과 함께 처리합니다." };
  if (order.status === "delivered") return { kind: "none", label: "", hint: "배송이 완료된 주문입니다." };
  return { kind: "none", label: "", hint: order.status === "cancelled" ? "취소된 주문입니다." : "" };
}

/** 상태 색 통일(목록·상세·요약 같은 색). 색만 믿지 않도록 글자도 항상 함께 보인다. */
export function storeOrderStatusTone(status: string): string {
  switch (status) {
    case "submitted": return "bg-amber-100 text-amber-900";
    case "received": return "bg-sky-100 text-sky-900";
    case "in_delivery": return "bg-violet-100 text-violet-900";
    case "delivered": return "bg-emerald-100 text-emerald-900";
    default: return "bg-slate-200 text-slate-700";
  }
}
