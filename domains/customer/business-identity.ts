export type BusinessEntityType = "individual" | "corporation";

export type CustomerBusinessIdentityInput = {
  businessName?: string | null;
  subBusinessNumber?: string | null;
  businessEntityType?: string | null;
  corporateRegistrationNumber?: string | null;
};

export type CustomerBusinessIdentity = {
  businessName?: string;
  subBusinessNumber?: string;
  businessEntityType?: BusinessEntityType;
  corporateRegistrationNumber?: string;
};

export function parseCustomerBusinessIdentity(input: CustomerBusinessIdentityInput):
  | { ok: true; value: CustomerBusinessIdentity }
  | { ok: false; message: string } {
  const businessName = input.businessName?.trim() || undefined;
  const subBusinessNumber = input.subBusinessNumber?.trim() || undefined;
  const businessEntityType = input.businessEntityType?.trim() || undefined;
  const corporateRegistrationNumber = input.corporateRegistrationNumber?.replace(/[^0-9]/g, "") || undefined;

  if (subBusinessNumber && !/^[0-9]{4}$/.test(subBusinessNumber)) {
    return { ok: false, message: "종사업장번호는 숫자 4자리여야 합니다." };
  }
  if (businessEntityType && businessEntityType !== "individual" && businessEntityType !== "corporation") {
    return { ok: false, message: "사업자 유형은 개인 또는 법인이어야 합니다." };
  }
  if (corporateRegistrationNumber && !/^[0-9]{13}$/.test(corporateRegistrationNumber)) {
    return { ok: false, message: "법인등록번호는 숫자 13자리여야 합니다." };
  }

  return {
    ok: true,
    value: {
      businessName,
      subBusinessNumber,
      businessEntityType: businessEntityType as BusinessEntityType | undefined,
      corporateRegistrationNumber
    }
  };
}

export function buildCustomerBusinessKey(
  businessNumber: string,
  subBusinessNumber: string | undefined,
  exemptBusinessNumbers: ReadonlySet<string>,
  fallbackKey: string
) {
  if (!businessNumber || exemptBusinessNumbers.has(businessNumber)) return fallbackKey;
  return subBusinessNumber ? `${businessNumber}-${subBusinessNumber}` : businessNumber;
}

export function hasSubBusinessNumberConflict(
  subBusinessNumber: string | undefined,
  existingSubBusinessNumbers: Array<string | null | undefined>
) {
  return existingSubBusinessNumbers.some((existing) =>
    !subBusinessNumber || !existing || existing === subBusinessNumber
  );
}

// 12/30 대표: 같은 사업자번호로 여러 거래처(종사업장·계산서 분리·1/2층·홀/주방)를 쓴다.
// 사업자번호 키가 같아도 상호나 주소가 다르면 다른 거래처로 보고 덮어쓰지 않는다.
const placeKey = (value: string | null | undefined) => (value || "").toLowerCase().replace(/[^0-9a-z가-힣]/g, "");
export function isSameCustomerPlace(
  a: { customerName: string; address?: string | null },
  b: { customerName: string; address?: string | null }
) {
  return placeKey(a.customerName) === placeKey(b.customerName) && placeKey(a.address) === placeKey(b.address);
}
