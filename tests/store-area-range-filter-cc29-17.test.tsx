import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StoreAreaRangeFilter } from "../components/map/store-area-range-filter";
import fs from "node:fs";

const noop = () => undefined;

describe("StoreAreaRangeFilter markup", () => {
  it("is shared by the mobile map and keeps the 44px touch target", () => {
    const sheet = fs.readFileSync("components/mobile-map-sheet.tsx", "utf8");
    const workspace = fs.readFileSync("components/mobile-sales-workspace.tsx", "utf8");
    expect(sheet).toContain("<StoreAreaRangeFilter");
    expect(sheet).toContain("min-h-11");
    expect(workspace).toContain("matchesStoreAreaFilter(lead.storeAreaSqm, areaFilter)");
  });

  it("uses a full-width mobile row before the desktop popover", () => {
    const source = fs.readFileSync("components/permit-leads-view.tsx", "utf8");
    expect(source).toContain('className="relative col-span-2 w-full lg:w-auto');
    expect(source).toContain("lg:absolute lg:right-0 lg:w-72");
  });
  it("uses the selected unit in the map list, quick card, and lead detail", () => {
    const panel = fs.readFileSync("components/map/map-side-panel.tsx", "utf8");
    const workspace = fs.readFileSync("components/sales-route-map-workspace.tsx", "utf8");
    const detail = fs.readFileSync("components/permit-leads-view.tsx", "utf8");
    expect(panel).toContain("formatStoreArea(lead.storeAreaSqm, areaUnit)");
    expect(workspace).toContain("<LeadListPanel\n                areaUnit={areaUnit}");
    expect(workspace).toContain("<PermitLeadMapQuickCard\n                    allStores={allStores}\n                    areaUnit={areaUnit}");
    expect(detail).toContain("` · 면적 ${formatStoreArea(lead.storeAreaSqm, areaUnit)}`");
  });
  it("pyeong ticks, current label, reset, edit and unit buttons, and the gray count line", () => {
    const html = renderToStaticMarkup(<StoreAreaRangeFilter knownCount={254} onChange={noop} onUnitChange={noop} unit="pyeong" value={{ minSqm: 66.12 }} />);
    for (const text of ["최소", "10평", "20평", "30평", "40평", "최대", "20평~", "↻ ㎡", "면적 정보 있는 매장 254곳 중"]) expect(html).toContain(text);
    for (const label of ["면적 초기화", "면적 직접 입력", "최소 면적", "최대 면적"]) expect(html).toContain(label);
  });
  it("sqm ticks sit at the same positions and the button offers pyeong", () => {
    const html = renderToStaticMarkup(<StoreAreaRangeFilter onChange={noop} onUnitChange={noop} unit="sqm" value={{ minSqm: 33.06, maxSqm: 99.17 }} />);
    for (const text of ["33㎡", "66㎡", "99㎡", "132㎡", "33.1~99.2㎡", "↻ 평"]) expect(html).toContain(text);
    expect(html).not.toContain("면적 정보 있는 매장");
  });
  it("no range shows the plain label", () => {
    expect(renderToStaticMarkup(<StoreAreaRangeFilter onChange={noop} onUnitChange={noop} unit="pyeong" value={{}} />)).toContain(">면적<");
  });
});
