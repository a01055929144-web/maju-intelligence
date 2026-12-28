export const CUSTOMER_UPLOAD_STANDARD_FIELDS = [
  { key: "customerName", label: "거래처명", required: true },
  { key: "businessRegistrationNumber", label: "사업자등록번호", required: true },
  { key: "representativeName", label: "대표자명", required: true },
  { key: "address", label: "배송주소", required: true },
  { key: "phone", label: "연락처", required: false },
  { key: "email", label: "이메일", required: false },
  { key: "openingDate", label: "개업일", required: false },
  { key: "region", label: "지역", required: false },
  { key: "industry", label: "업종", required: false },
  { key: "deliveryKm", label: "기존배송거리km", required: false },
] as const;

export const CUSTOMER_UPLOAD_REQUIRED_HEADERS = CUSTOMER_UPLOAD_STANDARD_FIELDS
  .filter((field) => field.required)
  .map((field) => field.label);

export const CUSTOMER_UPLOAD_STANDARD_HEADERS = CUSTOMER_UPLOAD_STANDARD_FIELDS.map((field) => field.label);

