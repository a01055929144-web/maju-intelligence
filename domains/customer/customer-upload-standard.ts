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
  { key: "memo", label: "메모", required: false },
  { key: "accessPassword", label: "출입 비밀번호", required: false },
] as const;

export const CUSTOMER_UPLOAD_REQUIRED_HEADERS = CUSTOMER_UPLOAD_STANDARD_FIELDS
  .filter((field) => field.required)
  .map((field) => field.label);

export const CUSTOMER_UPLOAD_STANDARD_HEADERS = CUSTOMER_UPLOAD_STANDARD_FIELDS.map((field) => field.label);

export const CUSTOMER_UPLOAD_ERROR_GUIDANCE = [
  {
    example: "필수 열을 연결해 주세요: 거래처명, 사업자등록번호, 대표자명, 배송주소.",
    template: "필수 열을 연결해 주세요: {표준 필드 목록}.",
  },
  {
    example: "원본 열 '거래처명'을 여러 항목에 연결했습니다. 한 항목만 남겨 주세요.",
    template: "원본 열 '{원본 머리글}'을 여러 항목에 연결했습니다. 한 항목만 남겨 주세요.",
  },
  {
    example: "'배송주소'로 보이는 열이 2개입니다. 사용할 열을 직접 골라 주세요.",
    template: "'{표준 필드}'로 보이는 열이 {개수}개입니다. 사용할 열을 직접 골라 주세요.",
  },
  {
    example: "이전에 저장한 열 구성이 달라졌습니다. 필수 열을 다시 확인해 주세요.",
    template: "이전에 저장한 열 구성이 달라졌습니다. 필수 열을 다시 확인해 주세요.",
  },
  {
    example: "원본 2행 · 거래처명 · 식별값을 입력해 주세요.",
    template: "원본 {행}행 · 거래처명 · 식별값을 입력해 주세요.",
  },
  {
    example: "원본 2행 · 배송주소 · 거래처에서 주소를 먼저 확인해 주세요.",
    template: "원본 {행}행 · 배송주소 · 거래처에서 주소를 먼저 확인해 주세요.",
  },
] as const;

