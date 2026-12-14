import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { StoreKakaoLoginPanel } from "@/components/store-kakao-entry";

const html = (errorCode: string) => renderToStaticMarkup(<StoreKakaoLoginPanel access={{ enabled: true, errorCode }} />);

describe("매장 카카오 로그인 오류 화면", () => {
  it.each(["store_login_expired", "kakao_token_failed", "kakao_callback_failed"])("일시 오류(%s)는 매장 로그인을 다시 시도할 수 있다", code => {
    const out = html(code);
    expect(out).toContain('name="storePortal" value="1"');
    expect(out).toContain("카카오톡으로 다시 로그인");
  });
  it("가입된 매장이 없으면 다시 시도 대신 가입 방법을 안내한다", () => {
    const out = html("store_membership_required");
    expect(out).toContain("영업 링크(QR)");
    expect(out).not.toContain("storePortal");
  });
});
