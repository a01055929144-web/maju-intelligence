export type ProductSupplierProfileInput = {
  aliases?: string[];
  address?: string;
  addressDetail?: string;
  businessNumber?: string;
  contactEmail?: string;
  contactName?: string;
  contactPhone?: string;
  displayName?: string;
  isActive?: boolean;
  memo?: string;
  paymentTerms?: string;
  representativeName?: string;
  taxInvoiceEmail?: string;
};

export type NormalizedProductSupplierProfile = {
  aliases?: string[];
  address: string | null;
  address_detail: string | null;
  business_number: string | null;
  contact_email: string | null;
  contact_name: string | null;
  contact_phone: string | null;
  name?: string;
  is_active?: boolean;
  memo: string | null;
  payment_terms: string | null;
  representative_name: string | null;
  tax_invoice_email: string | null;
};

const text = (value: unknown, maxLength: number, label: string) => {
  const normalized = typeof value === "string" ? value.trim() : "";
  if (normalized.length > maxLength) {
    throw new Error(`${label}은 ${maxLength}자 이하로 입력해 주세요.`);
  }
  return normalized || null;
};

export function normalizeProductSupplierProfile(
  input: ProductSupplierProfileInput
): NormalizedProductSupplierProfile {
  const businessNumber = (input.businessNumber || "").replace(/[^0-9]/g, "");
  if (businessNumber && businessNumber.length !== 10) {
    throw new Error("사업자등록번호는 숫자 10자리로 입력해 주세요.");
  }
  const displayName = input.displayName === undefined ? undefined : input.displayName.trim();
  if (displayName !== undefined && (!displayName || displayName.length > 200)) {
    throw new Error("상호는 1~200자로 입력해 주세요.");
  }

  const aliases = input.aliases;
  if (aliases !== undefined && (!Array.isArray(aliases) || aliases.length > 30
    || aliases.some(alias => typeof alias !== "string" || !alias.trim() || alias.trim().length > 200 || /[\r\n]/.test(alias)))) {
    throw new Error("매입처 별칭은 한 줄에 한 개씩 200자 이하로 최대 30개까지 입력해 주세요.");
  }
  return {
    ...(aliases !== undefined && { aliases: Array.from(new Set(aliases.map(alias => alias.trim()))) }),
    address: text(input.address, 500, "주소 값"),
    address_detail: text(input.addressDetail, 200, "상세주소 값"),
    business_number: businessNumber || null,
    contact_email: text(input.contactEmail, 254, "담당자 이메일"),
    contact_name: text(input.contactName, 100, "담당자명"),
    contact_phone: text(input.contactPhone, 30, "담당자 연락처"),
    name: displayName,
    is_active: input.isActive,
    memo: text(input.memo, 4000, "메모"),
    payment_terms: text(input.paymentTerms, 500, "결제 조건"),
    representative_name: text(input.representativeName, 100, "대표자명"),
    tax_invoice_email: text(input.taxInvoiceEmail, 254, "계산서 이메일")
  };
}
