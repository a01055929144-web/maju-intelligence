import { supabaseRequest } from "@/lib/store";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseFixedOrderBoard(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > 100 || value.some(id => typeof id !== "string" || !UUID.test(id))) return null;
  const products = value as string[];
  return new Set(products).size === products.length ? products : null;
}

export async function saveFixedOrderBoard(input: { companyId: string; customerId: string; productIds: string[] }) {
  await supabaseRequest("rpc/save_store_fixed_order_board_v1", {
    method: "POST",
    body: JSON.stringify({ p_company: input.companyId, p_customer: input.customerId, p_products: input.productIds }),
  });
}
