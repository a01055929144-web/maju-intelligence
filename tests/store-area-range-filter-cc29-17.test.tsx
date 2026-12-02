import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StoreAreaRangeFilter } from "../components/map/store-area-range-filter";

const noop = () => undefined;

describe("StoreAreaRangeFilter markup", () => {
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
