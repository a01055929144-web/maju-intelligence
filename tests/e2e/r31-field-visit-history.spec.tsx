import { readdirSync, readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "@playwright/test";
import { TeamVisitNotice, VisitHistoryList } from "@/app/mobile/field/visit-history";

for (const width of [1440, 390]) test(`R31 visit history fits ${width}px`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 900 });
  const rows = [{ id: "synthetic-1", kind: "visit", capturedAt: "2026-12-02T02:00:00Z", countsAsVisit: true, photoCount: 1 }];
  const list = renderToStaticMarkup(<VisitHistoryList records={rows} />);
  const teamVisit = renderToStaticMarkup(<TeamVisitNotice capturedAt="2026-12-02T01:20:00Z" />);
  await page.setContent(`<meta name="viewport" content="width=device-width, initial-scale=1"><main class="mobile-shell mx-auto max-w-md p-3"><section aria-label="최근 현장 기록" class="mobile-card rounded-xl border p-3">${teamVisit}${list}</section></main>`);
  for (const css of readdirSync(".next/static/css").filter((file) => file.endsWith(".css")))
    await page.addStyleTag({ content: readFileSync(`.next/static/css/${css}`, "utf8") });
  await expect(page.getByText("방문 인정")).toBeVisible();
  await expect(page.getByText("오늘 10:20 동료 방문")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
  await page.screenshot({ path: info.outputPath(`r31-field-visit-history-${width}.png`) });
});
