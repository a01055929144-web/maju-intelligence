import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { MapListRow } from "../components/map/map-list-row";
import { PermitLeadDetailDrawer } from "../components/permit-leads-view";
import { PlaceLinkBadges } from "../components/place-link-badges";
import type { PermitLeadItem } from "../lib/store";

it("지도 링크 배지: 순서 K → N → G, 목록·상세가 같은 부품", () => {
  const html = renderToStaticMarkup(<PlaceLinkBadges places={{ google: "https://g.test", kakao: "https://k.test", naver: "https://n.test" }} />);
  expect(html.indexOf(">K<")).toBeLessThan(html.indexOf(">N<"));
  expect(html.indexOf(">N<")).toBeLessThan(html.indexOf(">G<"));
  expect(readFileSync("components/permit-leads-view.tsx", "utf8")).toContain("<PlaceLinkBadges");
  expect(readFileSync("components/map-lead-channel-icons.tsx", "utf8")).toContain("<PlaceLinkBadges");
});

it("목록 행: 둘째 줄은 배지 → 아이콘 → 부가 글(아이콘이 오른쪽 끝에 몰리지 않음), 연필은 덮어 그리지 않고 첫 줄 끝 칸", () => {
  const html = renderToStaticMarkup(<MapListRow badges={<i>BADGE</i>} editLabel="상세 열기" icons={<i>ICONS</i>} index={0} name="가짜식당" onEdit={() => undefined} onSelect={() => undefined} selected={false} stage={<i>STAGE</i>} subText="부가 글" total={3} />);
  const at = (text: string) => html.indexOf(text);
  expect(at("BADGE")).toBeLessThan(at("ICONS"));
  expect(at("ICONS")).toBeLessThan(at("부가 글"));
  expect(at("STAGE")).toBeLessThan(at('aria-label="상세 열기"'));
  expect(at('aria-label="상세 열기"')).toBeLessThan(at("BADGE"));
  expect(html).not.toContain("absolute right-1 top-0.5");
});

it("지도 작업 화면: 목록·마커 선택은 열린 상세도 바꾸고, 상세 ← →는 왼쪽 목록 순서로 연결", () => {
  const source = readFileSync("components/sales-route-map-workspace.tsx", "utf8");
  expect(source).toContain("setDetailLeadId((current) => (current ? leadId : current))");
  expect(source).toContain("onSelectLead={selectLeadFromList}");
  expect(source).toContain("hasNext={Boolean(detailNextId)}");
  expect(source).toContain("hasPrevious={Boolean(detailPreviousId)}");
  expect(source).toContain("leadsForRightPanel[detailLeadIndex + 1]");
});

it("리드 상세를 닫으면 검색 맥락은 유지하고 현재 리드를 지도 선택으로 복원한다", () => {
  const source = readFileSync("components/sales-route-map-workspace.tsx", "utf8");
  const close = source.slice(source.indexOf("function closeLeadDetail()"), source.indexOf("const detailLeadIndex"));
  expect(close).toContain('const leadId = detailLeadId');
  expect(close).toContain('setDetailLeadId("")');
  expect(close).toContain("setPreviewLeadId(leadId)");
  expect(close).toContain("setMapFocusId(leadId)");
  expect(close).not.toContain("setQuery(");
  expect(source).toContain("onClose={closeLeadDetail}");
});

it("상세 창 래퍼는 이전/다음 속성을 패널까지 넘긴다(안 넘기면 화살표가 항상 꺼짐)", () => {
  const source = readFileSync("components/permit-leads-view.tsx", "utf8");
  const drawer = source.slice(source.indexOf("export function PermitLeadDetailDrawer"));
  for (const prop of ["hasNext={hasNext}", "hasPrevious={hasPrevious}", "onNext={onNext}", "onPrevious={onPrevious}"]) expect(drawer).toContain(prop);
});

it("연결된 리드는 지도 상세에서 기존 거래처 원장으로 이동할 수 있다", () => {
  const lead: PermitLeadItem = {
    id: "lead-1", businessName: "가짜 매장", isActive: true, leadPeriod: "recent",
    industryPrimary: "음식점", industryTags: [], isTargetIndustry: true,
    isTemporaryOperation: false, isTemporaryOperationSuspected: false, isDuplicate: false,
    matchedCustomerId: "customer-1", status: "new", nextActionReasons: [],
    scoreTotal: 0, scoreBreakdown: {}, grade: null,
    createdAt: "2026-12-11T00:00:00.000Z", updatedAt: "2026-12-11T00:00:00.000Z"
  };
  const render = (item: PermitLeadItem) => renderToStaticMarkup(
    <PermitLeadDetailDrawer areaUnit="pyeong" lead={item} onClose={() => undefined} />
  );
  expect(render(lead)).toContain('href="/crm/timeline?section=ledger&amp;customerId=customer-1"');
  expect(render({ ...lead, matchedCustomerId: undefined })).not.toContain("연결된 거래처 보기");
});
