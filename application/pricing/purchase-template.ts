const HEADER = ["ERP 코드", "품목", "규격", "단위", "매입처", "매입가", "일자", "수량"];

/** 엑셀 양식 CSV: 머리줄만. 앞의 BOM은 엑셀에서 한글이 깨지지 않게 합니다. */
export function buildPurchaseTemplateCsv() {
  return `﻿${HEADER.map((value) => `"${value}"`).join(",")}`;
}
