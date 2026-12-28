import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { DropFunnelSection } from "../components/drop-funnel-section";

// 12/28 CC-F12: 지역(구·동)별 표. 합성 값만.
it("직원별 표 아래에 지역별 표를 그린다", () => {
  const zero = { dropped: 0, inquiries: 0, signups: 0, firstOrders: 0 };
  const html = renderToStaticMarkup(<DropFunnelSection directSignups={0} periodLabel="합성 기간" rows={[]} totals={{ ...zero, dropped: 3, firstOrders: 1 }}
    regions={[{ ...zero, dropped: 3, firstOrders: 1, region: "합성구 합성동" }]} />);
  expect(html).toContain("지역별");
  expect(html).toContain("합성구 합성동");
});
