import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MobileLocationReporter } from "../components/mobile-location-reporter";

describe("CC29-13b location reporter", () => {
  it("new shell mode shows no slider, no work status and no button while healthy", () => {
    expect(renderToStaticMarkup(<MobileLocationReporter delivering />)).toBe("");
    expect(renderToStaticMarkup(<MobileLocationReporter delivering={false} />)).toBe("");
  });
  it("legacy mode keeps the slider", () => {
    expect(renderToStaticMarkup(<MobileLocationReporter autoStart />)).toContain("밀어서 운행 시작");
  });
});
