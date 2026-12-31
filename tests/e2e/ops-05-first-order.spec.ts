import { expect, test } from "@playwright/test";
import { publishFirstSheet, receiveFirstOrder } from "./ops-05-steps";

for (const width of [390, 1440]) test(`OPS-05 발행부터 첫 주문 거래명세서까지 ${width}`, async ({ page, baseURL, browser }, info) => {
  if (!baseURL || new URL(baseURL).hostname !== "127.0.0.1") throw Error("CI local only");
  test.setTimeout(190_000);
  page.setDefaultTimeout(25000);
  const { product, published } = await publishFirstSheet(page, width);
  const { store, state, reads, orderId, document } = await receiveFirstOrder(page, browser, baseURL, info, { product, published });
  const view = store.getByRole("button", {name:"거래명세서",exact:true});
  await expect(view).toHaveCount(0);
  state.delivered = true; // 배송 완료·전표 발행은 서버 합성 응답으로만 전환한다.
  await store.reload();
  await expect(store.getByText("배송 완료",{exact:true}).first()).toBeVisible();
  await expect(view).toHaveCount(0);
  expect(reads).toEqual([]);
  state.issued = true;
  await store.reload();
  await view.click();
  await expect(store.locator("summary").filter({hasText:"주문 상세"}).first()).toBeVisible();
  await store.locator("summary").filter({ hasText: "주문 상세" }).first().click();
  await store.getByRole("button", { name: "최신 주문·전표 확인" }).click();
  await expect.poll(() => reads).toEqual([orderId]);
  const statement = store.getByRole("region", {name:"연결 전표"});
  await statement.locator("summary").filter({hasText:"확정 전표"}).click();
  await expect(statement).toContainText(document.documentNumber);
  await expect(statement).toContainText(product.name);
  await expect(statement).toContainText(product.price.toLocaleString("ko-KR") + "원");
  expect(reads).toEqual([orderId]);
  const layout = await statement.evaluate(card => ({
    overflow: globalThis.document.documentElement.scrollWidth > innerWidth,
    small: Array.from(card.querySelectorAll<HTMLElement>("*"))
      .filter(e => e.getClientRects().length && getComputedStyle(e).visibility === "visible" &&
        Array.from(e.childNodes).some(n => n.nodeType === Node.TEXT_NODE && n.textContent?.trim()) &&
        parseFloat(getComputedStyle(e).fontSize) < 12)
      .map(e => ({ tag: e.tagName, size: getComputedStyle(e).fontSize, className: e.className })),
  }));
  expect(layout.overflow).toBe(false);
  await statement.screenshot({path:info.outputPath("statement-" + width + ".png")});
  await info.attach("statement-layout-" + width, { body: JSON.stringify(layout), contentType: "application/json" });
  if (layout.small.length) {
    info.annotations.push({ type: "OPS-05 디자인 후속", description: "연결 전표 12px 미만: " + Array.from(new Set(layout.small.map(e => e.tag + " " + e.size))).join(", ") });
  }
  if (width === 390) expect(layout.small).toEqual([]);
  await store.context().close();
});
