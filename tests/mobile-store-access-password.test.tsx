import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MobileStoreAccessPassword } from "../components/mobile-store-access-password";

describe("mobile store access password", () => {
  it("shows only an explicit reveal action for an assigned stop", () => {
    const html = renderToStaticMarkup(<MobileStoreAccessPassword enabled stopId="00000000-0000-4000-8000-000000000123" />);

    expect(html).toContain("출입 비밀번호 보기");
    expect(html).not.toContain("7391");
  });

  it("shows no reveal action while the feature is off or no stop is assigned", () => {
    expect(renderToStaticMarkup(<MobileStoreAccessPassword enabled={false} stopId="00000000-0000-4000-8000-000000000123" />)).toContain("없음");
    expect(renderToStaticMarkup(<MobileStoreAccessPassword enabled />)).not.toContain("출입 비밀번호 보기");
  });
});
