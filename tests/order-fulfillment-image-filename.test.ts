import { describe, expect, it } from "vitest";
import { fulfillmentImageFilename } from "../components/order-fulfillment-workspace";

describe("fulfillment image filename", () => {
  it("keeps ordinary fulfillment filenames unchanged", () => {
    expect(fulfillmentImageFilename("2026-12-05", "상차표")).toBe("2026-12-05-상차표.png");
  });

  it("separates supplier reports and removes invalid filename characters", () => {
    expect(fulfillmentImageFilename("2026-12-05", "매입처 발주서", "합성/매입처:A"))
      .toBe("2026-12-05-매입처 발주서-합성-매입처-A.png");
    expect(fulfillmentImageFilename("2026-12-05", "매입처 발주서", "합성 매입처 B"))
      .toBe("2026-12-05-매입처 발주서-합성 매입처 B.png");
  });
});
