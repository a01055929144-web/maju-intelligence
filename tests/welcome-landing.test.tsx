import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { WelcomeLanding } from "../components/landing/welcome-landing";

it("버튼·단계·약관을 보여 주고 숫자 후기는 없다", () => {
  const html = renderToStaticMarkup(<WelcomeLanding />);
  expect(html).toContain('href="/dashboard/login"');
  expect(html).toContain('href="/signup"');
  expect(html).toContain("매장 사장님이세요?");
  expect(html).toContain("/legal/terms");
  expect(html).not.toContain("도입 문의");
});

it("전화·카카오가 있으면 도입 문의를 보여 준다", () => {
  const html = renderToStaticMarkup(<WelcomeLanding kakaoUrl="https://pf.kakao.com/x" phone="02-000-0000" />);
  expect(html).toContain('href="tel:02-000-0000"');
  expect(html).toContain("https://pf.kakao.com/x");
});
