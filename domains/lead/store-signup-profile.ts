// 12/27 대표 "카카오로 가입하면 매장 정보가 있잖아 — 리드에 카카오 가입 매장이라고 뜨고 점주·매장 정보도 갱신돼야".
// 가입 매장 정보와 리드 칸을 비교하는 순수 규칙. 빈 칸은 채우고(fill), 값이 다르면 담당자가 고른다(differs).

export const SIGNUP_LEAD_FIELDS = [
  { key: "representativeName", label: "점주 이름", column: "representative_name" },
  { key: "ownerMobile", label: "점주 휴대폰", column: "owner_mobile_phone" },
  { key: "businessNumber", label: "사업자번호", column: "business_number" },
  { key: "address", label: "주소", column: "address" }
] as const;
export type SignupLeadFieldKey = (typeof SIGNUP_LEAD_FIELDS)[number]["key"];
export type SignupLeadValues = Partial<Record<SignupLeadFieldKey, string | null | undefined>>;
export type SignupLeadFieldState = "same" | "fill" | "differs" | "none";
export type SignupLeadField = { key: SignupLeadFieldKey; label: string; leadValue: string; signupValue: string; state: SignupLeadFieldState };

/** 비교용: 전화·사업자번호는 숫자만, 그 밖에는 공백을 하나로. */
export function normalizeSignupField(key: SignupLeadFieldKey, value: string | null | undefined) {
  const text = String(value ?? "").trim();
  if (key === "ownerMobile" || key === "businessNumber") return text.replace(/\D/g, "");
  return text.replace(/\s+/g, " ");
}

export function compareSignupWithLead(lead: SignupLeadValues, signup: SignupLeadValues): SignupLeadField[] {
  return SIGNUP_LEAD_FIELDS.map(({ key, label }) => {
    const leadValue = normalizeSignupField(key, lead[key]);
    const signupValue = normalizeSignupField(key, signup[key]);
    const state: SignupLeadFieldState = !signupValue ? "none" : !leadValue ? "fill" : leadValue === signupValue ? "same" : "differs";
    return { key, label, leadValue, signupValue, state };
  });
}

/** 반영할 칸: 요청한 칸 중 가입 값이 있고 리드와 다른 것만. 리드 열 이름 → 값. */
export function signupLeadPatch(fields: SignupLeadField[], requested: readonly string[]) {
  const wanted = new Set(requested);
  const patch: Record<string, string> = {};
  for (const field of fields) {
    if (!wanted.has(field.key) || (field.state !== "fill" && field.state !== "differs")) continue;
    const column = SIGNUP_LEAD_FIELDS.find((item) => item.key === field.key)!.column;
    patch[column] = field.signupValue;
  }
  return patch;
}
