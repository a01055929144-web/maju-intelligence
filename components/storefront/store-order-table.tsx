"use client";

import type { ReactNode } from "react";
import { formatWon } from "@/domains/shared/money";
import { storeLineInclusive, storePriceView } from "../../domains/order/store-price-display";
import { publicSalesPriceDirection, type SalesPriceDirection } from "@/domains/pricing/storefront-price-direction";
import { hasOrderQuantityPrecision } from "@/domains/order/quantity-step";
import { Badge } from "../ui/badge";
import { CommonDataTable, type CommonTableColumn } from "../common-data-table";
import { Button } from "@/components/ui/button";

const won = formatWon;

/** 표가 읽는 품목 칸만 적은 모양. 주문 화면의 Product가 그대로 들어온다. */
export type OrderTableProduct = {
  key: string; productId: string; promotionId: string | null; name: string; brand: string; spec: string; unit: string;
  salesPriceDirection?: SalesPriceDirection; priceEffectiveDate?: string; badge: string; documentKind?: "sheet" | "quote"; taxType: "taxable" | "exempt"; unitPrice: number | null;
  priceIncludesTax: boolean; isMarketPrice: boolean; recentDispatchPrice: number | null; recentDispatchDate: string | null;
  productCutoff?: unknown;
};
export type OrderTablePreference = { isFavorite: boolean; isHidden: boolean };

/** CC29-04: 과세/면세·부가세를 단가 아래 작은 글씨 대신 칸으로. 인쇄·엑셀도 같은 칸을 쓴다(표 설정의 보이는 칸 그대로). */
export const taxKindLabel = (line: Pick<OrderTableProduct, "taxType">) => (line.taxType === "exempt" ? "면세" : "과세");
export const vatBasisLabel = (line: Pick<OrderTableProduct, "taxType" | "priceIncludesTax">) => (line.taxType === "exempt" ? "-" : line.priceIncludesTax ? "포함" : "별도");

export function StoreOrderTable<T extends OrderTableProduct>({ rows, companyName, cart, busy, pricesVisible, catalogMode, preferences, marketNotice, onQuantity, onPreference, quantityStepperEnabled, settingsKey, promotionInfo, productCutoffLabel, recentOrderDate }: {
  rows: T[];
  companyName: string;
  cart: Record<string, number>;
  busy: boolean;
  pricesVisible: boolean;
  catalogMode: boolean;
  preferences: Map<string, OrderTablePreference>;
  marketNotice: string;
  onQuantity: (line: T, value: number | null) => void;
  onPreference: (id: string, key: "isFavorite" | "isHidden") => Promise<void>;
  quantityStepperEnabled: boolean;
  settingsKey: string;
  promotionInfo?: (line: T) => ReactNode;
  productCutoffLabel: (line: T) => string;
  recentOrderDate?: (line: T) => string | null;
}) {
  const qty = (line: T) => cart[line.key] ?? 0;
  const view = (line: T) => storePriceView({ unitPrice: line.unitPrice as number, taxType: line.taxType, priceIncludesTax: line.priceIncludesTax });
  const marketCount = rows.filter(line => line.isMarketPrice && qty(line) > 0).length;
  const columns: CommonTableColumn<T>[] = [
    ...(!catalogMode ? [{
      key: "favorite", label: "★", width: 58, priority: 3 as const, sortable: false,
      value: (line: T) => preferences.get(line.productId)?.isFavorite ? "★" : "☆",
      render: (line: T) => {
        const favorite = preferences.get(line.productId)?.isFavorite === true;
        return <Button aria-label={`${line.name} 즐겨찾기`} aria-pressed={favorite} className="min-h-[44px] min-w-[44px] text-lg" size="icon" variant="ghost" disabled={busy} onClick={() => void onPreference(line.productId, "isFavorite")} type="button">{favorite ? "★" : "☆"}</Button>;
      },
    }] : []),
    { key: "name", label: "품목", width: 190, wrap: true, value: line => line.name, render: line => <>
      {catalogMode && <Button aria-label={`${line.name} 즐겨찾기`} aria-pressed={preferences.get(line.productId)?.isFavorite === true}
        className="mr-2 min-h-[44px] min-w-[44px] text-lg" size="icon" variant="ghost" disabled={busy} onClick={() => void onPreference(line.productId, "isFavorite")} type="button">
        {preferences.get(line.productId)?.isFavorite ? "★" : "☆"}
      </Button>}
{(line.badge || line.promotionId) && <Badge className="ml-1">{line.badge || "행사"}</Badge>}
      {line.documentKind && <Badge className="ml-1">{line.documentKind === "quote" ? "견적서" : "단가표"}</Badge>}
      {pricesVisible && publicSalesPriceDirection(line.salesPriceDirection) && <Badge className="ml-1">
        판매가 {line.salesPriceDirection === "up" ? "상승" : line.salesPriceDirection === "down" ? "하락" : "보합"}
      </Badge>}
      {line.productCutoff ? <Badge className="ml-1">{productCutoffLabel(line)}</Badge> : null}
      <strong className="text-slate-950">{line.name}</strong>
    </> },
    { key: "company", label: "유통사", width: 110, defaultHidden: true, value: () => companyName },
    ...(promotionInfo ? [{ key: "promotionAvailability", label: "행사 수량", width: 260, sortable: false,
      value: (line: T) => line.promotionId ? "행사" : "", render: promotionInfo }] : []),
    { key: "spec", label: "규격", width: 95, priority: catalogMode || quantityStepperEnabled ? 3 : undefined, value: line => [line.brand, line.spec, line.unit].filter(Boolean).join(" · ") },
    ...(recentOrderDate ? [{ key: "recentOrder", label: "최근 주문", width: 110, sortable: false, value: (line: T) => recentOrderDate(line) || "",
      render: (line: T) => {
        const date = recentOrderDate(line);
        return date ? <Badge>최근 주문 {date}</Badge> : null;
      } }] : []),
    { key: "unit", label: "단위", width: 60, defaultHidden: true, value: line => line.unit },
    { key: "taxKind", label: "과세/면세", width: 80, priority: catalogMode || quantityStepperEnabled ? 2 : undefined, value: taxKindLabel },
    { key: "vatBasis", label: "부가세", width: 72, priority: catalogMode || quantityStepperEnabled ? 2 : undefined, value: vatBasisLabel },
    { key: "price", label: "단가", width: 110, align: "right", value: line => pricesVisible && line.unitPrice !== null ? view(line).inclusive : null,
      render: line => !pricesVisible ? "확인 필요" : line.isMarketPrice ? <span title={marketNotice}>시가{line.recentDispatchPrice !== null && line.recentDispatchDate && <span className="block text-xs text-slate-500">최근 {line.recentDispatchDate.slice(5)} {won(line.recentDispatchPrice)}</span>}</span> : line.unitPrice === null ? "가격 문의" : <><span className="font-bold">{won(view(line).inclusive)}</span>{line.priceEffectiveDate && <span className="block text-xs text-slate-500">적용일 {line.priceEffectiveDate.replaceAll("-", ".")}</span>}{line.taxType === "taxable" && <span className="block text-xs text-slate-500">{line.priceIncludesTax ? "과세 · 부가세 포함" : "과세 · 부가세 별도"}</span>}{line.taxType === "taxable" &&<span className="block text-xs text-slate-500" data-testid="price-basis">{view(line).note}</span>}</> },
    { key: "quantity", label: "수량", width: quantityStepperEnabled ? 180 : 95, align: "right", value: qty, total: true,
      editor: { type: "number", ariaLabel: line => `${line.name} 수량`, min: 0, max: 100000, validate: hasOrderQuantityPrecision,
        invalidMessage: "수량은 소수 셋째 자리까지 입력해 주세요.", onChange: onQuantity, disabled: () => busy, live: true, stepper: quantityStepperEnabled } },
    { key: "lineTotal", label: "합계", width: 112, align: "right", total: true, totalFormat: won,
      value: line => pricesVisible && line.unitPrice !== null ? storeLineInclusive({ unitPrice: line.unitPrice, taxType: line.taxType, priceIncludesTax: line.priceIncludesTax }, qty(line)) : null,
      render: line => !pricesVisible || !qty(line) ? "—" : line.isMarketPrice ? "배송 때 확정" : line.unitPrice === null ? "—" : won(storeLineInclusive({ unitPrice: line.unitPrice, taxType: line.taxType, priceIncludesTax: line.priceIncludesTax }, qty(line))) },
    ...(!catalogMode ? [{
      key: "hide", label: "항목 설정", width: 90, priority: 3 as const, sortable: false, value: () => null,
      render: (line: T) => <Button className="min-h-8 text-xs" size="inline" variant="link" disabled={busy} onClick={() => void onPreference(line.productId, "isHidden")} type="button">{preferences.get(line.productId)?.isHidden ? "다시 표시" : "품목 숨기기"}</Button>,
    }] : []),
  ];
  return <CommonDataTable columns={columns} rows={[...rows].sort((a, b) => Number(Boolean(b.promotionId)) - Number(Boolean(a.promotionId)))} rowKey={line => line.key} settingsKey={settingsKey} fixedCompact
    selectable={false} numbered={false} totalNote={pricesVisible && marketCount ? `표 합계에서 시가 ${marketCount}줄 제외` : undefined} />;
}
