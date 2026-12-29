const PERMIT_EXCLUDED_INDUSTRY_KEYWORDS = [
  "미용실", "이용원", "네일", "피부관리", "학원", "교습소", "공인중개사", "부동산중개",
  "병원", "의원", "약국", "한의원", "동물병원", "세탁", "정비", "카센터", "숙박업", "모텔",
  "여관", "고시원", "PC방", "노래연습장", "당구장", "골프연습장", "체육시설", "독서실", "안경"
];

export const PERMIT_INDUSTRY_RULES: ReadonlyArray<{ primary: string; keywords: string[] }> = [
  { primary: "한식", keywords: ["한식", "국밥", "해장국", "백반", "찌개", "곰탕", "설렁탕", "닭갈비", "갈비", "칼국수", "전집", "막창", "곱창", "전골", "반찬", "혼밥", "횟집", "회집", "생선회", "식육", "숯불", "냉면", "탕류", "보신", "고기", "육류", "삼겹", "족발", "보쌈", "국수", "해물", "샤브샤브", "기사식당"] },
  { primary: "분식", keywords: ["분식", "김밥", "떡볶이", "튀김", "도시락"] },
  { primary: "카페/디저트", keywords: ["카페", "까페", "커피", "coffee", "디저트", "도넛", "떡집", "아이스크림", "빙수", "다방"] },
  { primary: "일식", keywords: ["일식", "이자카야", "스시", "초밥", "라멘", "돈카츠", "돈까스", "우동", "복어", "참치"] },
  { primary: "중식", keywords: ["중식", "중국식", "중국요리", "마라탕", "양꼬치", "짬뽕", "짜장"] },
  { primary: "아시아음식", keywords: ["외국음식전문점", "아시아음식", "베트남", "태국", "인도음식", "쌀국수"] },
  { primary: "프랜차이즈/배달", keywords: ["치킨", "피자", "버거", "패스트푸드", "푸드트럭"] },
  { primary: "주점", keywords: ["주점", "포차", "호프", "술집", "정종", "대포집", "소주방", "와인바", "요리주점", "칵테일"] },
  { primary: "양식", keywords: ["양식", "경양식", "패밀리레스토랑", "패밀리레스트랑", "파스타", "스테이크", "브런치", "샐러드", "이탈리안", "프랑스음식"] },
  { primary: "뷔페/단체급식", keywords: ["뷔페", "부페", "단체급식", "구내식당", "케이터링", "출장조리"] }
];

/** 영업 대상 업종 표준표(필터·점수·화면에 쓰는 이름). 원래 값은 industry_raw·kakao_category_name에 그대로 남긴다. */
export const STANDARD_LEAD_INDUSTRIES = [
  "한식", "분식", "중식", "일식", "양식", "아시아음식", "주점", "카페/디저트", "베이커리",
  "프랜차이즈/배달", "뷔페/단체급식", "브라질 음식", "멕시코 음식", "기타"
] as const;

// 검색어 묶음은 그대로 두고, 장소가 실제로 확인된 세부 업종만 별도로 분류합니다.
const SPECIALTY_INDUSTRIES = [
  { primary: "베이커리", keywords: ["베이커리", "제과", "빵집", "빠띠시에", "제빵"] },
  { primary: "브라질 음식", keywords: ["브라질", "브라질리언", "brazilian", "슈하스코", "츄라스코"] },
  { primary: "멕시코 음식", keywords: ["멕시칸", "멕시코", "mexican", "타코", "부리토", "퀘사디아"] }
] as const;

type IndustryClassification = { primary: string; tags: string[]; isTarget: boolean };

const KAKAO_SECOND_LEVEL: Record<string, string> = {
  "한식": "한식", "샤브샤브": "한식", "기사식당": "한식", "해물,생선": "한식",
  "분식": "분식", "도시락": "분식",
  "중식": "중식",
  "일식": "일식",
  "양식": "양식", "패밀리레스토랑": "양식", "샐러드": "양식",
  "아시아음식": "아시아음식",
  "술집": "주점",
  "카페": "카페/디저트", "간식": "카페/디저트",
  "제과,베이커리": "베이커리",
  "치킨": "프랜차이즈/배달", "패스트푸드": "프랜차이즈/배달", "피자": "프랜차이즈/배달", "햄버거": "프랜차이즈/배달",
  "뷔페": "뷔페/단체급식", "구내식당": "뷔페/단체급식"
};

function kakaoPathParts(categoryName: string) {
  return categoryName.split(">").map((part) => part.trim()).filter(Boolean);
}

/** 카카오 카테고리처럼 보이는 값("음식점 > 한식 > 육류,고기")인지. */
export function isKakaoCategoryPath(value: string) {
  return /\s>\s/.test(value || "") || /^음식점(\s|$)/.test((value || "").trim());
}

/**
 * 카카오 업종(category_name) 기준 분류. 2번째 구간(한식·중식·일식·술집·카페 …)을 표준 업종으로 옮기고,
 * 베이커리·브라질·멕시코처럼 세부 업종은 끝 구간으로 고른다. 음식점이 아닌 카테고리는 null(판단 안 함).
 */
export function classifyKakaoCategoryIndustry(categoryName: string | null | undefined): IndustryClassification | null {
  const parts = kakaoPathParts(categoryName || "");
  if (!parts.length || parts[0] !== "음식점") return null;
  const detail = parts.slice(1);
  const tail = detail.join(" ");
  for (const rule of SPECIALTY_INDUSTRIES) {
    const matched = rule.keywords.filter((keyword) => tail.toLowerCase().includes(keyword.toLowerCase()));
    if (matched.length) return { primary: rule.primary, tags: detail, isTarget: true };
  }
  if (!detail.length) return { primary: "기타", tags: [], isTarget: true };
  const mapped = KAKAO_SECOND_LEVEL[detail[0]];
  if (mapped) return { primary: mapped, tags: detail, isTarget: true };
  const byKeyword = PERMIT_INDUSTRY_RULES.find((rule) => rule.keywords.some((keyword) => tail.includes(keyword)));
  return { primary: byKeyword?.primary || "기타", tags: detail, isTarget: true };
}

function matchRules(text: string): IndustryClassification | null {
  if (!text.trim()) return null;
  for (const rule of SPECIALTY_INDUSTRIES) {
    const matchedTags = rule.keywords.filter((keyword) => text.toLowerCase().includes(keyword.toLowerCase()));
    if (matchedTags.length) return { primary: rule.primary, tags: matchedTags, isTarget: true };
  }
  for (const rule of PERMIT_INDUSTRY_RULES) {
    const matchedTags = rule.keywords.filter((keyword) => text.includes(keyword));
    if (matchedTags.length) return { primary: rule.primary, tags: matchedTags, isTarget: true };
  }
  return null;
}

export function classifyPermitLeadIndustry(rawIndustryText: string, businessName: string): IndustryClassification {
  const raw = (rawIndustryText || "").trim();
  const haystack = `${raw} ${businessName || ""}`;
  for (const excluded of PERMIT_EXCLUDED_INDUSTRY_KEYWORDS) {
    if (haystack.includes(excluded)) {
      return { primary: raw || "비대상 업종", tags: [] as string[], isTarget: false };
    }
  }
  if (isKakaoCategoryPath(raw)) {
    const kakao = classifyKakaoCategoryIndustry(raw);
    if (kakao) return kakao;
    return { primary: "비대상 업종", tags: [], isTarget: false };
  }
  // 규칙 순서대로 인허가 업태와 상호를 함께 본다. "식당"은 너무 넓어서(중국식 + OO식당) 마지막에만 쓴다.
  const matched = matchRules(haystack) || (/식당/.test(haystack) ? { primary: "한식", tags: ["식당"], isTarget: true } : null);
  if (matched) return matched;
  const looksLikeFoodService = /음식점|식당|분식|급식|주점|카페|제과|호프|포차|기타/.test(raw);
  return {
    primary: raw ? "기타" : "미분류",
    tags: [] as string[],
    isTarget: looksLikeFoodService || !raw
  };
}

/**
 * 리드 업종 결정 순서: 카카오 업종(지도에서 확인된 매장) > 인허가 업태·상호.
 * 카카오가 음식점이 아니라고 하면(오매칭 가능성) 인허가 값을 쓴다.
 */
export function resolveLeadIndustry(input: { kakaoCategoryName?: string | null; permitRaw?: string | null; businessName?: string | null }) {
  const kakao = classifyKakaoCategoryIndustry(input.kakaoCategoryName);
  if (kakao) return { ...kakao, source: "kakao" as const };
  return { ...classifyPermitLeadIndustry(input.permitRaw || "", input.businessName || ""), source: "permit" as const };
}
