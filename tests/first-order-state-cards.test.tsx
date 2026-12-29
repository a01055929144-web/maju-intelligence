import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { ExpiredPriceCard, NoLinkCard, OfflineCard, SendFailureCard } from "../components/storefront/first-order/state-cards";

it("링크 없는 매장: 안내 + 카카오 로그인(없으면 준비 중 안내)", () => {
  const html = renderToStaticMarkup(<NoLinkCard loginHref="/api/auth/kakao/start?storePortal=1" />);
  expect(html).toContain("거래하는 유통사의 링크로 시작해요");
  expect(html).toContain("카카오로 로그인");
  expect(renderToStaticMarkup(<NoLinkCard />)).toContain("준비 중");
});
it("기간 지남: 날짜·조사·버튼(핸들러 있을 때만)", () => {
  const html = renderToStaticMarkup(<ExpiredPriceCard title="11월 정기 단가표" validUntil="2026-11-30" onOrder={() => undefined} />);
  expect(html).toContain("11월 정기 단가표는 11월 30일에 끝났어요");
  expect(html).toContain("지금 판매가로 주문하기");
  expect(renderToStaticMarkup(<ExpiredPriceCard title="시험 단가" validUntil="2026-11-30" />)).not.toContain("지금 판매가로 주문하기");
});
it("인터넷 끊김 카드는 온라인일 때(서버 렌더 기본) 보이지 않는다", () => {
  expect(renderToStaticMarkup(<OfflineCard />)).toBe("");
});
it("주문 실패: 다음 배송일 제안과 전화, 둘 다 없으면 안내만", () => {
  const html = renderToStaticMarkup(<SendFailureCard nextLabel="모레" onNext={() => undefined} phone="0200000000" text="마감이 지났어요." />);
  expect(html).toContain("모레 배송으로 바꾸기");
  expect(html).toContain('href="tel:0200000000"');
  const bare = renderToStaticMarkup(<SendFailureCard text="마감이 지났어요." />);
  expect(bare).not.toContain("배송으로 바꾸기");
  expect(bare).not.toContain("tel:");
});
