import { supabaseRequest } from "@/lib/store";
import { hasOrderQuantityPrecision } from "../../domains/order/quantity-step";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CustomerFixedItem = { productId: string; defaultQuantity: number | null };

/** Array order is display order. Returns null when the whole list must be rejected. */
export function parseCustomerFixedItems(value: unknown): CustomerFixedItem[] | null {
  if (!Array.isArray(value) || value.length > 100) return null;
  const items: CustomerFixedItem[] = [];
  for (const entry of value) {
    const { productId, defaultQuantity = null } = (entry ?? {}) as Partial<CustomerFixedItem>;
    if (typeof productId !== "string" || !UUID.test(productId)) return null;
    if (defaultQuantity !== null && !(typeof defaultQuantity === "number" && defaultQuantity > 0 && defaultQuantity <= 100000 && hasOrderQuantityPrecision(defaultQuantity))) return null;
    items.push({ productId: productId.toLowerCase(), defaultQuantity });
  }
  return new Set(items.map(item => item.productId)).size === items.length ? items : null;
}

/**
 * Replaces one store's 즐겨찾기(★) list set by the supplier. Array order is the order within favourites.
 * v2 also stars the listed items and removes ★ from items taken off the list; until v2 is applied
 * (20261214-customer-favorites.sql) this falls back to v1, which saves the order only.
 * The caller must have checked the session's company.
 */
export async function saveCustomerFixedItems(input: { companyId: string; customerId: string; items: CustomerFixedItem[] }) {
  const body = JSON.stringify({ p_company: input.companyId, p_customer: input.customerId, p_items: input.items });
  try {
    await supabaseRequest("rpc/save_customer_favorites_v2", { method: "POST", body });
  } catch (error) {
    if (!isMissingFunction(error)) throw error;
    await supabaseRequest("rpc/save_customer_fixed_items_v1", { method: "POST", body });
  }
}

function isMissingFunction(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return /PGRST202|42883|save_customer_favorites_v2.*(does not exist|schema cache)/i.test(message);
}
