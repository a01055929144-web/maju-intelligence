import type { ReactNode } from "react";

/** 주문 화면 머리줄: 왼쪽 탭(받은 단가표 | 전체 상품), 오른쪽 배송일·마감 안내를 한 줄로(좁으면 줄바꿈). 내용 문구는 그대로 두고 배치만 한다. */
export function StorefrontOrderHeader({ tabs, delivery }: { tabs?: ReactNode; delivery: ReactNode }) {
  return <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2" data-testid="storefront-order-header">
    <div className="min-w-0">{tabs}</div>
    <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-sm">{delivery}</div>
  </div>;
}
