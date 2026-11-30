/** U6: 매장 화면의 금액 기준 통일 — 부가세 포함가를 크게, 공급가·부가세는 작게. 계산 규칙은 이 한 곳. 청구 금액은 서버가 정한다(여기는 보여 주기용). */
export type StorePriceInput = { unitPrice: number; taxType: string; priceIncludesTax: boolean };
export type StorePriceView = { inclusive: number; supply: number; tax: number; note: string };

export function storePriceView(line: StorePriceInput): StorePriceView {
  const unit = line.unitPrice;
  if (line.taxType !== "taxable") return { inclusive: unit, supply: unit, tax: 0, note: "면세" };
  if (line.priceIncludesTax) { const supply = Math.round(unit / 1.1); return { inclusive: unit, supply, tax: unit - supply, note: `공급가 ${supply.toLocaleString("ko-KR")}원 + 부가세 ${(unit - supply).toLocaleString("ko-KR")}원` }; }
  const tax = Math.round(unit * 0.1);
  return { inclusive: unit + tax, supply: unit, tax, note: `공급가 ${unit.toLocaleString("ko-KR")}원 + 부가세 ${tax.toLocaleString("ko-KR")}원` };
}
/** 줄 금액(부가세 포함). 수량이 소수여도 한 번만 반올림한다. */
export function storeLineInclusive(line: StorePriceInput, quantity: number): number {
  return Math.round(storePriceView(line).inclusive * quantity);
}
