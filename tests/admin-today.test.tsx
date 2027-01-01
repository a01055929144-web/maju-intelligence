import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { AdminToday } from "../app/admin/admin-today";

it("최고 관리자 네 진입점과 실제 0건을 구분한다", () => {
  const html = renderToStaticMarkup(<AdminToday inquiries={0} owners={{ status: "ready", pendingCount: null }} inactive={2} failures={0} />);
  for (const path of ["/admin/inquiries", "/admin/owners", "/admin/companies", "/admin/system#database-checks"]) {
    expect(html).toContain('href="' + path + '"');
  }
  expect(html.match(/>0건</g)).toHaveLength(2);
  expect(html).toContain("승인 기준 미확정");
  expect(html).toContain("2곳");
});

it("운영자는 최고 관리자 전용 새 상담과 점검 링크가 없고 OFF는 비활성이다", () => {
  const html = renderToStaticMarkup(<AdminToday owners={{ status: "off" }} inactive={0} />);
  expect(html).not.toContain("/admin/inquiries");
  expect(html).not.toContain("/admin/system");
  expect(html).not.toContain("/admin/owners");
  expect(html).toContain("기능 꺼짐");
  expect(html).toContain("0곳");
});

it("조회 오류를 0건으로 보이지 않는다", () => {
  const html = renderToStaticMarkup(<AdminToday inquiries="error" failures="error" owners={{ status: "error" }} inactive="error" />);
  expect(html.match(/조회 실패/g)).toHaveLength(4);
  expect(html).not.toContain(">0건<");
});
