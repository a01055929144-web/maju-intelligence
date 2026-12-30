import type { BrowserContext, Page } from "@playwright/test";

/** 합성 단가표 발행 테스트의 가격·품절 조회만 가로챈다. 실제 판매가 수정 요청은 받지 않는다. */
export async function selectReviewPrices(target: Page | BrowserContext, products: readonly { id: string }[], soldOutIds: string[] = [], cost = 1, defaultMargin = 0) {
  await target.route(/\/api\/price-sheets\?.*reviewStock=1/, route => {
    if (route.request().method() !== "GET") return route.fallback();
    const ids = [...new Set(products.map(p => p.id))];
    return route.fulfill({ json: {
      items: ids.map(id => ({ id, active: true, cost, category: "합성", groupId: null, itemMargin: null, directPrice: null })),
      page: 1, pageSize: 100, total: ids.length, groups: [], categories: [], defaultMargin, defaultRounding: 1,
      stockEnabled: true, soldOutIds
    } });
  });
}
