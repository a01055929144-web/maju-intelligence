// 12/21 매장 "레시피": 메뉴 단위로 재료를 한 번에 담는다("김치찌개 세트" 1배 = 한 번 만들 때 쓰는 재료 분량, 점주가 정함).
// 주문할 때 배수(0.5·1·2·3·5배)·재료별 수량·이번엔 뺌은 그 주문 장바구니에만 들어가고 레시피 원본은 바뀌지 않는다.
// DB 함수 save_store_order_recipes_v1(docs/sql-drafts/20261221-store-order-recipes.sql)과 같은 한도. React·DB를 모르는 순수 규칙.

export const STORE_RECIPE_LIMIT = 30;
export const STORE_RECIPE_ITEM_LIMIT = 50;
export const STORE_RECIPE_NAME_MAX = 30;
export const STORE_RECIPE_CATEGORY_MAX = 20;
export const STORE_RECIPE_MULTIPLIERS = [0.5, 1, 2, 3, 5] as const;

export type StoreRecipeItem = { productId: string; quantity: number };
export type StoreOrderRecipe = { id?: string; name: string; category: string | null; items: StoreRecipeItem[] };

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const round3 = (value: number) => Math.round(value * 1000) / 1000;
const validQuantity = (value: number) => Number.isFinite(value) && value > 0 && value <= 100000 && round3(value) === value;

/** 저장 전에 고칠 점을 사람 말로. 없으면 null. */
export function storeRecipesProblem(recipes: readonly StoreOrderRecipe[]): string | null {
  if (recipes.length > STORE_RECIPE_LIMIT) return `레시피는 ${STORE_RECIPE_LIMIT}개까지 만들 수 있습니다.`;
  const names = new Set<string>();
  for (const recipe of recipes) {
    const name = recipe.name.trim();
    if (!name) return "레시피 이름을 적어 주세요.";
    if (name.length > STORE_RECIPE_NAME_MAX) return `레시피 이름은 ${STORE_RECIPE_NAME_MAX}자까지입니다.`;
    if (names.has(name)) return `"${name}" 레시피가 두 개 있습니다. 이름을 다르게 해 주세요.`;
    names.add(name);
    if ((recipe.category ?? "").trim().length > STORE_RECIPE_CATEGORY_MAX) return `분류는 ${STORE_RECIPE_CATEGORY_MAX}자까지입니다.`;
    if (!recipe.items.length) return `"${name}"에 재료를 하나 이상 넣어 주세요.`;
    if (recipe.items.length > STORE_RECIPE_ITEM_LIMIT) return `"${name}"의 재료는 ${STORE_RECIPE_ITEM_LIMIT}개까지입니다.`;
    if (new Set(recipe.items.map(item => item.productId)).size !== recipe.items.length) return `"${name}"에 같은 재료가 두 번 들어 있습니다.`;
    if (recipe.items.some(item => !validQuantity(item.quantity))) return `"${name}"의 재료 수량을 확인해 주세요(0보다 크게, 소수 셋째 자리까지).`;
  }
  return null;
}

/** 서버로 받은 값을 검사해 저장 모양으로. 잘못되면 null. */
export function parseStoreRecipesInput(value: unknown): StoreOrderRecipe[] | null {
  if (!Array.isArray(value) || value.length > STORE_RECIPE_LIMIT) return null;
  const recipes: StoreOrderRecipe[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object") return null;
    const { name, category, items } = raw as { name?: unknown; category?: unknown; items?: unknown };
    if (typeof name !== "string" || (category != null && typeof category !== "string") || !Array.isArray(items)) return null;
    const parsed: StoreRecipeItem[] = [];
    for (const item of items) {
      if (!item || typeof item !== "object") return null;
      const { productId, quantity } = item as { productId?: unknown; quantity?: unknown };
      if (typeof productId !== "string" || !uuid.test(productId) || typeof quantity !== "number") return null;
      parsed.push({ productId, quantity });
    }
    recipes.push({ name: name.trim(), category: typeof category === "string" && category.trim() ? category.trim() : null, items: parsed });
  }
  return storeRecipesProblem(recipes) ? null : recipes;
}

export type RecipeOrderLine = { productId: string; quantity: number; edited: boolean };

/** 이번 주문에 담을 수량: 1배 수량 × 배수(소수 셋째 자리 반올림). 직접 고친 수량이 있으면 그 값, 뺀 재료는 빠진다. */
export function recipeOrderLines(recipe: StoreOrderRecipe, multiplier: number, overrides: Readonly<Record<string, number>> = {}, excluded: ReadonlySet<string> = new Set()): RecipeOrderLine[] {
  return recipe.items.filter(item => !excluded.has(item.productId)).map(item => {
    const override = overrides[item.productId];
    const edited = override !== undefined && override !== round3(item.quantity * multiplier);
    return { productId: item.productId, quantity: override !== undefined ? override : round3(item.quantity * multiplier), edited };
  }).filter(line => line.quantity > 0);
}

/** 레시피 분류 칩: 처음 나온 순서대로, 빈 분류는 빼고. */
export function recipeCategories(recipes: readonly StoreOrderRecipe[]): string[] {
  return Array.from(new Set(recipes.map(recipe => recipe.category).filter((category): category is string => Boolean(category))));
}
