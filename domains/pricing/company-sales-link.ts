import { isId } from "./document";

// 회사 영업 링크 /s/co-<회사 id 32자>. 회사 id에서 바로 만들어 회사당 정확히 1개이고 바뀌지 않는다(저장할 것 없음).
export function companySalesLinkCode(companyId: string) {
  return `co-${companyId.replaceAll("-", "").toLowerCase()}`;
}
export function companySalesLinkId(code: string) {
  const hex = /^co-([0-9a-f]{32})$/.exec(code)?.[1];
  if (!hex) return null;
  const id = [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
  return isId(id) ? id : null;
}
