export const DEFAULT_ORDER_LINE_BADGES = ["상태 확인 부탁", "작은 것", "큰 것", "대체 가능", "대체 불가", "급함"] as const;

export function orderLineRequestText(line: { memo?: string; memoTags?: string[] }) {
  const tags = line.memoTags ?? [];
  const memo = line.memo?.trim() ?? "";
  return [...tags.map(tag => `[${tag}]`), ...(memo && !tags.includes(memo) ? [memo] : [])].join(" ");
}
