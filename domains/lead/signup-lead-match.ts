import { normalizeLeadIdentityText, normalizeLeadBusinessNumber } from "./canonical-identity";

export type SignupLeadIdentity = {
  companyId: string;
  businessName: string;
  businessNumber?: string | null;
  address?: string | null;
  phone?: string | null;
  storePhone?: string | null;
  ownerMobilePhone?: string | null;
  latitude?: number | null;
  longitude?: number | null;
};
export type SignupLeadMatchInput = SignupLeadIdentity & { linkedLeadId?: string | null };
export type SignupLeadCandidate = SignupLeadIdentity & { id: string; mergedIntoLeadId?: string | null };
export type SignupLeadMatchMethod = "linked_lead" | "business_number" | "name_address_or_phone" | "name_nearby";
export type SignupLeadMatchResult = {
  kind: "none" | "matched" | "ambiguous";
  candidateIds: string[];
  method: SignupLeadMatchMethod | null;
};

const phoneKey = (value?: string | null) => {
  const digits = (value || "").replace(/\D/g, "");
  return digits.length >= 8 ? digits.slice(-8) : "";
};
const phoneKeys = (value: SignupLeadIdentity) => [value.phone, value.storePhone, value.ownerMobilePhone].map(phoneKey).filter(Boolean);
const businessKey = (value?: string | null) => {
  const digits = normalizeLeadBusinessNumber(value || undefined);
  return /^\d{10}$/.test(digits) && !/^(\d)\1{9}$/.test(digits) ? digits : "";
};
// Keep the complete road name and building sub-number; nearby streets/buildings are not equal.
const addressKey = (value?: string | null) => {
  const normalized = (value || "").normalize("NFKC").replace(/\([^)]*\)/g, " ");
  const match = normalized.match(/([가-힣0-9·.]+(?:대로|로|길))\s*(\d+(?:-\d+)?)(?!\d)/);
  return match ? `${match[1]}:${match[2]}` : "";
};
const point = (value: SignupLeadIdentity) => {
  const { latitude: lat, longitude: lng } = value;
  return typeof lat === "number" && Number.isFinite(lat) && Math.abs(lat) <= 90
    && typeof lng === "number" && Number.isFinite(lng) && Math.abs(lng) <= 180 ? { lat, lng } : null;
};
const within30m = (a: SignupLeadIdentity, b: SignupLeadIdentity) => {
  const x = point(a), y = point(b);
  if (!x || !y) return false;
  const rad = (degrees: number) => degrees * Math.PI / 180;
  const h = Math.sin(rad(y.lat - x.lat) / 2) ** 2
    + Math.cos(rad(x.lat)) * Math.cos(rad(y.lat)) * Math.sin(rad(y.lng - x.lng) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(Math.min(1, h))) <= 30;
};

/** Pure matching only: callers own authorized candidate reads and atomic persistence. */
export function matchSignupLead(input: SignupLeadMatchInput, candidates: readonly SignupLeadCandidate[]): SignupLeadMatchResult {
  const eligible = candidates.filter(candidate => candidate.companyId === input.companyId && !candidate.mergedIntoLeadId);
  const name = normalizeLeadIdentityText(input.businessName);
  const business = businessKey(input.businessNumber), address = addressKey(input.address), phones = phoneKeys(input);
  const sameName = (candidate: SignupLeadCandidate) => Boolean(name && normalizeLeadIdentityText(candidate.businessName) === name);
  const rules: Array<[SignupLeadMatchMethod, (candidate: SignupLeadCandidate) => boolean]> = [
    ["linked_lead", candidate => Boolean(input.linkedLeadId && candidate.id === input.linkedLeadId)],
    ["business_number", candidate => Boolean(business && businessKey(candidate.businessNumber) === business)],
    ["name_address_or_phone", candidate => sameName(candidate) && Boolean(
      (address && addressKey(candidate.address) === address) || phones.some(phone => phoneKeys(candidate).includes(phone)))],
    ["name_nearby", candidate => sameName(candidate) && within30m(input, candidate)],
  ];
  for (const [method, matches] of rules) {
    const candidateIds = Array.from(new Set(eligible.filter(matches).map(candidate => candidate.id))).sort();
    if (candidateIds.length) return { kind: candidateIds.length === 1 ? "matched" : "ambiguous", candidateIds, method };
  }
  return { kind: "none", candidateIds: [], method: null };
}
