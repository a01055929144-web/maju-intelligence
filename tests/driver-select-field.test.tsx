import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DriverSelectField } from "../components/driver-select-field";

describe("DriverSelectField", () => {
  it("shows only registered choices and keeps an old value as an explicit warning", () => {
    const html = renderToStaticMarkup(<DriverSelectField driverOptions={["2호차", "1호차", "2호차"]} entityLabel="배송차" onChange={() => undefined} value="3호차" />);

    expect(html).toContain("등록 안 됨: 3호차 — 다시 골라 주세요");
    expect(html.match(/value="2호차"/g)).toHaveLength(1);
    expect(html).not.toContain("새 배송차 추가");
    expect(html).toContain("직원·차량 설정에서 추가");
  });

  it("stores the route unit name but shows the unit with its plate number", () => {
    const html = renderToStaticMarkup(<DriverSelectField driverOptions={["10호차", "2호차"]} entityLabel="배송차" onChange={() => undefined} optionLabels={{ "2호차": "2호차 · 00가0000" }} value="2호차" />);

    expect(html).toContain('value="2호차"');
    expect(html).toContain("2호차 · 00가0000");
    expect(html).toContain(">10호차<");
    expect(html.indexOf('value="2호차"')).toBeLessThan(html.indexOf('value="10호차"'));
  });
});
