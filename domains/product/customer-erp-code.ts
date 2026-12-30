/** MAJU's generated product code is an internal identifier, not the customer's ERP code. */
export function customerErpCode(code: string | null | undefined): string {
  const value = code?.trim() || "";
  return /^P-\d{6,}$/.test(value) ? "" : value;
}

/** 자동 번호(P-000231)만 고객사 ERP 코드로 한 번 바꿀 수 있다(DB 트리거 product_catalog_lock_product_code와 같은 규칙). */
export function isAutoProductCode(code: string | null | undefined): boolean {
  return /^P-\d{6,}$/.test(code?.trim() || "");
}

/** 입력한 ERP 코드: 앞뒤 공백 제거, 1~30자, 글자·숫자·-·_·.만. 자동 번호 모양은 거절. */
export function cleanErpCodeInput(value: string | null | undefined): { code: string } | { error: string } {
  const code = value?.trim() || "";
  if (!code) return { error: "ERP 코드를 입력해 주세요." };
  if (code.length > 30) return { error: "ERP 코드는 30자까지 입력할 수 있습니다." };
  if (!/^[0-9A-Za-z가-힣._-]+$/.test(code)) return { error: "ERP 코드에는 글자·숫자·-·_·.만 쓸 수 있습니다." };
  if (isAutoProductCode(code)) return { error: "P-로 시작하는 자동 번호 모양은 ERP 코드로 쓸 수 없습니다." };
  return { code };
}
