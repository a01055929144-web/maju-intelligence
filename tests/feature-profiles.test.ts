import { execSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { expandFeatureProfiles, FEATURE_SWITCH_GROUPS, profileGroupsFor } from "../lib/feature-profiles";

// 합성 회사 ID만.
const REF = "00000000-0000-4000-8000-0000000000a1";
const NEW = "00000000-0000-4000-8000-0000000000b2";
const OTHER = "00000000-0000-4000-8000-0000000000c3";

describe("기능 묶음", () => {
  it("제휴 상담은 돈 기능이지만 대표가 지정한 회사 밖으로 확장하지 않는다", () => {
    expect(FEATURE_SWITCH_GROUPS.STORE_ADS).toBe("money");
    const changes = expandFeatureProfiles({
      FEATURE_PROFILE_REFERENCE_COMPANY_ID: REF,
      FEATURE_PROFILE_MONEY_COMPANY_IDS: NEW,
      STORE_ADS_COMPANY_IDS: REF,
      FEATURE_STORE_PAYMENT_STATUS_COMPANY_IDS: REF,
    });
    expect(changes).toEqual({ FEATURE_STORE_PAYMENT_STATUS_COMPANY_IDS: `${REF},${NEW}` });
  });
  it("묶음 환경값이 없으면 아무것도 바꾸지 않는다(기본 OFF)", () => {
    expect(expandFeatureProfiles({ FEATURE_PRICING_COMPANY_IDS: REF, FEATURE_PROFILE_REFERENCE_COMPANY_ID: REF })).toEqual({});
    expect(expandFeatureProfiles({ FEATURE_PRICING_COMPANY_IDS: REF, FEATURE_PROFILE_STANDARD_COMPANY_IDS: NEW })).toEqual({});
  });

  it("STANDARD는 기준 회사가 켠 돈 외 스위치를 물려받고, 돈·제외·기준 회사가 안 켠 스위치는 받지 않는다", () => {
    const changes = expandFeatureProfiles({
      FEATURE_PROFILE_REFERENCE_COMPANY_ID: REF,
      FEATURE_PROFILE_STANDARD_COMPANY_IDS: NEW,
      FEATURE_PRICING_COMPANY_IDS: REF,
      FEATURE_STORE_INQUIRY_COMPANY_IDS: `${OTHER},${REF}`,
      FEATURE_STORE_PAYMENT_STATUS_COMPANY_IDS: REF,
      FEATURE_DISTRIBUTOR_SALES_COMPANY_IDS: REF,
      FEATURE_LEAD_FAVORITES_COMPANY_IDS: OTHER
    });
    expect(changes).toEqual({
      FEATURE_PRICING_COMPANY_IDS: `${REF},${NEW}`,
      FEATURE_STORE_INQUIRY_COMPANY_IDS: `${OTHER},${REF},${NEW}`
    });
  });

  it("MONEY에 따로 넣어야 돈 기능이 켜진다", () => {
    const env = { FEATURE_PROFILE_REFERENCE_COMPANY_ID: REF, FEATURE_PROFILE_STANDARD_COMPANY_IDS: NEW, FEATURE_PROFILE_MONEY_COMPANY_IDS: NEW, FEATURE_STORE_PAYMENT_STATUS_COMPANY_IDS: REF };
    expect(expandFeatureProfiles(env)).toEqual({ FEATURE_STORE_PAYMENT_STATUS_COMPANY_IDS: `${REF},${NEW}` });
    expect(Array.from(profileGroupsFor(NEW, env))).toContain("money");
  });

  it("묶음 하나만 고를 수 있다(SALES만)", () => {
    const changes = expandFeatureProfiles({ FEATURE_PROFILE_REFERENCE_COMPANY_ID: REF, FEATURE_PROFILE_SALES_COMPANY_IDS: NEW,
      FEATURE_LEAD_FAVORITES_COMPANY_IDS: REF, FEATURE_PRICING_COMPANY_IDS: REF });
    expect(changes).toEqual({ FEATURE_LEAD_FAVORITES_COMPANY_IDS: `${REF},${NEW}` });
  });

  it("이미 들어 있으면 중복으로 붙이지 않고, 잘못된 ID는 무시한다", () => {
    expect(expandFeatureProfiles({ FEATURE_PROFILE_REFERENCE_COMPANY_ID: REF, FEATURE_PROFILE_STANDARD_COMPANY_IDS: `${NEW},not-an-id`,
      FEATURE_PRICING_COMPANY_IDS: `${REF},${NEW}` })).toEqual({});
  });

  it("코드에 있는 모든 *_COMPANY_IDS 스위치가 분류돼 있다(새 스위치 분류 누락 방지)", () => {
    const found = execSync("grep -rhoE '[A-Z0-9_]+_COMPANY_IDS' lib domains app components --include=*.ts --include=*.tsx --exclude=feature-profiles.ts || true", { encoding: "utf8" })
      .split(/\s+/).filter(Boolean).filter((name) => !name.startsWith("FEATURE_PROFILE_"))
      .map((name) => name.replace(/_COMPANY_IDS$/, ""));
    const unclassified = Array.from(new Set(found)).filter((name) => !(name in FEATURE_SWITCH_GROUPS));
    expect(unclassified).toEqual([]);
  });
});

describe("관리자 화면 기능 묶음(DB 스냅샷)", () => {
  it("스냅샷의 기준 회사·묶음으로 펼친다(환경값 묶음 없이)", () => {
    const changes = expandFeatureProfiles({ FEATURE_PRICING_COMPANY_IDS: REF, FEATURE_STORE_PAYMENT_STATUS_COMPANY_IDS: REF },
      { reference: REF, groups: { [NEW]: ["pricing"] } });
    expect(changes).toEqual({ FEATURE_PRICING_COMPANY_IDS: `${REF},${NEW}` });
  });

  it("묶음을 끄면 기준선으로 돌아가 그 회사 ID가 빠진다", async () => {
    const { applyFeatureProfileSnapshot } = await import("../lib/feature-profiles-runtime");
    const env: NodeJS.ProcessEnv = { FEATURE_PRICING_COMPANY_IDS: REF } as NodeJS.ProcessEnv;
    applyFeatureProfileSnapshot({ reference: REF, groups: { [NEW]: ["pricing"] } }, env);
    expect(env.FEATURE_PRICING_COMPANY_IDS).toBe(`${REF},${NEW}`);
    applyFeatureProfileSnapshot({ reference: REF, groups: { [NEW]: [] } }, env);
    expect(env.FEATURE_PRICING_COMPANY_IDS).toBe(REF);
  });
});
