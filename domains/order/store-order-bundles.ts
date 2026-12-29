// 12/21 매장 "내 묶음"(냉장고·냉동고·상온 창고처럼 점주가 이름 붙인 품목 묶음)과 위치 편집 규칙.
// DB 함수 save_store_order_bundles_v1(docs/sql-drafts/20261221-store-order-bundles.sql)과 같은 한도를 화면·서버에서 먼저 지킨다.
// React·DB를 모르는 순수 규칙이다.

export const STORE_BUNDLE_LIMIT = 20;
export const STORE_BUNDLE_ITEM_LIMIT = 200;
export const STORE_BUNDLE_NAME_MAX = 30;

export type StoreOrderBundle = { id?: string; name: string; productIds: string[] };

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 저장 전에 고칠 점을 사람 말로. 없으면 null. */
export function storeBundlesProblem(bundles: readonly StoreOrderBundle[]): string | null {
  if (bundles.length > STORE_BUNDLE_LIMIT) return `묶음은 ${STORE_BUNDLE_LIMIT}개까지 만들 수 있습니다.`;
  const names = new Set<string>();
  for (const bundle of bundles) {
    const name = bundle.name.trim();
    if (!name) return "묶음 이름을 적어 주세요.";
    if (name.length > STORE_BUNDLE_NAME_MAX) return `묶음 이름은 ${STORE_BUNDLE_NAME_MAX}자까지입니다.`;
    if (names.has(name)) return `"${name}" 묶음이 두 개 있습니다. 이름을 다르게 해 주세요.`;
    names.add(name);
    if (bundle.productIds.length > STORE_BUNDLE_ITEM_LIMIT) return `"${name}" 묶음의 품목은 ${STORE_BUNDLE_ITEM_LIMIT}개까지입니다.`;
    if (new Set(bundle.productIds).size !== bundle.productIds.length) return `"${name}" 묶음에 같은 품목이 두 번 들어 있습니다.`;
  }
  return null;
}

/** 서버로 받은 값을 검사해 저장 모양으로. 잘못되면 null. */
export function parseStoreBundlesInput(value: unknown): StoreOrderBundle[] | null {
  if (!Array.isArray(value) || value.length > STORE_BUNDLE_LIMIT) return null;
  const bundles: StoreOrderBundle[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") return null;
    const { name, productIds } = item as { name?: unknown; productIds?: unknown };
    if (typeof name !== "string" || !Array.isArray(productIds) || productIds.length > STORE_BUNDLE_ITEM_LIMIT) return null;
    if (!productIds.every(id => typeof id === "string" && uuid.test(id))) return null;
    bundles.push({ name: name.trim(), productIds: productIds as string[] });
  }
  return storeBundlesProblem(bundles) ? null : bundles;
}

/** 묶음 하나(또는 "전체" = 모든 묶음을 순서대로, 겹치면 처음 한 번)의 품목을 묶음 순서대로. 지금 주문할 수 없는 품목은 빠진다. */
export function linesForBundle<T extends { productId: string }>(lines: readonly T[], bundles: readonly StoreOrderBundle[], bundleName: string | null): T[] {
  const byProduct = new Map<string, T[]>();
  for (const line of lines) byProduct.set(line.productId, [...(byProduct.get(line.productId) ?? []), line]);
  const picked = bundleName === null ? bundles : bundles.filter(bundle => bundle.name === bundleName);
  const seen = new Set<string>();
  const result: T[] = [];
  for (const bundle of picked) for (const productId of bundle.productIds) {
    if (seen.has(productId)) continue;
    seen.add(productId);
    result.push(...(byProduct.get(productId) ?? []));
  }
  return result;
}

/** 배열 안에서 한 칸 위·아래로. 끝이면 그대로. 원래 배열은 바꾸지 않는다. */
export function moveItem<T>(items: readonly T[], index: number, delta: -1 | 1): T[] {
  const target = index + delta;
  if (index < 0 || index >= items.length || target < 0 || target >= items.length) return [...items];
  const next = [...items];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}
