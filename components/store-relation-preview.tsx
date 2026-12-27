import type { RelationProduct } from "@/lib/store/07-store-relation-home";

// CX-141: 외식업 확인 전 매장 홈 — 전체 상품은 가격 없이 보여 주고, 받은 단가표 주문 가능 여부는 기존 주문 화면을 따른다.
export function StoreRelationPreview({ companyName, products }: { companyName?: string; products: RelationProduct[] }) {
  return <section aria-label="전체 상품 미리보기" className="mx-auto w-full max-w-6xl space-y-3 px-5 py-4">
    <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm font-bold text-amber-950" role="status">
      {companyName || "거래처"}가 매장 정보를 확인 중이에요. 주문은 지금 미리 보낼 수 있어요. 받은 단가표 가격을 확인해 주세요.</p>
    {products.length ? <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {products.map((product, index) => <li className="rounded-lg border border-slate-200 bg-white p-3" key={`${product.name}-${index}`}>
        <p className="break-words text-sm font-black text-slate-950">{product.name}</p>
        <p className="mt-1 text-xs font-semibold text-slate-600">{[product.category, product.spec, product.unit].filter(Boolean).join(" · ")}</p>
      </li>)}
    </ul> : <p className="rounded-lg border border-dashed border-slate-300 bg-white p-4 text-sm font-semibold text-slate-600">전체 상품은 준비 중이에요. 받은 단가표 가격은 아래에서 확인할 수 있어요.</p>}
  </section>;
}
