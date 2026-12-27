import { describe, expect, it } from "vitest";
import { compareSignupWithLead, signupLeadPatch } from "../domains/lead/store-signup-profile";

describe("카카오 가입 매장 ↔ 리드 칸", () => {
  const fields = compareSignupWithLead(
    { address: "서울 합성구  합성로 1", businessNumber: "", ownerMobile: "010-0000-0000", representativeName: "김합성" },
    { address: "서울 합성구 합성로 1", businessNumber: "000-00-00001", ownerMobile: "01000000000", representativeName: "홍합성" });
  it("빈 칸은 fill, 같은 값(공백·하이픈 무시)은 same, 다르면 differs", () => {
    expect(Object.fromEntries(fields.map((field) => [field.key, field.state]))).toEqual({ address: "same", businessNumber: "fill", ownerMobile: "same", representativeName: "differs" });
  });
  it("가입 값이 없으면 none", () => {
    expect(compareSignupWithLead({ representativeName: "김합성" }, {})[0].state).toBe("none");
  });
  it("반영은 고른 칸 중 fill/differs만, 리드 열 이름으로", () => {
    expect(signupLeadPatch(fields, ["representativeName", "businessNumber", "address", "bogus"])).toEqual({ business_number: "0000000001", representative_name: "홍합성" });
    expect(signupLeadPatch(fields, [])).toEqual({});
  });
});
