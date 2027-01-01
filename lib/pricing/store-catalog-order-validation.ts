import { createHmac } from "node:crypto";
import { isId, dateField } from "@/domains/pricing/document";
import { hasOrderQuantityPrecision } from "@/domains/order/quantity-step";
import { supabaseRequest } from "@/lib/store";
import { readStoreCatalogPriceVisible } from "./catalog-price-visibility-feature";
import { catalogPrices } from "./storefront-catalog-read";

type Scope = { companyId: string; customerId: string };
type Input = { productId: string; quantity: number };
type Product = {
  id: string;
  sales_unit: string | null;
  order_pricing_mode: string | null;
  tax_type: string | null;
};

// #2799 승인 전에는 검증만 한다. 저장 시 같은 트랜잭션에서 출처와 세금을 다시 비교해야 한다.
export async function validateOutsideSheet(scope: Scope, deliveryDate: string, lines: Input[]) {
  const { companyId, customerId } = scope;
  if (process.env.STORE_OUTSIDE_SHEET_ENABLED !== "true" ||
      !process.env.STORE_OUTSIDE_SHEET_COMPANY_IDS?.split(",").some(id => id.trim() === companyId)) {
    return { status: "off" } as const;
  }
  try {
    if (dateField(deliveryDate) !== deliveryDate) return { status: "invalid" } as const;
  } catch {
    return { status: "invalid" } as const;
  }
  const ids = new Set(lines.map(line => String(line.productId).toLowerCase()));
  if (!lines.length || lines.length > 100 || ids.size !== lines.length ||
      lines.some(line => !isId(line.productId) || !Number.isFinite(line.quantity) || line.quantity <= 0 ||
        line.quantity > 100000 || !hasOrderQuantityPrecision(line.quantity))) return { status: "invalid" } as const;
  if (!await readStoreCatalogPriceVisible(companyId, customerId)) return { status: "inquiry" } as const;

  const products = await supabaseRequest<Product[]>(
    `product_catalog?select=id,sales_unit,order_pricing_mode,tax_type&company_id=eq.${encodeURIComponent(companyId)}&is_active=is.true&id=in.(${Array.from(ids).join(",")})&limit=100`,
  );
  const byId = new Map(products.map(product => [product.id, product]));
  if (lines.some(line => !byId.get(line.productId.toLowerCase())?.sales_unit?.trim())) return { status: "inquiry" } as const;
  const ordered = lines.map(line => byId.get(line.productId.toLowerCase())!);
  if (ordered.some(product => product.order_pricing_mode === "market")) return { status: "market" } as const;
  if (ordered.some(product => product.order_pricing_mode !== "fixed")) return { status: "inquiry" } as const;
  const prices = await catalogPrices(companyId, customerId, deliveryDate, ordered, true).catch(error => {
    if (error instanceof Error && /PGRST202|42883/.test(error.message)) return null;
    throw error;
  });
  if (!prices) return { status: "off" } as const;
  const checked = [];
  let total = 0;
  let tax = 0;
  for (let index = 0; index < ordered.length; index++) {
    const product = ordered[index];
    const { price, source, includesTax, taxType } = prices[index];
    if (source === "promise") return { status: "reconfirm" } as const;
    if (price === null || price <= 0 || !Number.isSafeInteger(price) || (source !== "agreement" && source !== "catalog" && source !== "base") ||
        (taxType !== "taxable" && taxType !== "exempt")) return { status: "inquiry" } as const;
    const quantity = lines[index].quantity;
    if (price * quantity > Number.MAX_SAFE_INTEGER) return { status: "invalid" } as const;
    // store_order_lines의 numeric 반올림 순서: 행 금액을 먼저 원 단위로 확정한다.
    const amount = (BigInt(price) * BigInt(Math.round(quantity * 1000)) + BigInt(500)) / BigInt(1000);
    const supplyAmount = taxType === "taxable" && includesTax ? Number((amount * BigInt(10) + BigInt(5)) / BigInt(11)) : Number(amount);
    const taxAmount = taxType === "exempt" ? 0 : includesTax ? Number(amount) - supplyAmount : Number((amount + BigInt(5)) / BigInt(10));
    const totalAmount = supplyAmount + taxAmount;
    total += totalAmount;
    tax += taxAmount;
    if (!Number.isSafeInteger(total) || totalAmount <= 0) return { status: "invalid" } as const;
    checked.push({
      supplyAmount, taxAmount, totalAmount,
      productId: product.id, quantity, salesUnit: product.sales_unit, catalogPriceSource: source,
      unitPrice: price, taxType, priceIncludesTax: taxType === "taxable" && includesTax,
    });
  }
  return { status: "validated", lines: checked, total, tax } as const;
}

export function reviewKey(scope: Scope, deliveryDate: string, idempotencyKey: string, review: Extract<Awaited<ReturnType<typeof validateOutsideSheet>>, { status: "validated" }>) {
  const secret = process.env.STORE_LINK_SECRET;
  if (!secret || secret.length < 32) return null;
  return createHmac("sha256", secret)
    .update(JSON.stringify(["outside-sheet-v1", scope.companyId, scope.customerId, deliveryDate, idempotencyKey, review.lines]))
    .digest("hex");
}
