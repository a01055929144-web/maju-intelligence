// 12/15 대표: 품목 요청사항은 자주 쓰는 말을 뱃지로 고르고, 나머지는 "기타"에 적는다.
// 저장은 지금처럼 한 줄 글(최대 50자)로 한다: "작은 것 · 낱개 포장 · 기타 글". DB 변경 없음.
export const LINE_REQUEST_PRESETS = ["작은 것", "큰 것", "덜 익은 것", "잘 익은 것", "낱개 포장", "대체 상품 가능", "대체 상품 불가"] as const;
export const LINE_REQUEST_MAX = 50;
const SEP = " · ";

export function composeLineRequest(tags: readonly string[], other: string) {
  const picked = LINE_REQUEST_PRESETS.filter((tag) => tags.includes(tag));
  // 입력 중 띄어쓰기가 사라지지 않게 끝 공백은 둔다(보낼 때 서버 쪽에서 앞뒤 공백을 지운다).
  const text = other.replace(/\s+/g, " ").replace(/^ /, "");
  return [...picked, ...(text ? [text] : [])].join(SEP).slice(0, LINE_REQUEST_MAX);
}

export function parseLineRequest(value: string) {
  const tags: string[] = [];
  const rest: string[] = [];
  for (const part of value.split(SEP).map((item) => item.replace(/^\s+/, "")).filter(Boolean)) {
    if ((LINE_REQUEST_PRESETS as readonly string[]).includes(part) && !rest.length) tags.push(part);
    else rest.push(part);
  }
  return { tags, other: rest.join(SEP) };
}

/** "기타"에 더 적을 수 있는 글자 수(뱃지와 구분 기호 포함 50자 안). */
export function lineRequestOtherLimit(tags: readonly string[]) {
  const used = composeLineRequest(tags, "").length;
  return Math.max(0, LINE_REQUEST_MAX - used - (used ? SEP.length : 0));
}

// 장바구니의 배송 요청사항과 신규 상품 문의는 주문 요청 메모(500자) 한 칸에 함께 담아 유통사 주문함에 보인다.
const INQUIRY = "[신규 상품 문의]";
export const ORDER_MEMO_MAX = 500;
export function composeOrderMemo(delivery: string, inquiry: string) {
  const d = delivery.trim(), q = inquiry.trim();
  return (q ? `${d}${d ? "\n" : ""}${INQUIRY} ${q}` : d).slice(0, ORDER_MEMO_MAX);
}
export function splitOrderMemo(memo: string) {
  const index = memo.indexOf(INQUIRY);
  if (index < 0) return { delivery: memo, inquiry: "" };
  return { delivery: memo.slice(0, index).trim(), inquiry: memo.slice(index + INQUIRY.length).trim() };
}

// 12/15 대표: 같은 이유로 다시 쓸 확률이 높으니 최근 남긴 요청을 뱃지로 다시 고른다(최근 주문 10건 안에서).
type RecentOrder = { requestMemo: string; lines: ReadonlyArray<{ product_id: string; line_memo?: string | null }> };
const uniq = (values: string[], limit: number) => Array.from(new Set(values.map((value) => value.trim()).filter(Boolean))).slice(0, limit);

/** 최근 배송 요청사항(신규 상품 문의 부분은 뺀다). 최신 순, 중복 없이. */
export function recentDeliveryRequests(orders: readonly RecentOrder[], limit = 4) {
  return uniq(orders.map((order) => splitOrderMemo(order.requestMemo ?? "").delivery), limit);
}

/** 품목별 최근 요청사항: 같은 품목에 남긴 것 먼저, 모자라면 다른 품목에 남긴 것으로 채운다. */
export function recentLineRequests(orders: readonly RecentOrder[], limit = 4) {
  const all: string[] = [];
  const byProduct = new Map<string, string[]>();
  for (const order of orders) for (const line of order.lines) {
    const memo = (line.line_memo ?? "").trim();
    if (!memo) continue;
    all.push(memo);
    byProduct.set(line.product_id, [...(byProduct.get(line.product_id) ?? []), memo]);
  }
  return (productId: string) => uniq([...(byProduct.get(productId) ?? []), ...all], limit);
}
