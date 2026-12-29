import { describe, expect, it } from "vitest";
import { appendMapLeadServerFilters, filterMapLeads, getPermitLeadType, isPermitLeadInOpenDateFilter, parseLeadRegion, scopeLeadsByStatus, summarizeMapLeadVisibility, toggleMultiFilter, type MapFilterLead } from "../domains/lead/map-filters";
import { isClosedLead } from "../lib/leads";
import { splitMultiFilter } from "../lib/map-filter-multi";
import { matchesMapLeadType } from "../lib/map-layer-selection";

// M3a: 지도 리드 필터 순수 계산(가짜 데이터). 옛 경로(lib)에서도 같은 이름이 그대로 나온다.
const today = new Date().toISOString().slice(0, 10);
const lead = (over: Partial<MapFilterLead> & { id: string }): MapFilterLead & { id: string } => ({ status: "신규", industryPrimary: "한식", address: "서울특별시 중구 가짜로 1 (가짜동)", openDate: "2020-01-01", ...over });
const none = { areaRange: "" as const, distributorTarget: false, hasReminder: () => false, industry: "", openDateEnd: "", openDateStart: "", regionDong: "", regionSigungu: "", reminderOnly: false, stage: "", typeFilter: "all" as const };

describe("상태 범위", () => {
  const leads = [lead({ id: "a" }), lead({ id: "b", status: "제외" }), lead({ id: "c", status: "폐업 확인 필요" }), lead({ id: "d", permitStatus: "폐업" })];
  it("기본은 제외·폐업 리드를 뺀다", () => expect(scopeLeadsByStatus(leads, { showClosed: false, showDismissed: false }).map((l) => l.id)).toEqual(["a"]));
  it("폐업 포함을 켜면 폐업만 들어오고 제외는 그대로 뺀다", () => expect(scopeLeadsByStatus(leads, { showClosed: true, showDismissed: false }).map((l) => l.id)).toEqual(["a", "c", "d"]));
  it("숨김 보기는 제외만", () => expect(scopeLeadsByStatus(leads, { showClosed: false, showDismissed: true }).map((l) => l.id)).toEqual(["b"]));
});

describe("필터 계산", () => {
  const leads = [lead({ id: "new", openDate: today }), lead({ id: "sales" }), lead({ id: "cafe", industryPrimary: "카페", address: "서울특별시 강남구 가짜로 2 (역삼동)" })];
  it("조건이 없으면 그대로", () => expect(filterMapLeads(leads, none)).toBe(leads));
  it("신규/영업 유형", () => {
    expect(filterMapLeads(leads, { ...none, typeFilter: "new" }).map((l) => l.id)).toEqual(["new"]);
    expect(filterMapLeads(leads, { ...none, typeFilter: "new", distributorTarget: true })).toHaveLength(3); // 유통사는 유형 필터 안 씀
  });
  it("업종·지역(시군구·동)·개업일", () => {
    expect(filterMapLeads(leads, { ...none, industry: "카페" }).map((l) => l.id)).toEqual(["cafe"]);
    expect(filterMapLeads(leads, { ...none, regionSigungu: "강남구" }).map((l) => l.id)).toEqual(["cafe"]);
    expect(filterMapLeads(leads, { ...none, regionSigungu: "강남구", regionDong: "논현동" })).toEqual([]);
    expect(filterMapLeads(leads, { ...none, openDateStart: today }).map((l) => l.id)).toEqual(["new"]);
  });
  it("리마인드만은 주입한 판정을 쓴다", () => expect(filterMapLeads(leads, { ...none, reminderOnly: true, hasReminder: (l) => l.industryPrimary === "카페" }).map((l) => l.id)).toEqual(["cafe"]));
});

it("지도 서버 요청은 상태와 여러 업종을 반복 파라미터로 보낸다", () => {
  const params = appendMapLeadServerFilters(new URLSearchParams(), "dismissed", "한식|미분류");
  expect(params.get("mapStatus")).toBe("dismissed");
  expect(params.getAll("industry")).toEqual(["한식", "미분류"]);
});

describe("CX-155 표 결과와 지도 표시 수", () => {
  const sameFilterLeads = [
    lead({ id: "open", openDate: "2026-11-10", permitDate: null }),
    lead({ id: "permit", openDate: null, permitDate: "2026-11-11" }),
    lead({ id: "both", openDate: "2026-11-12", permitDate: "2025-01-01" }),
    lead({ id: "no-date", openDate: null, permitDate: null }),
    lead({ id: "no-address", address: "", openDate: null, permitDate: "2026-11-13" })
  ];

  it("openDate 우선·permitDate 대체 규칙으로 표 결과를 만들고 주소 없는 리드만 지도에서 빠진다", () => {
    const tableFiltered = sameFilterLeads
      .filter((item) => item.industryPrimary === "한식")
      .filter((item) => isPermitLeadInOpenDateFilter(item, "custom", "", "", "2026-11-01", "2026-11-30"));
    const mapFiltered = filterMapLeads(sameFilterLeads, { ...none, industry: "한식", openDateStart: "2026-11-01", openDateEnd: "2026-11-30" });
    expect(mapFiltered.map((item) => item.id)).toEqual(tableFiltered.map((item) => item.id));
    expect(mapFiltered.map((item) => item.id)).toEqual(["open", "permit", "both", "no-address"]);
    expect(summarizeMapLeadVisibility(mapFiltered, {
      layerOn: true,
      radiusLeadIds: new Set(),
      radiusOn: false,
      visibleLeadIds: new Set(["open", "permit", "both"])
    })).toEqual({ displayed: 3, filtered: 4, layerHidden: 0, missingAddress: 1, missingDate: 0, outsideRadius: 0 });
  });

  it("날짜 미확인·주소·반경·레이어 누락을 서로 섞지 않는다", () => {
    expect(summarizeMapLeadVisibility(sameFilterLeads, {
      layerOn: false,
      radiusLeadIds: new Set(["open"]),
      radiusOn: true,
      visibleLeadIds: new Set(["open"])
    })).toEqual({ displayed: 1, filtered: 5, layerHidden: 0, missingAddress: 1, missingDate: 1, outsideRadius: 3 });
    expect(summarizeMapLeadVisibility(sameFilterLeads, {
      layerOn: false,
      radiusLeadIds: new Set(),
      radiusOn: false,
      visibleLeadIds: new Set()
    })).toEqual({ displayed: 0, filtered: 5, layerHidden: 4, missingAddress: 1, missingDate: 1, outsideRadius: 0 });
  });
});

describe("옛 경로 다시 내보내기·작은 규칙", () => {
  it("lib에서 같은 함수가 나온다", () => {
    expect(isClosedLead({ status: "폐업 확인 필요" })).toBe(true);
    expect(splitMultiFilter("한식| 카페")).toEqual(["한식", "카페"]);
    expect(matchesMapLeadType("sales", "new", true)).toBe(true);
  });
  it("여러 개 고르기는 | 로 이어 붙이고 다시 누르면 뺀다", () => {
    expect(toggleMultiFilter("", "한식")).toBe("한식");
    expect(toggleMultiFilter("한식", "카페")).toBe("한식|카페");
    expect(toggleMultiFilter("한식|카페", "한식")).toBe("카페");
  });
  it("개업일 없으면 영업, 지역 파싱", () => {
    expect(getPermitLeadType({})).toBe("sales");
    expect(parseLeadRegion("세종특별자치시 한솔동 1")).toEqual({ dong: "", sigungu: "세종특별자치시" });
    expect(parseLeadRegion("경기 성남시 가짜로 3 (가짜동)")).toEqual({ dong: "가짜동", sigungu: "성남시" });
  });
});

describe("leadRegionDong (12/29 행정동 우선)", () => {
  it("행정동이 있으면 그것을, 없으면 주소 괄호 속 동을 쓴다", async () => {
    const { leadRegionDong, filterMapLeads } = await import("../domains/lead/map-filters");
    expect(leadRegionDong({ administrativeDong: "합성1동", address: "경기도 합성시 합성로 1 (합성동)" })).toBe("합성1동");
    expect(leadRegionDong({ address: "경기도 합성시 합성로 1 (합성동)" })).toBe("합성동");
    const leads = [
      { id: "a", address: "경기도 합성시 합성로 1", administrativeDong: "합성1동" },
      { id: "b", address: "경기도 합성시 합성로 2", administrativeDong: "합성2동" }
    ];
    const base = { typeFilter: "all", distributorTarget: false, industry: "", stage: "", areaRange: {}, reminderOnly: false, hasReminder: () => false, openDateStart: "", openDateEnd: "" };
    const out = filterMapLeads(leads as never[], { ...base, regionSigungu: "합성시", regionDong: "합성2동" } as never);
    expect((out as Array<{ id: string }>).map((lead) => lead.id)).toEqual(["b"]);
  });
});
