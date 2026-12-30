export const orderSteps = [
  { key: "product", label: "상품", href: "/revenue/products", action: "상품 등록하기" },
  { key: "customer", label: "거래처", href: "/customers/import?type=customer-master", action: "거래처 등록하기" },
  { key: "territory", label: "배송 권역", href: "/dashboard/settings/routes", action: "배송 권역 설정하기" },
  { key: "sheet", label: "단가표", href: "/revenue/pricing/documents", action: "단가표 작성하기" },
  { key: "link", label: "매장 링크", href: "/revenue/pricing/links", action: "매장 링크 확인하기" },
  { key: "order", label: "첫 주문", href: "/orders", action: "주문 내역 확인하기" },
] as const;

export type OrderReadiness = Record<typeof orderSteps[number]["key"], boolean | null> & { companySalesLink?: "ready" | "blocked"; firstOrderId?: string; unpricedCount?: number | null };

export function firstOrderProgress(status: OrderReadiness) {
  const completed = orderSteps.filter(step => status[step.key] === true).length;
  const next = orderSteps.find(step => status[step.key] !== true);
  return { completed, next };
}
