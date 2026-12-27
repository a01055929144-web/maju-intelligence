import { describe, expect, it } from "vitest";
import { matchSignupLead, type SignupLeadCandidate, type SignupLeadMatchInput } from "../domains/lead/signup-lead-match";
const input: SignupLeadMatchInput = { companyId: "company-a", businessName: "합성 식당 (시험점)", address: "서울 합성로 12-3 2층", phone: "02-0000-1234", businessNumber: "123-45-67890" };
const lead = (id: string, values: Partial<SignupLeadCandidate> = {}): SignupLeadCandidate => ({ ...input, id, ...values });
describe("signup lead matching", () => {
  it("prefers the explicitly linked lead", () => {
    expect(matchSignupLead({ ...input, linkedLeadId: "linked" }, [lead("other"), lead("linked", { businessName: "다른 상호" })])).toEqual({ kind: "matched", method: "linked_lead", candidateIds: ["linked"] });
  });
  it("excludes other companies and merged leads", () => {
    expect(matchSignupLead(input, [lead("foreign", { companyId: "company-b" }), lead("merged", { mergedIntoLeadId: "canonical" })]).kind).toBe("none");
  });
  it("does not resolve multiple business matches with lower-priority rules", () => {
    expect(matchSignupLead(input, [lead("b", { businessName: "다른 상호" }), lead("a")])).toEqual({ kind: "ambiguous", method: "business_number", candidateIds: ["a", "b"] });
  });
  it.each([
    { address: "서울 합성로 12-3 9층", phone: null },
    { address: null, phone: "010-0000-1234" },
  ])("matches normalized name with road/building or last eight phone digits: %j", values => {
    expect(matchSignupLead({ ...input, businessNumber: null }, [lead("a", { ...values, businessName: "합성식당(분점)", businessNumber: null })]).method).toBe("name_address_or_phone");
  });
  it("compares owner mobile separately from store phone", () => {
    const signup = { ...input, businessNumber: null, address: null, phone: null, ownerMobilePhone: "01000001234" };
    expect(matchSignupLead(signup, [lead("a", { businessNumber: null, address: null, phone: null, storePhone: "0200009999", ownerMobilePhone: "01000001234" })]).method).toBe("name_address_or_phone");
  });
  it("does not conflate building sub-numbers or short phones", () => {
    expect(matchSignupLead({ ...input, businessNumber: null, phone: "1234" }, [lead("a", { businessNumber: null, address: "서울 합성로 12-30", phone: "1234" })]).kind).toBe("none");
  });
  it("matches nearby coordinates only with the same normalized name", () => {
    const located = { ...input, businessNumber: null, address: null, phone: null, latitude: 37, longitude: 127 };
    expect(matchSignupLead(located, [lead("a", { ...located, latitude: 37.0002 })]).method).toBe("name_nearby");
    expect(matchSignupLead(located, [lead("a", { ...located, latitude: 37.0004 })]).kind).toBe("none");
    expect(matchSignupLead(located, [lead("a", { ...located, businessName: "다른 식당" })]).kind).toBe("none");
  });
  it("rejects missing identities, invalid coordinates and placeholder business numbers", () => {
    const empty = { companyId: "company-a", businessName: "", businessNumber: "0000000000", latitude: NaN, longitude: 127 };
    expect(matchSignupLead(empty, [lead("a", empty)])).toEqual({ kind: "none", method: null, candidateIds: [] });
  });
});
