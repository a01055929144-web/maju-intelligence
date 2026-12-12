export type PermitMapStatus = "active" | "dismissed" | "rejected";

// PostgREST reserved punctuation stays inside a quoted value after URL decoding.
const quoted = (value: string) => encodeURIComponent(JSON.stringify(value));

export function permitMapFilterParam(status?: PermitMapStatus, industries: readonly string[] = [], includeExistingCustomers = false, includeTemporaryOperations = false) {
  const conditions: string[] = [];
  if (status === "active") {
    const excluded = ["제외", "거절", ...(!includeExistingCustomers ? ["기존 거래처"] : []), ...(!includeTemporaryOperations ? ["임시 영업"] : [])];
    conditions.push(`or(status.is.null,status.not.in.(${excluded.map(quoted).join(",")}))`);
  } else if (status) {
    conditions.push(`status.eq.${quoted(status === "dismissed" ? "제외" : "거절")}`);
  }
  if (industries.length) {
    const selected = new Set(industries);
    const industryConditions = Array.from(selected).filter((value) => value !== "미분류").map((value) => `industry_primary.eq.${quoted(value)}`);
    if (selected.has("미분류")) industryConditions.push("industry_primary.is.null", `industry_primary.eq.${quoted("")}`, `industry_primary.eq.${quoted("미분류")}`);
    conditions.push(`or(${industryConditions.join(",")})`);
  }
  return conditions.length ? `and=(${conditions.join(",")})` : undefined;
}
